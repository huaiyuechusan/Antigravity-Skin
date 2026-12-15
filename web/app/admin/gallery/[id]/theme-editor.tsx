'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { ThemeAppearanceFields, ThemeDetailsFields, useWallpaperPreview, WorkspacePreview } from '../../../../components/theme-editor';
import { normalizeWallpaper, swatchKeys, type Draft, type ThemeSettings } from '../../../../lib/studio.mts';

export function GalleryThemeEditor({ draft: initialDraft, wallpaper: initialWallpaper, hasOriginalLook }: {
  draft: Draft;
  wallpaper?: string;
  hasOriginalLook: boolean;
}) {
  const router = useRouter();
  const [saved, setSaved] = useState(initialDraft);
  const [draft, updateDraft] = useState(initialDraft);
  const [savedWallpaper, setSavedWallpaper] = useState(initialWallpaper);
  const [mode, setMode] = useState<'light' | 'dark'>(initialDraft.appearance === 'light' ? 'light' : 'dark');
  const [working, setWorking] = useState<'upload' | 'save'>();
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const { themeId, wallpaper, light, dark, ...fields } = draft;
  const image = useWallpaperPreview(wallpaper) ?? savedWallpaper;
  const settings: Partial<ThemeSettings> = Object.fromEntries(Object.entries(fields)
    .filter(([key, value]) => value !== saved[key as keyof typeof fields]));
  if (swatchKeys.some((key) => light[key] !== saved.light[key])) settings.light = light;
  if (swatchKeys.some((key) => dark[key] !== saved.dark[key])) settings.dark = dark;
  const dirty = Boolean(wallpaper) || Object.keys(settings).length > 0;

  function field<Key extends keyof Draft>(key: Key, value: Draft[Key]) {
    updateDraft((previous) => ({ ...previous, [key]: value }));
    setNotice('');
  }

  async function chooseWallpaper(file?: File) {
    if (!file) return;
    setError('');
    setNotice('');
    setWorking('upload');
    try {
      field('wallpaper', await normalizeWallpaper(file));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '无法读取壁纸。');
    } finally {
      setWorking(undefined);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!dirty || working) return;
    setError('');
    setNotice('');
    setWorking('save');
    try {
      const body = new FormData();
      body.set('settings', JSON.stringify(settings));
      if (wallpaper) body.set('wallpaper', wallpaper.image, 'wallpaper.jpg');
      const response = await fetch(`/api/admin/gallery/${encodeURIComponent(themeId)}`, {
        method: 'PATCH',
        headers: { Accept: 'application/json' },
        body,
      });
      const result: { settings?: Partial<ThemeSettings>; wallpaper?: string; error?: string } | undefined
        = await response.json().catch(() => undefined);
      if (!response.ok || !result?.settings) {
        throw new Error(result?.error || (response.ok ? '主题设置保存失败，请重试。' : `主题设置保存失败（HTTP ${response.status}）。`));
      }
      const published = { ...draft, ...result.settings, wallpaper: undefined };
      updateDraft(published);
      setSaved(published);
      if (result.wallpaper) setSavedWallpaper(result.wallpaper);
      setNotice('主题设置已保存。');
      router.refresh();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '主题设置保存失败，请重试。');
    } finally {
      setWorking(undefined);
    }
  }

  return (
    <form className="studio-grid" onSubmit={save}>
      <section className="preview-section" aria-labelledby="preview-title">
        <WorkspacePreview draft={draft} image={image} mode={mode} onModeChange={setMode} />
        {!hasOriginalLook && <p className="muted small preview-note">暂时无法读取原主题包，预览会补用默认配色。</p>}
      </section>
      <div className="studio-controls">
        <ThemeAppearanceFields draft={draft} field={field} mode={mode} onModeChange={setMode} onWallpaper={chooseWallpaper}
          hasWallpaper={Boolean(image)} disabled={Boolean(working)} uploading={working === 'upload'} gallery />
        <section className="panel controls" aria-labelledby="theme-details-title">
          <h2 id="theme-details-title">主题资料</h2>
          <ThemeDetailsFields draft={draft} field={field} disabled={Boolean(working)} />
        </section>
        <div className="actions">
          <button className="button primary" type="submit" disabled={!dirty || Boolean(working)}>
            {working === 'save' ? '正在保存…' : '保存设置'}
          </button>
          <span className="muted small" role="status">{notice}</span>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
      </div>
    </form>
  );
}
