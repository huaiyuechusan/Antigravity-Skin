'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { resolveDraftPreviewSkin, resolveStockSkin } from '../lib/preview-palette';
import { swatchKeys, themeTextLimits, type Draft, type Swatches } from '../lib/studio.mts';
import { AntigravityPreview } from './antigravity-preview';
import { IconUpload } from './icons';

type Mode = 'light' | 'dark';
type SetField = <Key extends keyof Draft>(key: Key, value: Draft[Key]) => void;
const colorLabels: Record<keyof Swatches, string> = { background: '背景', panel: '面板', accent: '强调色', text: '文字' };

export function useWallpaperPreview(wallpaper: Draft['wallpaper']) {
  const [image, setImage] = useState<string>();
  useEffect(() => {
    const url = wallpaper && URL.createObjectURL(wallpaper.image);
    setImage(url);
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [wallpaper]);
  return image;
}

export function WorkspacePreview({ draft, image, mode, onModeChange }: {
  draft: Draft;
  image?: string;
  mode: Mode;
  onModeChange: (mode: Mode) => void;
}) {
  const [showChat, setShowChat] = useState(true);
  const tokens = image ? resolveDraftPreviewSkin(draft, mode) : resolveStockSkin(mode);
  const displayName = draft.name.trim() || '自定义主题';

  return (
    <>
      <div className="section-heading preview-heading">
        <h2 id="preview-title">实时预览</h2>
        <div className="preview-controls">
          <div className="segmented stage-segmented" role="group" aria-label="预览场景">
            <button type="button" aria-pressed={showChat} onClick={() => setShowChat(true)}>对话气泡</button>
            <button type="button" aria-pressed={!showChat} onClick={() => setShowChat(false)}>纯净壁纸</button>
          </div>
          <div className="segmented stage-segmented" role="group" aria-label="预览外观">
            <button type="button" aria-pressed={mode === 'light'} onClick={() => onModeChange('light')}>浅色</button>
            <button type="button" aria-pressed={mode === 'dark'} onClick={() => onModeChange('dark')}>深色</button>
          </div>
        </div>
      </div>
      <AntigravityPreview
        tokens={tokens}
        wallpapers={image ? [{
          id: 'studio-draft',
          src: image,
          focusX: draft.focusX,
          focusY: draft.focusY,
          visible: true,
          eager: true,
        }] : []}
        showChat={showChat}
        variant="studio"
        conversation={image ? {
          projectName: 'antigravity-skin',
          sessionTitle: displayName,
          userMessage: `预览「${displayName}」${mode === 'dark' ? '深色' : '浅色'}效果`,
        } : {
          projectName: 'antigravity-skin',
          sessionTitle: '默认工作区外观',
          userMessage: '上传壁纸后即可预览自定义皮肤效果',
        }}
      />
    </>
  );
}

export function ThemeAppearanceFields({
  draft, field, mode, onModeChange, onWallpaper, hasWallpaper, disabled,
  uploading, uploadDisabled, gallery = false, actions,
}: {
  draft: Draft;
  field: SetField;
  mode: Mode;
  onModeChange: (mode: Mode) => void;
  onWallpaper: (file?: File) => void;
  hasWallpaper: boolean;
  disabled: boolean;
  uploading: boolean;
  uploadDisabled?: boolean;
  gallery?: boolean;
  actions?: ReactNode;
}) {
  const swatches = draft[mode];
  return (
    <section className="panel controls" aria-labelledby="wallpaper-title">
      <div className="section-heading">
        <h2 id="wallpaper-title">壁纸和配色</h2>
        {actions}
      </div>
      <label className="field">主题名称 <input value={draft.name} maxLength={themeTextLimits.name}
        disabled={disabled} required={gallery} onChange={(event) => field('name', event.target.value)}
        placeholder="给这套主题起个名字" /></label>
      <label className="file-field">
        <IconUpload size={18} />
        <span>{uploading ? '正在处理图片…' : hasWallpaper ? '更换壁纸' : '上传壁纸'}</span>
        <small>PNG、JPEG、WebP · 最大 16 MiB</small>
        <input aria-label={hasWallpaper && gallery ? '更换壁纸' : '上传壁纸'} type="file" accept="image/png,image/jpeg,image/webp"
          disabled={disabled || uploadDisabled}
          onChange={(event) => {
            onWallpaper(event.target.files?.[0]);
            event.target.value = '';
          }} />
      </label>
      <div className="ranges">
        {([['focusX', '水平焦点'], ['focusY', '垂直焦点'], ['overlay', '蒙层']] as const).map(([key, label]) => (
          <label key={key}><span>{label}</span><input type="range" min="0" max="1" step="0.01" disabled={disabled}
            value={draft[key]} onChange={(event) => field(key, Number(event.target.value))} />
            <output>{Math.round(draft[key] * 100)}%</output>
          </label>
        ))}
      </div>
      <label className="field">{gallery ? '主题外观' : '客户端外观'}
        <select value={draft.appearance} disabled={disabled} onChange={(event) => {
          const appearance = event.target.value as Draft['appearance'];
          field('appearance', appearance);
          if (appearance !== 'auto') onModeChange(appearance);
        }}>
          <option value="auto">{gallery ? '自动明暗' : '跟随 Antigravity'}</option>
          <option value="light">浅色</option><option value="dark">深色</option>
        </select>
      </label>
      <fieldset className="color-grid">
        <legend>{mode === 'dark' ? '深色配色' : '浅色配色'}</legend>
        {swatchKeys.map((key) => (
          <label key={key}>
            <span className="swatch-well" style={{ background: swatches[key] }}>
              <input type="color" aria-label={colorLabels[key]} value={swatches[key]} disabled={disabled}
                onChange={(event) => field(mode, { ...swatches, [key]: event.target.value })} />
            </span>
            <span>{colorLabels[key]}<code>{swatches[key]}</code></span>
          </label>
        ))}
      </fieldset>
    </section>
  );
}

export function ThemeDetailsFields({ draft, field, disabled }: { draft: Draft; field: SetField; disabled?: boolean }) {
  return (
    <>
      <label className="field">署名<input required maxLength={themeTextLimits.author} value={draft.author}
        disabled={disabled} onChange={(event) => field('author', event.target.value)} /></label>
      <label className="field">主题介绍<textarea rows={2} maxLength={themeTextLimits.description} value={draft.description}
        disabled={disabled} onChange={(event) => field('description', event.target.value)} /></label>
      <label className="field">素材来源<input required maxLength={themeTextLimits.source} value={draft.source}
        disabled={disabled} onChange={(event) => field('source', event.target.value)} placeholder="原创或素材来源链接" /></label>
      <label className="field">作品许可<input required maxLength={themeTextLimits.license} value={draft.license}
        disabled={disabled} onChange={(event) => field('license', event.target.value)} placeholder="如 CC BY 4.0" /></label>
    </>
  );
}
