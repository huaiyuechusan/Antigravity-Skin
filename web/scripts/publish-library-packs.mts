import { readFile, stat } from 'node:fs/promises';
import {
  libraryReleaseRepository, libraryReleaseTag, libraryVersionIdPattern, maxLibraryPackageBytes,
} from '../../desktop/src/library-release.mts';
import { readStoredZip, sha256Pattern, themeSha256 } from '../../desktop/src/theme-package.mts';
import { getDb } from '../lib/db.mts';
import { deletedLibraryThemeIds, withActiveLibraryTheme } from '../lib/library-deletions.mts';
import { publishZip, releaseWriteLock } from '../lib/releases.mts';

interface CatalogEntry {
  id: string;
  builtIn?: boolean;
  versionId: string;
  packageSha256: string;
  image: string;
}

const root = new URL('../../', import.meta.url);
const cache = new URL('.build-env/cache/downloads/', root);

if (!process.env.GITHUB_RELEASE_TOKEN || process.env.GITHUB_RELEASE_REPOSITORY !== libraryReleaseRepository
  || (process.env.GITHUB_RELEASE_TAG ?? libraryReleaseTag) !== libraryReleaseTag) {
  throw new Error(`Configure the GitHub Release credential for ${libraryReleaseRepository} (${libraryReleaseTag}).`);
}

async function readPack(entry: CatalogEntry): Promise<Buffer> {
  const file = new URL(`${entry.versionId}.zip`, cache);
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

  const concurrency = 3;
  for (let offset = 0; offset < library.length; offset += concurrency) {
    const batch = library.slice(offset, offset + concurrency);
    await Promise.all(batch.map((entry) => withActiveLibraryTheme(entry.id, async (tx) => {
      const bytes = await readPack(entry);
      if (tx) await tx.execute(releaseWriteLock);
      await publishZip(entry.versionId, bytes, entry.packageSha256, maxLibraryPackageBytes);
    })));
    console.log(`Published ${Math.min(offset + concurrency, library.length)} / ${library.length} library ZIPs.`);
  }
} finally {
  if (process.env.DATABASE_URL) await getDb().$client.end();
}
