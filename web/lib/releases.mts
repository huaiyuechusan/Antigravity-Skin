import { maxThemePackageBytes, themeSha256 } from '../../desktop/src/theme-package.mts';
import { HttpError, limitedBody } from './http.mts';

export function isReleaseAsset(url: string, filename?: string): boolean {
  try {
    const location = new URL(url);
    return location.origin === 'https://github.com' && !location.username && !location.password
      && !location.search && !location.hash
      && /^\/[\w.-]+\/[\w.-]+\/releases\/download\/[\w.-]+\/[\w.-]+\.zip$/.test(location.pathname)
      && (!filename || location.pathname.endsWith(`/${filename}`));
  } catch {
    return false;
  }
}

export async function releasedPackage(url: string, bytes: number, digest: string): Promise<Buffer> {
  if (!isReleaseAsset(url) || bytes > maxThemePackageBytes) throw new Error('Invalid GitHub Release asset.');
  const response = await fetch(url, { signal: AbortSignal.timeout(40_000), cache: 'no-store' });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`GitHub Release download failed with HTTP ${response.status}.`);
  }
  const body = await limitedBody(response.body, bytes);
  if (body.byteLength !== bytes || await themeSha256(body) !== digest) throw new Error('GitHub Release ZIP checksum mismatch.');
  return body;
}

interface Asset {
  id: number;
  name: string;
  browser_download_url: string;
  size: number;
  state: string;
  digest?: string;
}

interface Release {
  id: number;
  draft: boolean;
  immutable?: boolean;
}

async function getOrCreateRelease(base: string, tag: string, signal: AbortSignal, headers: Record<string, string>): Promise<Release> {
  const options = { headers, signal, cache: 'no-store', redirect: 'error' } as const;
  let response = await fetch(`${base}/tags/${tag}`, options);
  if (response.status === 404) {
    await response.body?.cancel();
    response = await fetch(base, {
      ...options, method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tag_name: tag, name: 'Antigravity Skin 主题包',
        body: '主题社区审核通过的 ZIP 安装包。', make_latest: 'false',
      }),
    });
    if (response.status === 422) {
      await response.body?.cancel();
      response = await fetch(`${base}/tags/${tag}`, options);
    }
  }
  if (!response.ok) {
    await response.body?.cancel();
    throw new HttpError(502, `无法访问或创建 GitHub Release ${tag}（HTTP ${response.status}）。`);
  }
  return await response.json() as Release;
}

export async function publishZip(id: string, bytes: Buffer, sha256: string): Promise<string> {
  const token = process.env.GITHUB_RELEASE_TOKEN;
  const repo = process.env.GITHUB_RELEASE_REPOSITORY;
  const tag = process.env.GITHUB_RELEASE_TAG ?? 'theme-packs';
  if (!token || !repo || !/^[\w.-]+\/[\w.-]+$/.test(repo) || !/^[\w.-]+$/.test(tag)) {
    throw new HttpError(503, 'GitHub Releases 发布配置尚未完成。');
  }
  const headers = {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'Antigravity-Skin-Community',
  };
  const signal = AbortSignal.timeout(45_000);
  const base = `https://api.github.com/repos/${repo}/releases`;
  const release = await getOrCreateRelease(base, tag, signal, headers);
  if (!Number.isSafeInteger(release.id) || release.draft || release.immutable) {
    throw new HttpError(409, '请为主题 ZIP 配置允许上传附件的已发布 Release。');
  }
  const filename = `${id}.zip`;
  const expected = `https://github.com/${repo}/releases/download/${tag}/${filename}`;
  async function verified(asset: Asset): Promise<string> {
    if (asset.name !== filename || asset.browser_download_url.toLowerCase() !== expected.toLowerCase()
      || asset.size !== bytes.byteLength || asset.state !== 'uploaded'
      || (asset.digest && asset.digest !== `sha256:${sha256}`)) {
      throw new HttpError(409, 'GitHub 已存在同名的不同 ZIP，请检查 Release 附件。');
    }
    if (!asset.digest) await releasedPackage(asset.browser_download_url, bytes.byteLength, sha256);
    return asset.browser_download_url;
  }
  const upload = () => fetch(`https://uploads.github.com/repos/${repo}/releases/${release.id}/assets?name=${filename}`, {
    method: 'POST', headers: { ...headers, 'Content-Type': 'application/zip' },
    body: new Uint8Array(bytes), signal, cache: 'no-store', redirect: 'error',
  });
  const uploaded = await upload();
  if (uploaded.ok) return verified(await uploaded.json() as Asset);
  await uploaded.body?.cancel();
  if (uploaded.status !== 422) throw new HttpError(502, `GitHub 上传 ZIP 失败（HTTP ${uploaded.status}）。`);
  for (let page = 1; page <= 10; page++) {
    const listed = await fetch(`${base}/${release.id}/assets?per_page=100&page=${page}`, {
      headers, signal, cache: 'no-store', redirect: 'error',
    });
    if (!listed.ok) {
      await listed.body?.cancel();
      break;
    }
    const assets = await listed.json() as Asset[];
    const existing = assets.find(({ name }) => name === filename);
    if (existing) {
      if (existing.state !== 'starter' || existing.size !== 0 || !Number.isSafeInteger(existing.id)) return verified(existing);
      const removed = await fetch(`${base}/assets/${existing.id}`, { method: 'DELETE', headers, signal, redirect: 'error' });
      await removed.body?.cancel();
      if (removed.ok || removed.status === 404) {
        const retried = await upload();
        if (retried.ok) return verified(await retried.json() as Asset);
        await retried.body?.cancel();
      }
      break;
    }
    if (assets.length < 100) break;
  }
  throw new HttpError(502, 'GitHub 未确认主题附件已发布，请重试。');
}
