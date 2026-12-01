import { maxThemePackageBytes, versionIdPattern } from '../../desktop/src/theme-package.mts';
import { HttpError, limitedBody } from './http.mts';

const bucket = 'theme-submissions';

async function storage(version: string, method: string, bytes?: Buffer) {
  const key = process.env.SUPABASE_STORAGE_KEY;
  const endpoint = process.env.SUPABASE_URL;
  if (!versionIdPattern.test(version)) throw new HttpError(400, '版本标识无效。');
  if (!key || !endpoint) throw new HttpError(503, '投稿存储尚未配置。');
  const headers: Record<string, string> = { apikey: key };
  if (key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}`;
  if (bytes) headers['Content-Type'] = 'application/zip';
  const access = method === 'GET' ? 'authenticated/' : '';
  const response = await fetch(new URL(`/storage/v1/object/${access}${bucket}/${version}.zip`, endpoint), {
    method, headers, body: bytes && new Uint8Array(bytes),
    signal: AbortSignal.timeout(15_000), cache: 'no-store', redirect: 'error',
  });
  if (!response.ok && !(method === 'DELETE' && response.status === 404)) {
    await response.body?.cancel();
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

export async function deleteSubmission(id: string) {
  await (await storage(id, 'DELETE')).body?.cancel();
}
