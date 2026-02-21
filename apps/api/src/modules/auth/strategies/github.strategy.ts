import { Injectable, Logger } from '@nestjs/common';

interface GithubTokenResponse {
  access_token: string;
  token_type: string;
  scope: string;
}

interface GithubUser {
  id: number;
  login: string;
  name: string | null;
  email: string | null;
  avatar_url: string;
}

interface GithubEmail {
  email: string;
  primary: boolean;
  verified: boolean;
}

interface OAuthProfile {
  provider: 'github';
  providerAccountId: string;
  email: string;
  name: string;
  avatarUrl: string | null;
}

/**
 * GitHub OAuth2 strategy for handling GitHub login.
 * Constructs authorization URLs and validates callbacks manually.
 */
@Injectable()
export class GithubStrategy {
  private readonly logger = new Logger(GithubStrategy.name);

  private readonly clientId = process.env['GITHUB_CLIENT_ID'] || '';
  private readonly clientSecret = process.env['GITHUB_CLIENT_SECRET'] || '';
  private readonly callbackUrl =
    process.env['GITHUB_CALLBACK_URL'] ||
    'http://localhost:4000/auth/github/callback';

  getAuthorizationUrl(): string {
    const params = new URLSearchParams({
      client_id: this.clientId,
      redirect_uri: this.callbackUrl,
      scope: 'user:email read:user',
    });

    return `https://github.com/login/oauth/authorize?${params.toString()}`;
  }

  async validateCallback(code: string): Promise<OAuthProfile> {
    // Exchange code for access token
    const tokenResponse = await fetch(
      'https://github.com/login/oauth/access_token',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          client_id: this.clientId,
          client_secret: this.clientSecret,
          code,
          redirect_uri: this.callbackUrl,
        }),
      },
    );

    if (!tokenResponse.ok) {
      const errorText = await tokenResponse.text();
      this.logger.error(`GitHub token exchange failed: ${errorText}`);
      throw new Error('Failed to exchange GitHub authorization code');
    }

    const tokens = (await tokenResponse.json()) as GithubTokenResponse;

    if (!tokens.access_token) {
      throw new Error('No access token received from GitHub');
    }

    // Fetch user profile
    const userResponse = await fetch('https://api.github.com/user', {
      headers: {
        Authorization: `Bearer ${tokens.access_token}`,
        Accept: 'application/vnd.github.v3+json',
      },
    });

    if (!userResponse.ok) {
      throw new Error('Failed to fetch GitHub user profile');
    }

    const githubUser = (await userResponse.json()) as GithubUser;

    // Fetch email if not included in profile
    let email = githubUser.email;
    if (!email) {
      const emailsResponse = await fetch('https://api.github.com/user/emails', {
        headers: {
          Authorization: `Bearer ${tokens.access_token}`,
          Accept: 'application/vnd.github.v3+json',
        },
      });

      if (emailsResponse.ok) {
        const emails = (await emailsResponse.json()) as GithubEmail[];
        const primaryEmail = emails.find((e) => e.primary && e.verified);
        email = primaryEmail?.email || emails[0]?.email || null;
      }
    }

    if (!email) {
      throw new Error(
        'Could not retrieve email from GitHub. Please ensure your GitHub email is public or grant the user:email scope.',
      );
    }

    return {
      provider: 'github',
      providerAccountId: String(githubUser.id),
      email,
      name: githubUser.name || githubUser.login,
      avatarUrl: githubUser.avatar_url || null,
    };
  }
}
