'use client';

import { useState } from 'react';
import type { GalleryTheme } from '../lib/catalog.mts';
import { resolveThemePreviewSkin, type PreviewMode } from '../lib/preview-palette';
import { AntigravityPreview } from './antigravity-preview';
import { Cover } from './cover';

export function ThemeShowcase({ theme }: { theme: GalleryTheme }) {
  const [view, setView] = useState<'wallpaper' | 'workspace'>('wallpaper');
  const [showChat, setShowChat] = useState(true);
  const [autoMode, setAutoMode] = useState<PreviewMode>('light');

  const tokens = resolveThemePreviewSkin(theme, {
    modeOverride: theme.appearance === 'auto' ? autoMode : undefined,
  });
  const artworkSrc = theme.versionId ? (theme.wallpaper ?? theme.cover) : (theme.cover ?? theme.wallpaper);

  return (
    <div className="detail-stage-frame">
      <div className="detail-stage-bar">
        <div className="segmented" role="group" aria-label="预览视图">
          <button type="button" aria-pressed={view === 'wallpaper'} onClick={() => setView('wallpaper')}>
            壁纸原画
          </button>
          <button type="button" aria-pressed={view === 'workspace'} onClick={() => setView('workspace')}>
            工作区实机效果
          </button>
        </div>

        {view === 'wallpaper' ? (
          <span className="muted small">无遮挡展示主题封面</span>
        ) : (
          <div className="detail-stage-controls">
            {theme.appearance === 'auto' && (
              <div className="segmented stage-segmented" role="group" aria-label="明暗效果">
                <button type="button" aria-pressed={autoMode === 'light'} onClick={() => setAutoMode('light')}>
                  浅色
                </button>
                <button type="button" aria-pressed={autoMode === 'dark'} onClick={() => setAutoMode('dark')}>
                  深色
                </button>
              </div>
            )}
            <div className="segmented stage-segmented" role="group" aria-label="预览场景">
              <button type="button" aria-pressed={showChat} onClick={() => setShowChat(true)}>
                对话气泡
              </button>
              <button type="button" aria-pressed={!showChat} onClick={() => setShowChat(false)}>
                纯净壁纸
              </button>
            </div>
          </div>
        )}
      </div>

      {view === 'wallpaper' ? (
        <div className="detail-cover-wrap">
          <Cover theme={theme} eager />
        </div>
      ) : (
        <AntigravityPreview
          tokens={tokens}
          wallpapers={artworkSrc ? [{
            id: theme.id,
            src: artworkSrc,
            focusX: theme.art?.focusX,
            focusY: theme.art?.focusY,
            visible: true,
            eager: true,
          }] : []}
          showChat={showChat}
          variant="detail"
          conversation={{
            projectName: 'antigravity-skin',
            sessionTitle: theme.name,
            userMessage: `应用「${theme.name}」预览工作区效果`,
          }}
        />
      )}
    </div>
  );
}
