import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { customProfile } from './antigravity.mjs';
import { themeIdPattern } from './theme-assets.mjs';

export const pluginId = 'antigravity-skin';
const profileKey = customProfile
  ? `-${createHash('sha256').update(resolve(customProfile).toLowerCase()).digest('hex').slice(0, 20)}`
  : '';
export const pluginData = join(homedir(), '.gemini', 'antigravity', 'plugin_data', pluginId);
const file = join(pluginData, `theme-selection${profileKey}.json`);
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

export async function writePreference(path: string, content: Buffer | string): Promise<void> {
  const directory = dirname(path);
  await mkdir(directory, { recursive: true });
  const temporary = join(directory, `.antigravity-skin-${randomUUID()}.tmp`);
  try {
    await writeFile(temporary, content, { flag: 'wx' });
    await rename(temporary, path);
  } finally {
    await unlink(temporary).catch(() => undefined);
  }
}

export async function saveSelection(id: string): Promise<void> {
  await writePreference(file, `${JSON.stringify(id)}\n`);
}
