'use client';
import Link from 'next/link';
import { ArrowLeft, ArrowUpRight, Flame, Check, CheckCircle2, ChevronDown, Download, ImagePlus, Loader2, RefreshCw, ShieldCheck, Smartphone } from 'lucide-react';
import { toast } from 'sonner';
import type { Product, Store } from '@/lib/types';
import { instagramProductLink, type InstagramMediaKind, type InstagramTarget, type InstagramPost, type InstagramSnapshot } from '@/lib/instagram-contract';
import { instagramDesignFormat, type InstagramDesign } from '@/lib/instagram-design';
import { catalogThumbnailUrl } from '@/lib/catalog-image-url';
import InstagramDesignEditor from './InstagramDesignEditor';

type Props = {
  store: Store | null; products: Product[]; product?: Product; productId: string; onProduct: (value: string) => void;
  target: InstagramTarget; onTarget: (value: InstagramTarget) => void;
  mediaKind: InstagramMediaKind; onMediaKind: (value: InstagramMediaKind) => void;
  carouselBlobs: Blob[]; onCarouselBlobs: (blobs: Blob[]) => void;
  reelFile: File | null; onReelFile: (file: File | null) => void;
  scheduledFor: string; onScheduledFor: (value: string) => void;
  design: InstagramDesign; onDesign: (value: InstagramDesign) => void;
  onBackground: (url: string) => void; onLogo: (url: string) => void; onSaveStyle: () => void;
  imageUrl: string; onImage: (url: string) => void;
  creatorHandle: string; onCreatorHandle: (value: string) => void; onAddHashtag: (tag: string) => void;
  snapshot: InstagramSnapshot | null; connected: boolean; ready: boolean; busy: boolean; generating: boolean;
  preview: string; hasArt: boolean; caption: string; effectiveCaption: string; onCaption: (value: string) => void;
  review: boolean; onReview: (value: boolean) => void; progress: string; onGenerate: () => void;
  onConnect: () => void; onDisconnect: () => void; onPublish: () => void; onCheckPost: (post: InstagramPost) => void;
  statusLabels: Record<InstagramPost['status'], string>;
};
const primary = 'inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-slate-950 px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-violet-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-600 disabled:cursor-not-allowed disabled:opacity-40';
function Instagram() {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-8 w-8"><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" /></svg>;
}
export default function InstagramStudioView(p: Props) {
  const format = instagramDesignFormat(p.target, p.design);
  const quota = p.snapshot?.quota;
  const quotaExhausted = Boolean(quota && quota.remainingToday <= 0);
  const publishReady = p.hasArt && !p.generating && p.ready && !p.busy && !quotaExhausted && (p.target !== 'story' || p.snapshot?.account?.account_type === 'BUSINESS');
  const isSharedAccount = Boolean(p.snapshot?.account?.shared);
  return <div className="mx-auto max-w-7xl space-y-5 pb-12">
    <header className="relative overflow-hidden rounded-[28px] border border-fuchsia-200 bg-[linear-gradient(115deg,#fff7ed_0%,#fff1f5_45%,#f3e8ff_100%)] p-6 shadow-[0_12px_40px_-24px_rgba(192,38,211,0.45)] sm:p-8">
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-[linear-gradient(90deg,#f59e0b,#ec4899,#9333ea)]" />
      <div aria-hidden="true" className="pointer-events-none absolute -right-10 -top-20 h-64 w-64 rounded-full bg-fuchsia-200/50 blur-3xl" />
      <div className="relative flex flex-wrap items-center justify-between gap-5">
        <div><Link href="/dashboard/produtos" className="inline-flex min-h-8 items-center gap-2 text-[11px] font-semibold text-slate-600 hover:text-violet-800"><ArrowLeft className="h-3.5 w-3.5" />Meus produtos</Link><div className="mt-3 flex items-center gap-4"><span aria-hidden="true" className="relative flex h-14 w-14 shrink-0 items-center justify-center rounded-[20px] bg-[linear-gradient(145deg,#9333ea_0%,#db2777_55%,#f97316_100%)] text-white shadow-lg shadow-pink-500/25"><Instagram /><span className="absolute -bottom-1.5 -right-1.5 flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-orange-100 text-orange-600 motion-safe:animate-pulse"><Flame className="h-4 w-4" fill="currentColor" /></span></span><div><p className="text-[9px] font-bold uppercase tracking-[0.24em] text-fuchsia-700">Estúdio de criação</p><h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-950 sm:text-3xl">Turbine seu <span className="bg-[linear-gradient(100deg,#7e22ce,#be185d,#c2410c)] bg-clip-text text-transparent">Instagram</span></h1></div></div><p className="mt-4 max-w-xl text-sm leading-6 text-slate-600">Transforme seus materiais em publicações com a identidade da sua loja. Crie, personalize e compartilhe no Feed ou nos Stories.</p></div>
        <div className="rounded-2xl border border-slate-200/80 bg-white/80 px-4 py-3"><p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Criando para</p><p className="mt-1 text-sm font-bold text-slate-800">{p.store?.nome_loja || 'Sua loja'}</p></div>
      </div>
    </header>
    <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white px-5 py-4" aria-label="Conexão do Instagram">
      <div className="flex min-w-0 items-center gap-3"><span className={'flex h-9 w-9 shrink-0 items-center justify-center rounded-full ' + (p.connected ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500')}><ShieldCheck className="h-4 w-4" /></span><div><h2 className="text-xs font-semibold text-slate-800">{p.connected ? (isSharedAccount ? `Instagram oficial da Educalizando (@${p.snapshot?.account?.username})` : '@' + p.snapshot?.account?.username) : 'Conecte seu Instagram profissional'}</h2><p className="mt-1 text-[11px] text-slate-500">{p.connected ? (isSharedAccount ? 'Módulo liberado! Você publica seus materiais diretamente no Instagram da Educalizando.' : 'Conexão privada da sua loja') : !p.snapshot?.configured || p.snapshot?.migrationRequired ? 'Você pode criar e baixar suas artes enquanto a publicação aguarda ativação.' : 'Autorize pelo Instagram e publique na sua própria conta.'}</p></div></div>
      {isSharedAccount ? (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1.5 text-[11px] font-bold text-emerald-700 border border-emerald-200">Conectado à Educalizando</span>
      ) : (
        <details className="relative text-xs"><summary className="flex min-h-9 cursor-pointer list-none items-center gap-2 rounded-xl border border-slate-200 px-3 font-semibold text-slate-600">Gerenciar conexão<ChevronDown className="h-3.5 w-3.5" /></summary><div className="absolute right-0 z-30 mt-2 w-72 space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xl"><p className="text-[11px] leading-5 text-slate-500">{p.connected ? 'Autorização válida até ' + new Date(p.snapshot!.account!.expires_at).toLocaleDateString('pt-BR') + '.' : 'A senha fica no Instagram. Não informe sua senha à Educalizando.'}</p><button disabled={p.busy || !p.snapshot?.configured || p.snapshot.migrationRequired} onClick={p.onConnect} className={primary + ' w-full !min-h-10 !text-xs'}>{p.connected ? 'Reconectar Instagram' : 'Conectar Instagram'}</button>{p.snapshot?.account && <button onClick={p.onDisconnect} disabled={p.busy} className="min-h-10 w-full rounded-xl text-xs font-semibold text-rose-700">Desconectar desta loja</button>}<p className="text-[10px] leading-5 text-slate-400">Feed para contas profissionais. Stories exigem conta do tipo Empresa. Desconectar interrompe novos envios; uma publicação em andamento pode ser concluída.</p></div></details>
      )}
    </section>
    {quota && (
      <section className="rounded-2xl border border-violet-200 bg-gradient-to-r from-violet-50/80 via-white to-fuchsia-50/80 px-5 py-4 flex flex-wrap items-center justify-between gap-4" aria-label="Limite diário e meta de indicações">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-extrabold text-slate-900">
              Postagens hoje: {quota.usedToday} de {quota.dailyLimit}
            </span>
            <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${quota.remainingToday > 0 ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-900'}`}>
              {quota.remainingToday > 0 ? `${quota.remainingToday} disponível hoje (Story ou Feed)` : 'Limite diário atingido'}
            </span>
          </div>
          <p className="text-[11px] text-slate-600">
            {quota.goalReached
              ? `Meta batida! Você indicou ${quota.referralsCount} criadores e liberou até 10 postagens por dia no Story e no Feed.`
              : `Indique ${quota.referralGoal} criadores para liberar até 10 postagens por dia (Story e Feed). Progresso atual: ${quota.referralsCount}/${quota.referralGoal}.`}
          </p>
        </div>
        {!quota.goalReached && (
          <Link href="/dashboard/indicacoes" className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-violet-700 px-3.5 text-xs font-bold text-white shadow-sm hover:bg-violet-800">
            Indicar criadores ({quota.referralsCount}/{quota.referralGoal})
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        )}
      </section>
    )}
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_390px]">
      <section id="instagram-editor" className="min-w-0 overflow-hidden rounded-[24px] border border-slate-200 bg-white">
        <div className="border-b border-slate-100 px-5 py-5 sm:px-6"><div className="flex items-center justify-between gap-3"><h2 className="text-sm font-bold text-slate-900">Monte sua publicação</h2><a href="#instagram-preview" className="inline-flex min-h-9 items-center text-[11px] font-semibold text-violet-700 xl:hidden">Ver prévia</a><span className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-400"><span className="h-1.5 w-1.5 rounded-full bg-violet-500" />Prévia automática</span></div>
          <div className="mt-4 space-y-2">
            <label className="block text-[11px] font-semibold text-slate-500">Material publicado ou post livre<select value={p.productId} disabled={p.busy} onChange={e => p.onProduct(e.target.value)} className="mt-2 min-h-12 w-full truncate rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-sm font-medium text-slate-800 outline-none focus:border-violet-400"><option value="">Post livre (somente minha imagem + legenda)</option>{p.products.map(item => <option key={item.id} value={item.id}>{item.titulo}</option>)}</select></label>
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-xl border border-violet-300 bg-violet-50 px-3.5 text-xs font-bold text-violet-800 hover:bg-violet-100">
                <ImagePlus className="h-4 w-4" />
                Enviar nova imagem
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  disabled={p.busy}
                  className="sr-only"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 8000000) {
                      toast.error('Escolha JPG, PNG ou WebP de até 8 MB.');
                      return;
                    }
                    const reader = new FileReader();
                    reader.onload = () => {
                      if (typeof reader.result === 'string') {
                        p.onImage(reader.result);
                        toast.success('Imagem carregada na prévia! Edite a legenda e publique.');
                      }
                    };
                    reader.readAsDataURL(file);
                    e.target.value = '';
                  }}
                />
              </label>
              {p.imageUrl && (
                <button type="button" disabled={p.busy} onClick={() => p.onImage('')} className="inline-flex min-h-10 items-center rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-600 hover:bg-slate-50">
                  Remover imagem enviada
                </button>
              )}
            </div>
          </div>
          <label className="mt-4 block text-[11px] font-semibold text-slate-500">
            @ do criador no Instagram (para marcação)
            <input
              type="text"
              disabled={p.busy}
              value={p.creatorHandle}
              onChange={e => p.onCreatorHandle(e.target.value)}
              placeholder="@seuinstagram"
              className="mt-2 min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-sm font-medium text-slate-800 outline-none focus:border-violet-400"
            />
            <span className="mt-1 block text-[10px] font-normal text-slate-400">
              {p.target === 'feed'
                ? 'No Feed, o criador é marcado na legenda e na foto da publicação.'
                : 'No Story, a API do Instagram não aceita menção clicável — exibimos o @ na própria arte.'}
            </span>
          </label>
          <fieldset disabled={p.busy} className="mt-4"><legend className="sr-only">Onde você quer publicar?</legend><div className="grid grid-cols-2 gap-2 rounded-2xl bg-slate-100 p-1.5">{(['story', 'feed'] as const).map(target => <label key={target} className={'flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl text-xs font-bold transition ' + (p.target === target ? 'bg-white text-slate-900 shadow-sm ring-1 ring-slate-200/50' : 'text-slate-500 hover:text-slate-900')}><input type="radio" name="instagram-format" className="sr-only" checked={p.target === target} onChange={() => p.onTarget(target)} /><span className={'block rounded-sm border-2 ' + (target === 'story' ? 'h-4 w-2.5' : 'h-3.5 w-3')} />{target === 'story' ? 'Story · 9:16' : p.design.square ? 'Feed · 1:1' : 'Feed · 4:5'}{p.target === target && <Check className="h-3.5 w-3.5 text-violet-600" />}</label>)}</div></fieldset>
          {p.target === 'feed' && (
            <div className="mt-3 space-y-3">
              <div className="grid grid-cols-3 gap-2">
                {([
                  ['image', 'Imagem única'],
                  ['carousel', 'Carrossel (até 10)'],
                  ['reel', 'Reels (Vídeo)'],
                ] as const).map(([kind, label]) => (
                  <button
                    key={kind}
                    type="button"
                    disabled={p.busy}
                    onClick={() => p.onMediaKind(kind)}
                    className={`min-h-10 rounded-xl border px-2 text-xs font-bold transition ${
                      p.mediaKind === kind
                        ? 'border-violet-500 bg-violet-50 text-violet-900'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {p.mediaKind === 'carousel' && (
                <div className="rounded-xl border border-violet-200 bg-violet-50/60 p-3 space-y-2 text-xs">
                  <p className="font-bold text-violet-900">Fotos extras do Carrossel ({p.carouselBlobs.length}/9 além da capa)</p>
                  <label className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-lg bg-white px-3 font-bold text-violet-700 border border-violet-200">
                    Adicionar fotos ao Carrossel
                    <input
                      type="file"
                      multiple
                      accept="image/jpeg,image/png,image/webp"
                      className="sr-only"
                      onChange={async (e) => {
                        const files = Array.from(e.target.files || []).slice(0, 9 - p.carouselBlobs.length);
                        const converted: Blob[] = [];
                        for (const file of files) {
                          if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 8000000) continue;
                          const bitmap = await createImageBitmap(file);
                          const canvas = document.createElement('canvas');
                          canvas.width = bitmap.width;
                          canvas.height = bitmap.height;
                          const ctx = canvas.getContext('2d');
                          ctx?.drawImage(bitmap, 0, 0);
                          bitmap.close();
                          const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.92));
                          if (blob) converted.push(blob);
                        }
                        if (converted.length) p.onCarouselBlobs([...p.carouselBlobs, ...converted].slice(0, 9));
                        e.target.value = '';
                      }}
                    />
                  </label>
                  {p.carouselBlobs.length > 0 && (
                    <button type="button" onClick={() => p.onCarouselBlobs([])} className="ml-2 text-[11px] font-semibold text-rose-600">Limpar extras</button>
                  )}
                </div>
              )}
              {p.mediaKind === 'reel' && (
                <div className="rounded-xl border border-fuchsia-200 bg-fuchsia-50/60 p-3 space-y-2 text-xs">
                  <p className="font-bold text-fuchsia-900">Vídeo do Reel (MP4/MOV até 50 MB)</p>
                  <label className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-lg bg-white px-3 font-bold text-fuchsia-700 border border-fuchsia-200">
                    {p.reelFile ? `Selecionado: ${p.reelFile.name}` : 'Escolher vídeo MP4'}
                    <input
                      type="file"
                      accept="video/mp4,video/quicktime"
                      className="sr-only"
                      onChange={e => {
                        const file = e.target.files?.[0] || null;
                        if (file && file.size > 50 * 1024 * 1024) {
                          toast.error('O vídeo deve ter no máximo 50 MB.');
                          return;
                        }
                        p.onReelFile(file);
                      }}
                    />
                  </label>
                </div>
              )}
            </div>
          )}
          <label className="mt-3 block text-[11px] font-semibold text-slate-500">
            Agendar publicação (opcional — deixe em branco para publicar agora)
            <input
              type="datetime-local"
              disabled={p.busy}
              value={p.scheduledFor}
              onChange={e => p.onScheduledFor(e.target.value)}
              className="mt-1.5 min-h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-xs font-medium text-slate-800 outline-none focus:border-violet-400"
            />
          </label>
        </div>
        <div className="p-5 sm:p-6"><InstagramDesignEditor value={p.design} onChange={p.onDesign} productTitle={p.product?.titulo || ''} storeColor={p.store?.cor_primaria || '#172033'} thumbnail={p.imageUrl || catalogThumbnailUrl(p.product?.capa_url)} onImage={p.onImage} target={p.target} onBackground={p.onBackground} onLogo={p.onLogo} onSave={p.onSaveStyle} disabled={p.busy} /></div>
        <details open={p.target === 'feed'} className="border-t border-slate-100 px-5 py-5 sm:px-6"><summary className="flex min-h-8 cursor-pointer list-none items-center justify-between text-xs font-bold text-slate-800">Legenda, marcação e hashtags<span className="flex items-center gap-2 text-[10px] font-normal text-slate-400">{p.effectiveCaption.length}/2200<ChevronDown className="h-4 w-4" /></span></summary><label className="mt-4 block text-xs text-slate-500">{p.target === 'feed' ? 'Legenda e hashtags do feed (enviado na publicação)' : 'Texto de apoio (a API do Instagram não envia legenda no Story)'}<textarea disabled={p.busy} maxLength={2150} value={p.caption} onChange={e => p.onCaption(e.target.value)} rows={8} className="mt-2 w-full rounded-xl border border-slate-200 bg-slate-50/40 p-3 text-sm leading-6 text-slate-700 outline-none focus:border-violet-400" /></label>{p.target === 'feed' && <div className="mt-3 flex flex-wrap items-center gap-1.5"><span className="text-[10px] font-semibold text-slate-500 mr-1">Adicionar hashtag:</span>{['#EducacaoInfantil', '#Alfabetizacao', '#AtividadesPedagogicas', '#MaterialDidatico', '#BNCC', '#Professores'].map(tag => <button key={tag} type="button" disabled={p.busy} onClick={() => p.onAddHashtag(tag)} className="rounded-full border border-violet-200 bg-violet-50 px-2.5 py-1 text-[10px] font-bold text-violet-800 hover:bg-violet-100">+ {tag}</button>)}</div>}<p className="mt-2 text-[10px] leading-5 text-slate-400">Menção @educalizando_brasil incluída na legenda do feed, mesmo no modelo Somente imagem. Revise informações e textos antes de publicar.</p><details className="mt-3 text-xs text-slate-500"><summary className="cursor-pointer font-semibold">Links e marcações: como funciona</summary><p className="mt-2 text-[11px] leading-6">No Feed, a legenda aceita hashtags, @criador e também enviamos a marcação na foto. No Story, a API da Meta aceita somente a imagem (por isso o @criador vai impresso na arte).</p></details></details>
      </section>
      <aside id="instagram-preview" className="min-w-0 self-start xl:sticky xl:top-5">
        <div className="overflow-hidden rounded-[24px] border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4"><h2 className="text-xs font-bold text-slate-800">Prévia da sua arte</h2><span className="rounded-lg bg-slate-100 px-2 py-1 text-[9px] font-semibold tabular-nums text-slate-500">{format.width} × {format.height}</span></div>
          <div className="relative flex min-h-64 justify-center bg-[radial-gradient(ellipse_at_top,_#f0edf6,_#e8eaf0)] p-5">
            {p.preview ? <img src={p.preview} width={format.width} height={format.height} alt={'Prévia da divulgação de ' + p.product?.titulo} className={'max-h-[510px] w-auto max-w-full rounded-xl object-contain shadow-[0_16px_40px_-15px_rgba(15,23,42,0.45)] transition-opacity ' + (!p.hasArt ? 'opacity-50' : '')} /> : <div className="flex min-h-80 flex-col items-center justify-center gap-3 text-center"><ImagePlus className="h-10 w-10 text-slate-300" strokeWidth={1} /><p className="max-w-48 text-xs leading-6 text-slate-500">Escolha um material para ver sua publicação ganhar forma.</p></div>}
            {p.generating && <div role="status" className="absolute inset-0 flex items-center justify-center"><span className="inline-flex items-center gap-2 rounded-full border border-white/60 bg-white/90 px-4 py-2 text-xs font-semibold text-slate-700 shadow-sm backdrop-blur"><Loader2 className="h-3.5 w-3.5 animate-spin" />Atualizando prévia</span></div>}
          </div>
          <div className="space-y-3 p-4"><div className="grid grid-cols-[1fr_auto] gap-2">{p.preview && p.hasArt && !p.generating ? <a href={p.preview} download={'educalizando-' + p.target + '-' + (p.product?.slug || p.product?.id || 'material') + '.jpg'} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 transition hover:bg-slate-50"><Download className="h-4 w-4" />Baixar imagem</a> : <button disabled className="min-h-11 rounded-xl border border-slate-200 text-xs text-slate-300">Baixar imagem</button>}<button type="button" onClick={p.onGenerate} disabled={(!p.product?.capa_url && !p.imageUrl) || p.busy || p.generating} aria-label="Atualizar prévia" title="Atualizar prévia" className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 text-slate-500 transition hover:bg-slate-50 disabled:opacity-40"><RefreshCw className={'h-4 w-4 ' + (p.generating ? 'animate-spin' : '')} /></button></div>
            <button disabled={!publishReady} onClick={() => p.onReview(true)} className={primary + ' w-full'}>{quotaExhausted ? 'Limite diário atingido' : 'Revisar e publicar'}<ArrowUpRight className="h-4 w-4" /></button>
            <p className="text-center text-[10px] leading-5 text-slate-400">{quotaExhausted ? (quota?.goalReached ? 'Você atingiu o limite de 10 postagens de hoje. Volte amanhã.' : 'Você já usou suas 3 postagens de hoje. Indique 10 criadores para liberar 10/dia!') : p.connected ? 'Publicação em @' + p.snapshot?.account?.username + ' somente após sua confirmação.' : 'Você já pode baixar a arte. Conecte o Instagram para publicar.'}</p>
            {p.review && <div className="space-y-3 rounded-2xl border border-violet-200 bg-violet-50 p-4"><h3 className="text-sm font-bold text-slate-900">Tudo pronto para publicar?</h3><p className="text-xs leading-6 text-slate-600">Sua arte será publicada como <strong>{p.target === 'story' ? 'Story' : 'Feed'}</strong> em <strong>@{p.snapshot?.account?.username}</strong>. Confira a imagem e o destino antes de confirmar.</p><button onClick={p.onPublish} disabled={p.busy || !publishReady} className={primary + ' w-full !min-h-11 !rounded-xl !text-xs'}>Confirmar e publicar {p.target === 'story' ? 'Story' : 'no Feed'}</button><button onClick={() => p.onReview(false)} className="min-h-9 w-full text-xs font-semibold text-slate-500">Voltar e revisar</button></div>}
            {p.busy && p.progress && <p role="status" className="flex items-center gap-2 text-xs text-violet-700"><Loader2 className="h-4 w-4 animate-spin" />{p.progress}</p>}
          </div>
        </div>
        <div className="mt-4 flex items-start gap-3 px-3 text-[11px] leading-6 text-slate-500"><Smartphone className="mt-1 h-4 w-4 shrink-0 text-slate-400" /><p>{p.design.layout === 'image' ? 'Somente imagem: nenhuma informação é desenhada sobre a foto. Para ver a imagem inteira sem recortes, use Imagem → Imagem inteira.' : 'Confira o recorte, a legibilidade e os detalhes. Nada é publicado enquanto você personaliza.'}</p></div>
        {p.product && p.store && <button type="button" onClick={async () => { try { await navigator.clipboard.writeText(instagramProductLink(p.store!, p.product!)); toast.success('Link do produto copiado.'); } catch { toast.error('Não foi possível copiar neste navegador.'); } }} className="mt-2 flex min-h-10 w-full items-center justify-center gap-2 text-[11px] font-semibold text-slate-500 hover:text-violet-800">Copiar link do produto<ArrowUpRight className="h-3.5 w-3.5" /></button>}
      </aside>
    </div>
    <section className="rounded-[24px] border border-slate-200 bg-white p-5 sm:p-6"><div className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-slate-400" /><h2 className="text-sm font-bold text-slate-800">Histórico de publicações</h2></div><p className="mt-2 text-[11px] leading-6 text-slate-500">A confirmação aparece após o retorno do Instagram. Se o resultado estiver pendente, confira sua conta antes de repetir.</p><div className="mt-4 divide-y divide-slate-100">{p.snapshot?.posts.length ? p.snapshot.posts.map(post => <div key={post.id} className="flex flex-wrap items-center justify-between gap-3 py-4"><div><p className="text-xs font-semibold text-slate-800">{post.target === 'story' ? 'Story' : 'Feed'} · {p.statusLabels[post.status]}</p><p className="mt-1 text-[10px] text-slate-400">{new Date(post.created_at).toLocaleString('pt-BR')}</p>{post.error_message && <p className="mt-2 max-w-xl text-xs leading-5 text-amber-800">{post.error_message}</p>}</div>{!['published', 'failed'].includes(post.status) && <button disabled={p.busy} onClick={() => p.onCheckPost(post)} className="min-h-10 rounded-xl border border-slate-200 px-3 text-[11px] font-semibold text-slate-600">{post.status === 'processing' ? 'Concluir publicação aprovada' : 'Consultar situação'}</button>}</div>) : <p className="py-5 text-center text-xs text-slate-400">Sua primeira publicação começa aqui.</p>}</div></section>
  </div>;
}
