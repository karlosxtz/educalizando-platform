import 'server-only';
import { INSTAGRAM_CALLBACK, instagramConfig } from './instagram-security';
import type { InstagramTarget } from './instagram-contract';

export class InstagramProviderError extends Error {
  stage?: 'short_token' | 'long_token' | 'profile' | 'profile_validation';
  httpStatus?: number;
  constructor(public code: number | null, public uncertain = false) {
    super(code === 190 ? 'A conexão com o Instagram expirou. Conecte a conta novamente.' : code === 4 || code === 32 || code === 613 ? 'O Instagram limitou as solicitações. Aguarde antes de tentar novamente.' : 'O Instagram não concluiu a operação. Confira a conexão e as condições da conta.');
  }
}
async function request(url: URL | string, init: RequestInit = {}): Promise<Record<string, unknown>> {
  let response: Response;
  // workerd rejects redirect:error. Manual keeps credentials from following redirects.
  try { response = await fetch(url, { ...init, cache: 'no-store', redirect: 'manual', signal: AbortSignal.timeout(12000) }); }
  catch { throw new InstagramProviderError(null, true); }
  const body = await response.json().catch(() => null);
  if (!response.ok || !body || body.error) {
    const error = new InstagramProviderError(typeof body?.error?.code === 'number' ? body.error.code : null);
    error.httpStatus = response.status; throw error;
  }
  return body;
}
function graph(path: string) {
  const config = instagramConfig(); if (!config) throw new Error('Instagram ainda não configurado.');
  if (!/^(?:me|[0-9]+)(?:\/(?:media|media_publish|messages|replies|insights))?$/.test(path)) throw new Error('Recurso inválido.');
  return new URL(`https://graph.instagram.com/${config.version}/${path}`);
}
function singleInstagramResult(body: Record<string, unknown>): Record<string, unknown> {
  const value = Array.isArray(body.data) ? body.data.length === 1 ? body.data[0] : null : body;
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new InstagramProviderError(null);
  return value as Record<string, unknown>;
}
export async function exchangeInstagramCode(code: string) {
  const config = instagramConfig(); if (!config) throw new Error('Instagram ainda não configurado.');
  let stage: InstagramProviderError['stage'] = 'short_token';
  try {
  const form = new FormData();
  for (const [key, value] of Object.entries({ client_id: config.id, client_secret: config.secret, grant_type: 'authorization_code', redirect_uri: INSTAGRAM_CALLBACK, code })) form.set(key, value);
  const response = await request('https://api.instagram.com/oauth/access_token', { method: 'POST', body: form });
  // Current Instagram Login wraps credentials in data; retain the flat legacy response.
  const short = singleInstagramResult(response);
  if (typeof short.access_token !== 'string') throw new InstagramProviderError(null);
  stage = 'long_token';
  const url = new URL('https://graph.instagram.com/access_token');
  url.search = new URLSearchParams({ grant_type: 'ig_exchange_token', client_secret: config.secret, access_token: short.access_token }).toString();
  const long = await request(url);
  if (typeof long.access_token !== 'string' || typeof long.expires_in !== 'number' || long.expires_in <= 0) throw new InstagramProviderError(null);
  stage = 'profile';
  const profileUrl = graph('me'); profileUrl.searchParams.set('fields', 'user_id,username,account_type');
  const profile = singleInstagramResult(await request(profileUrl, { headers: { Authorization: 'Bearer ' + long.access_token } }));
  stage = 'profile_validation';
  const idValue = profile.user_id || short.user_id;
  const userId = typeof idValue === 'string' || typeof idValue === 'number' && Number.isSafeInteger(idValue) ? String(idValue) : '';
  const accountType = String(profile.account_type).toUpperCase();
  if (!/^\d+$/.test(userId) || typeof profile.username !== 'string' || !['BUSINESS', 'CREATOR', 'MEDIA_CREATOR'].includes(accountType)) throw new InstagramProviderError(null);
  return { token: long.access_token, expiresAt: new Date(Date.now() + long.expires_in * 1000).toISOString(), userId, username: profile.username, accountType };
  } catch (error) { if (error instanceof InstagramProviderError) error.stage = stage; throw error; }
}
export async function refreshInstagramToken(token: string) {
  const url = new URL('https://graph.instagram.com/refresh_access_token');
  url.search = new URLSearchParams({ grant_type: 'ig_refresh_token', access_token: token }).toString();
  const result = await request(url);
  if (typeof result.access_token !== 'string' || typeof result.expires_in !== 'number') throw new InstagramProviderError(null);
  return { token: result.access_token, expiresAt: new Date(Date.now() + result.expires_in * 1000).toISOString() };
}
export async function createInstagramContainer(userId: string, token: string, imageUrl: string, target: InstagramTarget, caption: string, creatorHandle?: string | null) {
  const body = new URLSearchParams({ image_url: imageUrl });
  if (target === 'story') {
    body.set('media_type', 'STORIES');
  } else {
    body.set('caption', caption);
    if (creatorHandle) {
      body.set('user_tags', JSON.stringify([{ username: creatorHandle, x: 0.5, y: 0.85 }]));
    }
  }
  let result: Record<string, unknown>;
  try {
    result = await request(graph(userId + '/media'), { method: 'POST', headers: { Authorization: 'Bearer ' + token }, body });
  } catch (error) {
    if (target === 'feed' && creatorHandle) {
      const fallbackBody = new URLSearchParams({ image_url: imageUrl, caption });
      result = await request(graph(userId + '/media'), { method: 'POST', headers: { Authorization: 'Bearer ' + token }, body: fallbackBody });
    } else {
      throw error;
    }
  }
  if (typeof result.id !== 'string' || !/^\d+$/.test(result.id)) throw new InstagramProviderError(null);
  return result.id;
}
export async function createInstagramCarouselItem(userId: string, token: string, imageUrl: string) {
  const body = new URLSearchParams({ image_url: imageUrl, is_carousel_item: 'true' });
  const result = await request(graph(userId + '/media'), { method: 'POST', headers: { Authorization: 'Bearer ' + token }, body });
  if (typeof result.id !== 'string' || !/^\d+$/.test(result.id)) throw new InstagramProviderError(null);
  return result.id;
}
export async function createInstagramCarouselContainer(userId: string, token: string, childrenIds: string[], caption: string, creatorHandle?: string | null) {
  const body = new URLSearchParams({
    media_type: 'CAROUSEL',
    children: childrenIds.join(','),
    caption,
  });
  if (creatorHandle) {
    body.set('user_tags', JSON.stringify([{ username: creatorHandle, x: 0.5, y: 0.85 }]));
  }
  let result: Record<string, unknown>;
  try {
    result = await request(graph(userId + '/media'), { method: 'POST', headers: { Authorization: 'Bearer ' + token }, body });
  } catch {
    if (creatorHandle) {
      const fallbackBody = new URLSearchParams({ media_type: 'CAROUSEL', children: childrenIds.join(','), caption });
      result = await request(graph(userId + '/media'), { method: 'POST', headers: { Authorization: 'Bearer ' + token }, body: fallbackBody });
    } else {
      throw new InstagramProviderError(null);
    }
  }
  if (typeof result.id !== 'string' || !/^\d+$/.test(result.id)) throw new InstagramProviderError(null);
  return result.id;
}
export async function createInstagramReelContainer(userId: string, token: string, videoUrl: string, caption: string) {
  const body = new URLSearchParams({
    media_type: 'REELS',
    video_url: videoUrl,
    caption,
  });
  const result = await request(graph(userId + '/media'), { method: 'POST', headers: { Authorization: 'Bearer ' + token }, body });
  if (typeof result.id !== 'string' || !/^\d+$/.test(result.id)) throw new InstagramProviderError(null);
  return result.id;
}
export async function replyInstagramComment(commentId: string, message: string, token: string) {
  if (!/^\d+$/.test(commentId)) throw new InstagramProviderError(null);
  return request(graph(commentId + '/replies'), {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: message.slice(0, 1000) }),
  });
}
export async function sendInstagramPrivateReply(userId: string, commentId: string, message: string, token: string) {
  if (!/^\d+$/.test(commentId)) throw new InstagramProviderError(null);
  return request(graph(userId + '/messages'), {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      recipient: { comment_id: commentId },
      message: { text: message.slice(0, 1000) },
    }),
  });
}
export async function fetchInstagramMediaInsights(mediaId: string, token: string) {
  if (!/^\d+$/.test(mediaId)) throw new InstagramProviderError(null);
  try {
    const insightsUrl = graph(mediaId + '/insights');
    insightsUrl.searchParams.set('metric', 'reach,likes,comments,saved,shares');
    const data = await request(insightsUrl, { headers: { Authorization: 'Bearer ' + token } });
    const rows = Array.isArray(data.data) ? data.data as Array<{ name?: string; values?: Array<{ value?: number }> }> : [];
    const byName = new Map(rows.map(row => [row.name, Number(row.values?.[0]?.value || 0)]));
    return {
      available: true,
      reach: byName.get('reach') ?? 0,
      likes: byName.get('likes') ?? 0,
      comments: byName.get('comments') ?? 0,
      saved: byName.get('saved') ?? 0,
      shares: byName.get('shares') ?? 0,
    };
  } catch {
    const basicUrl = graph(mediaId);
    basicUrl.searchParams.set('fields', 'like_count,comments_count');
    const basic = await request(basicUrl, { headers: { Authorization: 'Bearer ' + token } });
    return {
      available: true,
      reach: null as number | null,
      likes: Number(basic.like_count || 0),
      comments: Number(basic.comments_count || 0),
      saved: null as number | null,
      shares: null as number | null,
    };
  }
}
export async function instagramContainerStatus(containerId: string, token: string) {
  const url = graph(containerId); url.searchParams.set('fields', 'status_code');
  const result = await request(url, { headers: { Authorization: 'Bearer ' + token } });
  return String(result.status_code || 'IN_PROGRESS');
}
export async function publishInstagramContainer(userId: string, containerId: string, token: string) {
  const result = await request(graph(userId + '/media_publish'), { method: 'POST', headers: { Authorization: 'Bearer ' + token }, body: new URLSearchParams({ creation_id: containerId }) });
  if (typeof result.id !== 'string' || !/^\d+$/.test(result.id)) throw new InstagramProviderError(null, true);
  return result.id;
}
