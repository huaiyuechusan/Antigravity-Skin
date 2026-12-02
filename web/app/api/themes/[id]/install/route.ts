import { libraryDescriptor } from '../../../../../lib/catalog.mts';
import { errorResponse, HttpError } from '../../../../../lib/http.mts';
import { downloadDescriptor } from '../../../../../lib/publication.mts';

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const item = libraryDescriptor(id) ?? await downloadDescriptor(id);
    if (!item) throw new HttpError(404, '此版本尚未发布或已下架。');
    return Response.json(item, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return errorResponse(error);
  }
}
