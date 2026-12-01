import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema.mts';

function connect(url: string) {
  const configured = Number(process.env.DATABASE_POOL_SIZE ?? 4);
  const max = Number.isInteger(configured) && configured >= 1 && configured <= 12 ? configured : 4;
  return drizzle(postgres(url, { prepare: false, max, connect_timeout: 8, idle_timeout: 20 }), { schema });
}

let database: ReturnType<typeof connect> | undefined;
export function getDb() {
  if (!process.env.DATABASE_URL) throw new Error('主题社区数据库尚未配置。');
  return database ??= connect(process.env.DATABASE_URL);
}
