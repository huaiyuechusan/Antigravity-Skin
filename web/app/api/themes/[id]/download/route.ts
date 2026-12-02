import { errorResponse, HttpError } from '../../../../../lib/http.mts';
import { downloadDescriptor } from '../../../../../lib/publication.mts';

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const item = await downloadDescriptor((await params).id);
    if (!item) throw new HttpError(404, '此版本尚未发布或已下架。');
    return new Response(null, { status: 302, headers: { Location: item.url, 'Cache-Control': 'no-store' } });
  } catch (error) {
    return errorResponse(error);
  }
}
