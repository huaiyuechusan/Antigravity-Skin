import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { galleryArtFilename, galleryTarget } from '../../../lib/gallery-paths.mts';

export async function GET(_request: Request, { params }: { params: Promise<{ filename: string }> }) {
  const { filename } = await params;
  if (galleryTarget() !== 'local' || !galleryArtFilename.test(filename)) {
    return new Response(null, { status: 404 });
  }

  try {
    const image = await readFile(join(process.cwd(), 'generated/local/gallery-art', filename));
    return new Response(new Uint8Array(image), {
      headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, no-cache' },
    });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return new Response(null, { status: 404 });
    throw error;
  }
}
