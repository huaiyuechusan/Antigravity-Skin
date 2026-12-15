import { maxThemePackageBytes, versionIdPattern } from '../../desktop/src/theme-package.mts';
import { storageHeaders, supabaseOrigin } from './assets.mts';
import { HttpError, limitedBody } from './http.mts';

const bucket = 'theme-submissions';
const submissionDeleteBatchSize = 100;

function submissionStorage() {
  const key = process.env.SUPABASE_STORAGE_KEY?.trim();
  const origin = supabaseOrigin();
  if (!key || !origin) throw new HttpError(503, '投稿存储尚未配置。');
  return { key, origin };
}

async function storage(version: string, method: 'GET' | 'POST', bytes?: Buffer) {
  if (!versionIdPattern.test(version)) throw new HttpError(400, '版本标识无效。');
  const { key, origin } = submissionStorage();
  const headers = storageHeaders(key, bytes ? { 'Content-Type': 'application/zip' } : undefined);
  const access = method === 'GET' ? 'authenticated/' : '';
  const response = await fetch(new URL(`/storage/v1/object/${access}${bucket}/${version}.zip`, origin), {
    method, headers, body: bytes && new Uint8Array(bytes),
    signal: AbortSignal.timeout(15_000), cache: 'no-store', redirect: 'error',
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    console.error(`Supabase submission ${method} failed (HTTP ${response.status}):`, detail.slice(0, 200));
    throw new HttpError(502, `投稿存储暂时不可用（HTTP ${response.status}）。`);
  }
  return response;
}

export async function saveSubmission(id: string, bytes: Buffer) {
  await (await storage(id, 'POST', bytes)).body?.cancel();
}

export async function readSubmission(id: string) {
  return limitedBody((await storage(id, 'GET')).body, maxThemePackageBytes);
}

export async function deleteSubmissions(ids: readonly string[]) {
  const unique = [...new Set(ids)];
  if (!unique.length) return;
  for (const id of unique) {
    if (!versionIdPattern.test(id)) throw new HttpError(400, '版本标识无效。');
  }
  const { key, origin } = submissionStorage();
  for (let offset = 0; offset < unique.length; offset += submissionDeleteBatchSize) {
    const prefixes = unique.slice(offset, offset + submissionDeleteBatchSize).map((id) => `${id}.zip`);
    const response = await fetch(new URL(`/storage/v1/object/${bucket}`, origin), {
      method: 'DELETE',
      headers: storageHeaders(key, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ prefixes }),
      signal: AbortSignal.timeout(15_000), cache: 'no-store', redirect: 'error',
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      console.error(`Supabase submission cleanup failed (HTTP ${response.status}):`, detail.slice(0, 200));
      throw new HttpError(502, `投稿存储暂时不可用（HTTP ${response.status}）。`);
    }
    await response.body?.cancel();
  }
}

export function deleteSubmission(id: string) {
  return deleteSubmissions([id]);
}
