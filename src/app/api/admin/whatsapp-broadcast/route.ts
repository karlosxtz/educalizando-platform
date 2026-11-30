import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { isSuperAdmin } from '@/lib/api-auth';
import { supabaseAdmin } from '@/lib/supabase';
import {
  firstName,
  getEvolutionInstanceHealth,
  normalizeWhatsAppNumber,
  sendEvolutionImage,
  sendEvolutionText,
} from '@/lib/whatsapp-notification-service';

export const runtime = 'nodejs';
export const maxDuration = 300;

export type BroadcastContactRole = 'creator' | 'client';

type BroadcastContact = {
  id: string;
  name: string;
  role: BroadcastContactRole;
  storeName: string | null;
  phone: string;
  phoneLabel: string;
  source: 'Criador' | 'Cliente';
};

function phoneId(phone: string) {
  return createHash('sha256').update(`educalizando-broadcast:${phone}`).digest('hex').slice(0, 16);
}

function readablePhone(phone: string) {
  const local = phone.startsWith('55') ? phone.slice(2) : phone;
  if (local.length < 10) return 'WhatsApp inválido';
  const ddd = local.slice(0, 2);
  return `(${ddd}) *****-${local.slice(-4)}`;
}

function renderBroadcastMessage(template: string, contact: BroadcastContact) {
  const nome = firstName(contact.name, contact.role === 'creator' ? 'Criador(a)' : 'Educador(a)');
  return template
    .replace(/\{\{nome\}\}/gi, nome)
    .replace(/\{\{loja\}\}/gi, contact.storeName || 'Educalizando');
}

async function getAllBroadcastContacts(): Promise<BroadcastContact[]> {
  const contactsByPhone = new Map<string, BroadcastContact>();

  const register = (
    rawPhone: unknown,
    name: string,
    role: BroadcastContactRole,
    storeName: string | null = null,
  ) => {
    const phone = normalizeWhatsAppNumber(rawPhone);
    if (!phone) return;
    const existing = contactsByPhone.get(phone);
    const cleanName = name.trim() || (role === 'creator' ? 'Criador(a)' : 'Cliente');
    if (!existing) {
      contactsByPhone.set(phone, {
        id: phoneId(phone),
        name: cleanName,
        role,
        storeName,
        phone,
        phoneLabel: readablePhone(phone),
        source: role === 'creator' ? 'Criador' : 'Cliente',
      });
      return;
    }
    // Se o mesmo número pertence a um criador e também comprou como cliente, prioriza Criador.
    if (role === 'creator' && existing.role !== 'creator') {
      existing.role = 'creator';
      existing.source = 'Criador';
      if (storeName) existing.storeName = storeName;
    }
    if (
      (existing.name === 'Cliente' || existing.name === 'Criador(a)') &&
      cleanName !== 'Cliente' &&
      cleanName !== 'Criador(a)'
    ) {
      existing.name = cleanName;
    }
  };

  // 1. Lojas / Criadores
  const { data: stores, error: storesError } = await supabaseAdmin
    .from('stores')
    .select('creator_id, nome_loja, whatsapp, created_at')
    .order('created_at', { ascending: false });
  if (storesError) throw new Error(storesError.message);

  const storeByCreatorId = new Map<string, { nome_loja: string | null; whatsapp: string | null }>();
  for (const store of stores || []) {
    if (store.creator_id && !storeByCreatorId.has(store.creator_id)) {
      storeByCreatorId.set(store.creator_id, {
        nome_loja: store.nome_loja || null,
        whatsapp: store.whatsapp || null,
      });
    }
    if (store.whatsapp) {
      register(store.whatsapp, store.nome_loja || 'Criador(a)', 'creator', store.nome_loja || null);
    }
  }

  // 2. Todos os usuários cadastrados no Auth (clientes, criadores e afiliados)
  for (let page = 1; page <= 20; page += 1) {
    const { data, error: usersError } = await supabaseAdmin.auth.admin.listUsers({ page, perPage: 1000 });
    if (usersError) throw new Error(usersError.message);
    for (const user of data.users) {
      const metadata = user.user_metadata || {};
      const storeInfo = storeByCreatorId.get(user.id);
      const isCreator =
        Boolean(storeInfo) ||
        metadata.role === 'creator' ||
        metadata.role === 'seller' ||
        metadata.is_creator === true;
      const name = String(
        metadata.full_name ||
          metadata.name ||
          storeInfo?.nome_loja ||
          user.email?.split('@')[0] ||
          '',
      ).trim();
      const rawPhone = metadata.whatsapp || metadata.phone || user.phone || storeInfo?.whatsapp;
      if (rawPhone) {
        register(
          rawPhone,
          name,
          isCreator ? 'creator' : 'client',
          storeInfo?.nome_loja || null,
        );
      }
    }
    if (data.users.length < 1000) break;
  }

  // 3. Compradores registrados em pedidos (cobre clientes de checkout rápido)
  const { data: orders } = await supabaseAdmin
    .from('orders')
    .select('buyer_name, buyer_phone, cliente_telefone')
    .order('created_at', { ascending: false })
    .limit(5000);
  for (const order of orders || []) {
    const rawPhone = order.buyer_phone || order.cliente_telefone;
    if (rawPhone) {
      register(rawPhone, String(order.buyer_name || 'Cliente'), 'client', null);
    }
  }

  return Array.from(contactsByPhone.values()).sort((a, b) =>
    a.name.localeCompare(b.name, 'pt-BR'),
  );
}

export async function GET(request: Request) {
  if (!(await isSuperAdmin(request))) {
    return NextResponse.json({ error: 'Acesso negado.' }, { status: 403 });
  }

  try {
    const [contacts, health] = await Promise.all([
      getAllBroadcastContacts(),
      getEvolutionInstanceHealth(),
    ]);

    const creatorsCount = contacts.filter((c) => c.role === 'creator').length;
    const clientsCount = contacts.filter((c) => c.role === 'client').length;

    return NextResponse.json({
      success: true,
      whatsapp: {
        configured: health.configured,
        connected: health.connected,
        state: health.state,
      },
      contacts: contacts.map(({ phone: _phone, ...rest }) => rest),
      summary: {
        total: contacts.length,
        creators: creatorsCount,
        clients: clientsCount,
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Não foi possível carregar os contatos.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

function parseSelectedIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((id): id is string => typeof id === 'string' && /^[a-f0-9]{16}$/i.test(id)))].slice(0, 40);
}

async function pause(ms: number) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

export async function POST(request: Request) {
  if (!(await isSuperAdmin(request))) {
    return NextResponse.json({ error: 'Acesso negado.' }, { status: 403 });
  }

  try {
    const body = (await request.json()) as {
      text?: unknown;
      imageUrl?: unknown;
      contactIds?: unknown;
    };

    const text = typeof body.text === 'string' ? body.text.trim().slice(0, 2500) : '';
    const imageUrl = typeof body.imageUrl === 'string' ? body.imageUrl.trim().slice(0, 2000) : '';
    const selectedIds = parseSelectedIds(body.contactIds);

    if (!text) {
      return NextResponse.json({ error: 'Escreva a mensagem que será enviada.' }, { status: 400 });
    }
    if (!selectedIds.length) {
      return NextResponse.json({ error: 'Selecione pelo menos um contato.' }, { status: 400 });
    }
    if (imageUrl && !/^https:\/\//i.test(imageUrl)) {
      return NextResponse.json({ error: 'A imagem anexada é inválida.' }, { status: 400 });
    }

    const health = await getEvolutionInstanceHealth();
    if (!health.configured) {
      return NextResponse.json({ error: 'A Evolution ainda não está configurada no servidor.' }, { status: 503 });
    }
    if (!health.connected) {
      return NextResponse.json(
        { error: 'O WhatsApp administrativo está desconectado. Conecte a instância em Automações WhatsApp antes de enviar.' },
        { status: 503 },
      );
    }

    const allContacts = await getAllBroadcastContacts();
    const byId = new Map(allContacts.map((c) => [c.id, c]));
    const batchContacts = selectedIds
      .map((id) => byId.get(id))
      .filter((contact): contact is BroadcastContact => Boolean(contact));

    const failures: Array<{ id: string; name: string; error: string }> = [];
    const sentIds: string[] = [];
    let sent = 0;

    for (let offset = 0; offset < batchContacts.length; offset += 4) {
      const slice = batchContacts.slice(offset, offset + 4);
      const results = await Promise.all(
        slice.map(async (contact) => {
          const message = renderBroadcastMessage(text, contact);
          try {
            let result = imageUrl
              ? await sendEvolutionImage(contact.phone, imageUrl, message)
              : await sendEvolutionText(contact.phone, message);

            if (imageUrl && !result.sent && result.reason !== 'invalid_phone' && result.reason !== 'not_on_whatsapp') {
              const fallback = await sendEvolutionText(contact.phone, message);
              if (fallback.sent) result = fallback;
            }
            return { contact, result };
          } catch (err) {
            return {
              contact,
              result: {
                sent: false,
                error: err instanceof Error ? err.message : 'Erro ao enviar mensagem.',
              },
            };
          }
        }),
      );

      for (const { contact, result } of results) {
        if (result.sent) {
          sent += 1;
          sentIds.push(contact.id);
        } else {
          failures.push({
            id: contact.id,
            name: contact.name,
            error: result.error || 'Falha no envio.',
          });
        }
      }

      if (offset + 4 < batchContacts.length) await pause(600);
    }

    return NextResponse.json({
      success: true,
      sent,
      failed: failures.length,
      sentIds,
      failures,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Não foi possível concluir o envio.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
