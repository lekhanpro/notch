import { Injectable, Logger } from '@nestjs/common';

interface GoogleTokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  id_token: string;
}

interface GoogleUserInfo {
  sub: string;
  email: string;
  name: string;
  picture: string;
  email_verified: boolean;
}

interface OAuthProfile {
  provider: 'google';
  providerAccountId: string;
  email: string;
  name: string;
  avatarUrl: string | null;
}

/**
 * Google OAuth2 strategy for handling Google login.
 * Constructs authorization URLs and validates callbacks manually
 * (no passport dependency needed for a simple OAuth2 flow).
 */
@Injectable()
export class GoogleStrategy {
  private readonly logger = new Logger(GoogleStrategy.name);

  private readonly clientId = process.env['GOOGLE_CLIENT_ID'] || '';
  private readonly clientSecret = process.env['GOOGLE_CLIENT_SECRET'] || '';
  private readonly callbackUrl =
    process.env['GOOGLE_CALLBACK_URL'] ||
    'http://localhost:4000/auth/google/callback';

  getAuthorizationUrl(): string {
    const params = new URLSearchParams({
      client_id: this.clientId,
      redirect_uri: this.callbackUrl,
      response_type: 'code',
      scope: 'openid email profile',
      access_type: 'offline',
      prompt: 'consent',
    });

    return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  }

  async validateCallback(code: string): Promise<OAuthProfile> {
    // Exchange code for tokens
    const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: this.clientId,
        client_secret: this.clientSecret,
        redirect_uri: this.callbackUrl,
        grant_type: 'authorization_code',
      }),
    });

    if (!tokenResponse.ok) {
      const errorText = await tokenResponse.text();
      this.logger.error(`Google token exchange failed: ${errorText}`);
      throw new Error('Failed to exchange Google authorization code');
    }

    const tokens = (await tokenResponse.json()) as GoogleTokenResponse;

    // Fetch user info
    const userInfoResponse = await fetch(
      'https://www.googleapis.com/oauth2/v3/userinfo',
      {
        headers: { Authorization: `Bearer ${tokens.access_token}` },
      },
    );

    if (!userInfoResponse.ok) {
      throw new Error('Failed to fetch Google user info');
    }

    const userInfo = (await userInfoResponse.json()) as GoogleUserInfo;

    return {
      provider: 'google',
      providerAccountId: userInfo.sub,
      email: userInfo.email,
      name: userInfo.name,
      avatarUrl: userInfo.picture || null,
    };
  }
}
