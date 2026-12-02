import { and, eq } from 'drizzle-orm';
import { catalogThemes } from './catalog.mts';
import { getDb } from './db.mts';
import { gallerySettingsRow } from './gallery-settings.mts';
import { HttpError } from './http.mts';
import { lockActiveLibraryTheme } from './library-deletions.mts';
import { gallerySettings, themes } from './schema.mts';

export type GalleryChange =
  | { action: 'hide' | 'show' | 'feature'; themeId: string }
  | { action: 'automatic' };

async function readGallerySettings() {
  if (!process.env.DATABASE_URL) return;
  const [settings] = await getDb().select().from(gallerySettings).where(gallerySettingsRow);
  return settings;
}

export async function galleryDisplay() {
  const [allThemes, settings] = await Promise.all([catalogThemes(), readGallerySettings()]);
  const hiddenThemeIds = settings?.hiddenThemeIds ?? [];
  const featuredThemeId = settings?.featuredThemeId ?? null;
  const hidden = new Set(hiddenThemeIds);
  const visibleThemes = allThemes.filter((theme) => !hidden.has(theme.id));
  const featured = visibleThemes.find((theme) => theme.id === featuredThemeId)
    ?? visibleThemes.find((theme) => theme.versionId && theme.cover)
    ?? visibleThemes.find((theme) => theme.id === 'milky-way')
    ?? visibleThemes.find((theme) => theme.cover)
    ?? visibleThemes[0];
  return { allThemes, hiddenThemeIds, featuredThemeId, visibleThemes, featured };
}

export async function updateGalleryDisplay(action: unknown, themeId: unknown) {
  if (action !== 'hide' && action !== 'show' && action !== 'feature' && action !== 'automatic') {
    throw new HttpError(400, '广场操作无效。');
  }
  const db = getDb();
  if (action === 'automatic') {
    await db.update(gallerySettings).set({ featuredThemeId: null }).where(gallerySettingsRow);
    return;
  }
  const unavailable = '该主题当前不可在广场管理。';
  if (typeof themeId !== 'string') throw new HttpError(404, unavailable);
  const theme = (await catalogThemes()).find((entry) => entry.id === themeId);
  if (!theme) throw new HttpError(404, unavailable);

  await db.transaction(async (tx) => {
    if (theme.versionId) {
      const [active] = await tx.select({ id: themes.id }).from(themes)
        .where(and(eq(themes.id, themeId), eq(themes.deleting, false))).for('share');
      if (!active) throw new HttpError(404, unavailable);
    } else if (!theme.builtIn && !await lockActiveLibraryTheme(tx, themeId)) {
      throw new HttpError(404, unavailable);
    }
    const [settings] = await tx.select().from(gallerySettings).where(gallerySettingsRow).for('update');
    if (!settings) throw new Error('Gallery settings are missing.');
    const hidden = new Set(settings.hiddenThemeIds);
    let { featuredThemeId } = settings;
    if (action === 'hide') {
      hidden.add(themeId);
      if (featuredThemeId === themeId) featuredThemeId = null;
    } else if (action === 'show') {
      hidden.delete(themeId);
    } else {
      if (hidden.has(themeId)) throw new HttpError(409, '请先恢复该主题的展示。');
      featuredThemeId = themeId;
    }
    await tx.update(gallerySettings).set({ hiddenThemeIds: [...hidden], featuredThemeId }).where(gallerySettingsRow);
  });
}
