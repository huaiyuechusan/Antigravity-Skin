import { readFile, stat } from 'node:fs/promises';
import { libraryPackageFilename, libraryVersionIdPattern, maxLibraryPackageBytes } from '../../desktop/src/library-package.mts';
import { readStoredZip, sha256Pattern, themeSha256 } from '../../desktop/src/theme-package.mts';
import { getDb } from '../lib/db.mts';
import { deletedLibraryThemeIds, withActiveLibraryTheme } from '../lib/library-deletions.mts';
import { publishLibraryPack } from '../lib/library-packs.mts';

interface CatalogEntry {
  id: string;
  builtIn?: boolean;
  versionId: string;
  packageSha256: string;
  image: string;
}

const root = new URL('../../', import.meta.url);
const cache = new URL('.build-env/cache/downloads/', root);

async function readPack(entry: CatalogEntry): Promise<Buffer> {
  const file = new URL(libraryPackageFilename(entry.versionId), cache);
  const { size } = await stat(file);
  if (!size || size > maxLibraryPackageBytes) throw new Error(`${entry.id}: invalid ZIP size.`);
  const bytes = await readFile(file);
  if (await themeSha256(bytes) !== entry.packageSha256) throw new Error(`${entry.id}: source ZIP checksum mismatch.`);
  return bytes;
}

try {
  const entries = JSON.parse(await readFile(new URL('assets/catalog.json', root), 'utf8')) as CatalogEntry[];
  const removed = await deletedLibraryThemeIds();
  const library = entries.filter((entry) => !entry.builtIn && !removed.has(entry.id));
  const versions = new Set<string>();
  for (const entry of library) {
    if (!libraryVersionIdPattern.test(entry.versionId) || !sha256Pattern.test(entry.packageSha256) || versions.has(entry.versionId)) {
      throw new Error(`${entry.id}: invalid or duplicate library package version.`);
    }
    versions.add(entry.versionId);
    const bytes = await readPack(entry);
    readStoredZip(bytes, ['manifest.json', 'theme.json', entry.image], maxLibraryPackageBytes, ['theme.css']);
  }
  console.log(`Validated ${library.length} library ZIPs.`);

  let published = 0;
  const concurrency = 3;
  for (let offset = 0; offset < library.length; offset += concurrency) {
    const batch = library.slice(offset, offset + concurrency);
    await Promise.all(batch.map((entry) => withActiveLibraryTheme(entry.id, async () => {
      const bytes = await readPack(entry);
      await publishLibraryPack(entry.versionId, bytes, entry.packageSha256);
      published++;
    })));
    console.log(`Verified ${published} / ${library.length} public Supabase library ZIPs.`);
  }
} finally {
  if (process.env.DATABASE_URL) await getDb().$client.end();
}
