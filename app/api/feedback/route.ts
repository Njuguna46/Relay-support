import { NextResponse } from 'next/server';
import { track } from '@/lib/analytics';
import { validSessionId } from '@/lib/auth';
import { rateLimit } from '@/lib/ratelimit';
import { addFeedback, getSession } from '@/lib/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'local';
  if (!rateLimit(`fb:${ip}`, 30).ok) return NextResponse.json({ error: 'Too many requests.' }, { status: 429 });

  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  if (!validSessionId(b.sessionId) || (b.rating !== 'up' && b.rating !== 'down') || typeof b.messageIndex !== 'number') {
    return NextResponse.json({ error: 'Expected sessionId, messageIndex and rating ("up" or "down").' }, { status: 400 });
  }
  const s = await getSession(b.sessionId);
  const msg = s?.messages[b.messageIndex];
  if (!s || !msg || msg.role !== 'assistant') return NextResponse.json({ error: 'No such assistant message.' }, { status: 404 });

  await addFeedback({
    sessionId: b.sessionId,
    messageIndex: b.messageIndex,
    rating: b.rating,
    comment: typeof b.comment === 'string' ? b.comment.slice(0, 500) : undefined,
    intent: msg.meta?.intent,
    ts: Date.now(),
  });
  await track(b.rating === 'up' ? { feedback_up: 1 } : { feedback_down: 1 });
  return NextResponse.json({ ok: true });
}
