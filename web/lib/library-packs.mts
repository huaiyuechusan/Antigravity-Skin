import {
  libraryPackageBucket, libraryPackageFilename, libraryPackagePath,
} from '../../desktop/src/library-package.mts';
import { themeSha256 } from '../../desktop/src/theme-package.mts';
import { storageHeaders, supabaseOrigin } from './assets.mts';
import { HttpError, limitedBody } from './http.mts';

const officialLibraryOrigin = 'https://orlxadbltnuzvpdqmbnn.supabase.co';

export function libraryPackageUrl(versionId: string): string {
  const origin = process.env.SUPABASE_URL?.trim() ? supabaseOrigin() : officialLibraryOrigin;
  if (!origin?.startsWith('https://')) throw new HttpError(503, '主题库 ZIP 下载尚未配置。');
  return new URL(libraryPackagePath(versionId), origin).href;
}

function libraryStorage() {
  const origin = supabaseOrigin();
  const key = process.env.SUPABASE_STORAGE_KEY?.trim();
  if (!origin?.startsWith('https://') || !key) throw new HttpError(503, 'Supabase 主题库 ZIP 存储尚未配置。');
  return { origin, key };
}

export async function publishLibraryPack(versionId: string, bytes: Buffer, sha256: string): Promise<void> {
  const { origin, key } = libraryStorage();
  const filename = libraryPackageFilename(versionId);
  const response = await fetch(new URL(`/storage/v1/object/${libraryPackageBucket}/${filename}`, origin), {
    method: 'POST',
    headers: storageHeaders(key, { 'Content-Type': 'application/zip', 'Cache-Control': 'max-age=3600' }),
    body: new Uint8Array(bytes),
    signal: AbortSignal.timeout(45_000), cache: 'no-store', redirect: 'error',
  });
  await response.body?.cancel();
  // Supabase can report an existing object as HTTP 400 or 409. Reuse it only after verifying its bytes.
  if (!response.ok && response.status !== 400 && response.status !== 409) {
    throw new Error(`${filename}: Supabase upload failed with HTTP ${response.status}.`);
  }
  const stored = await fetch(libraryPackageUrl(versionId), {
    signal: AbortSignal.timeout(45_000), cache: 'no-store', redirect: 'error',
  });
  if (!stored.ok) {
    await stored.body?.cancel();
    throw new Error(`${filename}: Supabase upload HTTP ${response.status}, public download HTTP ${stored.status}.`);
  }
  const publicBytes = await limitedBody(stored.body, bytes.byteLength);
  if (publicBytes.byteLength !== bytes.byteLength || await themeSha256(publicBytes) !== sha256) {
    throw new Error(`${filename}: Supabase ZIP checksum mismatch.`);
  }
}

export async function deleteLibraryPack(versionId: string): Promise<void> {
  const { origin, key } = libraryStorage();
  const response = await fetch(new URL(`/storage/v1/object/${libraryPackageBucket}`, origin), {
    method: 'DELETE',
    headers: storageHeaders(key, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ prefixes: [libraryPackageFilename(versionId)] }),
    signal: AbortSignal.timeout(15_000), cache: 'no-store', redirect: 'error',
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    console.error(`Supabase library pack cleanup failed (HTTP ${response.status}):`, detail.slice(0, 200));
    throw new HttpError(502, `清理 Supabase 主题库 ZIP 失败（HTTP ${response.status}）。`);
  }
  await response.body?.cancel();
}
