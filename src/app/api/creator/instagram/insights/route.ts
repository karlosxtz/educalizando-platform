import { supabaseAdmin as db } from '@/lib/supabase';
import { fetchInstagramMediaInsights } from '@/lib/instagram-provider';
import { instagramContext, instagramFailure, instagramJson, readInstagramConnection, usableInstagramToken } from '@/lib/instagram-store';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { store } = await instagramContext(request);
    const connection = await readInstagramConnection(store.id);
    if (!connection) return instagramJson({ insights: [] });

    const { data: posts, error } = await db
      .from('creator_instagram_posts')
      .select('media_id')
      .eq('store_id', store.id)
      .eq('status', 'published')
      .not('media_id', 'is', null)
      .order('created_at', { ascending: false })
      .limit(8);
    if (error) throw error;

    const mediaIds = (posts || []).map(p => p.media_id).filter((id): id is string => typeof id === 'string' && /^\d+$/.test(id));
    if (!mediaIds.length) return instagramJson({ insights: [] });

    const token = await usableInstagramToken(connection);
    const insights = await Promise.all(
      mediaIds.map(async mediaId => {
        try {
          const data = await fetchInstagramMediaInsights(mediaId, token);
          return { mediaId, ...data };
        } catch {
          return { mediaId, available: false, reach: null, likes: 0, comments: 0, saved: null, shares: null };
        }
      })
    );

    return instagramJson({ insights });
  } catch (error) {
    return instagramFailure(error);
  }
}
