import { eq, sql } from 'drizzle-orm';
import type { getDb } from './db.mts';
import { gallerySettings } from './schema.mts';

export const gallerySettingsRow = eq(gallerySettings.singleton, true);

export async function clearGalleryTheme(db: Pick<ReturnType<typeof getDb>, 'update'>, id: string) {
  await db.update(gallerySettings).set({
    hiddenThemeIds: sql`array_remove(${gallerySettings.hiddenThemeIds}, ${id})`,
    featuredThemeId: sql`case when ${gallerySettings.featuredThemeId} = ${id} then null else ${gallerySettings.featuredThemeId} end`,
  }).where(gallerySettingsRow);
}
