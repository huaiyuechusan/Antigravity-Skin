import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { genericOAuth } from 'better-auth/plugins/generic-oauth';
import { and, eq, inArray } from 'drizzle-orm';
import { cache } from 'react';
import { getDb } from './db.mts';
import { account, session, user, verification } from './schema.mts';

export type LoginProvider = 'linuxdo' | 'github';

const linuxdoOrigin = 'https://connect.linux.do';

function credentials(clientId?: string, clientSecret?: string) {
  return clientId && clientSecret ? { clientId, clientSecret } : undefined;
}

function authSettings() {
  const {
    DATABASE_URL, SITE_URL, BETTER_AUTH_SECRET, GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET,
    LINUXDO_CLIENT_ID, LINUXDO_CLIENT_SECRET,
  } = process.env;
  if (!DATABASE_URL || !SITE_URL || !BETTER_AUTH_SECRET) return;
  return {
    baseURL: SITE_URL,
    secret: BETTER_AUTH_SECRET,
    github: credentials(GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET),
    linuxdo: credentials(LINUXDO_CLIENT_ID, LINUXDO_CLIENT_SECRET),
  };
}

export function loginProviders(): LoginProvider[] {
  const settings = authSettings();
  const providers: LoginProvider[] = [];
  if (settings?.linuxdo) providers.push('linuxdo');
  if (settings?.github) providers.push('github');
  return providers;
}

async function linuxdoUserInfo(accessToken?: string) {
  if (!accessToken) return null;
  const response = await fetch(`${linuxdoOrigin}/api/user`, {
    headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) {
    await response.body?.cancel();
    return null;
  }
  const profile = await response.json() as { id?: unknown; name?: unknown; username?: unknown } | null;
  if (!profile) return null;
  const id = Number.isSafeInteger(profile.id) ? String(profile.id) : profile.id;
  if (typeof id !== 'string' || !/^[1-9]\d*$/.test(id)) return null;

  const name = typeof profile.name === 'string' ? profile.name.trim() : '';
  const username = typeof profile.username === 'string' ? profile.username.trim() : '';
  // Connect may omit email. Give each provider account a stable, non-deliverable address.
  return { id, name: name || username || 'Linux DO', email: `${id}@linuxdo.invalid`, emailVerified: false };
}

function createAuth({ baseURL, secret, github, linuxdo }: NonNullable<ReturnType<typeof authSettings>>) {
  return betterAuth({
    appName: 'Antigravity Skin',
    secret,
    baseURL,
    database: drizzleAdapter(getDb(), { provider: 'pg', schema: { user, session, account, verification } }),
    socialProviders: github ? { github } : {},
    plugins: linuxdo ? [genericOAuth({
      config: [{
        ...linuxdo,
        providerId: 'linuxdo',
        name: 'Linux DO',
        authorizationUrl: `${linuxdoOrigin}/oauth2/authorize`,
        tokenUrl: `${linuxdoOrigin}/oauth2/token`,
        tokenEndpointAuth: { method: 'client_secret_basic' },
        getUserInfo: ({ accessToken }) => linuxdoUserInfo(accessToken),
      }],
    })] : [],
  });
}

let auth: ReturnType<typeof createAuth> | undefined;
export function getAuth() {
  const settings = authSettings();
  if (!settings?.github && !settings?.linuxdo) return;
  return auth ??= createAuth(settings);
}

export const currentUser = cache(async (headers: Headers) => {
  return (await getAuth()?.api.getSession({ headers }))?.user;
});

export async function canReview(userId: string): Promise<boolean> {
  const ids = (process.env.REVIEWER_GITHUB_IDS ?? '').split(',').map((id) => id.trim()).filter((id) => /^\d+$/.test(id));
  if (!ids.length) return false;
  const match = await getDb().select({ id: account.id }).from(account).where(and(
    eq(account.userId, userId), eq(account.providerId, 'github'), inArray(account.accountId, ids),
  )).limit(1);
  return match.length > 0;
}
