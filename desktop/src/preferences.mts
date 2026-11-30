import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { customProfile } from './antigravity.mjs';
import { themeIdPattern } from './theme-assets.mjs';

export const pluginId = 'antigravity-skin';
const profileKey = customProfile
  ? `-${createHash('sha256').update(resolve(customProfile).toLowerCase()).digest('hex').slice(0, 20)}`
  : '';
const data = join(homedir(), '.gemini', 'antigravity', 'plugin_data', pluginId);
const file = join(data, `theme-selection${profileKey}.json`);

export async function readSelection(source: string | URL = file): Promise<string | undefined> {
  try {
    const value: unknown = JSON.parse(await readFile(source, 'utf8'));
    if (typeof value === 'string' && themeIdPattern.test(value)) return value;
  } catch {
    return undefined;
  }
}

export async function saveSelection(id: string): Promise<void> {
  await mkdir(data, { recursive: true });
  const temporary = join(data, `.theme-selection-${randomUUID()}.tmp`);
  try {
    await writeFile(temporary, `${JSON.stringify(id)}\n`, { flag: 'wx' });
    await rename(temporary, file);
  } finally {
    await unlink(temporary).catch(() => undefined);
  }
}
