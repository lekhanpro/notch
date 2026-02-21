import {
  Controller,
  Post,
  Get,
  Body,
  Req,
  Res,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBody } from '@nestjs/swagger';
import { Request, Response } from 'express';
import { AuthService } from './auth.service';
import { AuthenticatedGuard } from '../../common/guards/authenticated.guard';
import { GoogleStrategy } from './strategies/google.strategy';
import { GithubStrategy } from './strategies/github.strategy';

class RegisterDto {
  name!: string;
  email!: string;
  password!: string;
}

class LoginDto {
  email!: string;
  password!: string;
}

class MagicLinkDto {
  email!: string;
}

class VerifyMagicLinkDto {
  token!: string;
}

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly googleStrategy: GoogleStrategy,
    private readonly githubStrategy: GithubStrategy,
  ) {}

  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Register a new user account' })
  @ApiBody({ type: RegisterDto })
  @ApiResponse({ status: 201, description: 'User registered successfully' })
  @ApiResponse({ status: 409, description: 'Email already exists' })
  async register(
    @Body() body: RegisterDto,
    @Req() req: Request,
  ): Promise<{ success: true; data: { id: string; email: string; name: string } }> {
    const user = await this.authService.register({
      name: body.name,
      email: body.email,
      password: body.password,
    });

    // Create session
    req.session.userId = user.id;
    req.session.email = user.email;

    return {
      success: true,
      data: { id: user.id, email: user.email, name: user.name },
    };
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Login with email and password' })
  @ApiBody({ type: LoginDto })
  @ApiResponse({ status: 200, description: 'Login successful' })
  @ApiResponse({ status: 401, description: 'Invalid credentials' })
  async login(
    @Body() body: LoginDto,
    @Req() req: Request,
  ): Promise<{ success: true; data: { id: string; email: string; name: string } }> {
    const user = await this.authService.login({
      email: body.email,
      password: body.password,
    });

    req.session.userId = user.id;
    req.session.email = user.email;

    return {
      success: true,
      data: { id: user.id, email: user.email, name: user.name },
    };
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Logout and destroy session' })
  @ApiResponse({ status: 200, description: 'Logged out successfully' })
  async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ success: true; message: string }> {
    return new Promise((resolve, reject) => {
      req.session.destroy((err) => {
        if (err) {
          reject(err);
          return;
        }
        res.clearCookie('notch.sid');
        resolve({ success: true, message: 'Logged out successfully' });
      });
    });
  }

  @Get('session')
  @UseGuards(AuthenticatedGuard)
  @ApiOperation({ summary: 'Get current user session data' })
  @ApiResponse({ status: 200, description: 'Session data' })
  @ApiResponse({ status: 401, description: 'Not authenticated' })
  async getSession(@Req() req: Request): Promise<{
    success: true;
    data: {
      id: string;
      email: string;
      name: string;
      avatarUrl: string | null;
      workspaces: Array<{ id: string; name: string; slug: string; role: string }>;
    };
  }> {
    const userId = req.session.userId!;
    const user = await this.authService.getUserWithWorkspaces(userId);

    return { success: true, data: user };
  }

  @Get('google')
  @ApiOperation({ summary: 'Initiate Google OAuth flow' })
  @ApiResponse({ status: 302, description: 'Redirects to Google' })
  async googleAuth(@Res() res: Response): Promise<void> {
    const authUrl = this.googleStrategy.getAuthorizationUrl();
    res.redirect(authUrl);
  }

  @Get('google/callback')
  @ApiOperation({ summary: 'Google OAuth callback' })
  async googleCallback(
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    const code = req.query['code'] as string;
    if (!code) {
      res.redirect(`${process.env['APP_URL'] || 'http://localhost:3000'}/auth/error?reason=no_code`);
      return;
    }

    try {
      const profile = await this.googleStrategy.validateCallback(code);
      const user = await this.authService.handleOAuthLogin(profile);

      req.session.userId = user.id;
      req.session.email = user.email;

      res.redirect(process.env['APP_URL'] || 'http://localhost:3000');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      res.redirect(
        `${process.env['APP_URL'] || 'http://localhost:3000'}/auth/error?reason=${encodeURIComponent(message)}`,
      );
    }
  }

  @Get('github')
  @ApiOperation({ summary: 'Initiate GitHub OAuth flow' })
  @ApiResponse({ status: 302, description: 'Redirects to GitHub' })
  async githubAuth(@Res() res: Response): Promise<void> {
    const authUrl = this.githubStrategy.getAuthorizationUrl();
    res.redirect(authUrl);
  }

  @Get('github/callback')
  @ApiOperation({ summary: 'GitHub OAuth callback' })
  async githubCallback(
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    const code = req.query['code'] as string;
    if (!code) {
      res.redirect(`${process.env['APP_URL'] || 'http://localhost:3000'}/auth/error?reason=no_code`);
      return;
    }

    try {
      const profile = await this.githubStrategy.validateCallback(code);
      const user = await this.authService.handleOAuthLogin(profile);

      req.session.userId = user.id;
      req.session.email = user.email;

      res.redirect(process.env['APP_URL'] || 'http://localhost:3000');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      res.redirect(
        `${process.env['APP_URL'] || 'http://localhost:3000'}/auth/error?reason=${encodeURIComponent(message)}`,
      );
    }
  }

  @Post('magic-link')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Request a magic link for passwordless login' })
  @ApiBody({ type: MagicLinkDto })
  @ApiResponse({ status: 200, description: 'Magic link sent (if email exists)' })
  async requestMagicLink(
    @Body() body: MagicLinkDto,
  ): Promise<{ success: true; message: string }> {
    await this.authService.createMagicLink(body.email);

    // Always return success to not reveal email existence
    return {
      success: true,
      message: 'If an account exists with this email, a magic link has been sent',
    };
  }

  @Post('magic-link/verify')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Verify a magic link token and create session' })
  @ApiBody({ type: VerifyMagicLinkDto })
  @ApiResponse({ status: 200, description: 'Login successful' })
  @ApiResponse({ status: 400, description: 'Invalid or expired token' })
  async verifyMagicLink(
    @Body() body: VerifyMagicLinkDto,
    @Req() req: Request,
  ): Promise<{ success: true; data: { id: string; email: string; name: string } }> {
    const user = await this.authService.verifyMagicLink(body.token);

    req.session.userId = user.id;
    req.session.email = user.email;

    return {
      success: true,
      data: { id: user.id, email: user.email, name: user.name },
    };
  }
}
