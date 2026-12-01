import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { NextResponse } from 'next/server';
import { isSuperAdmin } from '@/lib/api-auth';
import { getConfiguredCryptoSecret } from '@/lib/financial-configuration';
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

function broadcastKey() {
  return createHash('sha256').update(`broadcast-seal:${getConfiguredCryptoSecret()}`).digest();
}

function sealContact(contact: BroadcastContact): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', broadcastKey(), iv);
  const payload = JSON.stringify({
    id: contact.id,
    name: contact.name,
    role: contact.role,
    storeName: contact.storeName,
    phone: contact.phone,
    phoneLabel: contact.phoneLabel,
    source: contact.source,
    exp: Date.now() + 6 * 60 * 60 * 1000,
  });
  const encrypted = Buffer.concat([cipher.update(payload, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), encrypted].map((p) => p.toString('base64url')).join('.');
}

function unsealContact(token: string): BroadcastContact | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [iv, tag, data] = parts.map((p) => Buffer.from(p, 'base64url'));
    const decipher = createDecipheriv('aes-256-gcm', broadcastKey(), iv);
    decipher.setAuthTag(tag);
    const parsed = JSON.parse(Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8'));
    if (!parsed || typeof parsed.phone !== 'string' || Number(parsed.exp || 0) < Date.now()) return null;
    return {
      id: String(parsed.id || ''),
      name: String(parsed.name || 'Cliente'),
      role: parsed.role === 'creator' ? 'creator' : 'client',
      storeName: typeof parsed.storeName === 'string' ? parsed.storeName : null,
      phone: parsed.phone,
      phoneLabel: String(parsed.phoneLabel || ''),
      source: parsed.source === 'Criador' ? 'Criador' : 'Cliente',
    };
  } catch {
    return null;
  }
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

  // 3. Compradores registrados em pedidos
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
    const [contacts, health, historyResult] = await Promise.all([
      getAllBroadcastContacts(),
      getEvolutionInstanceHealth(),
      supabaseAdmin
        .from('admin_whatsapp_broadcast_deliveries')
        .select('contact_id, status, error_message, updated_at')
        .limit(10000),
    ]);

    const historySupported = !historyResult.error || !['42P01', 'PGRST205'].includes(String(historyResult.error.code || ''));
    const savedStatuses: Record<string, { state: 'sent' | 'failed'; error?: string; at: string }> = {};
    if (!historyResult.error && Array.isArray(historyResult.data)) {
      for (const row of historyResult.data) {
        savedStatuses[row.contact_id] = {
          state: row.status === 'sent' ? 'sent' : 'failed',
          ...(row.error_message ? { error: row.error_message } : {}),
          at: new Date(row.updated_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
        };
      }
    }

    const creatorsCount = contacts.filter((c) => c.role === 'creator').length;
    const clientsCount = contacts.filter((c) => c.role === 'client').length;

    return NextResponse.json({
      success: true,
      historySupported,
      savedStatuses,
      whatsapp: {
        configured: health.configured,
        connected: health.connected,
        state: health.state,
      },
      contacts: contacts.map(({ phone: _phone, ...rest }) => ({
        ...rest,
        token: sealContact({ ...rest, phone: _phone }),
      })),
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

export async function POST(request: Request) {
  if (!(await isSuperAdmin(request))) {
    return NextResponse.json({ error: 'Acesso negado.' }, { status: 403 });
  }

  try {
    const body = (await request.json()) as {
      text?: unknown;
      imageUrl?: unknown;
      contactTokens?: unknown;
      contactIds?: unknown;
    };

    const text = typeof body.text === 'string' ? body.text.trim().slice(0, 2500) : '';
    const imageUrl = typeof body.imageUrl === 'string' ? body.imageUrl.trim().slice(0, 2000) : '';

    if (!text) {
      return NextResponse.json({ error: 'Escreva a mensagem que será enviada.' }, { status: 400 });
    }
    if (imageUrl && !/^https:\/\//i.test(imageUrl)) {
      return NextResponse.json({ error: 'A imagem anexada é inválida.' }, { status: 400 });
    }

    let targetContacts: BroadcastContact[] = [];
    if (Array.isArray(body.contactTokens) && body.contactTokens.length > 0) {
      const tokens = body.contactTokens
        .filter((t): t is string => typeof t === 'string' && t.length <= 2000)
        .slice(0, 10);
      targetContacts = tokens.map(unsealContact).filter((c): c is BroadcastContact => Boolean(c));
    } else if (Array.isArray(body.contactIds) && body.contactIds.length > 0) {
      const ids = new Set(
        body.contactIds
          .filter((id): id is string => typeof id === 'string' && /^[a-f0-9]{16}$/i.test(id))
          .slice(0, 10),
      );
      const all = await getAllBroadcastContacts();
      targetContacts = all.filter((c) => ids.has(c.id));
    }

    if (!targetContacts.length) {
      return NextResponse.json({ error: 'Nenhum contato válido informado ou sessão expirada. Recarregue a página.' }, { status: 400 });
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

    const failures: Array<{ id: string; name: string; phoneLabel: string; source: string; error: string }> = [];
    const sentContacts: Array<{ id: string; name: string; phoneLabel: string; source: string }> = [];
    const sentIds: string[] = [];

    for (const contact of targetContacts) {
      const message = renderBroadcastMessage(text, contact);
      try {
        let result = imageUrl
          ? await sendEvolutionImage(contact.phone, imageUrl, message)
          : await sendEvolutionText(contact.phone, message);

        if (imageUrl && !result.sent && result.reason !== 'invalid_phone' && result.reason !== 'not_on_whatsapp') {
          const fallback = await sendEvolutionText(contact.phone, message);
          if (fallback.sent) result = fallback;
        }

        if (result.sent) {
          sentIds.push(contact.id);
          sentContacts.push({
            id: contact.id,
            name: contact.name,
            phoneLabel: contact.phoneLabel,
            source: contact.source,
          });
          await supabaseAdmin
            .from('admin_whatsapp_broadcast_deliveries')
            .upsert({
              contact_id: contact.id,
              contact_name: contact.name,
              contact_role: contact.role,
              phone_label: contact.phoneLabel,
              status: 'sent',
              error_message: null,
              updated_at: new Date().toISOString(),
            })
            .then(() => undefined, () => undefined);
        } else {
          const errMsg = result.error || 'Falha no envio.';
          failures.push({
            id: contact.id,
            name: contact.name,
            phoneLabel: contact.phoneLabel,
            source: contact.source,
            error: errMsg,
          });
          await supabaseAdmin
            .from('admin_whatsapp_broadcast_deliveries')
            .upsert({
              contact_id: contact.id,
              contact_name: contact.name,
              contact_role: contact.role,
              phone_label: contact.phoneLabel,
              status: 'failed',
              error_message: errMsg.slice(0, 500),
              updated_at: new Date().toISOString(),
            })
            .then(() => undefined, () => undefined);
        }
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : 'Erro ao enviar mensagem.';
        failures.push({
          id: contact.id,
          name: contact.name,
          phoneLabel: contact.phoneLabel,
          source: contact.source,
          error: errMsg,
        });
        await supabaseAdmin
          .from('admin_whatsapp_broadcast_deliveries')
          .upsert({
            contact_id: contact.id,
            contact_name: contact.name,
            contact_role: contact.role,
            phone_label: contact.phoneLabel,
            status: 'failed',
            error_message: errMsg.slice(0, 500),
            updated_at: new Date().toISOString(),
          })
          .then(() => undefined, () => undefined);
      }
    }

    return NextResponse.json({
      success: true,
      sent: sentIds.length,
      failed: failures.length,
      sentIds,
      sentContacts,
      failures,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Não foi possível concluir o envio.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  if (!(await isSuperAdmin(request))) {
    return NextResponse.json({ error: 'Acesso negado.' }, { status: 403 });
  }
  try {
    await supabaseAdmin
      .from('admin_whatsapp_broadcast_deliveries')
      .delete()
      .neq('contact_id', '');
    return NextResponse.json({ success: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Não foi possível limpar o histórico.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
