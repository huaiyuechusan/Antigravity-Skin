import { readdir, readFile } from 'node:fs/promises';
import postgres from 'postgres';

if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL to the Supabase PostgreSQL connection string.');
const connection = postgres(process.env.DATABASE_URL, { max: 1, prepare: false });
try {
  const folder = new URL('../migrations/', import.meta.url);
  const migrations = (await readdir(folder)).filter((name) => /^\d+_[\w]+\.sql$/.test(name)).sort();
  await connection.begin(async (tx) => {
    await tx.unsafe('select pg_advisory_xact_lock(585002580)');
    await tx.unsafe('create table if not exists skin_migration (name text primary key)');
    await tx.unsafe('alter table skin_migration enable row level security');
    for (const name of migrations) {
      if ((await tx.unsafe('select name from skin_migration where name = $1', [name])).length) continue;
      await tx.unsafe(await readFile(new URL(name, folder), 'utf8'));
      await tx.unsafe('insert into skin_migration (name) values ($1)', [name]);
      console.log(`Applied ${name}`);
    }
  });
} finally {
  await connection.end();
}
