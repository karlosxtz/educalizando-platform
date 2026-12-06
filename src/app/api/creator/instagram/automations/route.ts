import { instagramBody, instagramContext, instagramFailure, instagramJson, InstagramInputError } from '@/lib/instagram-store';
import { deleteInstagramAutomation, listInstagramAutomations, upsertInstagramAutomation } from '@/lib/instagram-automation';
import { isInstagramUuid } from '@/lib/instagram-contract';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { store } = await instagramContext(request);
    const automations = await listInstagramAutomations(store.id);
    return instagramJson({ automations });
  } catch (error) {
    return instagramFailure(error);
  }
}

export async function POST(request: Request) {
  try {
    const { store } = await instagramContext(request);
    const body = await instagramBody(request);
    const automation = await upsertInstagramAutomation(store.id, {
      id: isInstagramUuid(body.id) ? body.id : undefined,
      postId: isInstagramUuid(body.postId) ? body.postId : null,
      productId: isInstagramUuid(body.productId) ? body.productId : null,
      mediaId: typeof body.mediaId === 'string' && /^\d+$/.test(body.mediaId) ? body.mediaId : null,
      keyword: String(body.keyword || ''),
      commentReply: String(body.commentReply || ''),
      dmMessage: String(body.dmMessage || ''),
      active: body.active !== false,
    });
    return instagramJson({ automation });
  } catch (error) {
    if (error instanceof Error && !(error instanceof InstagramInputError)) {
      return instagramFailure(new InstagramInputError(error.message));
    }
    return instagramFailure(error);
  }
}

export async function DELETE(request: Request) {
  try {
    const { store } = await instagramContext(request);
    const id = new URL(request.url).searchParams.get('id');
    if (!isInstagramUuid(id)) throw new InstagramInputError('Automação inválida.');
    await deleteInstagramAutomation(store.id, id);
    return instagramJson({ deleted: true });
  } catch (error) {
    return instagramFailure(error);
  }
}
