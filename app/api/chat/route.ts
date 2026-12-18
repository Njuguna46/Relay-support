import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { validSessionId } from '@/lib/auth';
import { runPipeline } from '@/lib/pipeline';
import { rateLimit } from '@/lib/ratelimit';
import { DEMO_CUSTOMER } from '@/lib/tools';
import { CHANNELS, type Channel } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Send a JSON body with a "message" field.' }, { status: 400 });
  }
  const message = typeof body.message === 'string' ? body.message.trim() : '';
  if (!message) return NextResponse.json({ error: 'Message is empty.' }, { status: 400 });
  if (message.length > 2000) return NextResponse.json({ error: 'Message is longer than 2000 characters.' }, { status: 413 });

  const channel: Channel = CHANNELS.includes(body.channel as Channel) ? (body.channel as Channel) : 'web';
  const sessionId = validSessionId(body.sessionId) ? body.sessionId : randomUUID();

  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'local';
  const rl = rateLimit(`chat:${ip}`);
  if (!rl.ok) {
    return NextResponse.json({ error: `Too many messages. Try again in ${rl.retryAfter}s.` }, { status: 429, headers: { 'Retry-After': String(rl.retryAfter) } });
  }

  try {
    // Demo identity. In production derive the customer from your auth session, never from the request body.
    const customer = { ...DEMO_CUSTOMER, tier: body.vip === true ? ('vip' as const) : ('standard' as const) };
    const result = await runPipeline({ sessionId, channel, text: message, customer });
    return NextResponse.json(result);
  } catch (err) {
    console.error('pipeline failed', err);
    return NextResponse.json({ error: 'Something went wrong on our side. Please try again.' }, { status: 500 });
  }
}
