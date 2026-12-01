'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ImagePlus,
  Loader2,
  Megaphone,
  Pause,
  Play,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Square,
  Store,
  Trash2,
  UserRound,
  Users,
  XCircle,
} from 'lucide-react';
import Link from 'next/link';
import { toast } from 'sonner';
import { uploadToObjectStorage } from '@/lib/object-storage-client';

type BroadcastContact = {
  id: string;
  token: string;
  name: string;
  role: 'creator' | 'client';
  storeName: string | null;
  phoneLabel: string;
  source: 'Criador' | 'Cliente';
};

type ContactDeliveryStatus =
  | { state: 'pending' }
  | { state: 'sending' }
  | { state: 'sent'; at: string }
  | { state: 'failed'; error: string; at: string };

type AudienceFilter = 'all' | 'creator' | 'client';
type StatusFilter = 'all' | 'sent' | 'failed' | 'pending';

type DelayOption = {
  id: string;
  label: string;
  minSeconds: number;
  maxSeconds: number;
  hint: string;
};

const DELAY_OPTIONS: DelayOption[] = [
  { id: 'fast', label: 'Rápido (3s a 5s)', minSeconds: 3, maxSeconds: 5, hint: 'Recomendado apenas para poucos contatos' },
  { id: 'safe', label: 'Seguro (8s a 12s) — Recomendado', minSeconds: 8, maxSeconds: 12, hint: 'Intervalo humano natural para evitar bloqueio' },
  { id: 'ultra', label: 'Ultra seguro (15s a 22s)', minSeconds: 15, maxSeconds: 22, hint: 'Ideal para listas grandes com proteção reforçada' },
  { id: 'slow', label: 'Lento (30s a 40s)', minSeconds: 30, maxSeconds: 40, hint: 'Proteção máxima contra banimento' },
];

const PRESETS = [
  {
    id: 'support_apology',
    title: 'Desculpas pela ausência (Suporte de volta)',
    description: 'Justifica que o número de suporte estava fora e avisa que o atendimento voltou.',
    message:
      'Olá, {{nome}}! 💙\n\nPassando aqui pela Educalizando para pedir sinceras desculpas pela nossa ausência recente. Estávamos temporariamente sem o nosso número de suporte funcionando, mas já normalizamos tudo e o atendimento está de volta!\n\nSe você teve qualquer dúvida, pendência, dificuldade com algum material ou precisou falar com a gente nesse período, pode responder esta mensagem agora mesmo que nossa equipe vai te atender com todo carinho.\n\nAgradecemos muito pela compreensão e parceria! ✨',
  },
  {
    id: 'general_news',
    title: 'Comunicado geral / Novidades',
    description: 'Avise clientes e criadores sobre novidades ou melhorias na plataforma.',
    message:
      'Olá, {{nome}}! 🌟\n\nTemos novidades na Educalizando! Passamos para avisar que continuamos melhorando a plataforma todos os dias para oferecer a melhor experiência para você.\n\nAcesse agora: https://www.educalizando.com.br\n\nQualquer dúvida, responda esta mensagem! 💙',
  },
  {
    id: 'custom',
    title: 'Mensagem personalizada',
    description: 'Escreva um comunicado livre do zero.',
    message: 'Olá, {{nome}}! ',
  },
] as const;

export default function AdminBroadcastPage() {
  const [contacts, setContacts] = useState<BroadcastContact[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [statuses, setStatuses] = useState<Record<string, ContactDeliveryStatus>>({});
  const [audience, setAudience] = useState<AudienceFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [query, setQuery] = useState('');
  const [activePreset, setActivePreset] = useState<string>(PRESETS[0].id);
  const [message, setMessage] = useState<string>(PRESETS[0].message);
  const [delayId, setDelayId] = useState<string>('safe');
  const [imageUrl, setImageUrl] = useState('');
  const [uploading, setUploading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [whatsappConnected, setWhatsappConnected] = useState<boolean | null>(null);
  const [resettingHistory, setResettingHistory] = useState(false);

  const [sending, setSending] = useState(false);
  const [paused, setPaused] = useState(false);
  const [countdownSeconds, setCountdownSeconds] = useState<number>(0);
  const [progress, setProgress] = useState<{ processed: number; total: number; sent: number; failed: number } | null>(null);

  const pausedRef = useRef(false);
  const cancelledRef = useRef(false);

  useEffect(() => {
    async function load() {
      try {
        const res = await fetch('/api/admin/whatsapp-broadcast', { cache: 'no-store' });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Não foi possível carregar os contatos.');
        const list = (data.contacts || []) as BroadcastContact[];
        const saved = (data.savedStatuses || {}) as Record<string, ContactDeliveryStatus>;
        setContacts(list);
        setStatuses(saved);
        // Seleciona automaticamente quem ainda não recebeu nesta campanha
        setSelectedIds(new Set(list.filter((c) => saved[c.id]?.state !== 'sent').map((c) => c.id)));
        setWhatsappConnected(Boolean(data.whatsapp?.connected));
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Erro ao carregar contatos.');
      } finally {
        setLoading(false);
      }
    }
    void load();
  }, []);

  const selectedDelay = useMemo(
    () => DELAY_OPTIONS.find((d) => d.id === delayId) || DELAY_OPTIONS[1],
    [delayId],
  );

  const audienceContacts = useMemo(() => {
    if (audience === 'all') return contacts;
    return contacts.filter((c) => c.role === audience);
  }, [contacts, audience]);

  const filteredContacts = useMemo(() => {
    const term = query.trim().toLocaleLowerCase('pt-BR');
    return audienceContacts.filter((c) => {
      const st = statuses[c.id]?.state || 'pending';
      if (statusFilter === 'sent' && st !== 'sent') return false;
      if (statusFilter === 'failed' && st !== 'failed') return false;
      if (statusFilter === 'pending' && st !== 'pending' && st !== 'sending') return false;
      if (!term) return true;
      return `${c.name} ${c.storeName || ''} ${c.source} ${c.phoneLabel}`.toLocaleLowerCase('pt-BR').includes(term);
    });
  }, [audienceContacts, query, statuses, statusFilter]);

  const creatorsCount = useMemo(() => contacts.filter((c) => c.role === 'creator').length, [contacts]);
  const clientsCount = useMemo(() => contacts.filter((c) => c.role === 'client').length, [contacts]);

  const sentContactsList = useMemo(
    () => contacts.filter((c) => statuses[c.id]?.state === 'sent'),
    [contacts, statuses],
  );
  const failedContactsList = useMemo(
    () =>
      contacts
        .filter((c) => statuses[c.id]?.state === 'failed')
        .map((c) => ({
          ...c,
          error: (statuses[c.id] as { state: 'failed'; error: string })?.error || 'Falha no envio.',
        })),
    [contacts, statuses],
  );

  const selectedContacts = useMemo(
    () => contacts.filter((c) => selectedIds.has(c.id)),
    [contacts, selectedIds],
  );

  const avgSeconds = (selectedDelay.minSeconds + selectedDelay.maxSeconds) / 2;
  const estimatedMinutes = Math.max(1, Math.ceil((selectedContacts.length * avgSeconds) / 60));

  const previewContact = selectedContacts[0] || audienceContacts[0] || { name: 'Educador(a)', storeName: 'Educalizando' };
  const previewText = message
    .replace(/\{\{nome\}\}/gi, previewContact.name.split(/\s+/)[0] || 'Educador(a)')
    .replace(/\{\{loja\}\}/gi, previewContact.storeName || 'Educalizando');

  function handleSelectAudience(next: AudienceFilter) {
    if (sending) return;
    setAudience(next);
    const matching = next === 'all' ? contacts : contacts.filter((c) => c.role === next);
    setSelectedIds(new Set(matching.map((c) => c.id)));
  }

  function selectAllFiltered() {
    if (sending) return;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      filteredContacts.forEach((c) => next.add(c.id));
      return next;
    });
  }

  function selectOnlyFailed() {
    if (sending) return;
    const failedIds = failedContactsList.map((c) => c.id);
    if (!failedIds.length) return;
    setSelectedIds(new Set(failedIds));
    setStatusFilter('failed');
    toast.info(`${failedIds.length} contato(s) com falha selecionado(s) para reenvio.`);
  }

  function unselectAlreadySent() {
    if (sending) return;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      sentContactsList.forEach((c) => next.delete(c.id));
      return next;
    });
    toast.info('Contatos já enviados foram desmarcados.');
  }

  async function handleResetCampaign() {
    if (sending || resettingHistory) return;
    setResettingHistory(true);
    try {
      const res = await fetch('/api/admin/whatsapp-broadcast', { method: 'DELETE' });
      if (!res.ok) throw new Error('Não foi possível limpar o histórico.');
      setStatuses({});
      setProgress(null);
      setStatusFilter('all');
      setSelectedIds(new Set(audienceContacts.map((c) => c.id)));
      toast.success('Histórico limpo! Todos os contatos estão prontos para uma nova campanha.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao limpar histórico.');
    } finally {
      setResettingHistory(false);
    }
  }

  function clearSelection() {
    if (sending) return;
    setSelectedIds(new Set());
  }

  function toggleContact(id: string) {
    if (sending) return;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleImageUpload(file: File | null) {
    if (!file) return;
    setUploading(true);
    try {
      const url = await uploadToObjectStorage('main-banners', file);
      setImageUrl(url);
      toast.success('Imagem anexada ao comunicado.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Não foi possível enviar a imagem.');
    } finally {
      setUploading(false);
    }
  }

  async function waitWithCountdown(seconds: number) {
    for (let remaining = seconds; remaining > 0; remaining -= 1) {
      if (cancelledRef.current) return;
      while (pausedRef.current && !cancelledRef.current) {
        await new Promise((r) => setTimeout(r, 300));
      }
      if (cancelledRef.current) return;
      setCountdownSeconds(remaining);
      await new Promise((r) => setTimeout(r, 1000));
    }
    setCountdownSeconds(0);
  }

  async function handleSendBroadcast() {
    if (!message.trim()) {
      toast.error('Escreva a mensagem antes de enviar.');
      return;
    }
    const queue = [...selectedContacts];
    if (!queue.length) {
      toast.error('Selecione pelo menos um contato para enviar.');
      return;
    }

    setSending(true);
    setPaused(false);
    pausedRef.current = false;
    cancelledRef.current = false;
    setCountdownSeconds(0);
    setProgress({ processed: 0, total: queue.length, sent: 0, failed: 0 });

    let totalSent = 0;
    let totalFailed = 0;

    try {
      for (let i = 0; i < queue.length; i += 1) {
        if (cancelledRef.current) break;

        while (pausedRef.current && !cancelledRef.current) {
          await new Promise((r) => setTimeout(r, 300));
        }
        if (cancelledRef.current) break;

        const contact = queue[i];
        setStatuses((prev) => ({ ...prev, [contact.id]: { state: 'sending' } }));

        const res = await fetch('/api/admin/whatsapp-broadcast', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: message,
            imageUrl: imageUrl || undefined,
            contactTokens: [contact.token],
          }),
        });
        const data = await res.json();

        if (!res.ok && res.status === 503) {
          throw new Error(data.error || 'WhatsApp administrativo desconectado.');
        }

        const nowLabel = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        if (res.ok && Number(data.sent || 0) > 0) {
          totalSent += 1;
          setStatuses((prev) => ({ ...prev, [contact.id]: { state: 'sent', at: nowLabel } }));
        } else {
          totalFailed += 1;
          const errMsg = data?.failures?.[0]?.error || data?.error || 'Falha no envio.';
          setStatuses((prev) => ({ ...prev, [contact.id]: { state: 'failed', error: errMsg, at: nowLabel } }));
        }

        setProgress({
          processed: i + 1,
          total: queue.length,
          sent: totalSent,
          failed: totalFailed,
        });

        // Aguarda intervalo aleatório dentro da faixa configurada antes do próximo envio
        if (i + 1 < queue.length && !cancelledRef.current) {
          const span = selectedDelay.maxSeconds - selectedDelay.minSeconds;
          const waitSec = selectedDelay.minSeconds + Math.floor(Math.random() * (span + 1));
          await waitWithCountdown(waitSec);
        }
      }

      if (cancelledRef.current) {
        toast.warning(`Envio cancelado: ${totalSent} enviada(s) e ${totalFailed} falha(s) até o momento.`);
      } else if (totalFailed === 0) {
        toast.success(`Envio concluído! ${totalSent} mensagem(ns) enviada(s) com sucesso.`);
      } else {
        toast.warning(`Envio finalizado: ${totalSent} enviada(s) e ${totalFailed} falha(s).`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'O envio foi interrompido.');
    } finally {
      setSending(false);
      setPaused(false);
      pausedRef.current = false;
      setCountdownSeconds(0);
    }
  }

  function togglePause() {
    const next = !paused;
    setPaused(next);
    pausedRef.current = next;
  }

  function handleCancel() {
    cancelledRef.current = true;
    pausedRef.current = false;
    setPaused(false);
    setCountdownSeconds(0);
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24 text-slate-400 gap-3">
        <Loader2 className="w-6 h-6 animate-spin text-emerald-400" />
        <span>Carregando todos os contatos cadastrados (clientes e criadores)...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-xs font-bold mb-2">
            <Megaphone className="w-3.5 h-3.5" />
            Comunicado Geral via WhatsApp
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
            Envio em Massa (Clientes & Criadores)
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Envio 1 por 1 com temporizador anti-banimento e relatório individual de enviados e falhas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {(sentContactsList.length > 0 || failedContactsList.length > 0) && (
            <button
              type="button"
              disabled={sending || resettingHistory}
              onClick={() => void handleResetCampaign()}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold disabled:opacity-50"
            >
              {resettingHistory ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5" />}
              Nova campanha (limpar histórico)
            </button>
          )}
          {whatsappConnected ? (
            <span className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-bold">
              <CheckCircle2 className="w-4 h-4" />
              WhatsApp Admin Conectado
            </span>
          ) : (
            <Link
              href="/admin/whatsapp"
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs font-bold hover:bg-amber-500/25"
            >
              <AlertTriangle className="w-4 h-4" />
              WhatsApp Desconectado — Conectar
            </Link>
          )}
        </div>
      </div>

      {/* Cards de Resumo */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <button
          type="button"
          onClick={() => handleSelectAudience('all')}
          className={`text-left rounded-2xl p-4 border transition-all ${
            audience === 'all'
              ? 'bg-emerald-500/15 border-emerald-500/50'
              : 'bg-slate-950 border-slate-800 hover:border-slate-700'
          }`}
        >
          <div className="flex items-center justify-between text-slate-400 text-xs font-bold uppercase">
            <span>Todos os Contatos</span>
            <Users className="w-4 h-4 text-emerald-400" />
          </div>
          <p className="text-2xl font-black text-white mt-2">{contacts.length}</p>
          <p className="text-xs text-slate-400 mt-0.5">Clientes + Criadores com WhatsApp válido</p>
        </button>

        <button
          type="button"
          onClick={() => handleSelectAudience('creator')}
          className={`text-left rounded-2xl p-4 border transition-all ${
            audience === 'creator'
              ? 'bg-cyan-500/15 border-cyan-500/50'
              : 'bg-slate-950 border-slate-800 hover:border-slate-700'
          }`}
        >
          <div className="flex items-center justify-between text-slate-400 text-xs font-bold uppercase">
            <span>Somente Criadores</span>
            <Store className="w-4 h-4 text-cyan-400" />
          </div>
          <p className="text-2xl font-black text-white mt-2">{creatorsCount}</p>
          <p className="text-xs text-slate-400 mt-0.5">Lojas e produtores cadastrados</p>
        </button>

        <button
          type="button"
          onClick={() => handleSelectAudience('client')}
          className={`text-left rounded-2xl p-4 border transition-all ${
            audience === 'client'
              ? 'bg-blue-500/15 border-blue-500/50'
              : 'bg-slate-950 border-slate-800 hover:border-slate-700'
          }`}
        >
          <div className="flex items-center justify-between text-slate-400 text-xs font-bold uppercase">
            <span>Somente Clientes</span>
            <UserRound className="w-4 h-4 text-blue-400" />
          </div>
          <p className="text-2xl font-black text-white mt-2">{clientsCount}</p>
          <p className="text-xs text-slate-400 mt-0.5">Compradores e educadores cadastrados</p>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Coluna Esquerda: Mensagem & Temporizador */}
        <div className="lg:col-span-7 space-y-5 bg-slate-950 border border-slate-800 rounded-2xl p-5 sm:p-6">
          <div>
            <h2 className="text-sm font-black uppercase tracking-wider text-slate-300 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-400" />
              1. Escolha o modelo ou personalize
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mt-3">
              {PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  disabled={sending}
                  onClick={() => {
                    setActivePreset(preset.id);
                    setMessage(preset.message);
                  }}
                  className={`text-left p-3 rounded-xl border text-xs transition-all ${
                    activePreset === preset.id
                      ? 'bg-emerald-500/15 border-emerald-500/50 text-white'
                      : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <p className="font-bold">{preset.title}</p>
                  <p className="text-[11px] text-slate-400 mt-1 line-clamp-2">{preset.description}</p>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-slate-300 uppercase tracking-wider">
                Mensagem do WhatsApp
              </label>
              <span className="text-[11px] text-slate-400">
                Use <code className="text-emerald-300">{'{{nome}}'}</code> para personalizar
              </span>
            </div>
            <textarea
              rows={7}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              disabled={sending}
              className="w-full rounded-xl bg-slate-900 border border-slate-800 px-4 py-3 text-sm text-slate-100 focus:outline-none focus:border-emerald-500 leading-relaxed"
              placeholder="Escreva a mensagem que será enviada para todos..."
            />
          </div>

          {/* Temporizador Anti-Banimento */}
          <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-black uppercase tracking-wider text-amber-300 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4" />
                Temporizador Anti-Banimento (Delay entre envios)
              </h3>
              <span className="text-[11px] text-slate-400">
                Tempo estimado: ~{estimatedMinutes} min
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {DELAY_OPTIONS.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  disabled={sending}
                  onClick={() => setDelayId(option.id)}
                  className={`text-left p-2.5 rounded-xl border text-xs transition-all ${
                    delayId === option.id
                      ? 'bg-amber-500/15 border-amber-500/50 text-amber-100'
                      : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <p className="font-bold flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-amber-400" />
                    {option.label}
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5">{option.hint}</p>
                </button>
              ))}
            </div>
          </div>

          {/* Imagem opcional */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-bold text-slate-200 hover:bg-slate-800 cursor-pointer">
              {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ImagePlus className="w-4 h-4 text-emerald-400" />}
              <span>{uploading ? 'Enviando imagem...' : 'Anexar imagem (opcional)'}</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                disabled={uploading || sending}
                onChange={(e) => void handleImageUpload(e.target.files?.[0] || null)}
              />
            </label>

            {imageUrl && (
              <div className="flex items-center gap-2 text-xs text-emerald-300">
                <span>Imagem anexada</span>
                <button
                  type="button"
                  onClick={() => setImageUrl('')}
                  className="p-1 rounded-lg hover:bg-rose-500/20 text-rose-400"
                  title="Remover imagem"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>

          {/* Prévia */}
          <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-4 space-y-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Prévia para {previewContact.name}
            </p>
            <p className="text-xs text-slate-200 whitespace-pre-wrap leading-relaxed">{previewText}</p>
          </div>

          {/* Progresso & Controles */}
          {progress && (
            <div className="rounded-xl bg-slate-900 border border-slate-700 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-slate-200">
                <span className="flex items-center gap-2">
                  {sending && !paused && <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />}
                  {sending
                    ? paused
                      ? 'Envio pausado'
                      : countdownSeconds > 0
                        ? `Aguardando ${countdownSeconds}s para o próximo envio (anti-ban)...`
                        : 'Enviando mensagem...'
                    : 'Envio finalizado'}
                </span>
                <span>
                  {progress.processed} / {progress.total} ·{' '}
                  <span className="text-emerald-400">{progress.sent} enviadas</span> ·{' '}
                  <span className="text-rose-400">{progress.failed} falhas</span>
                </span>
              </div>
              <div className="w-full h-2.5 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-emerald-500 transition-all duration-300"
                  style={{ width: `${Math.round((progress.processed / Math.max(1, progress.total)) * 100)}%` }}
                />
              </div>

              {sending && (
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={togglePause}
                    className="px-3 py-1.5 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-200 text-xs font-bold flex items-center gap-1.5 hover:bg-amber-500/30"
                  >
                    {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                    {paused ? 'Retomar' : 'Pausar'}
                  </button>
                  <button
                    type="button"
                    onClick={handleCancel}
                    className="px-3 py-1.5 rounded-lg bg-rose-500/20 border border-rose-500/40 text-rose-200 text-xs font-bold flex items-center gap-1.5 hover:bg-rose-500/30"
                  >
                    <Square className="w-3.5 h-3.5" />
                    Parar envio
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Relatório de Enviados e Falhas */}
          {(sentContactsList.length > 0 || failedContactsList.length > 0) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" />
                    Enviados ({sentContactsList.length})
                  </p>
                  {!sending && sentContactsList.length > 0 && (
                    <button
                      type="button"
                      onClick={unselectAlreadySent}
                      className="text-[11px] font-bold text-emerald-300 hover:underline"
                    >
                      Desmarcar enviados
                    </button>
                  )}
                </div>
                <div className="max-h-36 overflow-y-auto space-y-1 text-xs text-emerald-100/90">
                  {sentContactsList.map((c) => (
                    <p key={c.id} className="truncate">
                      ✓ {c.name} ({c.source}) — {c.phoneLabel}
                    </p>
                  ))}
                  {sentContactsList.length === 0 && <p className="text-emerald-200/60">Nenhum enviado ainda.</p>}
                </div>
              </div>

              <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold text-rose-300 flex items-center gap-1.5">
                    <XCircle className="w-4 h-4" />
                    Falhas ({failedContactsList.length})
                  </p>
                  {!sending && failedContactsList.length > 0 && (
                    <button
                      type="button"
                      onClick={selectOnlyFailed}
                      className="text-[11px] font-bold text-rose-200 hover:underline flex items-center gap-1"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Selecionar falhas
                    </button>
                  )}
                </div>
                <div className="max-h-36 overflow-y-auto space-y-1 text-xs text-rose-100/90">
                  {failedContactsList.map((c) => (
                    <p key={c.id}>
                      • <strong>{c.name}</strong> ({c.phoneLabel}): {c.error}
                    </p>
                  ))}
                  {failedContactsList.length === 0 && <p className="text-rose-200/60">Nenhuma falha.</p>}
                </div>
              </div>
            </div>
          )}

          <button
            type="button"
            disabled={sending || !selectedContacts.length || !message.trim() || !whatsappConnected}
            onClick={() => void handleSendBroadcast()}
            className="w-full py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-black text-sm flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/20 transition-all"
          >
            {sending ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />}
            <span>
              {sending
                ? `Enviando (${progress?.processed || 0}/${progress?.total || selectedContacts.length})...`
                : `Iniciar Envio Seguro para ${selectedContacts.length} Contato(s)`}
            </span>
          </button>
        </div>

        {/* Coluna Direita: Lista de Destinatários com Status */}
        <div className="lg:col-span-5 bg-slate-950 border border-slate-800 rounded-2xl p-5 flex flex-col max-h-[820px]">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-800">
            <div>
              <h2 className="text-sm font-black uppercase tracking-wider text-slate-300">
                2. Destinatários ({selectedContacts.length})
              </h2>
              <p className="text-xs text-slate-400">Mostrando {filteredContacts.length} contatos</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={sending}
                onClick={selectAllFiltered}
                className="text-xs font-bold text-emerald-400 hover:underline disabled:opacity-40"
              >
                Marcar todos
              </button>
              <span className="text-slate-700">|</span>
              <button
                type="button"
                disabled={sending}
                onClick={clearSelection}
                className="text-xs font-bold text-slate-400 hover:text-slate-200 disabled:opacity-40"
              >
                Limpar
              </button>
            </div>
          </div>

          {/* Filtro por Status de Envio */}
          <div className="grid grid-cols-4 gap-1.5 my-3">
            {[
              { id: 'all', label: 'Todos' },
              { id: 'sent', label: `Enviados (${sentContactsList.length})` },
              { id: 'failed', label: `Falhas (${failedContactsList.length})` },
              { id: 'pending', label: 'Pendentes' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id as StatusFilter)}
                className={`py-1.5 px-2 rounded-lg text-[11px] font-bold transition-colors ${
                  statusFilter === tab.id
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-900 text-slate-400 hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative mb-3">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar por nome, loja ou telefone..."
              className="w-full rounded-xl bg-slate-900 border border-slate-800 pl-9 pr-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div className="flex-1 overflow-y-auto space-y-1.5 pr-1">
            {filteredContacts.map((contact) => {
              const checked = selectedIds.has(contact.id);
              const st = statuses[contact.id];
              return (
                <label
                  key={contact.id}
                  className={`flex items-center justify-between gap-3 p-2.5 rounded-xl border cursor-pointer transition-colors ${
                    st?.state === 'sent'
                      ? 'bg-emerald-500/10 border-emerald-500/40'
                      : st?.state === 'failed'
                        ? 'bg-rose-500/10 border-rose-500/40'
                        : checked
                          ? 'bg-slate-900 border-emerald-500/30'
                          : 'bg-slate-900/50 border-slate-800/80 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={sending}
                      onChange={() => toggleContact(contact.id)}
                      className="h-4 w-4 accent-emerald-500 shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-100 truncate">{contact.name}</p>
                      <p className="text-[11px] text-slate-400 truncate">
                        {contact.phoneLabel}
                        {contact.storeName ? ` · ${contact.storeName}` : ''}
                      </p>
                      {st?.state === 'failed' && (
                        <p className="text-[10px] text-rose-300 mt-0.5 truncate">{st.error}</p>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {st?.state === 'sending' && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300 flex items-center gap-1">
                        <Loader2 className="w-3 h-3 animate-spin" /> Enviando
                      </span>
                    )}
                    {st?.state === 'sent' && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300">
                        ✓ Enviado
                      </span>
                    )}
                    {st?.state === 'failed' && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/20 text-rose-300">
                        ✗ Falhou
                      </span>
                    )}
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        contact.role === 'creator'
                          ? 'bg-cyan-500/15 text-cyan-300'
                          : 'bg-blue-500/15 text-blue-300'
                      }`}
                    >
                      {contact.source}
                    </span>
                  </div>
                </label>
              );
            })}
            {filteredContacts.length === 0 && (
              <p className="text-center text-xs text-slate-500 py-8">Nenhum contato encontrado.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
