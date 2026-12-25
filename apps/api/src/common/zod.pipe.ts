import { BadRequestException, Injectable, Param, PipeTransform } from '@nestjs/common';
import { uuidSchema } from '@notch/shared/validation';
import type { z } from 'zod';

/** Validates a body or query with a schema from @notch/shared. Unknown keys are dropped. */
@Injectable()
export class ZodPipe<T extends z.ZodType> implements PipeTransform<unknown, z.output<T>> {
  constructor(private readonly schema: T) {}

  transform(value: unknown): z.output<T> {
    const result = this.schema.safeParse(value ?? {});
    if (result.success) return result.data;
    throw new BadRequestException({
      code: 'VALIDATION_ERROR',
      message: result.error.issues
        .map((i) => [i.path.join('.'), i.message].filter(Boolean).join(': '))
        .join('; '),
    });
  }
}

const uuidPipe = new ZodPipe(uuidSchema);

/** A route parameter that must be a UUID. */
export const IdParam = (name: string) => Param(name, uuidPipe);
