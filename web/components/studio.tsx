'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import type { LoginProvider } from '../lib/auth.mts';
import {
  blankDraft, exportTheme, normalizeWallpaper, restoreDraft, saveDraft, type Draft, type DraftInfo,
} from '../lib/studio.mts';
import { Login } from './login';
import { ThemeAppearanceFields, ThemeDetailsFields, useWallpaperPreview, WorkspacePreview } from './theme-editor';

export function Studio({ revision, signedIn, providers }: {
  revision?: DraftInfo; signedIn: boolean; providers: readonly LoginProvider[];
}) {
  const draftKey = revision?.themeId ?? 'new';
  const [draft, updateDraft] = useState(() => blankDraft(revision));
  const [ready, setReady] = useState(false);
  const [previewMode, setPreviewMode] = useState<'light' | 'dark'>('dark');
  const image = useWallpaperPreview(draft.wallpaper);
  const [working, setWorking] = useState<'upload' | 'export' | 'submit'>();
  const [permission, setPermission] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [draftStatus, setDraftStatus] = useState('');

  useEffect(() => {
    let cancelled = false;
    restoreDraft(draftKey).catch(() => {
      if (!cancelled) setDraftStatus('当前浏览器无法保存草稿');
      return undefined;
    }).then((local) => {
      if (cancelled) return;
      const initial = local ?? blankDraft(revision);
      updateDraft({ ...initial, themeId: initial.themeId || `community-${crypto.randomUUID()}` });
      setPreviewMode(initial.appearance === 'light' ? 'light' : 'dark');
      setReady(true);
    });
    return () => { cancelled = true; };
  }, [draftKey, revision]);

  useEffect(() => {
    if (!ready) return;
    const timer = window.setTimeout(() => {
      void saveDraft(draftKey, draft).then(() => setDraftStatus('草稿已保存到此设备')).catch(() => setDraftStatus('当前浏览器无法保存草稿'));
    }, 240);
    return () => window.clearTimeout(timer);
  }, [draft, draftKey, ready]);

  function field<Key extends keyof Draft>(key: Key, value: Draft[Key]) {
    updateDraft((previous) => ({ ...previous, [key]: value }));
  }

  async function handleWallpaper(file?: File) {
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

  async function download() {
    setError('');
    setNotice('');
    setWorking('export');
    try {
      const blob = await exportTheme(draft);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'Antigravity-Theme.zip';
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 2500);
      setNotice('ZIP 已生成。可在 Windows 开始菜单打开「Antigravity Skin - 导入主题 ZIP」。');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '导出失败，请重试。');
    } finally {
      setWorking(undefined);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setNotice('');
    setWorking('submit');
    try {
      const zip = await exportTheme(draft);
      const body = new FormData();
      for (const key of ['author', 'description', 'source', 'license'] as const) body.set(key, draft[key]);
      if (permission) body.set('permission', 'confirmed');
      body.set('theme', zip, 'theme.zip');
      const response = await fetch('/api/submissions', {
        method: 'POST',
        headers: { Accept: 'application/json' },
        body,
      });
      const result = await response.json().catch(() => undefined);
      if (!response.ok || typeof result?.number !== 'number') {
        throw new Error(result?.error || (response.ok ? '投稿失败，请重试。' : `投稿失败（HTTP ${response.status}）。`));
      }
      setPermission(false);
      setNotice(`版本 ${result.number} 已提交审核。`);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '投稿失败，请重试。');
    } finally {
      setWorking(undefined);
    }
  }

  return (
    <div className="studio-grid">
      <section className="preview-section" aria-labelledby="preview-title">
        <WorkspacePreview draft={draft} image={image} mode={previewMode} onModeChange={setPreviewMode} />
        <p className="muted small preview-note">{image ? '预览展示壁纸焦点、蒙层和工作区配色。' : '当前使用默认 Antigravity 皮肤，上传壁纸后可预览自定义效果并导出。'}</p>
        <section className="studio-actions panel" aria-labelledby="export-title">
          <div>
            <h2 id="export-title">保存到本机</h2>
            <p className="muted small" aria-live="polite">{draftStatus || '草稿会自动保存在此设备。'}</p>
          </div>
          <button className="button primary" type="button" disabled={!ready || Boolean(working)} onClick={download}>
            {working === 'export' ? '正在导出…' : '导出主题 ZIP'}
          </button>
        </section>
        {notice && <p className="notice" role="status">{notice} {signedIn && <Link href="/account">我的投稿</Link>}</p>}
        {error && <p className="error" role="alert">{error}</p>}
      </section>
      <div className="studio-controls">
        <ThemeAppearanceFields draft={draft} field={field} mode={previewMode} onModeChange={setPreviewMode}
          onWallpaper={handleWallpaper} hasWallpaper={Boolean(image)} disabled={!ready} uploading={working === 'upload'}
          uploadDisabled={Boolean(working)}
          actions={!revision && ready && (
            <button type="button" className="text-button" disabled={Boolean(working)} onClick={() => {
              if (!draft.name && !draft.wallpaper || window.confirm('新建另一套主题草稿？')) {
                updateDraft({ ...blankDraft(), themeId: `community-${crypto.randomUUID()}` });
                setPermission(false);
                setError('');
                setNotice('');
              }
            }}>新建草稿</button>
          )} />
        <form className="panel controls" onSubmit={submit} aria-labelledby="submit-title">
          <h2 id="submit-title">投稿到社区</h2>
          <ThemeDetailsFields draft={draft} field={field} />
          <label className="check"><input type="checkbox" required checked={permission} onChange={(event) => setPermission(event.target.checked)} />
            我有权将这些素材作为公开主题分享。
          </label>
          {signedIn ? <button className="button primary" type="submit" disabled={!ready || Boolean(working)}>
            {working === 'submit' ? '正在提交…' : '提交审核'}
          </button> : providers.length ? <Login providers={providers} next={revision ? `/studio?theme=${revision.themeId}` : '/studio'}
            before={() => saveDraft(draftKey, draft).catch(() => undefined)} />
            : <p className="muted small">配置社区登录后即可投稿。工作室可直接导出 ZIP。</p>}
          {working === 'submit' && <p className="muted small" role="status">正在上传到审核队列。</p>}
        </form>
      </div>
    </div>
  );
}
