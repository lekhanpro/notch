import { Module, MiddlewareConsumer, NestModule, RequestMethod } from '@nestjs/common';
import { PrismaModule } from './common/prisma/prisma.module';
import { AuthModule } from './modules/auth/auth.module';
import { WorkspaceModule } from './modules/workspace/workspace.module';
import { BoardModule } from './modules/board/board.module';
import { TaskModule } from './modules/task/task.module';
import { CommentModule } from './modules/comment/comment.module';
import { NotificationModule } from './modules/notification/notification.module';
import { BillingModule } from './modules/billing/billing.module';
import { AuditModule } from './modules/audit/audit.module';
import { RealtimeModule } from './modules/realtime/realtime.module';
import { AiModule } from './modules/ai/ai.module';
import { TenantMiddleware } from './common/middleware/tenant.middleware';

@Module({
  imports: [
    PrismaModule,
    AuthModule,
    WorkspaceModule,
    BoardModule,
    TaskModule,
    CommentModule,
    NotificationModule,
    BillingModule,
    AuditModule,
    RealtimeModule,
    AiModule,
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    // Apply tenant middleware to all workspace-scoped routes
    consumer
      .apply(TenantMiddleware)
      .exclude(
        { path: 'auth/(.*)', method: RequestMethod.ALL },
        { path: 'billing/webhook', method: RequestMethod.POST },
        { path: 'api/docs(.*)', method: RequestMethod.ALL },
      )
      .forRoutes(
        { path: 'workspaces/:workspaceId/*path', method: RequestMethod.ALL },
        { path: 'workspaces/:workspaceId', method: RequestMethod.ALL },
      );
  }
}
