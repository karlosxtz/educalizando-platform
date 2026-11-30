'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ImagePlus,
  Loader2,
  Megaphone,
  Search,
  Send,
  Sparkles,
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
  name: string;
  role: 'creator' | 'client';
  storeName: string | null;
  phoneLabel: string;
  source: 'Criador' | 'Cliente';
};

type AudienceFilter = 'all' | 'creator' | 'client';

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

const BATCH_SIZE = 20;

export default function AdminBroadcastPage() {
  const [contacts, setContacts] = useState<BroadcastContact[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [audience, setAudience] = useState<AudienceFilter>('all');
  const [query, setQuery] = useState('');
  const [activePreset, setActivePreset] = useState<string>(PRESETS[0].id);
  const [message, setMessage] = useState<string>(PRESETS[0].message);
  const [imageUrl, setImageUrl] = useState('');
  const [uploading, setUploading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [whatsappConnected, setWhatsappConnected] = useState<boolean | null>(null);
  const [sending, setSending] = useState(false);
  const [progress, setProgress] = useState<{ processed: number; total: number; sent: number; failed: number } | null>(null);
  const [failures, setFailures] = useState<Array<{ id: string; name: string; error: string }>>([]);

  useEffect(() => {
    async function load() {
      try {
        const res = await fetch('/api/admin/whatsapp-broadcast', { cache: 'no-store' });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Não foi possível carregar os contatos.');
        const list = (data.contacts || []) as BroadcastContact[];
        setContacts(list);
        setSelectedIds(new Set(list.map((c) => c.id)));
        setWhatsappConnected(Boolean(data.whatsapp?.connected));
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Erro ao carregar contatos.');
      } finally {
        setLoading(false);
      }
    }
    void load();
  }, []);

  const audienceContacts = useMemo(() => {
    if (audience === 'all') return contacts;
    return contacts.filter((c) => c.role === audience);
  }, [contacts, audience]);

  const filteredContacts = useMemo(() => {
    const term = query.trim().toLocaleLowerCase('pt-BR');
    if (!term) return audienceContacts;
    return audienceContacts.filter((c) =>
      `${c.name} ${c.storeName || ''} ${c.source} ${c.phoneLabel}`.toLocaleLowerCase('pt-BR').includes(term),
    );
  }, [audienceContacts, query]);

  const creatorsCount = useMemo(() => contacts.filter((c) => c.role === 'creator').length, [contacts]);
  const clientsCount = useMemo(() => contacts.filter((c) => c.role === 'client').length, [contacts]);

  const selectedContacts = useMemo(
    () => contacts.filter((c) => selectedIds.has(c.id)),
    [contacts, selectedIds],
  );

  const previewContact = selectedContacts[0] || audienceContacts[0] || { name: 'Educador(a)', storeName: 'Educalizando' };
  const previewText = message
    .replace(/\{\{nome\}\}/gi, previewContact.name.split(/\s+/)[0] || 'Educador(a)')
    .replace(/\{\{loja\}\}/gi, previewContact.storeName || 'Educalizando');

  function handleSelectAudience(next: AudienceFilter) {
    setAudience(next);
    const matching = next === 'all' ? contacts : contacts.filter((c) => c.role === next);
    setSelectedIds(new Set(matching.map((c) => c.id)));
  }

  function selectAllFiltered() {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      filteredContacts.forEach((c) => next.add(c.id));
      return next;
    });
  }

  function clearSelection() {
    setSelectedIds(new Set());
  }

  function toggleContact(id: string) {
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

  async function handleSendBroadcast() {
    if (!message.trim()) {
      toast.error('Escreva a mensagem antes de enviar.');
      return;
    }
    const targetIds = selectedContacts.map((c) => c.id);
    if (!targetIds.length) {
      toast.error('Selecione pelo menos um contato para enviar.');
      return;
    }

    setSending(true);
    setFailures([]);
    setProgress({ processed: 0, total: targetIds.length, sent: 0, failed: 0 });

    let totalSent = 0;
    let totalFailed = 0;
    const allFailures: Array<{ id: string; name: string; error: string }> = [];

    try {
      for (let i = 0; i < targetIds.length; i += BATCH_SIZE) {
        const batch = targetIds.slice(i, i + BATCH_SIZE);
        const res = await fetch('/api/admin/whatsapp-broadcast', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: message,
            imageUrl: imageUrl || undefined,
            contactIds: batch,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Erro ao enviar lote de mensagens.');
        }

        totalSent += Number(data.sent || 0);
        totalFailed += Number(data.failed || 0);
        if (Array.isArray(data.failures)) {
          allFailures.push(...data.failures);
        }

        setProgress({
          processed: Math.min(i + batch.length, targetIds.length),
          total: targetIds.length,
          sent: totalSent,
          failed: totalFailed,
        });
        setFailures([...allFailures]);
      }

      if (totalFailed === 0) {
        toast.success(`Envio concluído! ${totalSent} mensagem(ns) enviada(s) com sucesso.`);
      } else {
        toast.warning(`Envio finalizado: ${totalSent} enviada(s) e ${totalFailed} falha(s).`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'O envio foi interrompido.');
    } finally {
      setSending(false);
    }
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
            Envie comunicados oficiais para todos os contatos com WhatsApp cadastrado na Educalizando.
          </p>
        </div>

        <div className="flex items-center gap-3">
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
        {/* Coluna Esquerda: Mensagem */}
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
              rows={8}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              disabled={sending}
              className="w-full rounded-xl bg-slate-900 border border-slate-800 px-4 py-3 text-sm text-slate-100 focus:outline-none focus:border-emerald-500 leading-relaxed"
              placeholder="Escreva a mensagem que será enviada para todos..."
            />
          </div>

          {/* Imagem opcional */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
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

          {/* Progresso */}
          {progress && (
            <div className="rounded-xl bg-slate-900 border border-slate-700 p-4 space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-slate-200">
                <span>
                  {sending ? 'Enviando mensagens...' : 'Envio finalizado'}
                </span>
                <span>
                  {progress.processed} / {progress.total} ({progress.sent} enviadas · {progress.failed} falhas)
                </span>
              </div>
              <div className="w-full h-2.5 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-emerald-500 transition-all duration-300"
                  style={{ width: `${Math.round((progress.processed / Math.max(1, progress.total)) * 100)}%` }}
                />
              </div>
            </div>
          )}

          {failures.length > 0 && (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-4 space-y-2">
              <p className="text-xs font-bold text-rose-300 flex items-center gap-2">
                <XCircle className="w-4 h-4" />
                Contatos que não receberam ({failures.length}):
              </p>
              <div className="max-h-32 overflow-y-auto space-y-1 text-xs text-rose-200/90">
                {failures.slice(0, 20).map((f) => (
                  <p key={f.id}>• {f.name}: {f.error}</p>
                ))}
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
                : `Enviar Mensagem em Massa para ${selectedContacts.length} Contato(s)`}
            </span>
          </button>
        </div>

        {/* Coluna Direita: Lista de Destinatários */}
        <div className="lg:col-span-5 bg-slate-950 border border-slate-800 rounded-2xl p-5 flex flex-col max-h-[760px]">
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
                onClick={selectAllFiltered}
                className="text-xs font-bold text-emerald-400 hover:underline"
              >
                Marcar todos
              </button>
              <span className="text-slate-700">|</span>
              <button
                type="button"
                onClick={clearSelection}
                className="text-xs font-bold text-slate-400 hover:text-slate-200"
              >
                Limpar
              </button>
            </div>
          </div>

          <div className="relative my-3">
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
              return (
                <label
                  key={contact.id}
                  className={`flex items-center justify-between gap-3 p-2.5 rounded-xl border cursor-pointer transition-colors ${
                    checked
                      ? 'bg-emerald-500/10 border-emerald-500/30'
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
                    </div>
                  </div>
                  <span
                    className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      contact.role === 'creator'
                        ? 'bg-cyan-500/15 text-cyan-300'
                        : 'bg-blue-500/15 text-blue-300'
                    }`}
                  >
                    {contact.source}
                  </span>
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
