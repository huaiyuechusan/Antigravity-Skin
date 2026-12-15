import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { customProfile } from './antigravity.mjs';
import { defaultTheme, themeIdPattern } from './theme-assets.mjs';

export const pluginId = 'antigravity-skin';
const profileKey = customProfile
  ? `-${createHash('sha256').update(resolve(customProfile).toLowerCase()).digest('hex').slice(0, 20)}`
  : '';
export const pluginData = join(homedir(), '.gemini', 'antigravity', 'plugin_data', pluginId);
const file = join(pluginData, `theme-selection${profileKey}.json`);
const hiddenBuiltInsFile = join(pluginData, `hidden-themes${profileKey}.json`);
export const wallpaperData = join(pluginData, `wallpapers${profileKey}`);
export const communityThemeData = join(pluginData, `community-themes${profileKey}`);

export async function readSelection(source: string | URL = file): Promise<string | undefined> {
  try {
    const value: unknown = JSON.parse(await readFile(source, 'utf8'));
    if (typeof value === 'string' && themeIdPattern.test(value)) return value;
  } catch {
    return undefined;
  }
}

export async function readHiddenBuiltIns(): Promise<string[]> {
  try {
    const value: unknown = JSON.parse(await readFile(hiddenBuiltInsFile, 'utf8'));
    if (Array.isArray(value)) {
      return [...new Set(value.filter((id): id is string =>
        typeof id === 'string' && id !== defaultTheme.id && themeIdPattern.test(id)))];
    }
  } catch {
    return [];
  }
  return [];
}

export async function writePreference(path: string, content: Buffer | string): Promise<void> {
  const directory = dirname(path);
  await mkdir(directory, { recursive: true });
  const temporary = join(directory, `.antigravity-skin-${randomUUID()}.tmp`);
  try {
    await writeFile(temporary, content, { flag: 'wx' });
    for (let attempt = 0; ; attempt += 1) {
      try {
        await rename(temporary, path);
        break;
      } catch (error) {
        const code = (error as NodeJS.ErrnoException | undefined)?.code;
        if (attempt >= 4 || (code !== 'EPERM' && code !== 'EBUSY' && code !== 'EACCES')) throw error;
        await delay(50);
      }
    }
  } finally {
    await unlink(temporary).catch(() => undefined);
  }
}

export async function saveSelection(id: string): Promise<void> {
  await writePreference(file, `${JSON.stringify(id)}\n`);
}

export async function saveHiddenBuiltIns(ids: string[]): Promise<void> {
  await writePreference(hiddenBuiltInsFile, `${JSON.stringify(ids)}\n`);
}
