import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import type { PageMeta } from '@notch/shared/types';
import { map, type Observable } from 'rxjs';

export interface Page<T> {
  data: T[];
  meta: PageMeta;
}

export function page<T>(data: T[], total: number, at: { page: number; limit: number }): Page<T> {
  const { page, limit } = at;
  return { data, meta: { total, page, limit, totalPages: Math.ceil(total / limit) } };
}

/** Wraps every result as { success, data, meta? }, the shape the web client expects. */
@Injectable()
export class EnvelopeInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();
    return next.handle().pipe(
      map((result: unknown) => {
        if (result === undefined) return undefined;
        const isPage =
          typeof result === 'object' && result !== null && 'data' in result && 'meta' in result;
        return isPage ? { success: true, ...result } : { success: true, data: result };
      }),
    );
  }
}
