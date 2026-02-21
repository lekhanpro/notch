import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  OnGatewayConnection,
  OnGatewayDisconnect,
  ConnectedSocket,
  MessageBody,
} from '@nestjs/websockets';
import { Logger } from '@nestjs/common';
import { Server, Socket } from 'socket.io';
import { PrismaService } from '../../common/prisma/prisma.service';

interface PresenceInfo {
  userId: string;
  userName: string;
  avatarUrl: string | null;
  boardId: string;
  connectedAt: Date;
}

@WebSocketGateway({
  cors: {
    origin: process.env.APP_URL || 'http://localhost:3000',
    credentials: true,
  },
  namespace: '/ws',
})
export class RealtimeGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(RealtimeGateway.name);
  private presence = new Map<string, PresenceInfo>();

  constructor(private readonly prisma: PrismaService) {}

  async handleConnection(client: Socket) {
    try {
      const userId = (client.handshake as any).session?.userId;
      if (!userId) {
        client.disconnect();
        return;
      }
      (client as any).userId = userId;
      this.logger.log(`Client connected: ${client.id} (user: ${userId})`);
    } catch {
      client.disconnect();
    }
  }

  handleDisconnect(client: Socket) {
    const userId = (client as any).userId;
    this.presence.delete(client.id);
    // Notify rooms about presence change
    for (const room of client.rooms) {
      if (room.startsWith('board:')) {
        this.server.to(room).emit('presence:leave', { userId, socketId: client.id });
      }
    }
    this.logger.log(`Client disconnected: ${client.id}`);
  }

  @SubscribeMessage('board:join')
  async handleJoinBoard(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { boardId: string; workspaceId: string },
  ) {
    const userId = (client as any).userId;
    const room = `board:${data.boardId}`;

    // Verify membership
    const member = await this.prisma.workspaceMember.findFirst({
      where: { workspaceId: data.workspaceId, userId },
      include: { user: true },
    });
    if (!member) {
      client.emit('error', { message: 'Not authorized' });
      return;
    }

    client.join(room);
    this.presence.set(client.id, {
      userId,
      userName: member.user.name,
      avatarUrl: member.user.avatarUrl,
      boardId: data.boardId,
      connectedAt: new Date(),
    });

    // Send current presence to new joiner
    const boardPresence = Array.from(this.presence.values()).filter(
      (p) => p.boardId === data.boardId,
    );
    client.emit('presence:current', boardPresence);

    // Notify others
    client.to(room).emit('presence:join', {
      userId,
      userName: member.user.name,
      avatarUrl: member.user.avatarUrl,
    });
  }

  @SubscribeMessage('board:leave')
  handleLeaveBoard(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { boardId: string },
  ) {
    const room = `board:${data.boardId}`;
    client.leave(room);
    this.presence.delete(client.id);
    client.to(room).emit('presence:leave', {
      userId: (client as any).userId,
      socketId: client.id,
    });
  }

  @SubscribeMessage('typing:start')
  handleTypingStart(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { taskId: string; boardId: string },
  ) {
    client.to(`board:${data.boardId}`).emit('typing:start', {
      userId: (client as any).userId,
      taskId: data.taskId,
    });
  }

  @SubscribeMessage('typing:stop')
  handleTypingStop(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { taskId: string; boardId: string },
  ) {
    client.to(`board:${data.boardId}`).emit('typing:stop', {
      userId: (client as any).userId,
      taskId: data.taskId,
    });
  }

  // Broadcast methods called from services
  broadcastToBoard(boardId: string, event: string, data: any) {
    this.server.to(`board:${boardId}`).emit(event, data);
  }

  broadcastTaskCreated(boardId: string, task: any) {
    this.broadcastToBoard(boardId, 'task:created', task);
  }

  broadcastTaskUpdated(boardId: string, task: any) {
    this.broadcastToBoard(boardId, 'task:updated', task);
  }

  broadcastTaskMoved(boardId: string, data: { taskId: string; fromColumnId: string; toColumnId: string; position: number }) {
    this.broadcastToBoard(boardId, 'task:moved', data);
  }

  broadcastTaskDeleted(boardId: string, taskId: string) {
    this.broadcastToBoard(boardId, 'task:deleted', { taskId });
  }

  broadcastColumnReordered(boardId: string, columnIds: string[]) {
    this.broadcastToBoard(boardId, 'column:reordered', { columnIds });
  }
}
