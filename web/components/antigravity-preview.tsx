'use client';

import type { PreviewSkinTokens } from '../lib/preview-palette';
import { skinStyleVars } from '../lib/preview-palette';
import {
  IconAntigravityMark,
  IconArrowLeft,
  IconArrowRight,
  IconChevronDown,
  IconFilterBars,
  IconFolderPlus,
  IconPlus,
  IconSettings,
  IconSidebarToggle,
  IconThemeContrast,
  IconWinControls,
} from './icons';

export interface PreviewWallpaperLayer {
  id: string;
  src: string;
  focusX?: number;
  focusY?: number;
  visible: boolean;
  eager?: boolean;
}

export interface PreviewConversationCopy {
  projectName: string;
  sessionTitle: string;
  userMessage: string;
}

const defaultConversation: PreviewConversationCopy = {
  projectName: 'antigravity-skin',
  sessionTitle: '工作区皮肤效果预览',
  userMessage: '帮我看看壁纸构图、毛玻璃侧栏和气泡效果',
};

export function AntigravityPreview({
  tokens,
  wallpapers,
  showChat = true,
  variant = 'hero',
  conversation = defaultConversation,
  className,
}: {
  tokens: PreviewSkinTokens;
  wallpapers: PreviewWallpaperLayer[];
  showChat?: boolean;
  variant?: 'hero' | 'detail' | 'studio';
  conversation?: PreviewConversationCopy;
  className?: string;
}) {
  const isStock = tokens.preset === 'stock';
  const style = skinStyleVars(tokens);
  const rootClass = [
    'agy-preview',
    `agy-preview--${variant}`,
    isStock ? 'is-stock' : '',
    showChat ? 'has-chat' : 'is-clean',
    className ?? '',
  ].filter(Boolean).join(' ');

  return (
    <div
      className={rootClass}
      style={style}
      data-skin-mode={tokens.mode}
      data-skin-preset={tokens.preset}
      aria-hidden="true"
    >
      {/* Full-window wallpaper + real gallery.css wash behind titlebar, sidebar & workspace */}
      <div className="agy-bg-layers">
        {wallpapers.map((layer) => (
          <img
            key={layer.id}
            className={`agy-bg-image${layer.visible ? ' is-visible' : ''}`}
            src={layer.src}
            alt=""
            style={{
              objectPosition: `${(layer.focusX ?? tokens.focusX) * 100}% ${(layer.focusY ?? tokens.focusY) * 100}%`,
            }}
            loading={layer.eager ? 'eager' : 'lazy'}
            decoding="async"
          />
        ))}
        {!isStock && <span className="agy-bg-wash" />}
      </div>

      {/* Real Antigravity slim menu titlebar */}
      <div className="agy-titlebar">
        <div className="agy-menubar">
          <span>Antigravity</span>
          <span className="agy-menu-desktop">Workspace</span>
          <span className="agy-menu-desktop">View</span>
          <span className="agy-menu-desktop">Window</span>
        </div>
        <IconWinControls />
      </div>

      {/* Real Antigravity split shell: frosted rounded sidebar + workspace canvas */}
      <div className="agy-body">
        <aside className="agy-sidebar">
          <div className="agy-sidebar-top">
            <div className="agy-sidebar-icons">
              <span className="agy-logo-glyph">
                <IconAntigravityMark size={14} />
              </span>
              <span className="agy-icon-btn">
                <IconSidebarToggle size={13} />
              </span>
              <span className="agy-icon-btn is-muted">
                <IconArrowLeft size={12} />
              </span>
              <span className="agy-icon-btn is-muted">
                <IconArrowRight size={12} />
              </span>
            </div>

            <div className="agy-new-conv">
              <IconPlus size={12} />
              <span>New Conversation</span>
            </div>

            {!isStock && (
              <div className="agy-skin-trigger">
                <IconThemeContrast size={13} />
                <span>主题</span>
              </div>
            )}

            <div className="agy-projects-header">
              <span>Projects</span>
              <span className="agy-projects-tools">
                <IconFilterBars size={11} />
                <IconFolderPlus size={11} />
              </span>
            </div>

            {showChat && (
              <div className="agy-project-tree">
                <div className="agy-project-name">{conversation.projectName}</div>
                <div className="agy-conv-row is-selected">
                  <span>{conversation.sessionTitle}</span>
                </div>
              </div>
            )}
          </div>

          <div className="agy-sidebar-footer">
            <IconSettings size={12} />
            <span>Settings</span>
          </div>
        </aside>

        <div className="agy-workspace">
          <div className="agy-sheet-frame">
            <div className="agy-stage-column">
              {showChat && (
                <div className="agy-thread">
                  <div className="agy-user-bubble">
                    <span>{conversation.userMessage}</span>
                  </div>
                </div>
              )}

              <div className="agy-composer-shell">
                <div className="agy-composer-project">
                  <span>{showChat ? conversation.projectName : 'No Project'}</span>
                  <IconChevronDown size={11} />
                </div>
                <div className="agy-composer-card">
                  <div className="agy-composer-placeholder">Ask anything, @ to mention, / for actions</div>
                  <div className="agy-composer-bar">
                    <span className="agy-composer-meta">
                      <IconPlus size={12} />
                      <span>No Model Selected</span>
                      <IconChevronDown size={10} />
                    </span>
                    <span className="agy-composer-send">
                      <IconArrowRight size={12} />
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
