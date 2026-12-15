import { and, count, desc, eq, getTableColumns, inArray, sql } from 'drizzle-orm';
import sharp from 'sharp';
import {
  communityIdPattern, maxThemePackageBytes, readThemePackage, themeSha256, versionIdPattern,
} from '../../desktop/src/theme-package.mts';
import {
  communityPreviewAssetPath,
  communityWallpaperAssetPath,
  deleteGalleryArtwork,
  deletePublicThemeArtwork,
  deletePublicThemeAssets,
  galleryArtworkPaths,
  publicThemeAssetExists,
  publicThemeAssetUrl,
  supabaseOrigin,
  uploadPublicThemeAsset,
} from './assets.mts';
import { getDb } from './db.mts';
import { clearGalleryThemeRecords, galleryThemeArtworkId } from './gallery-settings.mts';
import { HttpError } from './http.mts';
import { findPublishedVersion } from './publication.mts';
import {
  deleteReleaseAssets, deleteReleaseAssetsOnWithdraw, publishZip, releasedPackage, releaseWriteLock, themeReleaseAssetUrls,
} from './releases.mts';
import { galleryThemeEdits, reviewLog, themeFavorites, themes, versions } from './schema.mts';
import { deleteSubmission, deleteSubmissions, readSubmission, saveSubmission } from './uploads.mts';

function text(data: FormData, field: string, limit: number, required = true): string {
  const value = data.get(field);
  if (typeof value !== 'string' || value.length > limit || (required && !value.trim())) {
    throw new HttpError(400, '请补全主题名称、作者、素材来源和许可信息。');
  }
  return value.trim();
}

async function clearPrivateCopy(id: string) {
  try {
    await deleteSubmission(id);
  } catch {
    console.warn(`Could not remove reviewed material ${id} from private storage.`);
  }
}

function deletePublishedArtwork(id: string) {
  return deletePublicThemeArtwork(communityPreviewAssetPath(id), communityWallpaperAssetPath(id));
}

async function clearPublishedAssets(versionIds: readonly string[]) {
  await Promise.all(versionIds.map((id) => deletePublishedArtwork(id).catch((error) => {
    console.warn(`Could not remove withdrawn artwork ${id} from Supabase.`, error);
  })));
}

export async function submitTheme(ownerId: string, data: FormData) {
  const author = text(data, 'author', 80);
  const description = text(data, 'description', 1600, false);
  const source = text(data, 'source', 500);
  const license = text(data, 'license', 100);
  if (data.get('permission') !== 'confirmed') throw new HttpError(400, '请确认你有权公开分享这套主题。');
  const file = data.get('theme');
  if (!(file instanceof File) || !file.size || file.size > maxThemePackageBytes) {
    throw new HttpError(400, '主题 ZIP 无效或超过 4 MiB。');
  }
  const bytes = Buffer.from(await file.arrayBuffer());
  let theme;
  try {
    const parsed = await readThemePackage(bytes);
    theme = parsed.theme;
    await Promise.all([parsed.wallpaper, parsed.preview].map((image) =>
      sharp(image, { limitInputPixels: 2560 ** 2, failOn: 'warning' }).resize(4, 4).toBuffer()));
  } catch {
    throw new HttpError(400, '主题 ZIP 或图片无法读取，请从工作室重新导出。');
  }
  const db = getDb();
  const id = crypto.randomUUID();
  const digest = await themeSha256(bytes);
  let stored = false;
  try {
    return await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${ownerId}, 853500))`);
      await tx.insert(themes).values({ id: theme.id, ownerId }).onConflictDoNothing();
      const [record] = await tx.select().from(themes).where(eq(themes.id, theme.id)).for('update');
      if (record?.ownerId !== ownerId) throw new HttpError(403, '只有主题作者可以提交新版本。');
      if (record.deleting) throw new HttpError(409, '此主题正在删除。');
      const [latest] = await tx.select({ number: versions.number, status: versions.status }).from(versions)
        .where(eq(versions.themeId, theme.id)).orderBy(desc(versions.number)).limit(1);
      if (latest?.status === 'pending') throw new HttpError(409, '该主题已有一个版本在等待审核。');
      const [awaiting] = await tx.select({ total: count() }).from(versions)
        .innerJoin(themes, eq(themes.id, versions.themeId))
        .where(and(eq(themes.ownerId, ownerId), eq(themes.deleting, false), eq(versions.status, 'pending')));
      if ((awaiting?.total ?? 0) >= 5) throw new HttpError(429, '你有 5 个待审主题，请等待审核。');
      const number = (latest?.number ?? 0) + 1;
      await tx.insert(versions).values({
        id, themeId: theme.id, number, name: theme.name, author, description, source, license,
        appearance: theme.appearance, accent: theme.colors.accent, sha256: digest, bytes: bytes.length,
      });
      stored = true;
      await saveSubmission(id, bytes);
      return { id, themeId: theme.id, number };
    });
  } catch (error) {
    if (stored) {
      const exists = await db.select({ id: versions.id }).from(versions).where(eq(versions.id, id)).limit(1).catch(() => undefined);
      if (exists?.length === 0) await clearPrivateCopy(id);
    }
    throw error;
  }
}

export async function authorVersions(ownerId: string, themeId?: string) {
  if (themeId && !communityIdPattern.test(themeId)) return [];
  return getDb().select({ version: versions }).from(versions).innerJoin(themes, eq(versions.themeId, themes.id))
    .where(and(eq(themes.ownerId, ownerId), eq(themes.deleting, false), themeId ? eq(themes.id, themeId) : undefined))
    .orderBy(desc(versions.createdAt)).limit(themeId ? 1 : 100).then((rows) => rows.map(({ version }) => version));
}

export async function moderationQueue(status: (typeof versions.$inferSelect)['status'], requestedPage: number) {
  const pageSize = 12;
  const matching = and(eq(themes.deleting, false), eq(versions.status, status));
  return getDb().transaction(async (tx) => {
    const [summary] = await tx.select({ total: count() }).from(versions)
      .innerJoin(themes, eq(themes.id, versions.themeId)).where(matching);
    const total = summary?.total ?? 0;
    const pageCount = Math.max(1, Math.ceil(total / pageSize));
    const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? Math.min(requestedPage, pageCount) : 1;
    const items = await tx.select(getTableColumns(versions)).from(versions)
      .innerJoin(themes, eq(themes.id, versions.themeId)).where(matching)
      .orderBy(desc(versions.createdAt), desc(versions.id)).limit(pageSize).offset((page - 1) * pageSize);
    return { items, total, page, pageCount };
  }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
}

export async function themesAwaitingDeletion() {
  return getDb().selectDistinctOn([themes.id], { id: themes.id, name: versions.name, author: versions.author })
    .from(themes).innerJoin(versions, eq(versions.themeId, themes.id))
    .where(eq(themes.deleting, true)).orderBy(themes.id, desc(versions.number));
}

export async function deleteCommunityTheme(id: unknown) {
  if (typeof id !== 'string' || !communityIdPattern.test(id)) throw new HttpError(404, '社区主题不存在。');
  if (!supabaseOrigin() || !process.env.SUPABASE_STORAGE_KEY?.trim()) throw new HttpError(503, '投稿存储尚未配置。');
  const db = getDb();
  const prepared = await db.transaction(async (tx) => {
    const [existing] = await tx.select({ createdAt: themes.createdAt, deleting: themes.deleting }).from(themes)
      .where(eq(themes.id, id)).for('update');
    if (!existing) throw new HttpError(404, '社区主题不存在。');
    const records = await tx.select({ id: versions.id, assetUrl: versions.assetUrl }).from(versions)
      .where(eq(versions.themeId, id));
    const assetUrls = themeReleaseAssetUrls(records);
    const galleryArtworkId = await galleryThemeArtworkId(tx, id);
    if (!existing.deleting) {
      await tx.update(themes).set({ deleting: true }).where(eq(themes.id, id));
    }
    return { createdAt: existing.createdAt, records, assetUrls, galleryArtworkId };
  });

  // External cleanup runs outside the theme row lock and keeps deleting=true on failure for safe retries.
  if (prepared.assetUrls.length) {
    await db.transaction((tx) => deleteReleaseAssets(prepared.assetUrls, tx));
  }
  const artworkPaths = prepared.records.flatMap(({ id: versionId }) => [
    communityPreviewAssetPath(versionId),
    communityWallpaperAssetPath(versionId),
  ]);
  if (prepared.galleryArtworkId) {
    const { preview, wallpaper } = galleryArtworkPaths(prepared.galleryArtworkId);
    artworkPaths.push(preview, wallpaper);
  }
  const cleanups = await Promise.allSettled([
    deletePublicThemeAssets(artworkPaths),
    deleteSubmissions(prepared.records.map(({ id: versionId }) => versionId)),
  ]);
  const failedCleanup = cleanups.find((result) => result.status === 'rejected');
  if (failedCleanup) throw failedCleanup.reason;

  await db.transaction(async (tx) => {
    const [theme] = await tx.select({ createdAt: themes.createdAt }).from(themes)
      .where(and(eq(themes.id, id), eq(themes.deleting, true))).for('update');
    if (theme?.createdAt.getTime() !== prepared.createdAt.getTime()) return;

    await clearGalleryThemeRecords(tx, id);
    const themeVersions = eq(versions.themeId, id);
    await tx.delete(reviewLog).where(inArray(reviewLog.versionId, tx.select({ id: versions.id }).from(versions).where(themeVersions)));
    await tx.delete(versions).where(themeVersions);
    await tx.delete(themeFavorites).where(eq(themeFavorites.themeId, id));
    await tx.delete(themes).where(eq(themes.id, id));
  });
}

async function renderPreviewFromWallpaper(wallpaper: Uint8Array): Promise<Buffer> {
  return sharp(wallpaper, { limitInputPixels: 2560 ** 2 }).rotate()
    .resize({ width: 960, height: 640, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 81 }).toBuffer();
}

async function publishCommunityArtwork(id: string, bytes: Uint8Array) {
  const { wallpaper } = await readThemePackage(bytes);
  const preview = await renderPreviewFromWallpaper(wallpaper);
  const [wallpaperUpload, previewUpload] = await Promise.allSettled([
    uploadPublicThemeAsset(communityWallpaperAssetPath(id), wallpaper, 'image/jpeg'),
    uploadPublicThemeAsset(communityPreviewAssetPath(id), preview, 'image/jpeg'),
  ]);
  if (wallpaperUpload.status === 'rejected') throw wallpaperUpload.reason;
  if (previewUpload.status === 'rejected') throw previewUpload.reason;
  return { wallpaper, preview, wallpaperUrl: wallpaperUpload.value, previewUrl: previewUpload.value };
}

export async function pendingPreview(id: string) {
  if (!versionIdPattern.test(id)) throw new HttpError(404, '待审主题不存在。');
  const [record] = await getDb().select(getTableColumns(versions)).from(versions).innerJoin(themes, eq(themes.id, versions.themeId))
    .where(and(eq(versions.id, id), eq(versions.status, 'pending'), eq(themes.deleting, false)));
  if (!record) throw new HttpError(404, '待审主题不存在。');
  const bytes = await readSubmission(id);
  if (record.bytes !== bytes.length || record.sha256 !== await themeSha256(bytes)) {
    throw new HttpError(409, '待审 ZIP 和投稿记录的校验值不一致。');
  }
  const { wallpaper } = await readThemePackage(bytes);
  return renderPreviewFromWallpaper(wallpaper);
}

export async function resolvePublishedAsset(
  id: string,
  kind: 'preview' | 'wallpaper',
): Promise<{ redirectUrl: string } | { bytes: Buffer }> {
  const version = await findPublishedVersion(id);
  if (!version) throw new HttpError(404, '此版本尚未发布或已下架。');

  const assetPath = kind === 'preview'
    ? communityPreviewAssetPath(version.id)
    : communityWallpaperAssetPath(version.id);
  const publicUrl = publicThemeAssetUrl(assetPath);
  if (publicUrl && await publicThemeAssetExists(assetPath)) {
    return { redirectUrl: publicUrl };
  }

  try {
    const zipBytes = await releasedPackage(version.assetUrl, version.bytes, version.sha256);
    if (publicUrl && process.env.SUPABASE_STORAGE_KEY) {
      const uploaded = await getDb().transaction(async (tx) => {
        const [theme] = await tx.select({ id: themes.id }).from(themes)
          .where(and(eq(themes.id, version.themeId), eq(themes.deleting, false))).for('share');
        const [approved] = theme ? await tx.select({ id: versions.id }).from(versions)
          .where(and(eq(versions.id, version.id), eq(versions.status, 'approved'))) : [];
        if (!approved) throw new HttpError(404, '此版本尚未发布或已下架。');
        return publishCommunityArtwork(version.id, zipBytes);
      });
      return { redirectUrl: kind === 'preview' ? uploaded.previewUrl : uploaded.wallpaperUrl };
    }
    const { wallpaper } = await readThemePackage(zipBytes);
    const bytes = kind === 'preview' ? await renderPreviewFromWallpaper(wallpaper) : Buffer.from(wallpaper);
    return { bytes };
  } catch (error) {
    if (error instanceof HttpError && error.status === 404) throw error;
    throw new HttpError(502, kind === 'preview' ? '主题预览暂时无法加载。' : '主题原图暂时无法加载。');
  }
}

export async function reviewVersion(id: string, reviewer: string, decision: unknown, reason: unknown) {
  if (!versionIdPattern.test(id)) throw new HttpError(404, '主题版本不存在。');
  if (decision !== 'approve' && decision !== 'reject' && decision !== 'withdraw') throw new HttpError(400, '审核操作无效。');
  if (typeof reason !== 'string' || reason.length > 1000 || (decision !== 'approve' && !reason.trim())) {
    throw new HttpError(400, '请填写审核原因（最多 1000 字）。');
  }
  const note = reason.trim() || null;
  const db = getDb();
  const result = await db.transaction(async (tx) => {
    const [target] = await tx.select({ themeId: versions.themeId }).from(versions).where(eq(versions.id, id));
    if (!target) throw new HttpError(404, '主题版本不存在。');
    const [theme] = await tx.select({ deleting: themes.deleting }).from(themes).where(eq(themes.id, target.themeId)).for('update');
    if (theme?.deleting) throw new HttpError(409, '此主题正在删除。');
    const [record] = await tx.select().from(versions).where(eq(versions.id, id)).for('update');
    if (!record) throw new HttpError(404, '主题版本不存在。');
    if (decision === 'withdraw') {
      if (record.status !== 'approved') throw new HttpError(409, '此主题当前无法下架。');
      const removed = await tx.update(versions).set({ status: 'withdrawn', reason: note, reviewedAt: new Date() })
        .where(and(eq(versions.themeId, record.themeId), eq(versions.status, 'approved')))
        .returning({ versionId: versions.id, assetUrl: versions.assetUrl });
      await tx.insert(reviewLog).values(removed.map(({ versionId }) => ({ versionId, reviewerId: reviewer, status: 'withdrawn' as const, reason: note })));
      const galleryEdit = eq(galleryThemeEdits.themeId, record.themeId);
      const [edit] = await tx.select({ artworkId: galleryThemeEdits.artworkId }).from(galleryThemeEdits).where(galleryEdit);
      if (edit?.artworkId) await tx.update(galleryThemeEdits).set({ artworkId: null }).where(galleryEdit);
      return {
        status: 'withdrawn', cleanup: false,
        artworkId: edit?.artworkId,
        versionIds: removed.map(({ versionId }) => versionId),
        assetUrls: removed.flatMap(({ assetUrl }) => assetUrl ? [assetUrl] : []),
      };
    }
    if (record.status === 'approved' && decision === 'approve') return { status: 'approved', cleanup: true, versionIds: [], assetUrls: [] };
    if (record.status !== 'pending') throw new HttpError(409, '此版本已审核，请刷新列表。');
    let assetUrl: string | undefined;
    if (decision === 'approve') {
      const bytes = await readSubmission(id);
      if (record.bytes !== bytes.length || record.sha256 !== await themeSha256(bytes)) {
        throw new HttpError(409, '待审 ZIP 和投稿记录的校验值不一致。');
      }
      await tx.execute(releaseWriteLock);
      assetUrl = await publishZip(id, bytes, record.sha256);
      await publishCommunityArtwork(id, bytes);
    }
    const status = decision === 'approve' ? 'approved' : 'rejected';
    await tx.update(versions).set({ status, assetUrl, reason: note, reviewedAt: new Date() }).where(eq(versions.id, id));
    await tx.insert(reviewLog).values({ versionId: id, reviewerId: reviewer, status, reason: note });
    return { status, cleanup: true, versionIds: [], assetUrls: [] };
  });
  if (result.cleanup) await clearPrivateCopy(id);
  if (result.status === 'withdrawn' && result.versionIds.length) {
    await clearPublishedAssets(result.versionIds);
    if (result.artworkId) await deleteGalleryArtwork(result.artworkId).catch((error) => {
      console.warn('Could not remove withdrawn gallery artwork.', error);
    });
  }
  if (result.status === 'withdrawn' && result.assetUrls.length && deleteReleaseAssetsOnWithdraw()) {
    try {
      await db.transaction((tx) => deleteReleaseAssets(result.assetUrls, tx));
    } catch (error) {
      console.warn('Could not remove withdrawn GitHub Release assets.', error);
    }
  }
  if ((result.status === 'approved' || result.status === 'withdrawn') && process.env.WEB_DEPLOY_HOOK_URL) {
    try {
      const hook = new URL(process.env.WEB_DEPLOY_HOOK_URL);
      if (hook.protocol !== 'https:' || hook.username || hook.password) throw new Error();
      const response = await fetch(hook, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(6000) });
      await response.body?.cancel();
      if (!response.ok) throw new Error();
    } catch {
      console.warn('Community site deploy hook failed.');
    }
  }
  return result.status;
}
