import { sql } from 'drizzle-orm';
import { maxThemePackageBytes, themeSha256 } from '../../desktop/src/theme-package.mts';
import type { getDb } from './db.mts';
import { HttpError, limitedBody } from './http.mts';

// Serialize Release writes so another site operation cannot shift the attachment pages.
export const releaseWriteLock = sql`select pg_advisory_xact_lock(585002582)`;

function releaseAssetLocation(url: string) {
  try {
    const location = new URL(url);
    if (location.origin !== 'https://github.com' || location.username || location.password
      || location.search || location.hash) return;
    const [, repo, tag, filename] = /^\/([\w.-]+\/[\w.-]+)\/releases\/download\/([\w.-]+)\/([\w.-]+\.zip)$/
      .exec(location.pathname) ?? [];
    if (repo && tag && filename) return { repo, tag, filename };
  } catch {
    return;
  }
}

export function isReleaseAsset(url: string, filename?: string): boolean {
  const asset = releaseAssetLocation(url);
  return Boolean(asset && (!filename || asset.filename === filename));
}

export async function releasedPackage(
  url: string, bytes: number, digest: string, maxBytes = maxThemePackageBytes, signal = AbortSignal.timeout(40_000),
): Promise<Buffer> {
  if (!isReleaseAsset(url) || bytes > maxBytes) throw new Error('Invalid GitHub Release asset.');
  const response = await fetch(url, { signal, cache: 'no-store' });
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

interface ReleaseSettings {
  token: string;
  repo: string;
  tag: string;
}

function releaseSettings(): ReleaseSettings | undefined {
  const token = process.env.GITHUB_RELEASE_TOKEN;
  const repo = process.env.GITHUB_RELEASE_REPOSITORY;
  const tag = process.env.GITHUB_RELEASE_TAG ?? 'theme-packs';
  if (!token || !repo || !/^[\w.-]+\/[\w.-]+$/.test(repo) || !/^[\w.-]+$/.test(tag)) return;
  return { token, repo, tag };
}

function githubHeaders(token: string): Record<string, string> {
  return {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'Antigravity-Skin-Community',
  };
}

export function deleteReleaseAssetsOnWithdraw(): boolean {
  return /^(1|true|yes|on)$/i.test(process.env.GITHUB_DELETE_RELEASE_ASSETS_ON_WITHDRAW ?? '');
}

function releaseAssetUrl(repo: string, tag: string, versionId: string) {
  return `https://github.com/${repo}/releases/download/${tag}/${versionId}.zip`;
}

export function themeReleaseAssetUrls(versions: readonly { id: string; assetUrl: string | null }[]): string[] {
  const settings = releaseSettings();
  if (!settings) throw new HttpError(503, 'GitHub Releases 发布配置尚未完成。');
  return versions.flatMap(({ id, assetUrl }) => {
    if (assetUrl && !isReleaseAsset(assetUrl, `${id}.zip`)) {
      throw new HttpError(409, '主题的 GitHub Release 附件地址无效。');
    }
    const configuredUrl = releaseAssetUrl(settings.repo, settings.tag, id);
    // Failed approvals may have uploaded the ZIP before saving its URL.
    return assetUrl ? [assetUrl] : [configuredUrl];
  });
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

async function deleteAssetsFromRelease(base: string, tag: string, filenames: ReadonlySet<string>, token: string): Promise<void> {
  const options = { headers: githubHeaders(token), signal: AbortSignal.timeout(45_000), cache: 'no-store', redirect: 'error' } as const;
  const response = await fetch(`${base}/tags/${tag}`, options);
  if (response.status === 404) {
    await response.body?.cancel();
    const { Authorization: _, ...publicHeaders } = options.headers;
    const publicRelease = await fetch(`${base}/tags/${tag}`, { ...options, headers: publicHeaders });
    await publicRelease.body?.cancel();
    if (publicRelease.status === 404) return;
    throw new HttpError(502, `无法用发布令牌访问 GitHub Release ${tag}，请检查仓库权限。`);
  }
  if (!response.ok) {
    await response.body?.cancel();
    throw new HttpError(502, `无法读取 GitHub Release ${tag}（HTTP ${response.status}）。`);
  }
  const release = await response.json() as Release;
  if (!Number.isSafeInteger(release.id) || release.id < 1) throw new HttpError(502, 'GitHub Release 数据无效。');
  const matches = new Map<string, number>();
  // Collect matching IDs before deleting so deletions cannot shift later pages.
  for (let page = 1; matches.size < filenames.size; page++) {
    const listed = await fetch(`${base}/${release.id}/assets?per_page=100&page=${page}`, options);
    if (!listed.ok) {
      await listed.body?.cancel();
      throw new HttpError(502, `无法读取 GitHub Release 附件（HTTP ${listed.status}）。`);
    }
    const assets = await listed.json() as Asset[];
    for (const asset of assets) {
      if (!filenames.has(asset.name)) continue;
      if (!Number.isSafeInteger(asset.id) || asset.id < 1) throw new HttpError(502, 'GitHub Release 附件数据无效。');
      matches.set(asset.name, asset.id);
    }
    if (assets.length < 100) break;
  }
  for (const [name, id] of matches) {
    const assetUrl = `${base}/assets/${id}`;
    const deleted = await fetch(assetUrl, { ...options, method: 'DELETE' });
    await deleted.body?.cancel();
    if (deleted.ok) continue;
    if (deleted.status === 404) {
      const existing = await fetch(assetUrl, options);
      await existing.body?.cancel();
      if (existing.status === 404) continue;
      if (existing.ok) {
        throw new HttpError(502, `无法删除 GitHub Release 附件 ${name}（请检查 GITHUB_RELEASE_TOKEN 的 Contents 写权限）。`);
      }
    }
    throw new HttpError(502, `无法删除 GitHub Release 附件 ${name}（HTTP ${deleted.status}）。`);
  }
}

export async function deleteReleaseAssets(urls: readonly string[], tx: Pick<ReturnType<typeof getDb>, 'execute'>): Promise<void> {
  if (!urls.length) return;
  const token = process.env.GITHUB_RELEASE_TOKEN;
  if (!token) throw new HttpError(503, 'GitHub Releases 发布配置尚未完成。');
  await tx.execute(releaseWriteLock);
  const groups = new Map<string, { base: string; tag: string; filenames: Set<string> }>();
  for (const url of urls) {
    const asset = releaseAssetLocation(url);
    if (!asset) continue;
    const base = `https://api.github.com/repos/${asset.repo}/releases`;
    const key = `${base.toLowerCase()}/tags/${asset.tag}`;
    const group = groups.get(key) ?? { base, tag: asset.tag, filenames: new Set<string>() };
    group.filenames.add(asset.filename);
    groups.set(key, group);
  }
  for (const { base, tag, filenames } of groups.values()) {
    await deleteAssetsFromRelease(base, tag, filenames, token);
  }
}

export async function publishZip(id: string, bytes: Buffer, sha256: string, maxBytes = maxThemePackageBytes): Promise<string> {
  const settings = releaseSettings();
  if (!settings) throw new HttpError(503, 'GitHub Releases 发布配置尚未完成。');
  if (!bytes.length || bytes.length > maxBytes) throw new HttpError(413, '主题 ZIP 超出发布大小限制。');
  const { token, repo, tag } = settings;
  const headers = githubHeaders(token);
  const signal = AbortSignal.timeout(45_000);
  const base = `https://api.github.com/repos/${repo}/releases`;
  const release = await getOrCreateRelease(base, tag, signal, headers);
  if (!Number.isSafeInteger(release.id) || release.draft || release.immutable) {
    throw new HttpError(409, '请为主题 ZIP 配置允许上传附件的已发布 Release。');
  }
  const filename = `${id}.zip`;
  const expected = releaseAssetUrl(repo, tag, id);
  async function verified(asset: Asset): Promise<string> {
    if (asset.name !== filename || asset.browser_download_url.toLowerCase() !== expected.toLowerCase()
      || asset.size !== bytes.byteLength || asset.state !== 'uploaded'
      || (asset.digest && asset.digest !== `sha256:${sha256}`)) {
      throw new HttpError(409, 'GitHub 已存在同名的不同 ZIP，请检查 Release 附件。');
    }
    if (!asset.digest) await releasedPackage(asset.browser_download_url, bytes.byteLength, sha256, maxBytes);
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
