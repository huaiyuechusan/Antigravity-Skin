import type { CSSProperties } from 'react';
import type { GalleryTheme } from '../lib/catalog.mts';

export function Cover({ image, palette, seed, eager = false }: {
  image: string | null;
  palette?: GalleryTheme['palette'];
  seed: string;
  eager?: boolean;
}) {
  const hue = Array.from(seed).reduce((number, char) => (number * 31 + char.charCodeAt(0)) % 360, 195);
  const style = {
    '--cover-hue': hue, '--cover-background': palette?.background, '--cover-panel': palette?.panel,
    '--cover-panel-alt': palette?.panelAlt, '--cover-line': palette?.line,
    '--cover-accent': palette?.accent, '--cover-text': palette?.text,
  } as CSSProperties;
  return (
    <div className="cover" style={style}>
      {image && <img src={image} alt="" loading={eager ? 'eager' : 'lazy'} decoding="async" />}
      {!image && palette && (
        <div className="palette-preview">
          <div className="palette-window" aria-hidden="true">
            <div className="palette-bar"></div>
            <div className="palette-sidebar"></div>
            <div className="palette-content"></div>
          </div>
          <span className="palette-label">配色预览</span>
        </div>
      )}
      {!image && !palette && <span className="cover-contours" aria-hidden="true"></span>}
    </div>
  );
}
