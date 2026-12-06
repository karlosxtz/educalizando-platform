import { NextResponse } from 'next/server';
import { processInstagramWebhook, verifyInstagramWebhookSignature } from '@/lib/instagram-automation';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const mode = searchParams.get('hub.mode');
  const token = searchParams.get('hub.verify_token');
  const challenge = searchParams.get('hub.challenge');
  const expectedToken = process.env.INSTAGRAM_WEBHOOK_VERIFY_TOKEN?.trim() || 'educalizando-instagram-webhook';

  if (mode === 'subscribe' && token === expectedToken && challenge) {
    return new NextResponse(challenge, { status: 200, headers: { 'Content-Type': 'text/plain' } });
  }
  return NextResponse.json({ error: 'Token de verificação inválido.' }, { status: 403 });
}

export async function POST(request: Request) {
  const rawBody = await request.text();
  const signature = request.headers.get('x-hub-signature-256');
  if (process.env.INSTAGRAM_APP_SECRET && !verifyInstagramWebhookSignature(rawBody, signature)) {
    return NextResponse.json({ error: 'Assinatura inválida.' }, { status: 403 });
  }

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: 'Payload inválido.' }, { status: 400 });
  }

  try {
    const result = await processInstagramWebhook(payload);
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    console.error('[Instagram Webhook] Erro:', err);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
