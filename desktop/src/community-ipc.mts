import { createHash } from 'node:crypto';
import { createConnection, type Socket } from 'node:net';
import { homedir } from 'node:os';
import { resolve } from 'node:path';
import { profile } from './antigravity.mjs';
import { isInstalledThemeId } from './community-theme.mjs';
import { pluginId } from './preferences.mjs';
import { themeIdPattern } from './theme-assets.mjs';
import { sha256Pattern } from './theme-package.mjs';

const key = createHash('sha256').update(`${homedir()}\0${resolve(profile)}`.toLowerCase()).digest('hex').slice(0, 24);
export const sessionEndpoint = `\\\\.\\pipe\\${pluginId}-${key}`;

export interface ThemeRequest {
  id: string;
  digest?: string;
}

export interface ThemeApplication extends ThemeRequest {
  expires: number;
  reply: (error?: string) => void;
}

export function readApplication(input: string): ThemeRequest | undefined {
  const [id, digest, extra] = input.split(' ');
  if (!id || extra !== undefined || !themeIdPattern.test(id) || /[\r\n]/.test(input)) return;
  if (digest === undefined || (isInstalledThemeId(id) && sha256Pattern.test(digest))) return { id, digest };
}

export function receiveApplication(socket: Socket, queue: ThemeApplication[]): void {
  let input = '';
  socket.setEncoding('utf8');
  socket.setTimeout(20_000, () => socket.destroy());
  socket.on('error', () => socket.destroy());
  function receive(chunk: string) {
    input += chunk;
    if (input.length > 130) return void socket.destroy();
    if (!input.includes('\n')) return;
    socket.off('data', receive);
    const version = input.endsWith('\n') ? readApplication(input.slice(0, -1)) : undefined;
    for (let index = queue.length - 1; index >= 0; index--) {
      if (queue[index]!.expires < Date.now()) queue.splice(index, 1);
    }
    if (!version || queue.length >= 4) return void socket.end(JSON.stringify({ error: '无法接收主题安装请求。' }));
    queue.push({
      ...version, expires: Date.now() + 15_000,
      reply: (error) => socket.end(JSON.stringify({ error })),
    });
  }
  socket.on('data', receive);
}

export function forwardApplication(request: ThemeRequest): Promise<void> {
  return new Promise((resolve, reject) => {
    let output = '';
    const input = request.digest ? `${request.id} ${request.digest}` : request.id;
    const socket = createConnection(sessionEndpoint, () => socket.write(`${input}\n`));
    socket.setEncoding('utf8');
    socket.setTimeout(20_000, () => socket.destroy(new Error('等待 Antigravity 应用主题超时。')));
    socket.on('error', reject);
    socket.on('data', (chunk: string) => {
      output += chunk;
      if (output.length > 4096) socket.destroy(new Error('客户端返回的安装结果无效。'));
    });
    socket.on('end', () => {
      try {
        const result = JSON.parse(output) as { error?: string };
        if (result.error) reject(new Error(result.error));
        else resolve();
      } catch {
        reject(new Error('请重启 Antigravity，再试一次主题安装。'));
      }
    });
  });
}
