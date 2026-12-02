import { publishedPreview } from '../../../../../lib/community.mts';
import { errorResponse } from '../../../../../lib/http.mts';

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const image = await publishedPreview((await params).id);
    return new Response(new Uint8Array(image), {
      headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
