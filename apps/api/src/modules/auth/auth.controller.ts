import {
  Body,
  Controller,
  Get,
  HttpCode,
  Logger,
  NotFoundException,
  Param,
  ParseEnumPipe,
  Post,
  Query,
  Req,
  Res,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import {
  loginSchema,
  magicLinkSchema,
  registerSchema,
  verifyMagicLinkSchema,
  type LoginInput,
  type RegisterInput,
} from '@notch/shared/validation';
import type { Request, Response } from 'express';
import { randomBytes } from 'node:crypto';
import { CurrentUserId, Public } from '../../common/access/access.decorators';
import { env } from '../../common/env';
import { SESSION_COOKIE, sessionCookieScope } from '../../common/session';
import { ZodPipe } from '../../common/zod.pipe';
import { MailService } from '../mail/mail.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { WorkspaceService } from '../workspace/workspace.service';
import { AuthThrottlerGuard } from './auth-throttler.guard';
import { AuthService, type SessionUser } from './auth.service';
import { authorizationUrl, fetchProfile, isConfigured, type Provider } from './oauth';

const providerPipe = new ParseEnumPipe(
  { google: 'google', github: 'github' },
  { exceptionFactory: () => new NotFoundException() },
);
const AuthLimit = () => Throttle({ default: { limit: env.authRateLimit, ttl: 60_000 } });

@ApiTags('auth')
@Controller('auth')
@UseGuards(AuthThrottlerGuard)
export class AuthController {
  private readonly logger = new Logger(AuthController.name);

  constructor(
    private readonly auth: AuthService,
    private readonly workspaces: WorkspaceService,
    private readonly mail: MailService,
    private readonly realtime: RealtimeGateway,
  ) {}

  @Get('providers')
  @Public()
  @ApiOperation({ summary: 'Which sign-in methods this server offers besides a password' })
  providers() {
    return {
      google: isConfigured('google'),
      github: isConfigured('github'),
      magicLink: this.mail.configured,
    };
  }

  @Post('register')
  @Public()
  @AuthLimit()
  @ApiOperation({ summary: 'Create an account and sign in' })
  async register(@Req() req: Request, @Body(new ZodPipe(registerSchema)) body: RegisterInput) {
    return this.startSession(req, await this.auth.register(body));
  }

  @Post('login')
  @Public()
  @AuthLimit()
  @HttpCode(200)
  @ApiOperation({ summary: 'Sign in with email and password' })
  async login(@Req() req: Request, @Body(new ZodPipe(loginSchema)) body: LoginInput) {
    return this.startSession(req, await this.auth.login(body));
  }

  @Post('logout')
  @Public()
  @HttpCode(204)
  @ApiOperation({ summary: 'Sign out' })
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    const { sessionID } = req;
    await new Promise<void>((resolve, reject) =>
      req.session.destroy((error) => (error ? reject(error as Error) : resolve())),
    );
    this.realtime.endSession(sessionID);
    res.clearCookie(SESSION_COOKIE, sessionCookieScope);
  }

  @Get('session')
  @ApiOperation({ summary: 'The signed-in user with their workspaces and open invites' })
  session(@CurrentUserId() userId: string) {
    return this.describe(userId);
  }

  @Post('magic-link')
  @Public()
  @AuthLimit()
  @HttpCode(204)
  @ApiOperation({ summary: 'Send a sign-in link by email' })
  async magicLink(@Body(new ZodPipe(magicLinkSchema)) { email }: { email: string }): Promise<void> {
    if (!this.mail.configured) {
      throw new ServiceUnavailableException({
        code: 'MAIL_NOT_CONFIGURED',
        message: 'Email is not set up on this server',
      });
    }
    await this.auth.sendMagicLink(email);
  }

  @Post('magic-link/verify')
  @Public()
  @AuthLimit()
  @HttpCode(200)
  @ApiOperation({ summary: 'Sign in with the token of a sign-in link' })
  async verifyMagicLink(
    @Req() req: Request,
    @Body(new ZodPipe(verifyMagicLinkSchema)) { token }: { token: string },
  ) {
    return this.startSession(req, await this.auth.loginWithMagicLink(token));
  }

  @Get(':provider')
  @Public()
  @ApiOperation({ summary: 'Start signing in with Google or GitHub' })
  startOAuth(
    @Param('provider', providerPipe) provider: Provider,
    @Req() req: Request,
    @Res() res: Response,
  ): void {
    if (!isConfigured(provider)) {
      res.redirect(`${env.appUrl}/login?error=oauth_unavailable`);
      return;
    }
    // Ties the callback to this browser, against forged sign-ins.
    const state = randomBytes(32).toString('base64url');
    req.session.oauthState = state;
    res.redirect(authorizationUrl(provider, state));
  }

  @Get(':provider/callback')
  @Public()
  @ApiOperation({ summary: 'Where Google and GitHub return to' })
  async finishOAuth(
    @Param('provider', providerPipe) provider: Provider,
    @Query('code') code: unknown,
    @Query('state') state: unknown,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    const expected = req.session.oauthState;
    delete req.session.oauthState;
    try {
      if (!expected || state !== expected || typeof code !== 'string') {
        throw new Error('State or code missing or wrong');
      }
      const user = await this.auth.loginWithOAuth(await fetchProfile(provider, code));
      await this.startSession(req, user);
      res.redirect(env.appUrl);
    } catch (error) {
      this.logger.warn(`${provider} sign-in failed: ${String(error)}`);
      res.redirect(`${env.appUrl}/login?error=oauth_failed`);
    }
  }

  /** A new session id on every sign-in, so an id planted beforehand is worthless. */
  private async startSession(req: Request, user: SessionUser) {
    await new Promise<void>((resolve, reject) =>
      req.session.regenerate((error) => (error ? reject(error as Error) : resolve())),
    );
    req.session.userId = user.id;
    req.session.sessionVersion = user.sessionVersion;
    return this.describe(user.id);
  }

  private async describe(userId: string) {
    return {
      ...(await this.auth.profile(userId)),
      workspaces: await this.workspaces.listForUser(userId),
      invites: await this.workspaces.pendingInvites(userId),
    };
  }
}
