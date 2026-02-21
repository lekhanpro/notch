import {
  Injectable,
  ConflictException,
  UnauthorizedException,
  NotFoundException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import * as bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';

interface RegisterInput {
  name: string;
  email: string;
  password: string;
}

interface LoginInput {
  email: string;
  password: string;
}

interface OAuthProfile {
  provider: 'google' | 'github';
  providerAccountId: string;
  email: string;
  name: string;
  avatarUrl: string | null;
}

interface UserSession {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
}

const BCRYPT_ROUNDS = 12;

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Register a new user with email and password.
   * Throws ConflictException if email already exists.
   */
  async register(input: RegisterInput): Promise<UserSession> {
    const existing = await this.prisma.user.findUnique({
      where: { email: input.email.toLowerCase() },
    });

    if (existing) {
      throw new ConflictException({
        code: 'EMAIL_ALREADY_EXISTS',
        message: 'An account with this email already exists',
      });
    }

    const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);

    const user = await this.prisma.user.create({
      data: {
        id: uuidv4(),
        email: input.email.toLowerCase(),
        name: input.name,
        passwordHash,
        emailVerified: false,
      },
      select: {
        id: true,
        email: true,
        name: true,
        avatarUrl: true,
      },
    });

    this.logger.log(`User registered: ${user.email}`);
    return user;
  }

  /**
   * Authenticate a user with email and password.
   * Returns user session data on success.
   */
  async login(input: LoginInput): Promise<UserSession> {
    const user = await this.prisma.user.findUnique({
      where: { email: input.email.toLowerCase() },
      select: {
        id: true,
        email: true,
        name: true,
        avatarUrl: true,
        passwordHash: true,
      },
    });

    if (!user || !user.passwordHash) {
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid email or password',
      });
    }

    const passwordValid = await bcrypt.compare(input.password, user.passwordHash);
    if (!passwordValid) {
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid email or password',
      });
    }

    // Update last login timestamp
    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    this.logger.log(`User logged in: ${user.email}`);
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      avatarUrl: user.avatarUrl,
    };
  }

  /**
   * Handle OAuth login/registration.
   * Creates user if not exists, links OAuth account, returns session data.
   */
  async handleOAuthLogin(profile: OAuthProfile): Promise<UserSession> {
    // Check if OAuth account already linked
    const existingOAuth = await this.prisma.oAuthAccount.findUnique({
      where: {
        provider_providerAccountId: {
          provider: profile.provider,
          providerAccountId: profile.providerAccountId,
        },
      },
      include: { user: true },
    });

    if (existingOAuth) {
      await this.prisma.user.update({
        where: { id: existingOAuth.userId },
        data: { lastLoginAt: new Date() },
      });

      return {
        id: existingOAuth.user.id,
        email: existingOAuth.user.email,
        name: existingOAuth.user.name,
        avatarUrl: existingOAuth.user.avatarUrl,
      };
    }

    // Check if user with this email exists
    let user = await this.prisma.user.findUnique({
      where: { email: profile.email.toLowerCase() },
    });

    if (user) {
      // Link OAuth account to existing user
      await this.prisma.oAuthAccount.create({
        data: {
          id: uuidv4(),
          userId: user.id,
          provider: profile.provider,
          providerAccountId: profile.providerAccountId,
        },
      });

      await this.prisma.user.update({
        where: { id: user.id },
        data: {
          lastLoginAt: new Date(),
          emailVerified: true,
          avatarUrl: user.avatarUrl || profile.avatarUrl,
        },
      });
    } else {
      // Create new user with linked OAuth
      user = await this.prisma.user.create({
        data: {
          id: uuidv4(),
          email: profile.email.toLowerCase(),
          name: profile.name,
          avatarUrl: profile.avatarUrl,
          emailVerified: true,
          lastLoginAt: new Date(),
          oauthAccounts: {
            create: {
              id: uuidv4(),
              provider: profile.provider,
              providerAccountId: profile.providerAccountId,
            },
          },
        },
      });

      this.logger.log(`New user created via ${profile.provider}: ${user.email}`);
    }

    return {
      id: user.id,
      email: user.email,
      name: user.name,
      avatarUrl: user.avatarUrl,
    };
  }

  /**
   * Generate a magic link token for passwordless login.
   */
  async createMagicLink(email: string): Promise<{ token: string; expiresAt: Date }> {
    const user = await this.prisma.user.findUnique({
      where: { email: email.toLowerCase() },
    });

    if (!user) {
      // Don't reveal whether email exists - return success silently
      this.logger.debug(`Magic link requested for non-existent email: ${email}`);
      // Return a dummy token that will never validate
      return {
        token: uuidv4(),
        expiresAt: new Date(Date.now() + 15 * 60 * 1000),
      };
    }

    const token = uuidv4();
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000); // 15 minutes

    await this.prisma.magicLinkToken.create({
      data: {
        id: uuidv4(),
        email: email.toLowerCase(),
        token,
        expiresAt,
      },
    });

    this.logger.log(`Magic link created for: ${email}`);

    // In production, send email here via an email service
    return { token, expiresAt };
  }

  /**
   * Verify a magic link token and return the user session.
   */
  async verifyMagicLink(token: string): Promise<UserSession> {
    const magicLink = await this.prisma.magicLinkToken.findUnique({
      where: { token },
    });

    if (!magicLink || magicLink.usedAt || magicLink.expiresAt < new Date()) {
      throw new BadRequestException({
        code: 'INVALID_MAGIC_LINK',
        message: 'This magic link is invalid or has expired',
      });
    }

    // Mark as used
    await this.prisma.magicLinkToken.update({
      where: { id: magicLink.id },
      data: { usedAt: new Date() },
    });

    // Get or create user
    let user = await this.prisma.user.findUnique({
      where: { email: magicLink.email },
    });

    if (!user) {
      user = await this.prisma.user.create({
        data: {
          id: uuidv4(),
          email: magicLink.email,
          name: magicLink.email.split('@')[0] || 'User',
          emailVerified: true,
          lastLoginAt: new Date(),
        },
      });
    } else {
      await this.prisma.user.update({
        where: { id: user.id },
        data: { lastLoginAt: new Date(), emailVerified: true },
      });
    }

    return {
      id: user.id,
      email: user.email,
      name: user.name,
      avatarUrl: user.avatarUrl,
    };
  }

  /**
   * Get user by ID for session restoration.
   */
  async getUserById(userId: string): Promise<UserSession | null> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        name: true,
        avatarUrl: true,
      },
    });

    return user;
  }

  /**
   * Get user with their workspace memberships.
   */
  async getUserWithWorkspaces(userId: string): Promise<UserSession & { workspaces: Array<{ id: string; name: string; slug: string; role: string }> }> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        name: true,
        avatarUrl: true,
        workspaceMembers: {
          select: {
            role: true,
            workspace: {
              select: {
                id: true,
                name: true,
                slug: true,
              },
            },
          },
          where: {
            workspace: {
              deletedAt: null,
            },
          },
        },
      },
    });

    if (!user) {
      throw new NotFoundException({
        code: 'USER_NOT_FOUND',
        message: 'User not found',
      });
    }

    return {
      id: user.id,
      email: user.email,
      name: user.name,
      avatarUrl: user.avatarUrl,
      workspaces: user.workspaceMembers.map((m) => ({
        id: m.workspace.id,
        name: m.workspace.name,
        slug: m.workspace.slug,
        role: m.role,
      })),
    };
  }
}
