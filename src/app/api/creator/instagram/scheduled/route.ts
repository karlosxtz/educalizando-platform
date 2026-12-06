import { supabaseAdmin as db } from '@/lib/supabase';
import { advanceInstagramPost } from '@/lib/instagram-publishing';
import { instagramContext, instagramFailure, instagramJson } from '@/lib/instagram-store';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const cronSecret = process.env.CRON_SECRET?.trim();
    const authHeader = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
    let storeFilter: string | null = null;

    if (!cronSecret || authHeader !== cronSecret) {
      const { store } = await instagramContext(request);
      storeFilter = store.id;
    }

    let query = db
      .from('creator_instagram_posts')
      .select('id, store_id')
      .eq('status', 'scheduled')
      .lte('scheduled_for', new Date().toISOString())
      .order('scheduled_for', { ascending: true })
      .limit(10);

    if (storeFilter) query = query.eq('store_id', storeFilter);

    const { data: duePosts, error } = await query;
    if (error) {
      if (['42P01', 'PGRST205', '42703'].includes(String(error.code || ''))) {
        return instagramJson({ processed: 0, results: [] });
      }
      throw error;
    }

    const results = [];
    for (const row of duePosts || []) {
      try {
        const post = await advanceInstagramPost(String(row.store_id), String(row.id), true);
        results.push({ id: row.id, status: post.status });
      } catch (err) {
        results.push({ id: row.id, error: err instanceof Error ? err.message : 'Erro ao publicar agendado.' });
      }
    }

    return instagramJson({ processed: results.length, results });
  } catch (error) {
    return instagramFailure(error);
  }
}
