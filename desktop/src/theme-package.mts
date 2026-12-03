export const maxThemePackageBytes = 4 * 1024 * 1024;
export const maxPreviewBytes = 160_000;
export const minimumThemeClient = '0.5.0';
export const uuidSource = '[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';
export const versionIdPattern = new RegExp(`^${uuidSource}$`);
export const communityIdPattern = new RegExp(`^community-${uuidSource}$`);
export const sha256Pattern = /^[0-9a-f]{64}$/;
export const paletteKeys = [
  'background', 'panel', 'panelAlt', 'accent', 'accentAlt', 'secondary', 'highlight', 'text', 'muted', 'line',
] as const;
export type Palette = Record<typeof paletteKeys[number], string>;
export type Appearance = 'light' | 'dark' | 'auto';
export type SurfaceStyle = 'solid-sidebar';

export interface PackageTheme {
  schemaVersion: 1;
  id: string;
  name: string;
  image: 'background.jpg';
  appearance: Appearance;
  art: { focusX: number; focusY: number; overlay: number };
  colors: Palette;
  darkColors: Palette;
  surfaceStyle?: SurfaceStyle;
}

const files = ['theme.json', 'background.jpg', 'preview.jpg'] as const;
type ContentFile = typeof files[number];
type PackageFile = 'manifest.json' | ContentFile;
export type PackageContents = Record<ContentFile, Uint8Array>;
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

export function themeObject(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new Error('主题数据格式无效。');
  return value as Record<string, unknown>;
}

export function isAppearance(value: unknown): value is Appearance {
  return value === 'light' || value === 'dark' || value === 'auto';
}

function unit(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1) {
    throw new Error('主题的壁纸位置或蒙层参数无效。');
  }
  return value;
}

function readPalette(value: unknown): Palette {
  const colors = themeObject(value);
  return Object.fromEntries(paletteKeys.map((key) => {
    const color = colors[key];
    if (typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color)) throw new Error('主题必须使用六位十六进制颜色。');
    return [key, color];
  })) as Palette;
}

export function readPackageTheme(input: unknown): PackageTheme {
  const { schemaVersion, id, name, image, appearance, art, colors, darkColors, surfaceStyle } = themeObject(input);
  if (schemaVersion !== 1 || image !== 'background.jpg' || typeof id !== 'string' || !communityIdPattern.test(id)
    || typeof name !== 'string' || !name.trim() || name.trim().length > 80 || /[\u0000-\u001f\u007f]/.test(name)
    || !isAppearance(appearance)) {
    throw new Error('主题名称、标识或格式无效。');
  }
  if (surfaceStyle !== undefined && surfaceStyle !== 'solid-sidebar') throw new Error('主题面板样式无效。');
  const { focusX, focusY, overlay } = themeObject(art);
  return {
    schemaVersion, id, name: name.trim(), image, appearance,
    art: { focusX: unit(focusX), focusY: unit(focusY), overlay: unit(overlay) },
    colors: readPalette(colors), darkColors: readPalette(darkColors),
    ...(surfaceStyle === undefined ? {} : { surfaceStyle }),
  };
}

export async function themeSha256(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes);
  const hash = await crypto.subtle.digest('SHA-256', copy);
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function makeThemeManifest(contents: PackageContents): Promise<Uint8Array> {
  const integrity = Object.fromEntries(await Promise.all(files.map(async (name) => [name, await themeSha256(contents[name])])));
  return encoder.encode(JSON.stringify({
    format: 'antigravity-skin-theme', schemaVersion: 1, minimumClientVersion: minimumThemeClient, files: integrity,
  }));
}

function checkJpeg(bytes: Uint8Array, maxEdge: number, maxBytes: number): void {
  const invalid = '主题的 JPEG 图片无效或超出大小限制。';
  if (bytes.length < 16 || bytes.length > maxBytes || bytes[0] !== 255 || bytes[1] !== 216
    || bytes.at(-2) !== 255 || bytes.at(-1) !== 217) throw new Error(invalid);
  const image = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let offset = 2; offset + 4 < bytes.length;) {
    if (bytes[offset++] !== 255) break;
    while (bytes[offset] === 255) offset++;
    const marker = bytes[offset++];
    if (marker === undefined || marker === 218 || offset + 2 >= bytes.length) break;
    const length = image.getUint16(offset);
    if (length < 2 || offset + length > bytes.length) break;
    if ([192, 193, 194].includes(marker) && length >= 8) {
      const height = image.getUint16(offset + 3);
      const width = image.getUint16(offset + 5);
      if (width > 0 && height > 0 && width <= maxEdge && height <= maxEdge) return;
      break;
    }
    offset += length;
  }
  throw new Error(invalid);
}

export function readStoredZip<FileName extends string>(
  bytes: Uint8Array, required: readonly FileName[], maxBytes: number, optional: readonly FileName[] = [],
): Map<FileName, Uint8Array> {
  const invalid = '主题 ZIP 格式无效。';
  if (bytes.length > maxBytes || bytes.length < 22) throw new Error(invalid);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const short = (offset: number) => view.getUint16(offset, true);
  const word = (offset: number) => view.getUint32(offset, true);
  const end = bytes.length - 22;
  const centralStart = word(end + 16);
  const names = [...required, ...optional];
  const count = short(end + 10);
  if (word(end) !== 0x06054b50 || word(end + 4) !== 0 || short(end + 8) !== count
    || count < required.length || count > names.length || short(end + 20) !== 0 || centralStart + word(end + 12) !== end) {
    throw new Error(invalid);
  }
  const found = new Map<FileName, Uint8Array>();
  let local = 0;
  let central = centralStart;
  while (central + 46 <= end) {
    const length = word(central + 24);
    const nameLength = short(central + 28);
    const flags = short(central + 8);
    const header = local + 30 + nameLength;
    if (word(central) !== 0x02014b50 || flags & ~0x0800 || short(central + 10) !== 0
      || word(central + 20) !== length || word(central + 30) !== 0 || short(central + 34) !== 0
      || word(central + 42) !== local || central + 46 + nameLength > end || header + length > centralStart
      || word(local) !== 0x04034b50 || short(local + 6) !== flags || short(local + 8) !== 0
      || word(local + 18) !== length || word(local + 22) !== length || short(local + 26) !== nameLength
      || short(local + 28) !== 0) throw new Error(invalid);
    const name = decoder.decode(bytes.subarray(central + 46, central + 46 + nameLength));
    const expected = names.find((item) => item === name);
    if (!expected || found.has(expected) || decoder.decode(bytes.subarray(local + 30, header)) !== expected) {
      throw new Error(invalid);
    }
    found.set(expected, bytes.subarray(header, header + length));
    central += 46 + nameLength;
    local = header + length;
  }
  if (found.size !== count || required.some((name) => !found.has(name)) || central !== end || local !== centralStart) {
    throw new Error(invalid);
  }
  return found;
}

export async function readThemePackage(bytes: Uint8Array): Promise<{
  theme: PackageTheme;
  wallpaper: Uint8Array;
  preview: Uint8Array;
}> {
  const archive = readStoredZip<PackageFile>(bytes, ['manifest.json', ...files], maxThemePackageBytes);
  const content = (name: PackageFile) => archive.get(name)!;
  const manifest = content('manifest.json');
  const themeJson = content('theme.json');
  if (manifest.length > 4_096 || themeJson.length > 8_192) throw new Error('主题清单超出大小限制。');
  const { format, schemaVersion, minimumClientVersion, files: checksums } = themeObject(JSON.parse(decoder.decode(manifest)));
  if (format !== 'antigravity-skin-theme' || schemaVersion !== 1 || minimumClientVersion !== minimumThemeClient) {
    throw new Error('该主题包需要兼容版本的 Antigravity Skin 客户端。');
  }
  const integrity = themeObject(checksums);
  for (const name of files) {
    if (integrity[name] !== await themeSha256(content(name))) throw new Error('主题文件的 SHA-256 校验失败。');
  }
  const wallpaper = content('background.jpg');
  const preview = content('preview.jpg');
  checkJpeg(wallpaper, 2560, maxThemePackageBytes);
  checkJpeg(preview, 768, maxPreviewBytes);
  return { theme: readPackageTheme(JSON.parse(decoder.decode(themeJson))), wallpaper, preview };
}
