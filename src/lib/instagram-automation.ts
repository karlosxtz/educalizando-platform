import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { supabaseAdmin as db } from './supabase';
import { instagramConfig } from './instagram-security';
import { readInstagramConnection, usableInstagramToken } from './instagram-store';
import { replyInstagramComment, sendInstagramPrivateReply } from './instagram-provider';

export function verifyInstagramWebhookSignature(rawBody: string, signatureHeader: string | null): boolean {
  const secret = instagramConfig()?.secret || process.env.INSTAGRAM_APP_SECRET?.trim();
  if (!secret || !signatureHeader || !signatureHeader.startsWith('sha256=')) return false;
  const expected = 'sha256=' + createHmac('sha256', secret).update(rawBody).digest('hex');
  const a = Buffer.from(expected);
  const b = Buffer.from(signatureHeader);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function listInstagramAutomations(storeId: string) {
  const { data, error } = await db
    .from('creator_instagram_automations')
    .select('id, post_id, product_id, media_id, keyword, comment_reply, dm_message, active, triggers_count, created_at')
    .eq('store_id', storeId)
    .order('created_at', { ascending: false })
    .limit(30);
  if (error) {
    if (['42P01', 'PGRST205'].includes(String(error.code || ''))) return [];
    throw error;
  }
  return data || [];
}

export async function upsertInstagramAutomation(storeId: string, input: {
  id?: string;
  postId?: string | null;
  productId?: string | null;
  mediaId?: string | null;
  keyword: string;
  commentReply: string;
  dmMessage: string;
  active?: boolean;
}) {
  const keyword = input.keyword.trim().slice(0, 60);
  const commentReply = input.commentReply.trim().slice(0, 1000);
  const dmMessage = input.dmMessage.trim().slice(0, 1000);
  if (!keyword || !commentReply || !dmMessage) {
    throw new Error('Preencha a palavra-chave, a resposta no comentário e a mensagem do Direct.');
  }

  const payload = {
    store_id: storeId,
    post_id: input.postId || null,
    product_id: input.productId || null,
    media_id: input.mediaId || null,
    keyword,
    comment_reply: commentReply,
    dm_message: dmMessage,
    active: input.active !== false,
    updated_at: new Date().toISOString(),
  };

  if (input.id) {
    const { data, error } = await db
      .from('creator_instagram_automations')
      .update(payload)
      .eq('id', input.id)
      .eq('store_id', storeId)
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  const { data, error } = await db
    .from('creator_instagram_automations')
    .insert(payload)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function deleteInstagramAutomation(storeId: string, id: string) {
  const { error } = await db
    .from('creator_instagram_automations')
    .delete()
    .eq('id', id)
    .eq('store_id', storeId);
  if (error) throw error;
}

type CommentWebhookValue = {
  id?: string;
  text?: string;
  media?: { id?: string };
  from?: { id?: string; username?: string };
};

export async function processInstagramWebhook(payload: Record<string, unknown>) {
  const entries = Array.isArray(payload.entry) ? payload.entry as Array<Record<string, unknown>> : [];
  let triggered = 0;

  for (const entry of entries) {
    const changes = Array.isArray(entry.changes) ? entry.changes as Array<Record<string, unknown>> : [];
    for (const change of changes) {
      if (change.field !== 'comments') continue;
      const value = (change.value || {}) as CommentWebhookValue;
      const commentId = typeof value.id === 'string' ? value.id : '';
      const text = typeof value.text === 'string' ? value.text.trim().toLowerCase() : '';
      const mediaId = typeof value.media?.id === 'string' ? value.media.id : '';
      if (!commentId || !text) continue;

      const { data: rules } = await db
        .from('creator_instagram_automations')
        .select('*')
        .eq('active', true)
        .order('created_at', { ascending: false })
        .limit(50);

      const matched = (rules || []).find((rule: Record<string, unknown>) => {
        const ruleMediaId = typeof rule.media_id === 'string' ? rule.media_id : null;
        if (ruleMediaId && mediaId && ruleMediaId !== mediaId) return false;
        const keywords = String(rule.keyword || '')
          .split(',')
          .map(k => k.trim().toLowerCase())
          .filter(Boolean);
        return keywords.some(kw => text.includes(kw));
      });

      if (!matched) continue;

      const connection = await readInstagramConnection(String(matched.store_id));
      if (!connection || value.from?.id === connection.instagram_user_id) continue;

      try {
        const token = await usableInstagramToken(connection);
        await replyInstagramComment(commentId, String(matched.comment_reply), token).catch(() => null);
        await sendInstagramPrivateReply(connection.instagram_user_id, commentId, String(matched.dm_message), token);
        await db
          .from('creator_instagram_automations')
          .update({ triggers_count: Number(matched.triggers_count || 0) + 1, updated_at: new Date().toISOString() })
          .eq('id', matched.id);
        triggered += 1;
      } catch (err) {
        console.warn('[Instagram Webhook] Falha ao responder comentário/DM:', err);
      }
    }
  }

  return { triggered };
}
