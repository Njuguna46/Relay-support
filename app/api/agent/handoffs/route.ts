import { NextResponse } from 'next/server';
import { agentAuthorized } from '@/lib/auth';
import { whatsappWindowOpen } from '@/lib/channels';
import { getHandoff, getSession, listHandoffs, saveHandoff, saveSession } from '@/lib/store';
import type { Message } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  if (!agentAuthorized(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  return NextResponse.json({ handoffs: await listHandoffs() });
}

export async function POST(req: Request) {
  if (!agentAuthorized(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const b = (await req.json().catch(() => ({}))) as { id?: string; action?: string; message?: string };
  if (!b.id || !['claim', 'reply', 'resolve'].includes(b.action ?? '')) {
    return NextResponse.json({ error: 'Expected id and action (claim, reply or resolve).' }, { status: 400 });
  }
  const h = await getHandoff(b.id);
  if (!h) return NextResponse.json({ error: 'Ticket not found.' }, { status: 404 });
  const session = await getSession(h.sessionId);

  if (b.action === 'claim') {
    h.status = 'claimed';
  } else if (b.action === 'reply') {
    const text = (b.message ?? '').trim();
    if (!text || !session) return NextResponse.json({ error: 'Write a reply first.' }, { status: 400 });
    if (session.channel === 'whatsapp' && !whatsappWindowOpen(session)) {
      return NextResponse.json({ error: 'The 24-hour WhatsApp window has closed. Send an approved template message instead.' }, { status: 409 });
    }
    const msg: Message = { role: 'agent', content: text.slice(0, 2000), ts: Date.now() };
    session.messages.push(msg);
    h.transcript.push(msg);
    h.status = 'claimed';
    await saveSession(session);
    // Outbound delivery to email/WhatsApp/voice providers goes here. The web widget picks the reply up by polling.
  } else {
    h.status = 'resolved';
    if (session) {
      session.escalated = false;
      session.handoffId = undefined;
      await saveSession(session);
    }
  }
  await saveHandoff(h);
  return NextResponse.json({ handoff: h });
}
