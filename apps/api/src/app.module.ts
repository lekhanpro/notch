import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { AccessGuard } from './common/access/access.guard';
import { AccessModule } from './common/access/access.module';
import { EnvelopeInterceptor } from './common/envelope.interceptor';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { PrismaModule } from './common/prisma/prisma.module';
import { HealthController } from './health.controller';
import { AiModule } from './modules/ai/ai.module';
import { AuditController } from './modules/audit/audit.controller';
import { AuthController } from './modules/auth/auth.controller';
import { AuthService } from './modules/auth/auth.service';
import { BillingController } from './modules/billing/billing.controller';
import { BillingService } from './modules/billing/billing.service';
import { BoardController } from './modules/board/board.controller';
import { BoardService } from './modules/board/board.service';
import { CommentController } from './modules/comment/comment.controller';
import { CommentService } from './modules/comment/comment.service';
import { LabelController } from './modules/label/label.controller';
import { MailModule } from './modules/mail/mail.module';
import { NotificationController } from './modules/notification/notification.controller';
import { NotificationService } from './modules/notification/notification.service';
import { ProjectController } from './modules/project/project.controller';
import { ProjectService } from './modules/project/project.service';
import { RealtimeModule } from './modules/realtime/realtime.module';
import { TaskController } from './modules/task/task.controller';
import { TaskService } from './modules/task/task.service';
import { WorkspaceController } from './modules/workspace/workspace.controller';
import { WorkspaceService } from './modules/workspace/workspace.service';

@Module({
  imports: [
    ThrottlerModule.forRoot([{ limit: 300, ttl: 60_000 }]),
    PrismaModule,
    AccessModule,
    MailModule,
    RealtimeModule,
    AiModule,
  ],
  controllers: [
    HealthController,
    AuthController,
    WorkspaceController,
    ProjectController,
    BoardController,
    TaskController,
    LabelController,
    CommentController,
    NotificationController,
    BillingController,
    AuditController,
  ],
  providers: [
    AuthService,
    WorkspaceService,
    ProjectService,
    BoardService,
    TaskService,
    CommentService,
    NotificationService,
    BillingService,
    { provide: APP_GUARD, useClass: AccessGuard },
    { provide: APP_INTERCEPTOR, useClass: EnvelopeInterceptor },
    { provide: APP_FILTER, useClass: HttpExceptionFilter },
  ],
})
export class AppModule {}
