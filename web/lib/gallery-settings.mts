import { eq, sql } from 'drizzle-orm';
import { deleteGalleryArtwork } from './assets.mts';
import type { getDb } from './db.mts';
import { gallerySettings, galleryThemeEdits } from './schema.mts';

export const gallerySettingsRow = eq(gallerySettings.singleton, true);

export async function clearGalleryTheme(db: Pick<ReturnType<typeof getDb>, 'delete' | 'update'>, id: string) {
  const [edit] = await db.delete(galleryThemeEdits).where(eq(galleryThemeEdits.themeId, id))
    .returning({ artworkId: galleryThemeEdits.artworkId });
  if (edit?.artworkId) await deleteGalleryArtwork(edit.artworkId);
  await db.update(gallerySettings).set({
    hiddenThemeIds: sql`array_remove(${gallerySettings.hiddenThemeIds}, ${id})`,
    featuredThemeId: sql`case when ${gallerySettings.featuredThemeId} = ${id} then null else ${gallerySettings.featuredThemeId} end`,
  }).where(gallerySettingsRow);
}
