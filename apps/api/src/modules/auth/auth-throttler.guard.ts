import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Request } from 'express';

/** Counts attempts per address and account, so one office behind a NAT is not one user. */
@Injectable()
export class AuthThrottlerGuard extends ThrottlerGuard {
  protected override getTracker(req: Record<string, unknown>): Promise<string> {
    const { ip } = req as unknown as Request;
    const email = (req['body'] as { email?: unknown } | undefined)?.email;
    return Promise.resolve(`${ip}|${typeof email === 'string' ? email.toLowerCase() : ''}`);
  }
}
