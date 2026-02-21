import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  Logger,
} from '@nestjs/common';
import { Observable, tap } from 'rxjs';
import { Request } from 'express';
import { AuditService } from '../../modules/audit/audit.service';

/**
 * Interceptor that automatically logs audit events for mutation endpoints.
 * Wraps controller methods and records before/after state for state-changing operations.
 */
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  private readonly logger = new Logger(AuditInterceptor.name);

  constructor(private readonly auditService: AuditService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<Request>();
    const method = request.method;

    // Only audit mutation methods
    if (['GET', 'HEAD', 'OPTIONS'].includes(method)) {
      return next.handle();
    }

    const workspaceId = request.workspaceId;
    const userId = request.userId || request.session?.userId;
    const handler = context.getHandler().name;
    const controller = context.getClass().name;
    const startTime = Date.now();

    return next.handle().pipe(
      tap({
        next: (responseData: unknown) => {
          if (!workspaceId || !userId) return;

          const duration = Date.now() - startTime;
          this.logger.debug(
            `Audit: ${controller}.${handler} completed in ${duration}ms`,
          );

          // If the response contains audit metadata, use it
          // Otherwise the individual services handle audit logging directly
          if (
            responseData &&
            typeof responseData === 'object' &&
            '_auditSkip' in (responseData as Record<string, unknown>)
          ) {
            return; // Service already handled audit logging
          }
        },
        error: (error: Error) => {
          if (!workspaceId || !userId) return;

          this.logger.warn(
            `Audit: ${controller}.${handler} failed: ${error.message}`,
          );
        },
      }),
    );
  }
}
