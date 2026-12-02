import { resolvePublishedAsset } from '../../../../../lib/community.mts';
import { errorResponse } from '../../../../../lib/http.mts';

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const result = await resolvePublishedAsset((await params).id, 'preview');
    if ('redirectUrl' in result) {
      return new Response(null, {
        status: 302,
        headers: { Location: result.redirectUrl, 'Cache-Control': 'no-store' },
      });
    }
    return new Response(new Uint8Array(result.bytes), {
      headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
