import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { env } from '../env';

const CODES: Record<number, string> = {
  400: 'BAD_REQUEST',
  401: 'UNAUTHENTICATED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  413: 'PAYLOAD_TOO_LARGE',
  429: 'RATE_LIMIT_EXCEEDED',
  503: 'SERVICE_UNAVAILABLE',
};

/** Turns every error into { success: false, error: { code, message }, requestId }. */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    if (host.getType() !== 'http') {
      this.logger.error(exception);
      return;
    }
    const response = host.switchToHttp().getResponse<Response>();
    const request = host.switchToHttp().getRequest<Request>();

    let status: number = HttpStatus.INTERNAL_SERVER_ERROR;
    let error = { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred' };

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      const detail = typeof body === 'object' ? (body as Record<string, unknown>) : {};
      error = {
        code: typeof detail['code'] === 'string' ? detail['code'] : (CODES[status] ?? 'ERROR'),
        message: exception.message,
      };
    } else if (isClientError(exception)) {
      // Raised by Express itself, e.g. for malformed or oversized JSON.
      status = exception.status;
      error = { code: CODES[status] ?? 'BAD_REQUEST', message: exception.message };
    } else {
      this.logger.error(exception instanceof Error ? exception.stack : exception);
      if (!env.isProduction && exception instanceof Error) error.message = exception.message;
    }

    if (response.headersSent) return;
    response
      .status(status)
      .json({ success: false, error, statusCode: status, requestId: request.id });
  }
}

function isClientError(error: unknown): error is Error & { status: number } {
  if (!(error instanceof Error) || !('status' in error)) return false;
  return typeof error.status === 'number' && error.status >= 400 && error.status < 500;
}
