import { z } from 'zod';
import { env } from '../../common/env';

export type Provider = 'google' | 'github';

export interface OAuthProfile {
  provider: Provider;
  providerAccountId: string;
  /** An address the provider has verified. */
  email: string;
  name: string;
  avatarUrl: string | null;
}

const tokenResponse = z.object({ access_token: z.string().min(1) });
const googleUser = z.object({
  sub: z.string(),
  email: z.email(),
  email_verified: z.literal(true),
  name: z.string().optional(),
  picture: z.string().optional(),
});
const githubUser = z.object({
  id: z.number(),
  login: z.string(),
  name: z.string().nullish(),
  avatar_url: z.string().nullish(),
});
const githubEmails = z.array(
  z.object({ email: z.email(), primary: z.boolean(), verified: z.boolean() }),
);

const PROVIDERS = {
  google: {
    clientId: env.googleClientId,
    clientSecret: env.googleClientSecret,
    authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenUrl: 'https://oauth2.googleapis.com/token',
    scope: 'openid email profile',
  },
  github: {
    clientId: env.githubClientId,
    clientSecret: env.githubClientSecret,
    authorizeUrl: 'https://github.com/login/oauth/authorize',
    tokenUrl: 'https://github.com/login/oauth/access_token',
    scope: 'read:user user:email',
  },
} as const;

/** The callback goes through the web app, which proxies /api to this server. */
const callbackUrl = (provider: Provider) => `${env.appUrl}/api/auth/${provider}/callback`;

export function isConfigured(provider: Provider): boolean {
  const { clientId, clientSecret } = PROVIDERS[provider];
  return !!clientId && !!clientSecret;
}

export function authorizationUrl(provider: Provider, state: string): string {
  const { clientId, authorizeUrl, scope } = PROVIDERS[provider];
  const params = new URLSearchParams({
    client_id: clientId ?? '',
    redirect_uri: callbackUrl(provider),
    response_type: 'code',
    scope,
    state,
  });
  return `${authorizeUrl}?${params.toString()}`;
}

/** Exchanges the code and returns the profile, or throws if there is no verified address. */
export async function fetchProfile(provider: Provider, code: string): Promise<OAuthProfile> {
  const { clientId, clientSecret, tokenUrl } = PROVIDERS[provider];
  const { access_token } = await request(tokenUrl, tokenResponse, {
    method: 'POST',
    headers: { Accept: 'application/json' },
    body: new URLSearchParams({
      code,
      client_id: clientId ?? '',
      client_secret: clientSecret ?? '',
      redirect_uri: callbackUrl(provider),
      grant_type: 'authorization_code',
    }),
  });
  const auth = { headers: { Authorization: `Bearer ${access_token}` } };

  if (provider === 'google') {
    const user = await request('https://www.googleapis.com/oauth2/v3/userinfo', googleUser, auth);
    return {
      provider,
      providerAccountId: user.sub,
      email: user.email,
      name: user.name ?? user.email,
      avatarUrl: user.picture ?? null,
    };
  }
  const user = await request('https://api.github.com/user', githubUser, auth);
  const emails = await request('https://api.github.com/user/emails', githubEmails, auth);
  const primary = emails.find((e) => e.primary && e.verified);
  if (!primary) throw new Error('The GitHub account has no verified primary email address');
  return {
    provider,
    providerAccountId: String(user.id),
    email: primary.email,
    name: user.name || user.login,
    avatarUrl: user.avatar_url ?? null,
  };
}

async function request<T extends z.ZodType>(
  url: string,
  schema: T,
  init: RequestInit,
): Promise<z.output<T>> {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`${new URL(url).host} answered ${response.status}`);
  return schema.parse(await response.json());
}
