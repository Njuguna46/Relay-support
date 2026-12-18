import { NextResponse } from 'next/server';
import { validSessionId } from '@/lib/auth';
import { getHandoff, getSession } from '@/lib/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Polled by the web widget so agent replies show up in the customer's chat. */
export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get('id');
  if (!validSessionId(id)) return NextResponse.json({ error: 'Invalid session id.' }, { status: 400 });
  const s = await getSession(id);
  if (!s) return NextResponse.json({ messages: [], escalated: false });
  const h = s.handoffId ? await getHandoff(s.handoffId) : null;
  return NextResponse.json({ messages: s.messages, escalated: s.escalated, handoffStatus: h?.status ?? null });
}
