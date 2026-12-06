'use client';

import { useState } from 'react';
import { BarChart3, Bot, CalendarClock, Plus, RefreshCw, Sparkles, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import type { Product, Store } from '@/lib/types';
import { instagramProductLink, type InstagramAutomation, type InstagramMediaInsight, type InstagramPost } from '@/lib/instagram-contract';
import { instagramFetch } from '@/lib/instagram-client';

type Props = {
  store: Store | null;
  product?: Product;
  posts: InstagramPost[];
  automations: InstagramAutomation[];
  insights: InstagramMediaInsight[];
  onRefreshAutomations: () => Promise<void>;
  onRefreshInsights: () => Promise<void>;
  onRunScheduled: () => Promise<void>;
  busy: boolean;
};

export default function InstagramProPanel({
  store,
  product,
  posts,
  automations,
  insights,
  onRefreshAutomations,
  onRefreshInsights,
  onRunScheduled,
  busy,
}: Props) {
  const defaultLink = product && store ? instagramProductLink(store, product) : store ? `https://www.educalizando.com.br/loja/${encodeURIComponent(store.slug)}` : '';
  const [keyword, setKeyword] = useState('EU QUERO, LINK');
  const [commentReply, setCommentReply] = useState('Te enviei o link no seu Direct! 💜');
  const [dmMessage, setDmMessage] = useState(
    defaultLink
      ? `Olá! Aqui está o link direto do material na Educalizando: ${defaultLink}`
      : 'Olá! Confira nossos materiais pedagógicos na Educalizando!'
  );
  const [savingRule, setSavingRule] = useState(false);
  const [loadingInsights, setLoadingInsights] = useState(false);

  const scheduledCount = posts.filter(p => p.status === 'scheduled').length;
  const publishedCount = posts.filter(p => p.status === 'published' && p.media_id).length;

  const handleCreateRule = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingRule(true);
    try {
      await instagramFetch('/api/creator/instagram/automations', {
        method: 'POST',
        body: JSON.stringify({
          productId: product?.id || null,
          keyword,
          commentReply,
          dmMessage,
          active: true,
        }),
      });
      toast.success('Automação de comentário + Direct ativada!');
      await onRefreshAutomations();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Não foi possível salvar a automação.');
    } finally {
      setSavingRule(false);
    }
  };

  const handleDeleteRule = async (id: string) => {
    try {
      await instagramFetch(`/api/creator/instagram/automations?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      toast.success('Automação removida.');
      await onRefreshAutomations();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Não foi possível remover.');
    }
  };

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      {/* Automação Comente EU QUERO -> Auto-DM */}
      <section className="rounded-[24px] border border-violet-200 bg-white p-5 sm:p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Bot className="h-4 w-4 text-violet-600" />
              Automação: Comente e Receba no Direct
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Quando alguém comentar a palavra-chave no post, respondemos o comentário e enviamos o link do material no Direct automaticamente.
            </p>
          </div>
          <span className="rounded-full bg-violet-100 px-2.5 py-1 text-[10px] font-bold text-violet-800 shrink-0">
            Auto-DM
          </span>
        </div>

        <form onSubmit={handleCreateRule} className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
          <label className="block text-[11px] font-semibold text-slate-600">
            Palavras-chave no comentário (separadas por vírgula)
            <input
              type="text"
              value={keyword}
              onChange={e => setKeyword(e.target.value)}
              placeholder="EU QUERO, LINK, MATERIAL"
              className="mt-1.5 min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-900 outline-none focus:border-violet-500"
            />
          </label>
          <label className="block text-[11px] font-semibold text-slate-600">
            Resposta automática no comentário
            <input
              type="text"
              value={commentReply}
              onChange={e => setCommentReply(e.target.value)}
              className="mt-1.5 min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-900 outline-none focus:border-violet-500"
            />
          </label>
          <label className="block text-[11px] font-semibold text-slate-600">
            Mensagem automática no Direct (com link do produto)
            <textarea
              rows={3}
              value={dmMessage}
              onChange={e => setDmMessage(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white p-3 text-xs font-medium text-slate-900 outline-none focus:border-violet-500"
            />
          </label>
          {defaultLink && (
            <button
              type="button"
              onClick={() => setDmMessage(`Olá! Aqui está o link direto do material na Educalizando: ${defaultLink}`)}
              className="inline-flex items-center gap-1 text-[11px] font-bold text-violet-700 hover:underline"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Preencher com o link do material selecionado
            </button>
          )}
          <button
            type="submit"
            disabled={savingRule || busy}
            className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl bg-violet-700 px-4 text-xs font-bold text-white hover:bg-violet-800 disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            {savingRule ? 'Salvando automação...' : 'Ativar automação'}
          </button>
        </form>

        <div className="space-y-2">
          <h3 className="text-xs font-bold text-slate-700">Regras ativas ({automations.length})</h3>
          {automations.length === 0 ? (
            <p className="text-xs text-slate-400">Nenhuma regra cadastrada ainda.</p>
          ) : (
            <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
              {automations.map(rule => (
                <div key={rule.id} className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 p-3 text-xs">
                  <div className="space-y-1 min-w-0">
                    <p className="font-bold text-slate-900 truncate">Gatilho: {rule.keyword}</p>
                    <p className="text-[11px] text-slate-500 truncate">DM: {rule.dm_message}</p>
                    <p className="text-[10px] font-semibold text-emerald-700">{rule.triggers_count} disparo(s)</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteRule(rule.id)}
                    className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50"
                    title="Remover automação"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Métricas (Insights) + Agendamentos */}
      <section className="rounded-[24px] border border-slate-200 bg-white p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-emerald-600" />
              Métricas das Publicações (Insights)
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Acompanhe alcance, curtidas, comentários e salvamentos dos seus posts no Instagram da Educalizando.
            </p>
          </div>
          <button
            type="button"
            disabled={loadingInsights || publishedCount === 0}
            onClick={async () => {
              setLoadingInsights(true);
              try { await onRefreshInsights(); }
              finally { setLoadingInsights(false); }
            }}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingInsights ? 'animate-spin' : ''}`} />
            Atualizar métricas
          </button>
        </div>

        {insights.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-5 text-center text-xs text-slate-500">
            {publishedCount > 0
              ? 'Clique em "Atualizar métricas" para consultar os resultados na API do Instagram.'
              : 'As métricas aparecerão aqui após sua primeira publicação concluída.'}
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {insights.map(item => (
              <div key={item.mediaId} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2 text-xs">
                <p className="font-bold text-slate-800 truncate">Mídia #{item.mediaId}</p>
                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div className="rounded-lg bg-white p-2 border border-slate-100">
                    <span className="text-slate-400 block">Alcance</span>
                    <strong className="text-slate-900">{item.reach ?? '—'}</strong>
                  </div>
                  <div className="rounded-lg bg-white p-2 border border-slate-100">
                    <span className="text-slate-400 block">Curtidas</span>
                    <strong className="text-slate-900">{item.likes}</strong>
                  </div>
                  <div className="rounded-lg bg-white p-2 border border-slate-100">
                    <span className="text-slate-400 block">Comentários</span>
                    <strong className="text-slate-900">{item.comments}</strong>
                  </div>
                  <div className="rounded-lg bg-white p-2 border border-slate-100">
                    <span className="text-slate-400 block">Salvamentos</span>
                    <strong className="text-slate-900">{item.saved ?? '—'}</strong>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="border-t border-slate-100 pt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <CalendarClock className="h-4 w-4 text-blue-600" />
            <span>
              <strong>{scheduledCount}</strong> post(s) agendado(s) na fila
            </span>
          </div>
          {scheduledCount > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={onRunScheduled}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              Publicar agendados vencidos
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
