import { zipSync } from 'fflate';
import {
  makeThemeManifest, maxPreviewBytes, maxThemePackageBytes, readPackageTheme,
  type Appearance, type Palette, type PackageContents,
} from '../../desktop/src/theme-package.mts';

export const swatchKeys = ['background', 'panel', 'accent', 'text'] as const;
export type Swatches = Pick<Palette, (typeof swatchKeys)[number]>;
export const themeTextLimits = { name: 80, author: 80, description: 1600, source: 500, license: 100 } as const;
export const lightSwatches: Swatches = { background: '#eef1f9', panel: '#f8f9fd', accent: '#4856e0', text: '#161b2a' };
export const darkSwatches: Swatches = { background: '#0e111a', panel: '#161b29', accent: '#7f92ff', text: '#eef2fb' };

export interface DraftInfo {
  themeId: string;
  name: string;
  author: string;
  description: string;
  source: string;
  license: string;
  appearance: Appearance;
}

export interface Draft extends DraftInfo {
  light: Swatches;
  dark: Swatches;
  focusX: number;
  focusY: number;
  overlay: number;
  wallpaper?: { image: Blob; preview: Blob };
}

export type ThemeSettings = Omit<Draft, 'themeId' | 'wallpaper'>;

function mix(first: string, second: string, weight: number): string {
  const channels = [1, 3, 5].map((index) => Math.round(
    Number.parseInt(first.slice(index, index + 2), 16) * (1 - weight)
      + Number.parseInt(second.slice(index, index + 2), 16) * weight,
  ).toString(16).padStart(2, '0'));
  return `#${channels.join('')}`;
}

export function paletteFromSwatches(colors: Swatches): Palette {
  return {
    ...colors,
    panelAlt: mix(colors.panel, colors.background, 0.52),
    accentAlt: mix(colors.accent, colors.background, 0.2),
    secondary: mix(colors.accent, colors.text, 0.45),
    highlight: mix(colors.accent, colors.text, 0.18),
    muted: mix(colors.text, colors.panel, 0.33),
    line: mix(colors.panel, colors.text, 0.22),
  };
}

export function blankDraft(info?: DraftInfo): Draft {
  return {
    themeId: '', name: '', author: '', description: '', source: '', license: '',
    appearance: 'auto', ...info, light: lightSwatches, dark: darkSwatches,
    focusX: 0.5, focusY: 0.5, overlay: 0.24,
  };
}

function toJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob(
    (blob) => blob ? resolve(blob) : reject(new Error('无法生成 JPEG 壁纸。')), 'image/jpeg', quality,
  ));
}

async function resize(bitmap: ImageBitmap, maxEdge: number, limit: number): Promise<Blob> {
  const factor = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * factor));
  canvas.height = Math.max(1, Math.round(bitmap.height * factor));
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) throw new Error('浏览器暂时无法处理壁纸。');
  context.fillStyle = '#171f24';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  for (const quality of [0.90, 0.76, 0.60, 0.45]) {
    const blob = await toJpeg(canvas, quality);
    if (blob.size <= limit) return blob;
  }
  throw new Error('壁纸压缩后仍然太大，请选择尺寸较小的图片。');
}

export async function normalizeWallpaper(file: File): Promise<Draft['wallpaper']> {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 16 * 1024 * 1024) {
    throw new Error('请选择 16 MiB 以内的 PNG、JPEG 或 WebP 图片。');
  }
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error('无法读取这张壁纸。'); });
  try {
    if (bitmap.width * bitmap.height > 42_000_000) throw new Error('壁纸像素过多，请先缩小图片。');
    const [image, preview] = await Promise.all([
      resize(bitmap, 2400, maxThemePackageBytes - maxPreviewBytes - 16_384),
      resize(bitmap, 560, maxPreviewBytes),
    ]);
    return { image, preview };
  } finally {
    bitmap.close();
  }
}

export async function exportTheme(draft: Draft): Promise<Blob> {
  if (!draft.wallpaper) throw new Error('请先上传一张壁纸。');
  if (!draft.name.trim()) throw new Error('请为主题填写名称。');
  const theme = readPackageTheme({
    schemaVersion: 1, id: draft.themeId, name: draft.name, image: 'background.jpg', appearance: draft.appearance,
    art: { focusX: draft.focusX, focusY: draft.focusY, overlay: draft.overlay },
    colors: paletteFromSwatches(draft.light), darkColors: paletteFromSwatches(draft.dark),
  });
  const contents: PackageContents = {
    'theme.json': new TextEncoder().encode(JSON.stringify(theme)),
    'background.jpg': new Uint8Array(await draft.wallpaper.image.arrayBuffer()),
    'preview.jpg': new Uint8Array(await draft.wallpaper.preview.arrayBuffer()),
  };
  const zip = zipSync({ 'manifest.json': await makeThemeManifest(contents), ...contents }, { level: 0 });
  if (zip.byteLength > maxThemePackageBytes) throw new Error('导出的 ZIP 超过 4 MiB。');
  return new Blob([new Uint8Array(zip)], { type: 'application/zip' });
}

function openDrafts(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('antigravity-skin-studio', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('drafts');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function restoreDraft(key: string): Promise<Draft | undefined> {
  const db = await openDrafts();
  try {
    return await new Promise((resolve, reject) => {
      const request = db.transaction('drafts').objectStore('drafts').get(key);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

export async function saveDraft(key: string, draft: Draft): Promise<void> {
  const db = await openDrafts();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('drafts', 'readwrite');
      const store = tx.objectStore('drafts');
      store.put(draft, key);
      if (key !== draft.themeId) store.put(draft, draft.themeId);
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
