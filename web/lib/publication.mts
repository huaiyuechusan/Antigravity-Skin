import { and, eq, exists, sql } from 'drizzle-orm';
import { versionIdPattern } from '../../desktop/src/theme-package.mts';
import { communityPreviewAssetPath, communityWallpaperAssetPath, publicThemeAssetUrl } from './assets.mts';
import { getDb } from './db.mts';
import { isReleaseAsset } from './releases.mts';
import { themes, versions } from './schema.mts';

type ThemeVersion = typeof versions.$inferSelect;

export function isPublishedVersion(version: ThemeVersion): version is ThemeVersion & { assetUrl: string } {
  return version.status === 'approved' && version.assetUrl !== null && isReleaseAsset(version.assetUrl, `${version.id}.zip`);
}

export function publishedPreviewUrl(id: string) {
  return publicThemeAssetUrl(communityPreviewAssetPath(id)) ?? `/api/themes/${id}/preview`;
}

export function publishedWallpaperUrl(id: string) {
  return publicThemeAssetUrl(communityWallpaperAssetPath(id)) ?? `/api/themes/${id}/wallpaper`;
}

function approvedVersionFilter(id: string) {
  const activeTheme = getDb().select({ id: themes.id }).from(themes)
    .where(and(eq(themes.id, versions.themeId), eq(themes.deleting, false)));
  return and(eq(versions.id, id), eq(versions.status, 'approved'), exists(activeTheme));
}

export async function findPublishedVersion(id: string) {
  if (!versionIdPattern.test(id) || !process.env.DATABASE_URL) return;
  const [version] = await getDb().select().from(versions).where(approvedVersionFilter(id));
  if (version && isPublishedVersion(version)) return version;
}

export async function communityDownloadDescriptor(id: string, recordDownload: boolean) {
  const version = await findPublishedVersion(id);
  if (!version) return;
  if (recordDownload) {
    const [download] = await getDb().update(versions).set({ downloads: sql`${versions.downloads} + 1` })
      .where(and(approvedVersionFilter(id), eq(versions.assetUrl, version.assetUrl))).returning({ id: versions.id });
    if (!download) return;
  }
  return { versionId: id, themeId: version.themeId, url: version.assetUrl, sha256: version.sha256, bytes: version.bytes };
}
