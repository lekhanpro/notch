import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { compare, hash } from 'bcryptjs';
import { createHash, randomBytes } from 'node:crypto';
import type { LoginInput, RegisterInput } from '@notch/shared/validation';
import { env } from '../../common/env';
import { isUniqueViolation, PrismaService, type Tx } from '../../common/prisma/prisma.service';
import { MailService } from '../mail/mail.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import type { OAuthProfile } from './oauth';

const BCRYPT_ROUNDS = 12;
const MAGIC_LINK_MINUTES = 15;

export interface SessionUser {
  id: string;
  sessionVersion: number;
}

@Injectable()
export class AuthService {
  // Compared against when the account does not exist, so both cases take as long.
  private readonly dummyHash = hash(randomBytes(16).toString('hex'), BCRYPT_ROUNDS);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly realtime: RealtimeGateway,
  ) {}

  async register({ name, email, password }: RegisterInput): Promise<SessionUser> {
    const passwordHash = await hash(password, BCRYPT_ROUNDS);
    try {
      return await this.prisma.user.create({ data: { name, email, passwordHash } });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      throw new ConflictException({
        code: 'EMAIL_ALREADY_EXISTS',
        message: 'An account with this email already exists',
      });
    }
  }

  async login({ email, password }: LoginInput): Promise<SessionUser> {
    const user = await this.prisma.user.findUnique({ where: { email } });
    const valid = await compare(password, user?.passwordHash ?? (await this.dummyHash));
    if (!user?.passwordHash || !valid) {
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid email or password',
      });
    }
    return this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  }

  /** Signs in with a provider profile, whose address the provider has verified. */
  async loginWithOAuth(profile: OAuthProfile): Promise<SessionUser> {
    const { provider, providerAccountId } = profile;
    const linked = await this.prisma.oAuthAccount.findUnique({
      where: { provider_providerAccountId: { provider, providerAccountId } },
    });
    if (linked) {
      return this.prisma.user.update({
        where: { id: linked.userId },
        data: { lastLoginAt: new Date() },
      });
    }
    return this.loginWithVerifiedEmail(profile.email, profile, (tx, userId) =>
      tx.oAuthAccount.create({ data: { userId, provider, providerAccountId } }),
    );
  }

  /** Mails a sign-in link. Says nothing about whether the account exists. */
  async sendMagicLink(email: string): Promise<void> {
    const token = randomBytes(32).toString('base64url');
    await this.prisma.magicLinkToken.create({
      data: {
        email,
        tokenHash: sha256(token),
        expiresAt: new Date(Date.now() + MAGIC_LINK_MINUTES * 60_000),
      },
    });
    // The token sits in the fragment, which browsers never send to a server or as referrer.
    void this.mail.send(
      email,
      'Your Notch sign-in link',
      `Sign in to Notch:\n\n${env.appUrl}/magic-link#${token}\n\n` +
        `The link works once and expires in ${MAGIC_LINK_MINUTES} minutes. ` +
        'If you did not ask for it, ignore this message.',
    );
  }

  async loginWithMagicLink(token: string): Promise<SessionUser> {
    const now = new Date();
    const tokenHash = sha256(token);
    // One statement, so a token cannot be used twice in parallel.
    const { count } = await this.prisma.magicLinkToken.updateMany({
      where: { tokenHash, usedAt: null, expiresAt: { gt: now } },
      data: { usedAt: now },
    });
    if (count === 0) {
      throw new BadRequestException({
        code: 'INVALID_MAGIC_LINK',
        message: 'This link is invalid or has expired',
      });
    }
    const { email } = await this.prisma.magicLinkToken.findUniqueOrThrow({ where: { tokenHash } });
    return this.loginWithVerifiedEmail(email, { name: email.split('@')[0]!, avatarUrl: null });
  }

  profile(userId: string) {
    return this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { id: true, name: true, email: true, avatarUrl: true, emailVerified: true },
    });
  }

  /**
   * Signs in someone who has proved that the address is theirs, creating the
   * account if needed. An unverified account may have been registered by somebody
   * else, so its password and its sessions stop working at this point.
   */
  private async loginWithVerifiedEmail(
    address: string,
    profile: { name: string; avatarUrl: string | null },
    link?: (tx: Tx, userId: string) => Promise<unknown>,
  ): Promise<SessionUser> {
    const email = address.toLowerCase();
    const lastLoginAt = new Date();
    const { user, takenOver } = await this.prisma.$transaction(async (tx) => {
      await tx.user.createMany({
        data: [{ email, name: profile.name, avatarUrl: profile.avatarUrl, emailVerified: true }],
        skipDuplicates: true,
      });
      const { count } = await tx.user.updateMany({
        where: { email, emailVerified: false },
        data: { emailVerified: true, passwordHash: null, sessionVersion: { increment: 1 } },
      });
      const user = await tx.user.update({ where: { email }, data: { lastLoginAt } });
      await link?.(tx, user.id);
      return { user, takenOver: count > 0 };
    });
    if (takenOver) this.realtime.endAllSessions(user.id);
    return user;
  }
}

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}
