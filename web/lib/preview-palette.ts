import type { CSSProperties } from 'react';
import type { CoverPalette, GalleryTheme } from './catalog.mts';
import { paletteFromSwatches, type Draft } from './studio.mts';

export type PreviewMode = 'light' | 'dark';

export interface PreviewSkinTokens {
  mode: PreviewMode;
  preset: 'default' | 'deepseek' | 'stock';
  base: string;
  panel: string;
  panelAlt: string;
  accent: string;
  secondary: string;
  highlight: string;
  ink: string;
  muted: string;
  line: string;
  contrast: string;
  focusX: number;
  focusY: number;
  wash: string;
}

type Rgb = [number, number, number];

function parseColor(color?: string): Rgb | null {
  if (!color) return null;
  const trimmed = color.trim();
  const hex = /^#([0-9a-f]{6})(?:[0-9a-f]{2})?$/i.exec(trimmed)?.[1];
  if (hex) {
    return [
      Number.parseInt(hex.slice(0, 2), 16),
      Number.parseInt(hex.slice(2, 4), 16),
      Number.parseInt(hex.slice(4, 6), 16),
    ];
  }
  const rgba = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*[\d.]+)?\s*\)$/i.exec(trimmed);
  if (rgba) {
    const channels = rgba.slice(1, 4).map(Number) as Rgb;
    if (channels.every((c) => c >= 0 && c <= 255)) return channels;
  }
  return null;
}

function toHex([r, g, b]: Rgb): string {
  return `#${[r, g, b].map((c) => Math.max(0, Math.min(255, Math.round(c))).toString(16).padStart(2, '0')).join('')}`;
}

function mixRgb(first: Rgb, second: Rgb, secondWeight: number): Rgb {
  const w1 = 1 - secondWeight;
  return [
    first[0] * w1 + second[0] * secondWeight,
    first[1] * w1 + second[1] * secondWeight,
    first[2] * w1 + second[2] * secondWeight,
  ];
}

function mixColor(first: string, second: string, secondWeight: number): string {
  const a = parseColor(first);
  const b = parseColor(second);
  if (!a || !b) return first;
  return toHex(mixRgb(a, b, secondWeight));
}

function relativeLuminance([r, g, b]: Rgb): number {
  const channel = (value: number) => {
    const s = value / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function contrastRatio(a: Rgb, b: Rgb): number {
  const l1 = relativeLuminance(a);
  const l2 = relativeLuminance(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function contrastInk(surfaceHex: string, fallback: string): string {
  const rgb = parseColor(surfaceHex);
  if (!rgb) return fallback;
  const white: Rgb = [255, 255, 255];
  const dark: Rgb = [16, 16, 19];
  return contrastRatio(rgb, white) >= contrastRatio(rgb, dark) ? '#ffffff' : '#101013';
}

function normalizeOpaque(color: string | undefined, fallback: string): string {
  const rgb = parseColor(color);
  return rgb ? toHex(rgb) : fallback;
}

const whaleWash = 'linear-gradient(100deg, rgb(248 251 255 / 0.63) 0%, rgb(251 252 255 / 0.48) 36%, rgb(243 247 255 / 0.17) 75%, rgb(239 248 255 / 0.13) 100%)';

function defaultWash(baseHex: string): string {
  return `linear-gradient(103deg, color-mix(in srgb, ${baseHex} 32%, transparent), color-mix(in srgb, ${baseHex} 18%, transparent) 44%, color-mix(in srgb, ${baseHex} 6%, transparent) 81%)`;
}

function overlayWash(overlay: number): string {
  const clamped = Math.max(0, Math.min(1, overlay));
  const shade = `rgb(0 0 0 / ${clamped})`;
  return `linear-gradient(${shade}, ${shade})`;
}

/**
 * Mirrors desktop/src/theme-assets.mts auto-dark fallback when an `auto` theme has no explicit darkColors.
 */
function deriveAutoDarkPalette(light: CoverPalette): CoverPalette {
  const base = mixColor(normalizeOpaque(light.background, '#f2f3f6'), '#151312', 0.91);
  const panel = mixColor(normalizeOpaque(light.panel, '#fafbfd'), '#171412', 0.88);
  const panelAlt = mixColor(normalizeOpaque(light.panelAlt, '#e8ebf2'), '#181412', 0.81);
  const line = mixColor(normalizeOpaque(light.line, '#cfd5e0'), '#26201e', 0.79);
  return {
    ...light,
    background: base,
    panel,
    panelAlt,
    line,
    text: '#f6ede5',
    muted: '#b7a9a2',
  };
}

function synthesizePalette(mode: PreviewMode, accent: string): CoverPalette {
  const safeAccent = normalizeOpaque(accent, mode === 'light' ? '#4856e0' : '#7f92ff');
  if (mode === 'light') {
    const background = mixColor('#f2f4f8', safeAccent, 0.06);
    const panel = mixColor('#fafbfe', safeAccent, 0.04);
    const panelAlt = mixColor('#e7ebf3', safeAccent, 0.08);
    return {
      background,
      panel,
      panelAlt,
      accent: safeAccent,
      secondary: mixColor(safeAccent, '#171c28', 0.42),
      highlight: mixColor(safeAccent, '#171c28', 0.2),
      text: '#171c28',
      muted: '#525b6e',
      line: mixColor('#c8d0de', safeAccent, 0.14),
    };
  }
  const background = mixColor('#11141c', safeAccent, 0.08);
  const panel = mixColor('#191d28', safeAccent, 0.09);
  const panelAlt = mixColor('#232836', safeAccent, 0.09);
  return {
    background,
    panel,
    panelAlt,
    accent: safeAccent,
    secondary: mixColor(safeAccent, '#eef2fb', 0.42),
    highlight: mixColor(safeAccent, '#eef2fb', 0.18),
    text: '#eef2fb',
    muted: '#a4aec2',
    line: mixColor('#3b4254', safeAccent, 0.16),
  };
}

function finalizeTokens(
  palette: CoverPalette,
  mode: PreviewMode,
  options: {
    preset: 'default' | 'deepseek' | 'stock';
    focusX: number;
    focusY: number;
    overlay?: number;
    guardContrast?: boolean;
  },
): PreviewSkinTokens {
  const base = normalizeOpaque(palette.background, mode === 'light' ? '#eef1f6' : '#131418');
  const panel = normalizeOpaque(palette.panel, mode === 'light' ? '#f8f9fc' : '#1b1d24');
  const panelAlt = normalizeOpaque(palette.panelAlt, mixColor(panel, base, 0.52));
  const accent = normalizeOpaque(palette.accent, mode === 'light' ? '#4856e0' : '#7f92ff');
  const rawText = normalizeOpaque(palette.text, mode === 'light' ? '#161b26' : '#eef1f7');

  const shellRgb = parseColor(mixColor(panel, base, 0.15));
  const rawTextRgb = parseColor(rawText);
  const shellIsLight = shellRgb ? relativeLuminance(shellRgb) > 0.42 : mode === 'light';
  const effectiveMode: PreviewMode = options.preset === 'deepseek' ? 'light' : shellIsLight ? 'light' : 'dark';

  const ink = options.guardContrast && shellRgb && rawTextRgb && contrastRatio(shellRgb, rawTextRgb) < 4.2
    ? (effectiveMode === 'light' ? '#161b26' : '#f1f4fa')
    : rawText;

  const secondary = normalizeOpaque(palette.secondary, mixColor(accent, ink, 0.45));
  const highlight = normalizeOpaque(palette.highlight, mixColor(accent, ink, 0.18));
  const muted = normalizeOpaque(palette.muted, mixColor(ink, panel, 0.36));
  const line = palette.line?.trim() || mixColor(panel, ink, 0.22);

  const actionColor = options.preset === 'deepseek'
    ? mixColor(highlight, accent, 0.25)
    : mixColor(accent, ink, 0.2);
  const contrast = contrastInk(actionColor, effectiveMode === 'dark' ? '#101013' : '#ffffff');

  const wash = options.preset === 'stock'
    ? 'none'
    : options.preset === 'deepseek'
      ? whaleWash
      : options.overlay !== undefined
        ? overlayWash(options.overlay)
        : defaultWash(base);

  return {
    mode: effectiveMode,
    preset: options.preset,
    base,
    panel,
    panelAlt,
    accent,
    secondary,
    highlight,
    ink,
    muted,
    line,
    contrast,
    focusX: options.focusX,
    focusY: options.focusY,
    wash,
  };
}

export function resolveStockSkin(mode: PreviewMode = 'dark'): PreviewSkinTokens {
  if (mode === 'light') {
    return {
      mode: 'light',
      preset: 'stock',
      base: '#f6f7f9',
      panel: '#f0f1f4',
      panelAlt: '#e6e8ed',
      accent: '#202124',
      secondary: '#5f6368',
      highlight: '#3c4043',
      ink: '#1f2329',
      muted: '#5f6672',
      line: '#d8dce3',
      contrast: '#ffffff',
      focusX: 0.5,
      focusY: 0.5,
      wash: 'none',
    };
  }
  return {
    mode: 'dark',
    preset: 'stock',
    base: '#131417',
    panel: '#1a1b20',
    panelAlt: '#22242b',
    accent: '#e8eaed',
    secondary: '#9aa0ac',
    highlight: '#cfd4de',
    ink: '#eceef3',
    muted: '#9ba2b0',
    line: '#30333d',
    contrast: '#131417',
    focusX: 0.5,
    focusY: 0.5,
    wash: 'none',
  };
}

export function resolveThemePreviewSkin(
  theme: GalleryTheme,
  options?: { showStock?: boolean; modeOverride?: PreviewMode },
): PreviewSkinTokens {
  if (options?.showStock) {
    return resolveStockSkin('dark');
  }
  const desiredMode: PreviewMode = theme.appearance === 'auto'
    ? (options?.modeOverride ?? 'light')
    : theme.appearance;

  const preset: 'default' | 'deepseek' = theme.id === 'deepseek' ? 'deepseek' : 'default';
  const focusX = theme.art?.focusX ?? 0.5;
  const focusY = theme.art?.focusY ?? 0.5;
  const overlay = theme.art?.overlay;

  let chosen: CoverPalette | undefined;
  if (desiredMode === 'dark' && theme.appearance === 'auto') {
    chosen = theme.darkPalette ?? (theme.palette ? deriveAutoDarkPalette(theme.palette) : undefined);
  } else if (desiredMode === 'dark') {
    chosen = theme.darkPalette ?? theme.palette;
  } else {
    chosen = theme.palette ?? theme.darkPalette;
  }

  const palette = chosen ?? synthesizePalette(desiredMode, theme.accent || (desiredMode === 'light' ? '#4856e0' : '#7f92ff'));

  return finalizeTokens(palette, desiredMode, {
    preset,
    focusX,
    focusY,
    overlay,
    guardContrast: true,
  });
}

export function resolveDraftPreviewSkin(draft: Draft, mode: PreviewMode): PreviewSkinTokens {
  const palette = paletteFromSwatches(draft[mode]);
  return finalizeTokens(palette, mode, {
    preset: 'default',
    focusX: draft.focusX,
    focusY: draft.focusY,
    overlay: draft.overlay,
    guardContrast: false,
  });
}

export function skinStyleVars(tokens: PreviewSkinTokens): CSSProperties {
  return {
    '--skin-base': tokens.base,
    '--skin-panel': tokens.panel,
    '--skin-panel-alt': tokens.panelAlt,
    '--skin-accent': tokens.accent,
    '--skin-secondary': tokens.secondary,
    '--skin-highlight': tokens.highlight,
    '--skin-ink': tokens.ink,
    '--skin-muted': tokens.muted,
    '--skin-line': tokens.line,
    '--skin-contrast': tokens.contrast,
    '--skin-focus-x': `${tokens.focusX * 100}%`,
    '--skin-focus-y': `${tokens.focusY * 100}%`,
    '--skin-wash': tokens.wash,
  } as CSSProperties;
}
