import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { and, eq, inArray } from 'drizzle-orm';
import { getDb } from './db.mts';
import { account, session, user, verification } from './schema.mts';

export function loginEnabled() {
  return Boolean(process.env.DATABASE_URL && process.env.SITE_URL && process.env.BETTER_AUTH_SECRET
    && process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET);
}

function createAuth() {
  return betterAuth({
    appName: 'Antigravity Skin',
    secret: process.env.BETTER_AUTH_SECRET,
    baseURL: process.env.SITE_URL,
    database: drizzleAdapter(getDb(), { provider: 'pg', schema: { user, session, account, verification } }),
    socialProviders: {
      github: { clientId: process.env.GITHUB_CLIENT_ID!, clientSecret: process.env.GITHUB_CLIENT_SECRET! },
    },
  });
}

let auth: ReturnType<typeof createAuth> | undefined;
export function getAuth() {
  return loginEnabled() ? auth ??= createAuth() : undefined;
}

export async function currentUser(headers: Headers) {
  return (await getAuth()?.api.getSession({ headers }))?.user;
}

export async function canReview(userId: string): Promise<boolean> {
  const ids = (process.env.REVIEWER_GITHUB_IDS ?? '').split(',').map((id) => id.trim()).filter((id) => /^\d+$/.test(id));
  if (!ids.length) return false;
  const match = await getDb().select({ id: account.id }).from(account).where(and(
    eq(account.userId, userId), eq(account.providerId, 'github'), inArray(account.accountId, ids),
  )).limit(1);
  return match.length > 0;
}
