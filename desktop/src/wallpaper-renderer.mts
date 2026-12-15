import type { WallpaperMedia } from './wallpaper-media.mjs';

export interface StagedWallpaper {
  error?: string;
  poster?: string;
}

interface WallpaperLayer {
  id: string;
  dispose(): void;
  show(): void;
}

interface WallpaperRenderer {
  stage(id: string, media: WallpaperMedia, capture: boolean, preview?: string): Promise<StagedWallpaper>;
  commit(id: string): boolean;
  discard(id: string): boolean;
  clear(): boolean;
}

export function syncThemeBodyMarker(enabled: boolean): void {
  const { body } = document;
  if (!body) return;
  const marker = 'data-antigravity-skin-hub';
  if (enabled) {
    if (body.getAttribute(marker) !== '1') body.setAttribute(marker, '1');
  } else {
    body.removeAttribute(marker);
  }
}

export function syncBrowserWallpaperMask(enabled: boolean): void {
  const scope = globalThis as typeof globalThis & { __antigravitySkinStopBrowserMask?: () => void };
  if (!enabled) {
    scope.__antigravitySkinStopBrowserMask?.();
    delete scope.__antigravitySkinStopBrowserMask;
    return;
  }
  if (scope.__antigravitySkinStopBrowserMask) return;

  const { body } = document;
  const browserHole = 'data-has-browser-hole';
  const property = '--skin-browser-wallpaper-mask';
  const solid = 'linear-gradient(#000, #000)';
  let frame: number | undefined;
  let previousMask = '';

  function repaint() {
    // The native browser is composited behind the workspace. Track its bounds during pane movement.
    const cutouts = [];
    for (const hole of body.querySelectorAll('[data-browser-hole]:not([data-browser-hole="false"])')) {
      const { left, top, right, bottom, width, height } = hole.getBoundingClientRect();
      if (!width || !height || getComputedStyle(hole).visibility === 'hidden') continue;
      const x = Math.floor(left);
      const y = Math.floor(top);
      cutouts.push(`${solid} ${x}px ${y}px / ${Math.ceil(right) - x}px ${Math.ceil(bottom) - y}px no-repeat`);
    }
    const mask = cutouts.length ? `${solid} subtract, ${cutouts.join(', ')}` : '';
    if (mask !== previousMask) {
      body.style.setProperty(property, mask);
      previousMask = mask;
    }
    frame = requestAnimationFrame(repaint);
  }

  function reset() {
    if (frame !== undefined) cancelAnimationFrame(frame);
    frame = undefined;
    body.style.removeProperty(property);
    previousMask = '';
  }

  function sync() {
    if (body.getAttribute(browserHole) !== 'true') reset();
    else if (frame === undefined) repaint();
  }

  const observer = new MutationObserver(sync);
  observer.observe(body, { attributeFilter: [browserHole] });
  scope.__antigravitySkinStopBrowserMask = () => {
    observer.disconnect();
    reset();
  };
  sync();
}

export function installWallpaperRenderer(): boolean {
  const scope = globalThis as typeof globalThis & { __antigravitySkinMedia?: WallpaperRenderer };
  if (scope.__antigravitySkinMedia) return true;
  let pending: WallpaperLayer | undefined;
  let active: WallpaperLayer | undefined;

  function poster(element: HTMLVideoElement | HTMLImageElement): string | undefined {
    const [width, height] = element instanceof HTMLVideoElement
      ? [element.videoWidth, element.videoHeight] : [element.naturalWidth, element.naturalHeight];
    if (!width || !height) return;
    try {
      const scale = Math.min(1, 480 / width, 320 / height);
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      canvas.getContext('2d')?.drawImage(element, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/jpeg', .8).split(',')[1];
    } catch {
      return undefined;
    }
  }

  async function stage(id: string, media: WallpaperMedia, capture: boolean, preview?: string): Promise<StagedWallpaper> {
    pending?.dispose();
    const layer = document.createElement('div');
    layer.setAttribute('data-antigravity-skin-wallpaper', id);
    layer.setAttribute('aria-hidden', 'true');
    layer.hidden = true;
    layer.inert = true;
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
    const element = media.kind === 'video' ? document.createElement('video')
      : media.kind === 'web' ? document.createElement('iframe') : new Image();
    let playFailed = false;
    if (element instanceof HTMLVideoElement) {
      element.muted = true;
      element.defaultMuted = true;
      element.playsInline = true;
      element.loop = true;
      element.preload = 'auto';
      if (media.local) element.crossOrigin = 'anonymous';
    } else if (element instanceof HTMLIFrameElement) {
      element.setAttribute('sandbox', 'allow-scripts');
      element.setAttribute('allow', "autoplay 'none'; microphone 'none'; camera 'none'; geolocation 'none'");
      element.setAttribute('credentialless', '');
      element.title = '网页壁纸';
      element.referrerPolicy = 'no-referrer';
      element.tabIndex = -1;
      element.setAttribute('data-antigravity-skin-wallpaper-frame', id);
    } else {
      element.referrerPolicy = 'no-referrer';
      element.alt = '';
      if (media.local) element.crossOrigin = 'anonymous';
    }
    layer.append(element);
    const ready = new Promise<boolean>((resolve) => {
      const eventName = element instanceof HTMLVideoElement ? 'loadeddata' : 'load';
      const timeout = setTimeout(failed, 5200);
      function loaded() { finish(true); }
      function failed() { finish(false); }
      function finish(ok: boolean) {
        clearTimeout(timeout);
        element.removeEventListener(eventName, loaded);
        element.removeEventListener('error', failed);
        resolve(ok);
      }
      element.addEventListener(eventName, loaded);
      element.addEventListener('error', failed);
    });
    function failed() {
      playFailed = true;
      layer.hidden = true;
    }
    function visibility() {
      const reduce = reducedMotion.matches && media.kind !== 'image';
      layer.hidden = playFailed || reduce;
      if (element instanceof HTMLVideoElement) {
        if (layer.hidden || document.hidden) element.pause();
        else void element.play().catch(failed);
      }
    }
    pending = {
      id,
      show() {
        element.addEventListener('error', failed);
        document.addEventListener('visibilitychange', visibility);
        reducedMotion.addEventListener('change', visibility);
        visibility();
      },
      dispose() {
        document.removeEventListener('visibilitychange', visibility);
        reducedMotion.removeEventListener('change', visibility);
        element.removeEventListener('error', failed);
        if (element instanceof HTMLVideoElement) {
          element.pause();
          element.removeAttribute('src');
          element.load();
        }
        layer.remove();
      },
    };
    element.src = media.url;
    document.body.prepend(layer);
    if (!await ready) {
      return { error: media.kind === 'video' ? '视频加载超时或编码不受支持。' : '壁纸资源无法加载。' };
    }
    if (!capture) return {};
    const captured = element instanceof HTMLIFrameElement ? undefined : poster(element);
    if (captured || !preview) return { poster: captured };
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.referrerPolicy = 'no-referrer';
    image.src = preview;
    const thumbnail = await new Promise<string | undefined>((resolve) => {
      const timeout = setTimeout(() => resolve(undefined), 650);
      void image.decode().then(() => poster(image), () => undefined).then((value) => {
        clearTimeout(timeout);
        resolve(value);
      });
    });
    return { poster: thumbnail };
  }

  scope.__antigravitySkinMedia = {
    stage,
    commit(id) {
      if (pending?.id !== id) return false;
      active?.dispose();
      active = pending;
      pending = undefined;
      active.show();
      return true;
    },
    discard(id) {
      if (pending?.id === id) {
        pending.dispose();
        pending = undefined;
      }
      return true;
    },
    clear() {
      pending?.dispose();
      active?.dispose();
      pending = undefined;
      active = undefined;
      return true;
    },
  };
  return true;
}
