import type { CSSProperties } from 'react';
import type { GalleryTheme } from '../lib/catalog.mts';

export function Cover({ theme, eager = false }: {
  theme: GalleryTheme;
  eager?: boolean;
}) {
  const { id, cover, palette, darkPalette, art } = theme;
  const hue = Array.from(id).reduce((number, char) => (number * 31 + char.charCodeAt(0)) % 360, 195);
  function color(key: keyof NonNullable<GalleryTheme['palette']>) {
    const light = palette?.[key];
    const dark = darkPalette?.[key];
    return light && dark ? `light-dark(${light}, ${dark})` : light ?? dark;
  }
  const style = {
    '--cover-hue': hue, '--cover-background': color('background'), '--cover-panel': color('panel'),
    '--cover-panel-alt': color('panelAlt'), '--cover-line': color('line'),
    '--cover-accent': color('accent'), '--cover-text': color('text'),
    '--cover-focus': art && `${(art.focusX ?? 0.5) * 100}% ${(art.focusY ?? 0.5) * 100}%`,
    '--cover-overlay': art?.overlay,
  } as CSSProperties;
  return (
    <div className="cover" style={style}>
      {cover && <img src={cover} alt="" loading={eager ? 'eager' : 'lazy'} decoding="async" />}
      {cover && Boolean(art?.overlay) && <span className="cover-overlay" aria-hidden="true" />}
      {!cover && (palette || darkPalette) && (
        <div className="palette-preview">
          <div className="palette-window" aria-hidden="true">
            <div className="palette-bar"></div>
            <div className="palette-sidebar"></div>
            <div className="palette-content"></div>
          </div>
          <span className="palette-label">配色预览</span>
        </div>
      )}
      {!cover && !palette && !darkPalette && <span className="cover-contours" aria-hidden="true"></span>}
    </div>
  );
}
