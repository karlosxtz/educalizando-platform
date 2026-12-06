import type { Product, Store } from './types';
import { readableProductDescription } from './product-description';
import { SITE_URL } from './seo';
import { instagramBrandedCaption } from './instagram-design';

export type InstagramTarget = 'story' | 'feed';
export type InstagramMediaKind = 'image' | 'carousel' | 'reel';
export type InstagramPostStatus = 'awaiting_upload' | 'scheduled' | 'creating' | 'processing' | 'publishing' | 'published' | 'failed' | 'uncertain';
export const INSTAGRAM_FORMATS = {
  story: { width: 1080, height: 1920, label: 'Story · 9:16' },
  feed: { width: 1080, height: 1350, label: 'Feed · 4:5' },
} as const;
export const isInstagramUuid = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
export function normalizeInstagramHandle(value?: string | null): string | null {
  if (!value) return null;
  const trimmed = value.trim().replace(/^https?:\/\/(?:www\.)?instagram\.com\//i, '').split(/[/?#]/)[0]?.replace(/^@+/, '') || '';
  const clean = trimmed.toLowerCase().replace(/[^a-z0-9._]/g, '');
  if (!clean || clean.length > 30 || clean === 'educalizando_brasil') return null;
  return clean;
}
function toHashtag(raw: string): string | null {
  const clean = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join('');
  if (clean.length < 3 || clean.length > 32) return null;
  return `#${clean}`;
}
export function instagramProductHashtags(
  product: Partial<Pick<Product, 'titulo' | 'tipo' | 'tags' | 'seasonal_tags'>>,
  _store?: Pick<Store, 'nome_loja'>
): string[] {
  const base = ['#Educalizando', '#MaterialDidatico', '#AtividadesPedagogicas', '#EducacaoInfantil', '#Professores'];
  const fromTags = [
    ...(Array.isArray(product.tags) ? product.tags : []),
    ...(Array.isArray(product.seasonal_tags) ? product.seasonal_tags : []),
    product.tipo === 'kit' ? 'KitPedagogico' : product.tipo === 'pdf' ? 'AtividadeEmPDF' : '',
  ]
    .map(tag => toHashtag(String(tag || '')))
    .filter((tag): tag is string => Boolean(tag));
  return Array.from(new Set([...fromTags, ...base])).slice(0, 10);
}
export function instagramProductLink(store: Pick<Store, 'slug'>, product: Pick<Product, 'id' | 'slug'>) {
  return `${SITE_URL}/loja/${encodeURIComponent(store.slug)}/produto/${encodeURIComponent(product.slug || product.id)}`;
}
export function instagramProductCaption(
  product: Pick<Product, 'id' | 'slug' | 'titulo' | 'descricao' | 'preco' | 'is_free'> & Partial<Pick<Product, 'tipo' | 'tags' | 'seasonal_tags'>>,
  store: Pick<Store, 'slug' | 'nome_loja'> & { instagram?: string | null },
  options: { showPrice?: boolean; creatorHandle?: string | null; includeHashtags?: boolean } = {}
) {
  const text = readableProductDescription(product.descricao || '').trim();
  const value = Number(product.preco);
  const price = product.is_free || value === 0 ? 'Gratuito' : Number.isFinite(value) && value > 0 ? value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : 'Confira o preço na loja';
  const handle = normalizeInstagramHandle(options.creatorHandle ?? store.instagram);
  const creatorLine = handle ? `Criado por: @${handle}` : '';
  const hashtagsLine = options.includeHashtags === false ? '' : instagramProductHashtags(product, store).join(' ');
  const ending = [options.showPrice ? price : '', creatorLine, `Conheça o material na loja ${store.nome_loja}:`, instagramProductLink(store, product), hashtagsLine].filter(Boolean).join('\n\n');
  const room = Math.max(0, Math.min(1400, 2120 - product.titulo.length - ending.length - 4));
  const excerpt = text.length > room ? text.slice(0, room).replace(/\s+\S*$/, '').trim() : text;
  return instagramBrandedCaption([product.titulo, excerpt, ending].filter(Boolean).join('\n\n'));
}
export type InstagramDailyQuota = {
  usedToday: number;
  dailyLimit: number;
  remainingToday: number;
  referralsCount: number;
  referralGoal: number;
  goalReached: boolean;
};
export type InstagramAccount = { username: string; account_type: string; expires_at: string; expired: boolean; shared?: boolean };
export type InstagramPost = { id: string; target: InstagramTarget; media_kind?: InstagramMediaKind; scheduled_for?: string | null; status: InstagramPostStatus; media_id: string | null; error_message: string | null; created_at: string };
export type InstagramAutomation = { id: string; post_id: string | null; product_id: string | null; media_id: string | null; keyword: string; comment_reply: string; dm_message: string; active: boolean; triggers_count: number; created_at: string };
export type InstagramMediaInsight = { mediaId: string; available: boolean; reach: number | null; likes: number; comments: number; saved: number | null; shares: number | null };
export type InstagramSnapshot = { configured: boolean; migrationRequired: boolean; account: InstagramAccount | null; posts: InstagramPost[]; quota?: InstagramDailyQuota };
