import { HttpError } from './http.mts';

const bucketPattern = /^[a-z0-9][a-z0-9._-]{0,62}$/;
const assetPathPattern = /^(?:legacy|community|gallery)\/(?:previews|wallpapers)\/[a-zA-Z0-9._-]+\.(?:jpg|jpeg|png|webp)$/;

export function themeAssetsBucket(): string {
  const configured = process.env.SUPABASE_ASSETS_BUCKET?.trim();
  if (configured && bucketPattern.test(configured)) return configured;
  return 'theme-assets';
}

export function supabaseOrigin(): string | undefined {
  const raw = process.env.SUPABASE_URL?.trim();
  if (!raw) return undefined;
  try {
    const parsed = new URL(raw);
    if ((parsed.protocol !== 'https:' && parsed.protocol !== 'http:') || parsed.username || parsed.password) {
      return undefined;
    }
    return parsed.origin;
  } catch {
    return undefined;
  }
}

export function imageExtension(filename: string): 'jpg' | 'png' | 'webp' {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.png')) return 'png';
  if (lower.endsWith('.webp')) return 'webp';
  return 'jpg';
}

export function imageContentType(pathOrName: string): 'image/jpeg' | 'image/png' | 'image/webp' {
  const ext = imageExtension(pathOrName);
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  return 'image/jpeg';
}

export function legacyPreviewAssetPath(version: string): string {
  return `legacy/previews/${version}.jpg`;
}

export function legacyWallpaperAssetPath(version: string, image: string): string {
  return `legacy/wallpapers/${version}.${imageExtension(image)}`;
}

export function communityPreviewAssetPath(versionId: string): string {
  return `community/previews/${versionId}.jpg`;
}

export function communityWallpaperAssetPath(versionId: string): string {
  return `community/wallpapers/${versionId}.jpg`;
}

export function galleryArtworkPaths(id: string) {
  return { preview: `gallery/previews/${id}.jpg`, wallpaper: `gallery/wallpapers/${id}.jpg` };
}

export function publicThemeAssetUrl(assetPath: string): string | undefined {
  const origin = supabaseOrigin();
  if (!origin || !assetPathPattern.test(assetPath)) return undefined;
  return `${origin}/storage/v1/object/public/${themeAssetsBucket()}/${assetPath}`;
}

export function storageHeaders(key: string, extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { apikey: key, ...extra };
  if (key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}`;
  return headers;
}

export async function uploadPublicThemeAsset(
  assetPath: string,
  bytes: Uint8Array,
  contentType = imageContentType(assetPath),
): Promise<string> {
  const key = process.env.SUPABASE_STORAGE_KEY?.trim();
  const origin = supabaseOrigin();
  if (!assetPathPattern.test(assetPath)) throw new HttpError(400, '素材路径无效。');
  if (!key || !origin) throw new HttpError(503, 'Supabase 素材存储尚未配置。');
  const bucket = themeAssetsBucket();
  const url = `${origin}/storage/v1/object/${bucket}/${assetPath}`;
  const response = await fetch(url, {
    method: 'POST',
    headers: storageHeaders(key, {
      'Content-Type': contentType,
      'x-upsert': 'true',
      'cache-control': 'max-age=31536000',
    }),
    body: new Uint8Array(bytes),
    signal: AbortSignal.timeout(45_000),
    cache: 'no-store',
    redirect: 'error',
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new HttpError(502, `上传主题素材到 Supabase 失败（HTTP ${response.status}${detail ? `: ${detail.slice(0, 120)}` : ''}）。`);
  }
  await response.body?.cancel();
  return `${origin}/storage/v1/object/public/${bucket}/${assetPath}`;
}

const storageDeleteBatchSize = 100;

export async function deletePublicThemeAssets(assetPaths: readonly string[]): Promise<void> {
  const key = process.env.SUPABASE_STORAGE_KEY?.trim();
  const origin = supabaseOrigin();
  const paths = [...new Set(assetPaths.filter((assetPath) => assetPathPattern.test(assetPath)))];
  if (!paths.length || !key || !origin) return;
  const bucket = themeAssetsBucket();
  for (let offset = 0; offset < paths.length; offset += storageDeleteBatchSize) {
    const prefixes = paths.slice(offset, offset + storageDeleteBatchSize);
    const response = await fetch(`${origin}/storage/v1/object/${bucket}`, {
      method: 'DELETE',
      headers: storageHeaders(key, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ prefixes }),
      signal: AbortSignal.timeout(15_000),
      cache: 'no-store',
      redirect: 'error',
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      console.error(`Supabase asset cleanup failed (HTTP ${response.status}):`, detail.slice(0, 200));
      throw new HttpError(502, `清理 Supabase 主题素材失败（HTTP ${response.status}）。`);
    }
    await response.body?.cancel();
  }
}

export function deletePublicThemeAsset(assetPath: string): Promise<void> {
  return deletePublicThemeAssets([assetPath]);
}

export function deletePublicThemeArtwork(preview: string, wallpaper: string): Promise<void> {
  return deletePublicThemeAssets([preview, wallpaper]);
}

export function deleteGalleryArtwork(id: string) {
  const { preview, wallpaper } = galleryArtworkPaths(id);
  return deletePublicThemeArtwork(preview, wallpaper);
}

export async function publicThemeAssetExists(assetPath: string): Promise<boolean> {
  const url = publicThemeAssetUrl(assetPath);
  if (!url) return false;
  try {
    const response = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(10_000), cache: 'no-store' });
    await response.body?.cancel();
    return response.ok;
  } catch {
    return false;
  }
}
