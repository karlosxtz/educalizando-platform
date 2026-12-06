import 'server-only';
import { supabaseAdmin as db } from './supabase';
import { createUploadUrl, headObject, resolveBucket, uploadCacheControl } from './object-storage';
import { publicImageObjectUrl } from './public-image-url';
import { isInstagramUuid, normalizeInstagramHandle, type InstagramMediaKind, type InstagramTarget, type InstagramPostStatus } from './instagram-contract';
import { InstagramInputError, readInstagramConnection, readInstagramDailyQuota, usableInstagramToken } from './instagram-store';
import { createInstagramCarouselContainer, createInstagramCarouselItem, createInstagramContainer, createInstagramReelContainer, instagramContainerStatus, publishInstagramContainer } from './instagram-provider';
import { instagramBrandedCaption } from './instagram-design';

type Post = { id: string; store_id: string; connection_id: string | null; product_id: string | null; target: InstagramTarget; media_kind?: InstagramMediaKind; extra_media_urls?: string[]; scheduled_for?: string | null; caption: string; image_key: string; image_url: string; image_size: number; status: InstagramPostStatus; container_id: string | null; media_id: string | null; error_message: string | null; updated_at: string };
export const safeInstagramPost = (post: Post) => ({ id: post.id, target: post.target, media_kind: post.media_kind || 'image', scheduled_for: post.scheduled_for || null, status: post.status, media_id: post.media_id, error_message: post.error_message });
async function postById(storeId: string, id: string): Promise<Post> {
  const { data, error } = await db.from('creator_instagram_posts').select('*').eq('id', id).eq('store_id', storeId).maybeSingle();
  if (error) throw error; if (!data) throw new InstagramInputError('Publicação não encontrada.', 404);
  return data;
}
async function transition(post: Post, status: InstagramPostStatus, patch: Record<string, unknown> = {}): Promise<Post | null> {
  const { data, error } = await db.from('creator_instagram_posts').update({ ...patch, status, updated_at: new Date().toISOString() }).eq('id', post.id).eq('store_id', post.store_id).eq('status', post.status).eq('updated_at', post.updated_at).select('*').maybeSingle();
  if (error) throw error; return data;
}
export async function prepareInstagramPost(storeId: string, input: Record<string, unknown>) {
  const hasProductId = input.productId !== null && input.productId !== undefined && input.productId !== '';
  const mediaKind: InstagramMediaKind = input.mediaKind === 'carousel' || input.mediaKind === 'reel' ? input.mediaKind : 'image';
  const maxBytes = mediaKind === 'reel' ? 50 * 1024 * 1024 : 8000000;
  if (!isInstagramUuid(input.id) || (hasProductId && !isInstagramUuid(input.productId)) || !['story', 'feed'].includes(String(input.target)) || typeof input.caption !== 'string' || input.caption.length > 2200 || !Number.isInteger(input.size) || Number(input.size) < 1 || Number(input.size) > maxBytes) throw new InstagramInputError('Confira o produto, o formato e o arquivo enviado.');
  if (mediaKind !== 'image' && input.target !== 'feed') throw new InstagramInputError('Carrossel e Reels devem ser publicados no Feed.');
  const extraCount = mediaKind === 'carousel' && Number.isInteger(input.extraCount) ? Math.min(9, Math.max(0, Number(input.extraCount))) : 0;
  const scheduledFor = typeof input.scheduledFor === 'string' && input.scheduledFor.trim() && Number.isFinite(Date.parse(input.scheduledFor)) && Date.parse(input.scheduledFor) > Date.now() + 60000
    ? new Date(input.scheduledFor).toISOString()
    : null;
  if (input.target === 'feed') {
    input = { ...input, caption: instagramBrandedCaption(input.caption) };
    if (String(input.caption).length > 2200) throw new InstagramInputError('Encurte a legenda para incluir a menção à Educalizando dentro de 2.200 caracteres.');
  }
  const connection = await readInstagramConnection(storeId);
  if (!connection) throw new InstagramInputError('Conecte o Instagram da sua loja antes de publicar.', 409);
  if (input.target === 'story' && connection.account_type !== 'BUSINESS') throw new InstagramInputError('Para publicar Stories nesta integração, conecte uma conta profissional do tipo Empresa.', 409);
  await usableInstagramToken(connection);
  let resolvedProductId: string | null = null;
  if (hasProductId) {
    const { data: product, error } = await db.from('products').select('id,updated_at').eq('id', input.productId).eq('store_id', storeId).in('status', ['publicado', 'ativo', 'published']).is('excluido_em', null).maybeSingle();
    if (error) throw error; if (!product) throw new InstagramInputError('Selecione um produto publicado da sua loja.', 404);
    if ((product.updated_at || null) !== (input.expectedUpdatedAt || null)) throw new InstagramInputError('O produto foi atualizado. Recarregue os dados e gere a arte novamente.', 409);
    resolvedProductId = product.id;
  }
  const ext = mediaKind === 'reel' ? 'mp4' : 'jpg';
  const bucket = resolveBucket(mediaKind === 'reel' ? 'product-files' : 'product-covers'), key = `uploads/${storeId}/instagram/${input.id}.${ext}`;
  const imageUrl = publicImageObjectUrl(bucket, key); if (!imageUrl) throw new InstagramInputError('O armazenamento das artes precisa ser configurado pela Educalizando.', 503);
  const extraItems = Array.from({ length: extraCount }, (_, index) => {
    const extraKey = `uploads/${storeId}/instagram/${input.id}-${index + 1}.jpg`;
    return { key: extraKey, url: publicImageObjectUrl(bucket, extraKey) };
  });
  const { data: previous, error: previousError } = await db.from('creator_instagram_posts').select('*').eq('id', input.id).eq('store_id', storeId).maybeSingle();
  if (previousError) throw previousError;
  let post: Post = previous;
  if (post && ((post.product_id || null) !== resolvedProductId || post.target !== input.target || post.caption !== input.caption || post.image_size !== input.size || post.connection_id !== connection.id)) throw new InstagramInputError('Esta solicitação já foi usada. Gere uma nova arte.', 409);
  if (!post) {
    if (typeof readInstagramDailyQuota === 'function') {
      const quota = await readInstagramDailyQuota(storeId);
      if (quota.remainingToday <= 0) {
        throw new InstagramInputError(
          quota.goalReached
            ? 'Você atingiu o limite diário de 10 postagens no Instagram da Educalizando. Tente novamente amanhã.'
            : 'Você já atingiu o limite de 3 postagens por dia no Instagram da Educalizando. Indique 10 criadores para liberar até 10 postagens por dia (Story e Feed)!',
          429
        );
      }
    }
    const insertRow: Record<string, unknown> = { id: input.id, store_id: storeId, connection_id: connection.id, product_id: resolvedProductId, target: input.target, caption: input.caption, image_key: key, image_url: imageUrl, image_size: input.size };
    if (mediaKind !== 'image') {
      insertRow.media_kind = mediaKind;
      insertRow.extra_media_urls = extraItems.map(item => item.url).filter(Boolean);
    }
    if (scheduledFor) {
      insertRow.scheduled_for = scheduledFor;
    }
    const { data, error: insertError } = await db.from('creator_instagram_posts').insert(insertRow).select('*').single();
    if (insertError) {
      if (insertError.code === '23505') throw new InstagramInputError('Solicitação já recebida. Consulte o histórico antes de repetir.', 409);
      throw insertError;
    }
    post = data;
  }
  if (post.status !== 'awaiting_upload') return { post: safeInstagramPost(post) };
  const contentType = mediaKind === 'reel' ? 'video/mp4' : 'image/jpeg';
  const extraUploads = extraItems.length
    ? await Promise.all(extraItems.map(async item => ({
        url: item.url,
        uploadUrl: await createUploadUrl({ bucket, key: item.key, contentType: 'image/jpeg', size: post.image_size }),
      })))
    : undefined;
  return {
    post: safeInstagramPost(post),
    uploadUrl: await createUploadUrl({ bucket, key: post.image_key, contentType, size: post.image_size }),
    uploadHeaders: { 'Content-Type': contentType, 'Cache-Control': uploadCacheControl(bucket) },
    ...(extraUploads ? { extraUploads } : {}),
  };
}
/** No sleeps, automatic retries or duplicate publish calls after uncertain outcomes. */
export async function advanceInstagramPost(storeId: string, id: string, publish: boolean) {
  let post = await postById(storeId, id);
  if (post.status === 'published' || post.status === 'failed') return safeInstagramPost(post);
  if (!post.connection_id) throw new InstagramInputError('A conta foi desconectada. Prepare uma nova publicação após conectar novamente.', 409);
  const connection = await readInstagramConnection(storeId, post.connection_id);
  if (!connection) throw new InstagramInputError('A conexão mudou. Prepare uma nova publicação.', 409);
  const token = await usableInstagramToken(connection);
  if (post.status === 'creating') {
    if (Date.now() - Date.parse(post.updated_at) > 60000) post = await transition(post, 'failed', { error_message: 'O preparo foi interrompido antes da publicação. Gere uma nova arte para tentar novamente.' }) || await postById(storeId, id);
    return safeInstagramPost(post);
  }
  if (['publishing', 'uncertain'].includes(post.status)) {
    if (post.container_id && await instagramContainerStatus(post.container_id, token) === 'PUBLISHED') {
      post = await transition(post, 'published', { error_message: null }) || await postById(storeId, id);
    } else if (post.status === 'publishing' && Date.now() - Date.parse(post.updated_at) > 30000) {
      post = await transition(post, 'uncertain', { error_message: 'O envio ocorreu, mas falta confirmar o resultado. Confira seu Instagram antes de criar outra publicação.' }) || await postById(storeId, id);
    }
    return safeInstagramPost(post);
  }
  if (!publish) return safeInstagramPost(post);
  if (post.product_id) {
    const { data: product, error: productError } = await db.from('products').select('id').eq('id', post.product_id).eq('store_id', storeId).in('status', ['publicado', 'ativo', 'published']).is('excluido_em', null).maybeSingle();
    if (productError) throw productError; if (!product) throw new InstagramInputError('O produto não está mais publicado nesta loja.', 409);
  }
  if (post.status === 'scheduled') {
    if (post.scheduled_for && Date.parse(post.scheduled_for) > Date.now()) {
      return safeInstagramPost(post);
    }
  }
  if (post.status === 'awaiting_upload' || post.status === 'scheduled') {
    if (post.status === 'awaiting_upload' && post.scheduled_for && Date.parse(post.scheduled_for) > Date.now() && !publish) {
      return safeInstagramPost(post);
    }
    if (post.status === 'awaiting_upload' && post.scheduled_for && Date.parse(post.scheduled_for) > Date.now() && publish) {
      const scheduled = await transition(post, 'scheduled');
      return safeInstagramPost(scheduled || await postById(storeId, id));
    }
    const kind = post.media_kind || 'image';
    if (kind === 'image') {
      let object;
      try { object = await headObject(resolveBucket('product-covers'), post.image_key); }
      catch { throw new InstagramInputError('O envio da arte ainda não terminou. Aguarde e tente concluir novamente.', 409); }
      if (object.ContentType !== 'image/jpeg' || object.ContentLength !== post.image_size) throw new InstagramInputError('A arte enviada não corresponde ao JPEG preparado. Gere novamente.');
    }
    const claimed = await transition(post, 'creating');
    if (!claimed) return safeInstagramPost(await postById(storeId, id));
    try {
      let creatorHandle: string | null = null;
      if (claimed.target === 'feed') {
        const mentionMatch = claimed.caption.match(/Criado por:\s*@([a-z0-9._]{1,30})/i);
        creatorHandle = normalizeInstagramHandle(mentionMatch?.[1]);
        if (!creatorHandle) {
          const { data: storeRow } = await db.from('stores').select('instagram').eq('id', storeId).maybeSingle();
          creatorHandle = normalizeInstagramHandle(storeRow?.instagram);
        }
      }
      let container: string;
      if (kind === 'carousel') {
        const urls = [claimed.image_url, ...(Array.isArray(claimed.extra_media_urls) ? claimed.extra_media_urls : [])].filter(Boolean);
        const childIds = await Promise.all(urls.map(url => createInstagramCarouselItem(connection.instagram_user_id, token, url)));
        container = await createInstagramCarouselContainer(connection.instagram_user_id, token, childIds, claimed.caption, creatorHandle);
      } else if (kind === 'reel') {
        container = await createInstagramReelContainer(connection.instagram_user_id, token, claimed.image_url, claimed.caption);
      } else {
        container = await createInstagramContainer(connection.instagram_user_id, token, claimed.image_url, claimed.target, claimed.caption, creatorHandle);
      }
      post = await transition(claimed, 'processing', { container_id: container }) || await postById(storeId, id);
    } catch {
      post = await transition(claimed, 'failed', { error_message: 'Não foi possível preparar a publicação no Instagram. Confira a conexão, as permissões e a mídia antes de gerar outra publicação.' }) || await postById(storeId, id);
    }
    return safeInstagramPost(post);
  }
  if (post.status === 'processing' && post.container_id) {
    const status = await instagramContainerStatus(post.container_id, token);
    if (status === 'PUBLISHED') return safeInstagramPost(await transition(post, 'published') || await postById(storeId, id));
    if (status === 'ERROR' || status === 'EXPIRED') return safeInstagramPost(await transition(post, 'failed', { error_message: 'O Instagram não aceitou a imagem ou o preparo expirou. Gere uma nova arte.' }) || await postById(storeId, id));
    if (status !== 'FINISHED') return safeInstagramPost(post);
    const claimed = await transition(post, 'publishing');
    if (!claimed) return safeInstagramPost(await postById(storeId, id));
    try {
      const mediaId = await publishInstagramContainer(connection.instagram_user_id, post.container_id, token);
      post = await transition(claimed, 'published', { media_id: mediaId, error_message: null }) || await postById(storeId, id);
    } catch {
      post = await transition(claimed, 'uncertain', { error_message: 'O Instagram não confirmou o resultado do envio. Consulte a situação e confira sua conta antes de publicar novamente.' }) || await postById(storeId, id);
    }
  }
  return safeInstagramPost(post);
}
