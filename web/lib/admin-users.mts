import { and, count, desc, eq, exists, gt, or, sql } from 'drizzle-orm';
import { getDb } from './db.mts';
import { account, session, user } from './schema.mts';

const pageSize = 20;

export async function listAdminUsers(search: string, requestedPage: number) {
  return getDb().transaction(async (tx) => {
    const activeSessions = tx.select({ id: session.id }).from(session).where(and(
      eq(session.userId, user.id), gt(session.expiresAt, sql`now()`),
    ));
    const signedIn = sql<boolean>`exists (${activeSessions})`;
    const linkedGitHubAccount = and(eq(account.userId, user.id), eq(account.providerId, 'github'));
    const matches = search ? or(
      sql`strpos(lower(${user.name}), lower(${search})) > 0`,
      exists(tx.select({ id: account.id }).from(account).where(and(linkedGitHubAccount, eq(account.accountId, search)))),
    ) : undefined;

    const [totals = { registered: 0, signedIn: 0, matching: 0 }] = await tx.select({
      registered: count(),
      signedIn: sql<number>`count(*) filter (where ${signedIn})`.mapWith(Number),
      matching: matches ? sql<number>`count(*) filter (where ${matches})`.mapWith(Number) : count(),
    }).from(user);

    const pageCount = Math.max(1, Math.ceil(totals.matching / pageSize));
    const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? Math.min(requestedPage, pageCount) : 1;
    const githubIds = tx.select({ ids: sql<string | null>`string_agg(${account.accountId}, ', ' order by ${account.accountId})` })
      .from(account).where(linkedGitHubAccount);
    const users = await tx.select({
      id: user.id,
      name: user.name,
      githubIds: sql<string | null>`(${githubIds})`,
      createdAt: user.createdAt,
      signedIn,
    }).from(user).where(matches)
      .orderBy(desc(user.createdAt), desc(user.id))
      .limit(pageSize).offset((page - 1) * pageSize);

    return { totals, users, page, pageCount };
  }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
}
