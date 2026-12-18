import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { cleanEmailBody } from '@/lib/channels';
import { runPipeline } from '@/lib/pipeline';
import { DEMO_CUSTOMER } from '@/lib/tools';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

function secretOk(req: Request): boolean {
  const secret = process.env.EMAIL_WEBHOOK_SECRET;
  if (!secret) return process.env.NODE_ENV !== 'production';
  const given = Buffer.from(req.headers.get('x-webhook-secret') ?? '');
  const want = Buffer.from(secret);
  return given.length === want.length && timingSafeEqual(given, want);
}

/**
 * Inbound email webhook (shape matches most providers after a small mapper):
 * { "from": "a@b.com", "subject": "...", "text": "...", "messageId": "..." }
 * Threads by sender address. Returns the reply for your outbound step to send.
 */
export async function POST(req: Request) {
  if (!secretOk(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const b = (await req.json().catch(() => ({}))) as { from?: string; subject?: string; text?: string };
  const text = cleanEmailBody(b.text ?? '');
  if (!b.from || !text) return NextResponse.json({ error: 'Expected "from" and "text".' }, { status: 400 });

  const result = await runPipeline({
    sessionId: `email:${b.from.toLowerCase().replace(/[^\w@.+-]/g, '')}`,
    channel: 'email',
    text: b.subject ? `${b.subject}\n${text}` : text,
    customer: DEMO_CUSTOMER,
  });
  return NextResponse.json({ to: b.from, subject: `Re: ${b.subject ?? 'Your request'}`, body: result.reply, handoffId: result.handoffId ?? null });
}
