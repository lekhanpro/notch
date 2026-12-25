import { Logger } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { PresenceDto } from '@notch/shared/types';
import { uuidSchema } from '@notch/shared/validation';
import type { IncomingMessage } from 'node:http';
import type { SessionData } from 'express-session';
import type { Namespace, Socket } from 'socket.io';
import { z } from 'zod';
import { AccessService } from '../../common/access/access.service';
import { PrismaService } from '../../common/prisma/prisma.service';

const boardRef = z.object({ workspaceId: uuidSchema, boardId: uuidSchema });
const typingRef = z.object({ taskId: uuidSchema, typing: z.boolean() });

interface SocketState {
  userId: string;
  sessionId: string;
  /** The one board this socket follows, set only after the access check. */
  board?: { workspaceId: string; person: PresenceDto };
}

// Every room name starts with its workspace, so an event cannot cross tenants.
const boardRoom = (workspaceId: string, boardId: string) => `ws:${workspaceId}:board:${boardId}`;
const memberRoom = (workspaceId: string, userId: string) => `ws:${workspaceId}:user:${userId}`;
const userRoom = (userId: string) => `user:${userId}`;
const sessionRoom = (sessionId: string) => `session:${sessionId}`;

/**
 * Tells browsers what changed, never what it changed to: clients refetch through
 * the HTTP API, where the permission checks are.
 */
@WebSocketGateway({ namespace: '/ws' })
export class RealtimeGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  private readonly server?: Namespace;
  private readonly logger = new Logger(RealtimeGateway.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
  ) {}

  async handleConnection(client: Socket): Promise<void> {
    // Attached by the session middleware in SessionIoAdapter.
    const request = client.request as IncomingMessage & {
      session?: SessionData;
      sessionID?: string;
    };
    try {
      const userId = await this.access.userOfSession(request.session ?? {});
      if (!userId || !request.sessionID) {
        client.disconnect();
        return;
      }
      client.data = { userId, sessionId: request.sessionID } satisfies SocketState;
      await client.join([userRoom(userId), sessionRoom(request.sessionID)]);
      client.emit('ready');
    } catch (error) {
      this.logger.error(error);
      client.disconnect();
    }
  }

  async handleDisconnect(client: Socket): Promise<void> {
    await this.leave(client);
  }

  /** Follow one board. Joining another board leaves the previous one. */
  @SubscribeMessage('board:join')
  async joinBoard(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: unknown,
  ): Promise<{ ok: boolean }> {
    const state = client.data as Partial<SocketState>;
    const ref = boardRef.safeParse(body);
    if (!state.userId || !ref.success) return { ok: false };
    const { workspaceId, boardId } = ref.data;
    const userId = state.userId;

    if (!(await this.access.roleIn(workspaceId, userId))) return { ok: false };
    const found = await this.prisma.withTenant(workspaceId, async (tx) => ({
      board: await tx.board.findFirst({
        where: { id: boardId, workspaceId, deletedAt: null },
        select: { id: true },
      }),
      user: await tx.user.findUnique({
        where: { id: userId },
        select: { id: true, name: true, avatarUrl: true },
      }),
    }));
    if (!found.board || !found.user || client.disconnected) return { ok: false };

    await this.leave(client);
    state.board = { workspaceId, person: { ...found.user, boardId } };
    await client.join([boardRoom(workspaceId, boardId), memberRoom(workspaceId, userId)]);
    await this.sendPresence(workspaceId, boardId);
    return { ok: true };
  }

  @SubscribeMessage('board:leave')
  async leaveBoard(@ConnectedSocket() client: Socket): Promise<void> {
    await this.leave(client);
  }

  @SubscribeMessage('typing')
  typing(@ConnectedSocket() client: Socket, @MessageBody() body: unknown): void {
    const { board } = client.data as Partial<SocketState>;
    const ref = typingRef.safeParse(body);
    if (!board || !ref.success) return;
    client
      .to(boardRoom(board.workspaceId, board.person.boardId))
      .emit('typing', { ...ref.data, userId: board.person.id, name: board.person.name });
  }

  boardChanged(workspaceId: string, boardId: string, taskId?: string): void {
    this.server?.to(boardRoom(workspaceId, boardId)).emit('board:changed', { boardId, taskId });
  }

  notified(workspaceId: string, userId: string): void {
    this.server?.to(userRoom(userId)).emit('notification:new', { workspaceId });
  }

  /** Cuts a former member off from the workspace's boards on every instance. */
  removeMember(workspaceId: string, userId: string): void {
    this.server?.in(memberRoom(workspaceId, userId)).disconnectSockets();
  }

  endSession(sessionId: string): void {
    this.server?.in(sessionRoom(sessionId)).disconnectSockets();
  }

  endAllSessions(userId: string): void {
    this.server?.in(userRoom(userId)).disconnectSockets();
  }

  private async leave(client: Socket): Promise<void> {
    const state = client.data as Partial<SocketState>;
    if (!state.board) return;
    const { workspaceId, person } = state.board;
    state.board = undefined;
    await client.leave(boardRoom(workspaceId, person.boardId));
    await client.leave(memberRoom(workspaceId, person.id));
    await this.sendPresence(workspaceId, person.boardId);
  }

  private async sendPresence(workspaceId: string, boardId: string): Promise<void> {
    const room = this.server?.in(boardRoom(workspaceId, boardId));
    if (!room) return;
    const people = new Map<string, PresenceDto>();
    for (const socket of await room.fetchSockets()) {
      const { board } = socket.data as Partial<SocketState>;
      if (board?.person.boardId === boardId) people.set(board.person.id, board.person);
    }
    room.emit('presence', [...people.values()]);
  }
}
