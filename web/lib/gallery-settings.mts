import { eq, sql } from 'drizzle-orm';
import type { getDb } from './db.mts';
import { gallerySettings, galleryThemeEdits } from './schema.mts';

export const gallerySettingsRow = eq(gallerySettings.singleton, true);

export async function galleryThemeArtworkId(db: Pick<ReturnType<typeof getDb>, 'select'>, id: string): Promise<string | null> {
  const [edit] = await db.select({ artworkId: galleryThemeEdits.artworkId }).from(galleryThemeEdits)
    .where(eq(galleryThemeEdits.themeId, id));
  return edit?.artworkId ?? null;
}

export async function clearGalleryThemeRecords(db: Pick<ReturnType<typeof getDb>, 'delete' | 'update'>, id: string) {
  await db.delete(galleryThemeEdits).where(eq(galleryThemeEdits.themeId, id));
  await db.update(gallerySettings).set({
    hiddenThemeIds: sql`array_remove(${gallerySettings.hiddenThemeIds}, ${id})`,
    featuredThemeId: sql`case when ${gallerySettings.featuredThemeId} = ${id} then null else ${gallerySettings.featuredThemeId} end`,
  }).where(gallerySettingsRow);
}
