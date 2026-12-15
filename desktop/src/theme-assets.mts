import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { libraryVersionIdPattern } from './library-package.mjs';
import { isAppearance, maxPreviewBytes, sha256Pattern, themeObject, type Appearance, type Palette, type SurfaceStyle } from './theme-package.mjs';
import type { WallpaperKind } from './wallpaper-library.mjs';
import type { WallpaperMedia } from './wallpaper-media.mjs';

const palette = {
  background: 'background',
  panel: 'panel',
  panelAlt: 'panel-alt',
  accent: 'accent',
  accentAlt: 'accent-alt',
  secondary: 'secondary',
  highlight: 'highlight',
  text: 'text',
  muted: 'muted',
  line: 'line',
} as const;

type ThemeImage = 'background.jpg' | 'background.png';

export interface ThemeEntry {
  id: string;
  displayName?: string;
  directory?: string;
  image: ThemeImage | 'background.webp';
  narrowFocusX?: number;
  appearance?: Appearance;
  colors?: Partial<Palette>;
  darkColors?: Partial<Palette>;
  startupMotion?: string;
}

export interface LibraryEntry extends ThemeEntry {
  versionId: string;
  packageSha256: string;
}

export interface ThemeOption {
  id: string;
  name: string;
  accent?: string;
  preview?: string;
  focusX?: number;
  focusY?: number;
  kind?: WallpaperKind;
}

export interface ThemeDefinition extends ThemeOption {
  directory: URL;
  image: ThemeImage;
  appearance: Appearance;
  colors: Palette;
  darkColors?: Palette;
  focusX: number;
  focusY: number;
  narrowFocusX: number;
  startupMotion: string;
  overlay?: number;
  surfaceStyle?: SurfaceStyle;
}

export interface ActiveTheme {
  id: string;
  stylesheet: string;
  artwork?: {
    mediaType: 'image/jpeg' | 'image/png';
    data: string;
    variable: '--whale-wallpaper' | '--skin-wallpaper';
  };
  media?: WallpaperMedia;
}

export const defaultTheme: ThemeOption = { id: 'default', name: 'Antigravity 默认' };
export const whaleThemeId = 'deepseek';
export const themeIdPattern = /^[a-z0-9][a-z0-9._-]{0,63}$/;
const reservedThemeId = /^(?:(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)|community-|wallpaper-)/;

export function isLibraryThemeId(id: string): boolean {
  return themeIdPattern.test(id) && id !== defaultTheme.id && id !== whaleThemeId
    && !reservedThemeId.test(id) && !id.endsWith('.');
}

export function readLibraryEntry(input: unknown, id: string): LibraryEntry {
  const { id: returnedId, image, versionId, packageSha256, displayName, appearance, narrowFocusX, startupMotion, colors, darkColors } = themeObject(input);
  if (!isLibraryThemeId(id) || returnedId !== id || typeof versionId !== 'string' || !libraryVersionIdPattern.test(versionId)
    || typeof packageSha256 !== 'string' || !sha256Pattern.test(packageSha256)
    || (image !== 'background.jpg' && image !== 'background.png' && image !== 'background.webp')) {
    throw new Error('主题库返回的主题资料无效。');
  }
  return {
    id, image, versionId, packageSha256,
    displayName: typeof displayName === 'string' ? displayName : undefined,
    appearance: isAppearance(appearance) ? appearance : undefined,
    narrowFocusX: typeof narrowFocusX === 'number' ? narrowFocusX : undefined,
    startupMotion: typeof startupMotion === 'string' ? startupMotion : undefined,
    colors: colors === undefined ? undefined : themeObject(colors) as Partial<Palette>,
    darkColors: darkColors === undefined ? undefined : themeObject(darkColors) as Partial<Palette>,
  };
}

const assets = new URL('../assets/', import.meta.url);
const rgbaColor = /^rgba\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(?:0|0?\.\d+|1(?:\.0+)?)\s*\)$/;
const startupMotions = new Set(['mist', 'moonlight', 'sunlight', 'rain', 'pop', 'tide']);
type ThemeLook = Pick<ThemeDefinition,
  'appearance' | 'colors' | 'darkColors' | 'focusX' | 'focusY' | 'narrowFocusX' | 'overlay' | 'surfaceStyle'>;
const neutralLook: ThemeLook = {
  appearance: 'auto',
  focusX: 0.5,
  focusY: 0.5,
  narrowFocusX: 0.5,
  colors: {
    background: '#edf0f5', panel: '#f5f7fa', panelAlt: '#e6ebf2', accent: '#385ca4', accentAlt: '#4569b0',
    secondary: '#677c9d', highlight: '#375995', text: '#202938', muted: '#4f5d73', line: '#b5c0d0',
  },
  darkColors: {
    background: '#191e28', panel: '#212935', panelAlt: '#293343', accent: '#a7c4ff', accentAlt: '#87abef',
    secondary: '#8c9fbd', highlight: '#b5ceff', text: '#eff4ff', muted: '#b6c5da', line: '#4d5e76',
  },
};

function validColor(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  if (/^#[\da-f]{6}(?:[\da-f]{2})?$/i.test(value)) return true;
  return rgbaColor.exec(value)?.slice(1).every((channel) => Number(channel) <= 255) === true;
}

function readColors(source: Record<string, unknown>, name: string): Palette {
  return Object.fromEntries(Object.keys(palette).map((key) => {
    const color = source[key];
    if (!validColor(color)) throw new Error(`主题 ${name} 的配色无效。`);
    return [key, color];
  })) as Palette;
}

function focus(value: unknown, fallback: number): number {
  return typeof value === 'number' && value >= 0 && value <= 1 ? value : fallback;
}

function rgb(color: string): string {
  const channels = rgbaColor.exec(color)?.slice(1);
  return channels ? `#${channels.map((channel) => Number(channel).toString(16).padStart(2, '0')).join('')}`
    : color.slice(0, 7);
}

export function startupAppearance(theme?: ThemeDefinition, cover?: string | null) {
  return {
    Motion: theme?.startupMotion ?? 'glow',
    Wallpaper: cover === undefined
      ? (theme ? fileURLToPath(new URL(theme.image, theme.directory)) : undefined)
      : cover ?? undefined,
    Accent: theme ? rgb(theme.colors.accent) : '#a8c6ff',
    Secondary: theme ? rgb(theme.colors.secondary) : '#b19ae3',
    FocusX: theme?.focusX ?? 0.5,
    FocusY: theme?.focusY ?? 0.5,
  };
}

export async function readCatalogEntries(root = assets): Promise<ThemeEntry[]> {
  return JSON.parse(await readFile(new URL('catalog.json', root), 'utf8')) as ThemeEntry[];
}

export async function findLibraryEntry(id: string): Promise<LibraryEntry | undefined> {
  const entries = JSON.parse(await readFile(new URL('library-catalog.json', assets), 'utf8')) as ThemeEntry[];
  const entry = entries.find((entry) => entry.id === id);
  return entry && readLibraryEntry(entry, id);
}

export function catalogThemeDirectory(entry: ThemeEntry, root = assets): URL {
  const directory = entry.directory ?? entry.id;
  if (!themeIdPattern.test(directory)) throw new Error('主题目录无效，请重新安装主题插件。');
  return new URL(`${directory}/`, root);
}

export function catalogImage(source: ThemeEntry['image']): ThemeImage {
  return source === 'background.webp' ? 'background.png' : source;
}

export async function loadCatalogTheme(entry: ThemeEntry, directory = catalogThemeDirectory(entry)): Promise<ThemeDefinition> {
  const { id, image: sourceImage } = entry;
  const image = catalogImage(sourceImage);
  if (!themeIdPattern.test(id) || id === defaultTheme.id || (image !== 'background.jpg' && image !== 'background.png')) {
    throw new Error('主题目录无效，请重新安装主题插件。');
  }
  const [themeJson, preview] = await Promise.all([
    readFile(new URL('theme.json', directory), 'utf8'),
    readFile(new URL('preview.jpg', directory)),
  ]);
  const theme = JSON.parse(themeJson) as {
    id?: string;
    name?: string;
    image?: string;
    appearance?: Appearance;
    colors?: Record<string, unknown>;
    art?: { focusX?: unknown; focusY?: unknown };
  };
  const appearance = entry.appearance ?? theme.appearance;
  if (theme.id !== id || theme.image !== sourceImage || typeof theme.name !== 'string' || !theme.name.trim()
    || preview[0] !== 0xff || preview[1] !== 0xd8 || preview.length > maxPreviewBytes
    || !isAppearance(appearance)) {
    throw new Error(`主题 ${id} 的资料无效，请重新安装主题插件。`);
  }
  const name = entry.displayName?.trim() || theme.name;
  const colors = readColors({ ...theme.colors, ...entry.colors }, name);
  const darkColors = entry.darkColors && readColors({ ...colors, ...entry.darkColors }, name);
  const focusX = focus(theme.art?.focusX, 0.5);
  const motion = entry.startupMotion ?? 'glow';
  return {
    id, directory, image, appearance, colors, darkColors, name, accent: colors.accent,
    preview: preview.toString('base64'),
    focusX, focusY: focus(theme.art?.focusY, 0.5), narrowFocusX: focus(entry.narrowFocusX, focusX),
    startupMotion: startupMotions.has(motion) ? motion : 'glow',
  };
}

export async function loadCatalog(): Promise<Map<string, ThemeDefinition>> {
  const entries = await readCatalogEntries();
  const themes = await Promise.all(entries.map((entry) => loadCatalogTheme(entry)));
  const catalog = new Map(themes.map((theme) => [theme.id, theme]));
  if (!catalog.has(whaleThemeId) || catalog.size !== themes.length) throw new Error('主题目录不完整。');
  return catalog;
}

function paletteVariables(colors: Palette, prefix: 'whale' | 'skin'): string[] {
  return (Object.keys(palette) as (keyof Palette)[]).map((key) => {
    const name = prefix === 'skin' && key === 'background' ? 'base'
      : prefix === 'skin' && key === 'text' ? 'ink' : palette[key];
    return `  --${prefix}-${name}: ${colors[key]};`;
  });
}

const themeBody = 'body:is(.theme-standalone, [data-antigravity-skin-hub])';

function modes(theme: ThemeLook): string {
  const body = themeBody;
  const darkBody = `${body}:is(.theme-dark, .dark), html:is(.theme-dark, .dark) > ${body}`;
  const colorScheme = (selector: string, scheme: string) =>
    `html:has(> ${selector}), ${selector} { color-scheme: ${scheme} !important; }`;
  if (theme.appearance !== 'auto') {
    return `${colorScheme(body, theme.appearance)}
${body} { --skin-contrast: ${theme.appearance === 'dark' ? '#101013' : '#fff'}; }`;
  }

  const { background, panel, panelAlt, line } = theme.colors;
  const dark = theme.darkColors ? paletteVariables(theme.darkColors, 'skin').join('\n')
    : `  --skin-base: color-mix(in srgb, ${background} 9%, #151312);
  --skin-panel: color-mix(in srgb, ${panel} 12%, #171412);
  --skin-panel-alt: color-mix(in srgb, ${panelAlt} 19%, #181412);
  --skin-line: color-mix(in srgb, ${line} 21%, #26201e);
  --skin-ink: #f6ede5;
  --skin-muted: #b7a9a2;`;
  return `${colorScheme(body, 'light')}
html:is(.theme-dark, .dark):has(> ${body}), html:has(> ${body}:is(.theme-dark, .dark)), ${darkBody} { color-scheme: dark !important; }
${body} { --skin-contrast: #fff; }
${darkBody} {
${dark}
  --skin-contrast: #101013;
}`;
}

function themeStylesheet(id: string, theme: ThemeLook, css: string, whale: boolean): string {
  const variables = paletteVariables(theme.colors, whale ? 'whale' : 'skin');
  if (!whale) {
    variables.push(
      `  --skin-focus-x: ${theme.focusX * 100}%;`,
      `  --skin-focus-y: ${theme.focusY * 100}%;`,
      `  --skin-narrow-focus-x: ${theme.narrowFocusX * 100}%;`,
    );
    if (theme.overlay !== undefined) {
      const shade = `rgb(0 0 0 / ${theme.overlay})`;
      variables.push(`  --skin-wash: linear-gradient(${shade}, ${shade});`);
    }
    if (theme.surfaceStyle === 'solid-sidebar') {
      variables.push(
        '  --skin-sidebar-background: var(--skin-panel);',
        '  --skin-sidebar-radius: 12px;',
        '  --skin-sidebar-backdrop: none;',
        '  --skin-composer-focus-border: var(--skin-accent);',
      );
    }
  }
  return `${themeBody} {
  --antigravity-skin-theme: ${id};
${variables.join('\n')}
}
${whale ? '' : modes(theme)}
${css}`;
}

async function loadThemeCss(cssUrl: URL, root = assets): Promise<string> {
  const [theme, workspace] = await Promise.all([
    readFile(cssUrl, 'utf8'),
    readFile(new URL('workspace.css', root), 'utf8'),
  ]);
  return `${theme}\n${workspace}`;
}

export async function loadTheme(theme: ThemeDefinition): Promise<ActiveTheme> {
  const whale = theme.id === whaleThemeId;
  const cssUrl = whale ? new URL('antigravity.css', theme.directory) : new URL('gallery.css', assets);
  const [art, css] = await Promise.all([readFile(new URL(theme.image, theme.directory)), loadThemeCss(cssUrl)]);
  const jpeg = theme.image === 'background.jpg';
  if (jpeg ? art[0] !== 0xff || art[1] !== 0xd8 : art.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') {
    throw new Error(`主题 ${theme.name} 的壁纸无效，请重新安装主题插件。`);
  }
  return {
    id: theme.id,
    artwork: {
      mediaType: jpeg ? 'image/jpeg' : 'image/png',
      data: art.toString('base64'),
      variable: whale ? '--whale-wallpaper' : '--skin-wallpaper',
    },
    stylesheet: themeStylesheet(theme.id, theme, css, whale),
  };
}

export async function loadWallpaperTheme(
  id: string, paletteTheme: ThemeDefinition | undefined, media?: WallpaperMedia, cover?: string, root = assets,
): Promise<ActiveTheme> {
  const css = await loadThemeCss(new URL('gallery.css', root), root);
  const look = { ...(paletteTheme ?? neutralLook), focusX: 0.5, focusY: 0.5, narrowFocusX: 0.5 };
  return {
    id,
    media,
    artwork: cover ? { data: cover, mediaType: 'image/jpeg', variable: '--skin-wallpaper' } : undefined,
    stylesheet: themeStylesheet(id, look, css, false),
  };
}
