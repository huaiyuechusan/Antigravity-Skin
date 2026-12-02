'use client';

import Link from 'next/link';
import { useEffect, useState, type CSSProperties, type FormEvent } from 'react';
import {
  blankDraft, exportTheme, normalizeWallpaper, restoreDraft, saveDraft, type Draft, type DraftInfo, type Swatches,
} from '../lib/studio.mts';
import { Login } from './login';
import type { LoginProvider } from '../lib/auth.mts';

const colorLabels: Record<keyof Swatches, string> = { background: '背景', panel: '面板', accent: '强调色', text: '文字' };

export function Studio({ revision, signedIn, providers, sample }: {
  revision?: DraftInfo; signedIn: boolean; providers: readonly LoginProvider[]; sample?: string;
}) {
  const draftKey = revision?.themeId ?? 'new';
  const [draft, updateDraft] = useState(() => blankDraft(revision));
  const [ready, setReady] = useState(false);
  const [previewMode, setPreviewMode] = useState<'light' | 'dark'>('dark');
  const [image, setImage] = useState<string>();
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

  useEffect(() => {
    const url = draft.wallpaper && URL.createObjectURL(draft.wallpaper.image);
    setImage(url);
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [draft.wallpaper]);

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
      const response = await fetch('/api/submissions', { method: 'POST', body });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || '投稿失败，请重试。');
      setPermission(false);
      setNotice(`版本 ${result.number} 已提交审核。`);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '投稿失败，请重试。');
    } finally {
      setWorking(undefined);
    }
  }

  const shown = image ?? sample;
  const swatches = draft[previewMode];
  const style = {
    '--preview-panel': swatches.panel, '--preview-base': swatches.background,
    '--preview-text': swatches.text, '--preview-accent': swatches.accent, '--preview-overlay': draft.overlay,
    '--preview-focus': `${draft.focusX * 100}% ${draft.focusY * 100}%`,
  } as CSSProperties;

  return (
    <div className="studio-grid">
      <section className="preview-section" aria-labelledby="preview-title">
        <div className="section-heading">
          <h2 id="preview-title">实时预览</h2>
          <div className="segmented" aria-label="预览外观">
            <button type="button" aria-pressed={previewMode === 'light'} onClick={() => setPreviewMode('light')}>浅色</button>
            <button type="button" aria-pressed={previewMode === 'dark'} onClick={() => setPreviewMode('dark')}>深色</button>
          </div>
        </div>
        <div className="workspace-preview" style={style}>
          <div className="workspace-bar"><span aria-hidden="true">● ● ●</span><span>Antigravity</span></div>
          <div className="workspace-body">
            {shown && <img src={shown} alt="" />}
            <div className="workspace-side"><strong>工作区</strong><span>项目文件</span><span>会话</span><span>主题</span></div>
            <div className="workspace-chat"><div><strong>欢迎回来</strong><span>今天想做些什么？</span></div><div className="workspace-composer">输入消息 <span aria-hidden="true">↑</span></div></div>
          </div>
        </div>
        <p className="muted small preview-note">{image ? '预览展示壁纸焦点、蒙层和工作区配色。' : '当前使用示例背景。上传壁纸后可以导出。'}</p>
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
        <section className="panel controls" aria-labelledby="wallpaper-title">
          <div className="section-heading">
            <h2 id="wallpaper-title">壁纸和配色</h2>
            {!revision && ready && <button type="button" className="text-button" disabled={Boolean(working)} onClick={() => {
              if (!draft.name && !draft.wallpaper || window.confirm('新建另一套主题草稿？')) {
                updateDraft({ ...blankDraft(), themeId: `community-${crypto.randomUUID()}` });
                setPermission(false);
                setError('');
                setNotice('');
              }
            }}>新建草稿</button>}
          </div>
          <label className="field">主题名称 <input value={draft.name} maxLength={80} disabled={!ready}
            onChange={(event) => field('name', event.target.value)} placeholder="给这套主题起个名字" /></label>
          <label className="file-field">
            <span>{working === 'upload' ? '正在处理图片…' : image ? '更换壁纸' : '上传壁纸'}</span>
            <small>PNG、JPEG、WebP · 最大 16 MiB</small>
            <input aria-label="上传壁纸" type="file" accept="image/png,image/jpeg,image/webp" disabled={!ready || Boolean(working)}
              onChange={(event) => { void handleWallpaper(event.target.files?.[0]); event.target.value = ''; }} />
          </label>
          <div className="ranges">
            {([['focusX', '水平焦点'], ['focusY', '垂直焦点'], ['overlay', '蒙层']] as const).map(([key, label]) => (
              <label key={key}><span>{label}</span><input type="range" min="0" max="1" step="0.01" disabled={!ready}
                value={draft[key]} onChange={(event) => field(key, Number(event.target.value))} />
                <output>{Math.round(draft[key] * 100)}%</output>
              </label>
            ))}
          </div>
          <label className="field">客户端外观
            <select value={draft.appearance} disabled={!ready} onChange={(event) => {
              const appearance = event.target.value as Draft['appearance'];
              field('appearance', appearance);
              if (appearance !== 'auto') setPreviewMode(appearance);
            }}>
              <option value="auto">跟随 Antigravity</option><option value="light">浅色</option><option value="dark">深色</option>
            </select>
          </label>
          <fieldset className="color-grid">
            <legend>{previewMode === 'dark' ? '深色配色' : '浅色配色'}</legend>
            {(Object.keys(colorLabels) as (keyof Swatches)[]).map((key) => (
              <label key={key}>
                <input type="color" aria-label={colorLabels[key]} value={swatches[key]} disabled={!ready}
                  onChange={(event) => field(previewMode, { ...swatches, [key]: event.target.value })} />
                <span>{colorLabels[key]}<code>{swatches[key]}</code></span>
              </label>
            ))}
          </fieldset>
        </section>
        <form className="panel controls" onSubmit={submit} aria-labelledby="submit-title">
          <h2 id="submit-title">投稿到社区</h2>
          <label className="field">署名<input required maxLength={80} value={draft.author} onChange={(event) => field('author', event.target.value)} /></label>
          <label className="field">主题介绍<textarea rows={2} maxLength={1600} value={draft.description} onChange={(event) => field('description', event.target.value)} /></label>
          <label className="field">素材来源<input required maxLength={500} value={draft.source}
            onChange={(event) => field('source', event.target.value)} placeholder="原创或素材来源链接" /></label>
          <label className="field">作品许可<input required maxLength={100} value={draft.license}
            onChange={(event) => field('license', event.target.value)} placeholder="如 CC BY 4.0" /></label>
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
