# ADR-005: Realtime Communication via Socket.IO with Redis Pub/Sub

## Status

Accepted

> **What was built.** This record predates the code, and its samples are design sketches. Implemented inside the API process rather than as a separate server. Events carry ids only.
> See [architecture.md](../architecture.md) for the current state.

## Context

Notch requires realtime features for a collaborative task management experience:

1. **Live task updates**: When a user moves a card, all other board viewers see the change instantly
2. **Presence**: Show who is currently viewing a board (online indicators, avatars)
3. **Typing indicators**: Show when someone is writing a comment
4. **Notifications**: Deliver assignment notifications and mentions in real time
5. **Live cursors** (future): Show collaborator cursor positions on a board

Requirements:

- Support 10,000+ concurrent connections per workspace
- Sub-200ms message delivery latency
- Horizontal scaling across multiple server instances
- Tenant isolation (Workspace A's events never reach Workspace B)
- Authentication and authorization on every connection and event

Three approaches were evaluated:

| Approach        | Browser Support | Auto-Reconnect | Rooms | Horizontal Scaling  | Complexity |
| --------------- | --------------- | -------------- | ----- | ------------------- | ---------- |
| Raw WebSocket   | Modern only     | Manual         | Manual| Manual (Redis pub/sub)| High     |
| Socket.IO       | Universal       | Built-in       | Built-in | Redis adapter     | Medium     |
| Server-Sent Events | Universal   | Built-in       | Manual| Manual              | Low        |

SSE was rejected because it is unidirectional (server to client only) and does not support presence or typing indicators without a separate channel. Raw WebSocket was rejected due to the manual implementation burden for reconnection, rooms, and scaling.

## Decision

We adopt **Socket.IO** with the **Redis adapter** for horizontal scaling and a **room-based isolation model** for multi-tenant realtime communication.

### Room Model

```
  Room Hierarchy:

  workspace:{workspace_id}
    |
    +-- board:{board_id}           -- Board-level updates (card moved, column reordered)
    |     |
    |     +-- board:{board_id}:presence  -- Who is viewing this board
    |
    +-- project:{project_id}       -- Project-level notifications
    |
    +-- user:{user_id}             -- Personal notifications (mentions, assignments)
```

**Room naming convention**: `{scope}:{id}` with colon separators. Workspace ID is always the first segment for tenant scoping.

### Server Architecture

```
  Client A              Socket.IO Server 1         Redis Pub/Sub       Socket.IO Server 2       Client B
    |                        |                          |                     |                    |
    |-- connect ------------>|                          |                     |                    |
    |                        |-- auth check             |                     |                    |
    |                        |-- join room              |                     |                    |
    |                        |   board:abc              |                     |                    |
    |                        |                          |                     |                    |
    |-- task.moved --------->|                          |                     |                    |
    |                        |-- validate RBAC          |                     |                    |
    |                        |-- PUBLISH board:abc ------>|                   |                    |
    |                        |                          |-- DELIVER --------->|                    |
    |                        |                          |                     |-- task.moved ----->|
    |                        |                          |                     |                    |
```

The Redis adapter ensures that events published on Server 1 are delivered to clients connected to Server 2. This enables horizontal scaling of the Socket.IO tier.

### Connection Authentication

```typescript
// realtime.gateway.ts
@WebSocketGateway({
  cors: {
    origin: process.env.FRONTEND_URL,
    credentials: true,
  },
  transports: ['websocket', 'polling'],
})
export class RealtimeGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  constructor(
    private readonly sessionService: SessionService,
    private readonly rbacService: RbacService,
    private readonly presenceService: PresenceService,
  ) {}

  async handleConnection(client: Socket): Promise<void> {
    try {
      // Extract session from cookie (same session store as REST API)
      const cookie = client.handshake.headers.cookie;
      const session = await this.sessionService.getSessionFromCookie(cookie);

      if (!session) {
        client.emit('error', { code: 'AUTH_REQUIRED', message: 'Authentication required' });
        client.disconnect(true);
        return;
      }

      // Attach session data to socket for later use
      client.data.userId = session.userId;
      client.data.workspaceId = session.activeWorkspaceId;
      client.data.roles = session.workspaces.find(
        w => w.workspaceId === session.activeWorkspaceId,
      )?.role;

      // Auto-join workspace-level and personal rooms
      await client.join(`workspace:${session.activeWorkspaceId}`);
      await client.join(`user:${session.userId}`);

      this.logger.log('Client connected', {
        socketId: client.id,
        userId: session.userId,
        workspaceId: session.activeWorkspaceId,
      });
    } catch (error) {
      this.logger.error('Connection authentication failed', { error: error.message });
      client.disconnect(true);
    }
  }

  async handleDisconnect(client: Socket): Promise<void> {
    if (client.data.userId && client.data.workspaceId) {
      await this.presenceService.removePresence(
        client.data.workspaceId,
        client.data.userId,
      );

      // Broadcast presence update to all boards the user was viewing
      const boardRooms = Array.from(client.rooms).filter(r => r.startsWith('board:'));
      for (const room of boardRooms) {
        client.to(room).emit('presence:left', {
          userId: client.data.userId,
          room,
        });
      }
    }
  }
}
```

### Board Room Join with RBAC

```typescript
@SubscribeMessage('board:join')
async handleBoardJoin(
  @ConnectedSocket() client: Socket,
  @MessageBody() data: { boardId: string },
): Promise<void> {
  const { userId, workspaceId } = client.data;
  const { boardId } = data;

  // RBAC check: can this user view this board?
  const canAccess = await this.rbacService.canAccessBoard(
    workspaceId,
    userId,
    boardId,
    'read',
  );

  if (!canAccess) {
    client.emit('error', {
      code: 'FORBIDDEN',
      message: 'You do not have access to this board',
    });
    return;
  }

  const roomName = `board:${boardId}`;
  await client.join(roomName);

  // Update presence
  await this.presenceService.setPresence(workspaceId, userId, boardId);

  // Send current presence list to the joining user
  const presentUsers = await this.presenceService.getBoardPresence(boardId);
  client.emit('presence:list', { boardId, users: presentUsers });

  // Notify others that this user joined
  client.to(roomName).emit('presence:joined', {
    userId,
    boardId,
    timestamp: Date.now(),
  });
}

@SubscribeMessage('board:leave')
async handleBoardLeave(
  @ConnectedSocket() client: Socket,
  @MessageBody() data: { boardId: string },
): Promise<void> {
  const roomName = `board:${data.boardId}`;
  await client.leave(roomName);

  await this.presenceService.removePresence(
    client.data.workspaceId,
    client.data.userId,
  );

  client.to(roomName).emit('presence:left', {
    userId: client.data.userId,
    boardId: data.boardId,
  });
}
```

### Event Broadcasting from API Layer

When the REST API creates or updates a task, it broadcasts to the appropriate Socket.IO room:

```typescript
// task.service.ts
async moveTask(workspaceId: string, taskId: string, dto: MoveTaskDto): Promise<Task> {
  const task = await this.prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.workspace_id', ${workspaceId}, true)`;

    const beforeState = await tx.task.findUniqueOrThrow({ where: { id: taskId } });

    const updated = await tx.task.update({
      where: { id: taskId },
      data: {
        columnId: dto.targetColumnId,
        position: dto.position,
        updatedAt: new Date(),
      },
    });

    // Audit log
    await tx.auditLog.create({
      data: {
        workspaceId,
        actorId: dto.actorId,
        action: 'task.moved',
        resourceType: 'task',
        resourceId: taskId,
        beforeState: {
          columnId: beforeState.columnId,
          position: beforeState.position,
        },
        afterState: {
          columnId: updated.columnId,
          position: updated.position,
        },
        ipAddress: dto.ipAddress,
        requestId: dto.requestId,
      },
    });

    return updated;
  });

  // Broadcast to board room via Socket.IO
  this.realtimeService.emitToBoardRoom(task.boardId, 'task:moved', {
    taskId: task.id,
    fromColumnId: dto.sourceColumnId,
    toColumnId: dto.targetColumnId,
    position: dto.position,
    movedBy: dto.actorId,
    timestamp: Date.now(),
  });

  return task;
}
```

### Presence Service (Redis-Backed)

```typescript
// presence.service.ts
@Injectable()
export class PresenceService {
  private readonly PRESENCE_TTL = 300; // 5 minutes

  constructor(private readonly redis: Redis) {}

  async setPresence(workspaceId: string, userId: string, boardId: string): Promise<void> {
    const key = `presence:${workspaceId}:board:${boardId}`;
    await this.redis.hset(key, userId, JSON.stringify({
      userId,
      joinedAt: Date.now(),
      lastSeenAt: Date.now(),
    }));
    await this.redis.expire(key, this.PRESENCE_TTL);
  }

  async refreshPresence(workspaceId: string, userId: string, boardId: string): Promise<void> {
    const key = `presence:${workspaceId}:board:${boardId}`;
    const existing = await this.redis.hget(key, userId);
    if (existing) {
      const data = JSON.parse(existing);
      data.lastSeenAt = Date.now();
      await this.redis.hset(key, userId, JSON.stringify(data));
      await this.redis.expire(key, this.PRESENCE_TTL);
    }
  }

  async removePresence(workspaceId: string, userId: string): Promise<void> {
    // Remove from all board presence hashes in this workspace
    const pattern = `presence:${workspaceId}:board:*`;
    const keys = await this.redis.keys(pattern);
    for (const key of keys) {
      await this.redis.hdel(key, userId);
    }
  }

  async getBoardPresence(boardId: string): Promise<PresenceEntry[]> {
    // Note: In production, scan with workspace prefix for safety
    const entries = await this.redis.hgetall(`presence:*:board:${boardId}`);
    return Object.values(entries).map(v => JSON.parse(v));
  }
}
```

### Typing Indicators

```typescript
@SubscribeMessage('comment:typing')
async handleTyping(
  @ConnectedSocket() client: Socket,
  @MessageBody() data: { taskId: string; boardId: string },
): Promise<void> {
  // Broadcast to board room, excluding the sender
  client.to(`board:${data.boardId}`).emit('comment:typing', {
    userId: client.data.userId,
    taskId: data.taskId,
    timestamp: Date.now(),
  });
}

@SubscribeMessage('comment:stopped_typing')
async handleStoppedTyping(
  @ConnectedSocket() client: Socket,
  @MessageBody() data: { taskId: string; boardId: string },
): Promise<void> {
  client.to(`board:${data.boardId}`).emit('comment:stopped_typing', {
    userId: client.data.userId,
    taskId: data.taskId,
  });
}
```

### Redis Adapter Configuration

```typescript
// realtime.module.ts
import { createAdapter } from '@socket.io/redis-adapter';
import { createClient } from 'redis';

const pubClient = createClient({ url: process.env.REDIS_URL });
const subClient = pubClient.duplicate();

await Promise.all([pubClient.connect(), subClient.connect()]);

const io = new Server(httpServer, {
  adapter: createAdapter(pubClient, subClient),
  pingInterval: 25000,     // Heartbeat every 25 seconds
  pingTimeout: 20000,      // Disconnect if no pong within 20 seconds
  maxHttpBufferSize: 1e6,  // 1 MB max message size
  connectTimeout: 10000,   // 10 second connection timeout
});
```

## Consequences

### Positive

- **Instant updates**: Sub-200ms message delivery for board-level events, providing a collaborative real-time experience.
- **Horizontal scaling**: Redis adapter allows adding Socket.IO server instances behind a load balancer without sticky sessions for the WebSocket transport.
- **Tenant isolation**: Room naming convention ensures workspace events are scoped. RBAC checks on room join prevent unauthorized access.
- **Built-in resilience**: Socket.IO handles automatic reconnection with exponential backoff, transport fallback (WebSocket to long-polling), and heartbeat monitoring.
- **Presence management**: Redis-backed presence with TTL provides accurate "who is online" without complex state management.

### Negative

- **Connection overhead**: Each board viewer maintains a persistent WebSocket connection. At 100K concurrent users, this requires careful resource planning (file descriptors, memory per connection).
- **Redis as single point of failure**: If Redis pub/sub goes down, cross-server event delivery stops. Mitigated with Redis Sentinel or Cluster for high availability.
- **Ordering not guaranteed**: Messages may arrive out of order across different server instances. Each event includes a timestamp and sequence number for client-side reconciliation.
- **Polling fallback performance**: When WebSocket is not available (corporate proxies), Socket.IO falls back to HTTP long-polling, which increases latency and server load.

### Risks

- **Risk: Connection storm on deployment (thundering herd).** Mitigation: Rolling deployments with connection draining. Socket.IO clients reconnect with jitter (randomized backoff).
- **Risk: Memory leak from orphaned room subscriptions.** Mitigation: Presence TTL (5 minutes) auto-cleans stale entries. Socket disconnect handler cleans up rooms. Monitoring alert on room count growth.
- **Risk: Unauthorized board access via WebSocket.** Mitigation: RBAC check on every `board:join` event. Periodic re-validation of permissions (every 5 minutes) for long-lived connections.

## Implementation Notes

### Client-Side Integration

```typescript
// useSocket.ts (React hook)
import { io, Socket } from 'socket.io-client';
import { useEffect, useRef } from 'react';

export function useSocket(boardId: string) {
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    const socket = io(process.env.NEXT_PUBLIC_REALTIME_URL, {
      withCredentials: true,
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 10,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 30000,
    });

    socket.on('connect', () => {
      socket.emit('board:join', { boardId });
    });

    socket.on('disconnect', (reason) => {
      if (reason === 'io server disconnect') {
        // Server kicked us, likely auth failure
        socket.connect();
      }
    });

    socketRef.current = socket;

    return () => {
      socket.emit('board:leave', { boardId });
      socket.disconnect();
    };
  }, [boardId]);

  return socketRef;
}
```

### Load Testing Targets

| Metric                    | Target              | Measurement Method        |
| ------------------------- | ------------------- | ------------------------- |
| Concurrent connections    | 50,000 per instance | k6 WebSocket test         |
| Message delivery latency  | p95 < 200ms         | Timestamp in payload      |
| Reconnection time         | < 3 seconds         | Client-side measurement   |
| Presence accuracy         | > 99%               | Heartbeat verification    |
| Memory per connection     | < 10 KB             | Process memory / conn count |

### Monitoring

- Track active connections per server instance (Prometheus gauge)
- Track message throughput per room (Prometheus counter)
- Alert on connection count exceeding 80% of capacity
- Alert on Redis pub/sub lag exceeding 500ms
- Dashboard showing per-workspace connection distribution
