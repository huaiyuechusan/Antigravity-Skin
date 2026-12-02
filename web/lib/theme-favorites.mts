import { and, eq } from 'drizzle-orm';
import { communityIdPattern } from '../../desktop/src/theme-package.mts';
import { getLegacyThemes } from './catalog.mts';
import { getDb } from './db.mts';
import { HttpError } from './http.mts';
import { lockActiveLibraryTheme } from './library-deletions.mts';
import { isPublishedVersion } from './publication.mts';
import { themeFavorites, themes, versions } from './schema.mts';

function favoriteFilter(themeId: string, userId: string) {
  return and(eq(themeFavorites.themeId, themeId), eq(themeFavorites.userId, userId));
}

export async function hasThemeFavorite(themeId: string, userId: string) {
  const [favorite] = await getDb().select({ themeId: themeFavorites.themeId }).from(themeFavorites)
    .where(favoriteFilter(themeId, userId));
  return Boolean(favorite);
}

export async function setThemeFavorite(themeId: string, userId: string, favorite: boolean) {
  const legacy = getLegacyThemes().find(({ id }) => id === themeId);
  const unavailable = '此主题尚未发布或已下架。';
  if (!legacy && !communityIdPattern.test(themeId)) throw new HttpError(404, unavailable);

  await getDb().transaction(async (tx) => {
    if (legacy) {
      if (!legacy.builtIn && !await lockActiveLibraryTheme(tx, themeId)) throw new HttpError(404, unavailable);
    } else {
      const [active] = await tx.select({ id: themes.id }).from(themes)
        .where(and(eq(themes.id, themeId), eq(themes.deleting, false))).for('share');
      if (!active) throw new HttpError(404, unavailable);
      const published = await tx.select().from(versions)
        .where(and(eq(versions.themeId, themeId), eq(versions.status, 'approved')));
      if (!published.some(isPublishedVersion)) throw new HttpError(404, unavailable);
    }
    if (favorite) await tx.insert(themeFavorites).values({ themeId, userId }).onConflictDoNothing();
    else await tx.delete(themeFavorites).where(favoriteFilter(themeId, userId));
  });
}
