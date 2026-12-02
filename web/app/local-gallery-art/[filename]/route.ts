import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { galleryArtFilename, galleryTarget } from '../../../lib/gallery-paths.mts';
import { isDeletedLibraryVersion } from '../../../lib/library-deletions.mts';

export async function GET(_request: Request, { params }: { params: Promise<{ filename: string }> }) {
  const { filename } = await params;
  if (galleryTarget() !== 'local' || !galleryArtFilename.test(filename)) {
    return new Response(null, { status: 404 });
  }

  try {
    if (filename.startsWith('legacy-') && await isDeletedLibraryVersion(filename.slice(7, -4))) {
      return new Response(null, { status: 404 });
    }
    const image = await readFile(join(process.cwd(), 'generated/local/gallery-art', filename));
    return new Response(new Uint8Array(image), {
      headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, no-cache' },
    });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return new Response(null, { status: 404 });
    throw error;
  }
}
