import type { ThemeOption } from './theme-assets.mjs';

export interface PickerState {
  selectedId: string;
  error?: string;
}

export const pickerWorld = 'AntigravitySkinPicker';
export const pickerBinding = '__antigravitySkinSelect';

export function installPicker(
  options: ThemeOption[],
  state: PickerState,
  binding: string,
  stylesheet: string,
): boolean {
  const global = globalThis as typeof globalThis & {
    __antigravitySkinSync?: (next: PickerState) => boolean;
    __antigravitySkinDispose?: () => void;
  };
  global.__antigravitySkinDispose?.();

  const marker = 'data-antigravity-skin-picker';
  document.querySelector(`[${marker}]`)?.remove();
  const host = document.createElement('div');
  host.setAttribute(marker, '');
  const shadow = host.attachShadow({ mode: 'closed' });
  const pickerSheet = new CSSStyleSheet();
  pickerSheet.replaceSync(stylesheet);
  shadow.adoptedStyleSheets = [pickerSheet];

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'trigger';
  button.setAttribute('aria-haspopup', 'dialog');
  button.setAttribute('aria-controls', 'antigravity-skin-panel');
  button.setAttribute('aria-expanded', 'false');
  const icon = document.createElement('span');
  icon.className = 'icon';
  icon.setAttribute('aria-hidden', 'true');
  button.append(icon, '主题');

  const dialog = document.createElement('dialog');
  dialog.id = 'antigravity-skin-panel';
  dialog.setAttribute('aria-labelledby', 'antigravity-skin-heading');
  const header = document.createElement('header');
  const title = document.createElement('h2');
  title.id = 'antigravity-skin-heading';
  title.textContent = '主题';
  const close = document.createElement('button');
  close.className = 'close';
  close.type = 'button';
  close.setAttribute('aria-label', '关闭主题面板');
  close.textContent = '×';
  header.append(title, close);

  const grid = document.createElement('div');
  grid.className = 'grid';
  grid.setAttribute('role', 'radiogroup');
  grid.setAttribute('aria-label', '选择主题');
  const status = document.createElement('p');
  status.setAttribute('role', 'status');
  const inputs = new Map<string, HTMLInputElement>();
  const previews: string[] = [];
  for (const { id, name, preview, accent, focusX, focusY } of options) {
    const card = document.createElement('label');
    card.className = 'card';
    const art = document.createElement('span');
    art.className = 'preview';
    art.setAttribute('aria-hidden', 'true');
    if (preview) {
      const bytes = Uint8Array.from(atob(preview), (character) => character.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bytes], { type: 'image/jpeg' }));
      previews.push(url);
      const image = document.createElement('img');
      image.alt = '';
      image.decoding = 'sync';
      image.src = url;
      image.style.objectPosition = `${(focusX ?? 0.5) * 100}% ${(focusY ?? 0.5) * 100}%`;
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
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = 'antigravity-skin-choice';
    input.value = id;
    inputs.set(id, input);
    footer.append(swatch, text, input);
    card.append(art, footer);
    grid.append(card);
  }
  dialog.append(header, grid, status);
  shadow.append(button, dialog);

  let current = state;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  function sync(next: PickerState): boolean {
    current = next;
    clearTimeout(timeout);
    timeout = undefined;
    grid.removeAttribute('aria-busy');
    const selected = inputs.get(next.selectedId);
    if (selected) selected.checked = true;
    status.textContent = next.error ?? '';
    return true;
  }

  grid.addEventListener('click', (event) => {
    const input = event.target;
    if (!(input instanceof HTMLInputElement)) return;
    if (!event.isTrusted || timeout !== undefined) {
      event.preventDefault();
      return;
    }
    if (input.value === current.selectedId) return;
    const select = (globalThis as unknown as Record<string, unknown>)[binding];
    if (typeof select !== 'function') {
      event.preventDefault();
      sync({ selectedId: current.selectedId, error: '主题插件未连接，请重新打开 Antigravity。' });
      return;
    }
    status.textContent = '';
    grid.setAttribute('aria-busy', 'true');
    timeout = setTimeout(() => {
      sync({ selectedId: current.selectedId, error: '主题切换超时，请重试。' });
    }, 15_000);
    select(input.value);
  });

  button.addEventListener('click', () => {
    dialog.showModal();
    button.setAttribute('aria-expanded', 'true');
    inputs.get(current.selectedId)?.focus();
  });
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', () => button.setAttribute('aria-expanded', 'false'));

  function mount(): void {
    if (host.isConnected) return;
    const nav = document.querySelector('[data-testid="sidebar-navigation-items"]');
    const anchor = document.querySelector('[role="navigation"][aria-label="Sidebar"] a[href="/customizations"]');
    const container = nav ?? anchor?.parentElement;
    if (!container || container.querySelector(`[${marker}]`)) return;
    container.append(host);
    button.setAttribute('aria-expanded', String(dialog.open));
  }
  const observer = new MutationObserver(mount);
  mount();
  observer.observe(document.documentElement, { childList: true, subtree: true });
  global.__antigravitySkinSync = sync;
  global.__antigravitySkinDispose = () => {
    observer.disconnect();
    clearTimeout(timeout);
    if (dialog.open) dialog.close();
    host.remove();
    for (const url of previews) URL.revokeObjectURL(url);
  };
  return sync(state);
}
