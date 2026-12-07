'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { GalleryTheme } from '../lib/catalog.mts';
import { resolveThemePreviewSkin } from '../lib/preview-palette';
import { AntigravityPreview } from './antigravity-preview';
import { Cover } from './cover';
import { IconArrowUpRight, IconDownload, IconSliders } from './icons';

const modeLabels = { auto: '自动明暗', dark: '深色', light: '浅色' } as const;

export function HeroStage({
  showcase,
  totalCount,
  downloadURL,
}: {
  showcase: GalleryTheme[];
  totalCount: number;
  downloadURL: string;
}) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [showStock, setShowStock] = useState(false);
  const [showChat, setShowChat] = useState(true);

  const active = showcase[activeIndex] ?? showcase[0];
  const tokens = active ? resolveThemePreviewSkin(active, { showStock }) : null;

  const wallpapers = showcase
    .map((item, index) => {
      const src = item.versionId ? (item.wallpaper ?? item.cover) : (item.cover ?? item.wallpaper);
      if (!src) return null;
      return {
        id: item.id,
        src,
        focusX: item.art?.focusX,
        focusY: item.art?.focusY,
        visible: !showStock && index === activeIndex,
        eager: index === 0,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  return (
    <section className="showcase-hero" aria-labelledby="gallery-title">
      <div className="hero-opener">
        <h1 id="gallery-title">给 Antigravity 换一套全新皮肤</h1>
        <p className="hero-subtitle">
          为 Windows 版 Google Antigravity 换上壁纸、侧栏配色与启动动效，一键应用社区主题。
        </p>
        <div className="actions hero-actions">
          <a className="button primary lg" href={downloadURL}>
            <IconDownload size={17} />
            下载 Windows 客户端
          </a>
          <a className="button secondary lg" href="#theme-list">
            浏览 {totalCount.toLocaleString('zh-CN')} 套主题
          </a>
          <Link className="hero-studio-link" href="/studio">
            <IconSliders size={15} />
            <span>打开工作室</span>
          </Link>
        </div>
      </div>

      {active && tokens && (
        <div className="live-stage-wrap">
          <div className="stage-toolbar">
            <div className="stage-toolbar-left">
              <div className="segmented stage-segmented" role="group" aria-label="换肤效果对比">
                <button
                  type="button"
                  aria-pressed={showStock}
                  onClick={() => setShowStock(true)}
                >
                  原版默认
                </button>
                <button
                  type="button"
                  aria-pressed={!showStock}
                  onClick={() => setShowStock(false)}
                >
                  换肤效果
                </button>
              </div>
              <span className="stage-status-label">
                {showStock ? '默认原版外观' : `${active.name} · ${modeLabels[active.appearance]}`}
              </span>
            </div>
            <div className="stage-toolbar-right">
              <div className="segmented stage-segmented" role="group" aria-label="预览场景">
                <button
                  type="button"
                  aria-pressed={showChat}
                  onClick={() => setShowChat(true)}
                >
                  对话气泡
                </button>
                <button
                  type="button"
                  aria-pressed={!showChat}
                  onClick={() => setShowChat(false)}
                >
                  纯净壁纸
                </button>
              </div>
              <Link
                className="stage-detail-link"
                href={`/gallery/${encodeURIComponent(active.id)}`}
                prefetch={false}
              >
                <span>查看这套主题</span>
                <IconArrowUpRight size={14} />
              </Link>
            </div>
          </div>

          <AntigravityPreview
            tokens={tokens}
            wallpapers={wallpapers}
            showChat={showChat}
            variant="hero"
            conversation={showStock ? {
              projectName: 'antigravity-skin',
              sessionTitle: '默认工作区外观',
              userMessage: '对比原版默认外观与换肤效果',
            } : {
              projectName: 'antigravity-skin',
              sessionTitle: active.name,
              userMessage: `套用「${active.name}」，查看壁纸与气泡效果`,
            }}
          />

          {showcase.length > 1 && (
            <div className="stage-dock" role="group" aria-label="快速试穿精选主题">
              {showcase.map((item, index) => {
                const selected = !showStock && index === activeIndex;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`dock-item${selected ? ' is-selected' : ''}`}
                    aria-pressed={selected}
                    onClick={() => {
                      setActiveIndex(index);
                      setShowStock(false);
                    }}
                  >
                    <span className="dock-thumb">
                      <Cover theme={item} eager />
                    </span>
                    <span className="dock-meta">
                      <span className="dock-name">{item.name}</span>
                      <span className="dock-mode">{modeLabels[item.appearance]}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
