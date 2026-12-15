import type { ThemeOption } from './theme-assets.mjs';
import type { WallpaperKind } from './wallpaper-library.mjs';

export interface WallpaperOption {
  id: string;
  name: string;
  kind: WallpaperKind;
  previewUrl?: string;
  videoPreview?: boolean;
}

export interface WallpaperDiscovery {
  source: 'address' | 'scan';
  options: WallpaperOption[];
  skipped?: number;
}

export interface PickerState {
  selectedId: string;
  hiddenBuiltIns: string[];
  imported: ThemeOption[];
  discovery?: WallpaperDiscovery;
  receipt?: string;
  error?: string;
}

export type PickerUpdate = Omit<PickerState, 'imported'> & { imported?: ThemeOption[] };

type PickerAction =
  | { action: 'select' | 'import' | 'delete' | 'restore'; id: string }
  | { action: 'scan' }
  | { action: 'address'; address: string; kind?: WallpaperKind };

export type PickerRequest = PickerAction & { ticket: string };
export const pickerWorld = 'AntigravitySkinPicker';
export const pickerBinding = '__antigravitySkinSelect';

export function installPicker(
  options: ThemeOption[], defaultId: string, state: PickerUpdate, binding: string, stylesheet: string,
): boolean {
  const global = globalThis as typeof globalThis & {
    __antigravitySkinSync?: (next: PickerUpdate) => boolean;
    __antigravitySkinDispose?: () => void;
  };
  global.__antigravitySkinDispose?.();
  const marker = 'data-antigravity-skin-picker';
  document.querySelector(`[${marker}]`)?.remove();
  const host = document.createElement('div');
  host.setAttribute(marker, '');
  const shadow = host.attachShadow({ mode: 'closed' });
  try {
    const pickerSheet = new CSSStyleSheet();
    pickerSheet.replaceSync(stylesheet);
    shadow.adoptedStyleSheets = [pickerSheet];
  } catch {
    const style = document.createElement('style');
    style.textContent = stylesheet;
    shadow.append(style);
  }

  function button(label: string, className?: string): HTMLButtonElement {
    const element = document.createElement('button');
    element.type = 'button';
    element.textContent = label;
    if (className) element.className = className;
    return element;
  }

  function grid(label: string, className = 'grid'): HTMLDivElement {
    const element = document.createElement('div');
    element.className = className;
    element.setAttribute('role', 'radiogroup');
    element.setAttribute('aria-label', label);
    return element;
  }

  const trigger = button('主题', 'trigger');
  trigger.setAttribute('aria-haspopup', 'dialog');
  trigger.setAttribute('aria-controls', 'antigravity-skin-panel');
  trigger.setAttribute('aria-expanded', 'false');
  const icon = document.createElement('span');
  icon.className = 'icon';
  icon.setAttribute('aria-hidden', 'true');
  trigger.prepend(icon);

  const dialog = document.createElement('dialog');
  dialog.id = 'antigravity-skin-panel';
  dialog.setAttribute('aria-labelledby', 'antigravity-skin-heading');
  const header = document.createElement('header');
  const title = document.createElement('h2');
  title.id = 'antigravity-skin-heading';
  title.textContent = '主题';
  const headerActions = document.createElement('div');
  headerActions.className = 'actions';
  const manage = button('管理主题', 'action');
  manage.setAttribute('aria-pressed', 'false');
  const importToggle = button('导入壁纸', 'action');
  importToggle.setAttribute('aria-controls', 'antigravity-skin-import');
  importToggle.setAttribute('aria-expanded', 'false');
  const close = button('×', 'close');
  close.setAttribute('aria-label', '关闭主题面板');
  headerActions.append(manage, importToggle, close);
  header.append(title, headerActions);
  const status = document.createElement('p');
  status.setAttribute('role', 'status');
  status.className = 'status';

  const themeLists = document.createElement('div');
  const bundled = grid('选择主题');
  const custom = document.createElement('section');
  const customTitle = document.createElement('h3');
  customTitle.textContent = '我的主题与壁纸';
  const customGrid = grid('我的主题与壁纸');
  custom.append(customTitle, customGrid);
  themeLists.append(bundled, custom);

  const importer = document.createElement('section');
  importer.id = 'antigravity-skin-import';
  importer.className = 'importer';
  importer.hidden = true;
  const form = document.createElement('form');
  const addressLabel = document.createElement('label');
  addressLabel.htmlFor = 'antigravity-skin-address';
  addressLabel.textContent = '壁纸地址';
  const address = document.createElement('input');
  address.id = addressLabel.htmlFor;
  address.type = 'text';
  address.maxLength = 4096;
  address.placeholder = '本地路径、HTTPS 链接或创意工坊 ID';
  address.autocomplete = 'off';
  address.spellcheck = false;
  const format = document.createElement('select');
  format.setAttribute('aria-label', '地址类型');
  for (const [value, label] of [['', '自动识别'], ['image', '图片'], ['video', '视频'], ['web', '网页']] as const) {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = label;
    format.append(option);
  }
  const formActions = document.createElement('div');
  formActions.className = 'actions';
  const resolveAddress = button('预览地址', 'action');
  resolveAddress.type = 'submit';
  const scan = button('扫描 Wallpaper Engine', 'action');
  formActions.append(resolveAddress, scan);
  const addressRow = document.createElement('div');
  addressRow.className = 'address-row';
  addressRow.append(address, format);
  form.append(addressLabel, addressRow, formActions);

  const results = document.createElement('div');
  results.className = 'discovery';
  results.hidden = true;
  const summary = document.createElement('p');
  summary.className = 'scan-summary';
  const filter = document.createElement('input');
  filter.type = 'search';
  filter.placeholder = '搜索壁纸';
  filter.setAttribute('aria-label', '搜索扫描结果');
  const candidates = grid('选择要导入的壁纸', 'grid candidate-grid');
  const resultActions = document.createElement('div');
  resultActions.className = 'result-actions';
  const pagination = document.createElement('div');
  pagination.className = 'actions';
  const previous = button('上一页', 'action');
  const next = button('下一页', 'action');
  const pageLabel = document.createElement('span');
  pagination.append(previous, pageLabel, next);
  const apply = button('导入并应用', 'action primary-action');
  resultActions.append(pagination, apply);
  results.append(summary, filter, candidates, resultActions);
  importer.append(form, results);
  dialog.append(header, status, importer, themeLists);

  const confirmation = document.createElement('dialog');
  confirmation.className = 'confirmation';
  const confirmationTitle = document.createElement('h2');
  confirmationTitle.id = 'antigravity-skin-confirmation-title';
  const confirmationText = document.createElement('p');
  confirmationText.id = 'antigravity-skin-confirmation-text';
  confirmation.setAttribute('aria-labelledby', confirmationTitle.id);
  confirmation.setAttribute('aria-describedby', confirmationText.id);
  const confirmationActions = document.createElement('div');
  confirmationActions.className = 'actions';
  const cancel = button('取消', 'action');
  cancel.autofocus = true;
  const confirm = button('删除', 'action');
  confirmationActions.append(cancel, confirm);
  confirmation.append(confirmationTitle, confirmationText, confirmationActions);
  shadow.append(trigger, dialog, confirmation);

  const labels = { image: '图片', video: '视频', web: '网页' };
  interface ThemeCard {
    container: HTMLElement;
    input: HTMLInputElement;
    control?: HTMLButtonElement;
    name: string;
  }
  const themeCards = new Map<string, ThemeCard>();
  const importedCards = new Map<string, ThemeCard>();
  const builtInPreviews: string[] = [];
  const importedPreviews: string[] = [];
  const pageSize = 16;
  let current = state;
  let managing = false;
  let confirming: { id: string; builtIn: boolean } | undefined;
  let discovery: WallpaperDiscovery | undefined;
  let candidateId: string | undefined;
  let page = 0;
  let pending: { ticket: string; action: PickerAction['action']; timer: ReturnType<typeof setTimeout> } | undefined;

  function artUrl(preview: string, urls: string[]): string {
    const bytes = Uint8Array.from(atob(preview), (character) => character.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: 'image/jpeg' }));
    urls.push(url);
    return url;
  }

  function card(
    { id, name, kind, accent, focusX, focusY }: ThemeOption, url: string | undefined, group: string, videoPreview = false,
  ) {
    const card = document.createElement('label');
    card.className = 'card';
    const art = document.createElement('span');
    art.className = 'preview';
    art.setAttribute('aria-hidden', 'true');
    if (url && videoPreview) {
      const video = document.createElement('video');
      video.preload = 'metadata';
      video.muted = true;
      video.playsInline = true;
      video.addEventListener('error', () => { video.remove(); art.classList.add('default-preview'); }, { once: true });
      video.src = url;
      art.append(video);
    } else if (url) {
      const image = new Image();
      image.alt = '';
      image.decoding = 'async';
      image.loading = 'lazy';
      image.referrerPolicy = 'no-referrer';
      image.style.objectPosition = `${(focusX ?? .5) * 100}% ${(focusY ?? .5) * 100}%`;
      image.addEventListener('error', () => { image.remove(); art.classList.add('default-preview'); }, { once: true });
      image.src = url;
      art.append(image);
    } else {
      art.classList.add('default-preview');
    }
    const footer = document.createElement('span');
    footer.className = 'card-footer';
    const swatch = document.createElement('span');
    swatch.className = 'swatch';
    swatch.setAttribute('aria-hidden', 'true');
    if (accent) swatch.style.setProperty('--swatch', accent);
    const text = document.createElement('span');
    text.textContent = name;
    text.title = name;
    if (kind) {
      const caption = document.createElement('small');
      caption.textContent = labels[kind];
      text.append(caption);
    }
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = group;
    input.value = id;
    footer.append(swatch, text, input);
    card.append(art, footer);
    return { card, input };
  }

  function addThemes(
    choices: ThemeOption[], parent: HTMLElement, cards: Map<string, ThemeCard>, urls: string[], builtIn: boolean,
  ) {
    for (const option of choices) {
      const { id, name, preview } = option;
      const entry = card(option, preview ? artUrl(preview, urls) : undefined, 'antigravity-skin-choice');
      if (id === defaultId) {
        cards.set(id, { container: entry.card, input: entry.input, name });
        parent.append(entry.card);
        continue;
      }
      const container = document.createElement('div');
      container.className = 'managed-card';
      const control = button('', 'action theme-action');
      control.addEventListener('click', (event) => {
        if (!event.isTrusted || !managing || pending) return;
        if (builtIn && current.hiddenBuiltIns.includes(id)) {
          send({ action: 'restore', id }, '正在恢复主题…');
          return;
        }
        confirming = { id, builtIn };
        confirmationTitle.textContent = builtIn ? '隐藏主题？' : option.kind ? '删除壁纸？' : '删除主题？';
        const consequence = builtIn ? '将从主题列表隐藏，可在管理主题中恢复。' : '将从「我的主题与壁纸」中删除。';
        const fallback = current.selectedId === id ? ' 当前外观将切回 Antigravity 默认。' : '';
        confirmationText.textContent = `「${name}」${consequence}${fallback}`;
        confirm.textContent = builtIn ? '隐藏' : '删除';
        confirm.classList.toggle('danger-action', !builtIn);
        confirmation.showModal();
      });
      container.append(entry.card, control);
      cards.set(id, { container, input: entry.input, control, name });
      parent.append(container);
    }
  }
  addThemes(options, bundled, themeCards, builtInPreviews, true);

  function setThemeAction({ control, name }: ThemeCard, label: string) {
    if (!control) return;
    control.textContent = label;
    control.setAttribute('aria-label', `${label}「${name}」`);
  }

  function updateManagement() {
    for (const [id, entry] of themeCards) {
      if (!entry.control) continue;
      const hidden = current.hiddenBuiltIns.includes(id);
      entry.container.toggleAttribute('data-hidden-theme', hidden);
      entry.input.disabled = hidden;
      setThemeAction(entry, hidden ? '恢复' : '隐藏');
    }
    for (const entry of importedCards.values()) setThemeAction(entry, '删除');
  }

  function setManaging(enabled: boolean) {
    managing = enabled;
    manage.setAttribute('aria-pressed', String(enabled));
    themeLists.toggleAttribute('data-managing', enabled);
  }

  function selectedInput() {
    return (themeCards.get(current.selectedId) ?? importedCards.get(current.selectedId))?.input;
  }

  function showImport(show: boolean) {
    importer.hidden = !show;
    themeLists.hidden = show;
    manage.hidden = show;
    importToggle.textContent = show ? '返回主题' : '导入壁纸';
    importToggle.setAttribute('aria-expanded', String(show));
    if (show) address.focus();
    else selectedInput()?.focus();
  }

  function renderCandidates() {
    const needle = filter.value.trim().toLowerCase();
    const matches = discovery?.options.filter(({ name, id }) =>
      name.toLowerCase().includes(needle) || id.includes(needle)) ?? [];
    const pages = Math.max(1, Math.ceil(matches.length / pageSize));
    page = Math.min(page, pages - 1);
    candidates.replaceChildren();
    for (const option of matches.slice(page * pageSize, (page + 1) * pageSize)) {
      const entry = card(option, option.previewUrl, 'antigravity-skin-candidate', option.videoPreview);
      entry.input.checked = option.id === candidateId;
      candidates.append(entry.card);
    }
    apply.disabled = Boolean(pending) || !candidateId;
    pagination.hidden = pages === 1;
    pageLabel.textContent = `${page + 1} / ${pages}`;
    previous.disabled = page === 0;
    next.disabled = page >= pages - 1;
    summary.textContent = discovery?.source === 'scan'
      ? `${needle ? `匹配 ${matches.length} 张` : `找到 ${matches.length} 张壁纸`}${discovery.skipped ? `，跳过 ${discovery.skipped} 项` : ''}。`
      : '确认后将此壁纸加到主题列表。';
    if (!matches.length && !needle) summary.textContent += ' 请在 Steam 下载壁纸后重试，或直接输入壁纸路径。';
  }

  function busy() {
    const active = Boolean(pending);
    themeLists.setAttribute('aria-busy', String(active));
    importer.setAttribute('aria-busy', String(active));
    address.disabled = active;
    format.disabled = active;
    resolveAddress.disabled = active;
    scan.disabled = active;
    apply.disabled = active || !candidateId;
    for (const control of themeLists.querySelectorAll<HTMLButtonElement>('.theme-action')) control.disabled = active;
  }

  function sync(nextState: PickerUpdate): boolean {
    current = nextState;
    const finished = pending && nextState.receipt === pending.ticket ? pending : undefined;
    if (finished) {
      clearTimeout(finished.timer);
      pending = undefined;
    }
    if (nextState.imported) {
      customGrid.replaceChildren();
      importedCards.clear();
      for (const url of importedPreviews.splice(0)) URL.revokeObjectURL(url);
      addThemes(nextState.imported, customGrid, importedCards, importedPreviews, false);
      custom.hidden = nextState.imported.length === 0;
    }
    updateManagement();
    if (confirmation.open && confirming && (current.hiddenBuiltIns.includes(confirming.id)
      || (!themeCards.has(confirming.id) && !importedCards.has(confirming.id)))) confirmation.close();
    const selected = selectedInput();
    if (selected) selected.checked = true;
    if (nextState.discovery) {
      discovery = nextState.discovery;
      candidateId = discovery.source === 'address' ? discovery.options[0]?.id : undefined;
      filter.value = '';
      filter.hidden = discovery.source !== 'scan' || discovery.options.length <= pageSize;
      page = 0;
      results.hidden = false;
      renderCandidates();
    }
    if (finished || !pending) status.textContent = nextState.error ?? '';
    if (finished?.action === 'import' && !nextState.error && dialog.open) showImport(false);
    busy();
    if ((finished?.action === 'delete' || finished?.action === 'restore') && dialog.open && !manage.hidden) {
      manage.focus({ preventScroll: true });
    }
    return true;
  }

  function send(action: PickerAction, message: string) {
    if (pending) return;
    const request = (globalThis as unknown as Record<string, unknown>)[binding];
    if (typeof request !== 'function') {
      status.textContent = '主题插件未连接，请重新打开 Antigravity。';
      return;
    }
    const ticket = crypto.randomUUID();
    pending = {
      ticket, action: action.action,
      timer: setTimeout(() => {
        pending = undefined;
        busy();
        status.textContent = '操作超时，请重试。';
        const selected = selectedInput();
        if (selected) selected.checked = true;
      }, 25_000),
    };
    status.textContent = message;
    busy();
    request(JSON.stringify({ ...action, ticket }));
  }

  themeLists.addEventListener('click', (event) => {
    const input = event.target;
    if (!(input instanceof HTMLInputElement)) return;
    if (!event.isTrusted || pending) {
      event.preventDefault();
      return;
    }
    if (input.value !== current.selectedId || (current.error && importedCards.has(input.value))) {
      send({ action: 'select', id: input.value }, '正在切换主题…');
    }
  });
  function clearAddressPreview() {
    if (discovery?.source !== 'address') return;
    results.hidden = true;
    candidateId = undefined;
    busy();
  }
  address.addEventListener('input', clearAddressPreview);
  format.addEventListener('change', clearAddressPreview);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!event.isTrusted || pending) return;
    if (!address.value.trim()) {
      status.textContent = '请输入壁纸地址。';
      address.focus();
      return;
    }
    results.hidden = true;
    const kind = format.value as WallpaperKind | '';
    send({ action: 'address', address: address.value, kind: kind || undefined }, '正在读取壁纸…');
  });
  scan.addEventListener('click', (event) => {
    if (event.isTrusted && !pending) {
      results.hidden = true;
      send({ action: 'scan' }, '正在扫描 Wallpaper Engine 库…');
    }
  });
  candidates.addEventListener('change', (event) => {
    if (event.target instanceof HTMLInputElement && !pending) {
      candidateId = event.target.value;
      busy();
    }
  });
  filter.addEventListener('input', () => { page = 0; candidateId = undefined; renderCandidates(); });
  previous.addEventListener('click', () => { page -= 1; candidateId = undefined; renderCandidates(); });
  next.addEventListener('click', () => { page += 1; candidateId = undefined; renderCandidates(); });
  apply.addEventListener('click', (event) => {
    if (event.isTrusted && candidateId) send({ action: 'import', id: candidateId }, '正在加载并保存壁纸…');
  });

  trigger.addEventListener('click', () => {
    dialog.showModal();
    trigger.setAttribute('aria-expanded', 'true');
    showImport(!importer.hidden);
  });
  manage.addEventListener('click', () => setManaging(!managing));
  importToggle.addEventListener('click', () => showImport(importer.hidden));
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', () => {
    trigger.setAttribute('aria-expanded', 'false');
    setManaging(false);
  });
  cancel.addEventListener('click', () => confirmation.close());
  confirm.addEventListener('click', (event) => {
    if (!event.isTrusted || !confirming || pending) return;
    const { id, builtIn } = confirming;
    confirmation.close();
    send({ action: 'delete', id }, builtIn ? '正在隐藏主题…' : '正在删除主题…');
  });
  confirmation.addEventListener('close', () => {
    if (!confirmation.open) confirming = undefined;
  });

  const sidebarMarker = 'data-antigravity-skin-sidebar';
  const sidebarNavSelector = '[role="navigation"]:is([aria-label="Sidebar"], [data-agy-original-aria-label="Sidebar"])';
  let markedSidebar: Element | undefined;

  function markSidebar(element: Element | null | undefined): void {
    const nav = element?.closest('[role="navigation"]')
      ?? document.querySelector(sidebarNavSelector)
      ?? document.querySelector('[data-testid="conversation-list-sidebar"]')?.closest('[role="navigation"]')
      ?? undefined;
    if (markedSidebar && markedSidebar !== nav) {
      markedSidebar.removeAttribute(sidebarMarker);
      markedSidebar = undefined;
    }
    if (nav && nav.getAttribute(sidebarMarker) !== '1') nav.setAttribute(sidebarMarker, '1');
    markedSidebar = nav;
  }

  function isHorizontalRow(element: Element): boolean {
    try {
      const style = getComputedStyle(element);
      return (style.display === 'flex' || style.display === 'inline-flex') && !style.flexDirection.startsWith('column');
    } catch {
      return false;
    }
  }

  function findNavContainer(): Element | null {
    const nav = document.querySelector('[data-testid="sidebar-navigation-items"]');
    if (nav) return nav;
    const anchor = document.querySelector(
      `${sidebarNavSelector} a[href="/customizations"], a[href="/customizations"], `
      + '[role="navigation"] a[href="/automations"], [data-testid="agy-management-trigger"]',
    );
    if (anchor?.parentElement) {
      let current: Element = anchor;
      let parent: Element | null = current.parentElement;
      while (parent && parent !== document.body && parent !== document.documentElement && isHorizontalRow(parent)) {
        current = parent;
        parent = current.parentElement;
      }
      if (parent && parent !== document.body && parent !== document.documentElement) return parent;
    }
    return document.querySelector(sidebarNavSelector)
      ?? document.querySelector('[data-testid="conversation-list-sidebar"]')?.closest('[role="navigation"]')
      ?? null;
  }

  function mount(): void {
    const container = host.isConnected ? host.parentElement : findNavContainer();
    markSidebar(container);
    if (host.isConnected || !container || container.querySelector(`[${marker}]`)) return;
    container.append(host);
    trigger.setAttribute('aria-expanded', String(dialog.open));
  }
  const observer = new MutationObserver(mount);
  mount();
  observer.observe(document.documentElement, { childList: true, subtree: true });
  global.__antigravitySkinSync = sync;
  global.__antigravitySkinDispose = () => {
    observer.disconnect();
    clearTimeout(pending?.timer);
    if (confirmation.open) confirmation.close();
    if (dialog.open) dialog.close();
    markedSidebar?.removeAttribute(sidebarMarker);
    markedSidebar = undefined;
    host.remove();
    for (const url of [...builtInPreviews, ...importedPreviews]) URL.revokeObjectURL(url);
  };
  return sync(state);
}
