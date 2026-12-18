import { NextResponse } from 'next/server';
import { validTwilioSignature, xmlEscape } from '@/lib/channels';
import { runPipeline } from '@/lib/pipeline';
import { rateLimit } from '@/lib/ratelimit';
import { DEMO_CUSTOMER } from '@/lib/tools';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const twiml = (text: string) =>
  new NextResponse(`<?xml version="1.0" encoding="UTF-8"?><Response><Message>${xmlEscape(text)}</Message></Response>`, {
    headers: { 'Content-Type': 'text/xml' },
  });

/** Twilio WhatsApp inbound webhook. Point your sandbox or sender at POST /api/webhooks/whatsapp. */
export async function POST(req: Request) {
  const form = await req.formData();
  const params: Record<string, string> = {};
  form.forEach((v, k) => (params[k] = String(v)));

  const token = process.env.TWILIO_AUTH_TOKEN;
  if (token) {
    const url = `${process.env.PUBLIC_BASE_URL ?? new URL(req.url).origin}/api/webhooks/whatsapp`;
    if (!validTwilioSignature(url, params, req.headers.get('x-twilio-signature'), token)) {
      return new NextResponse('Invalid signature', { status: 403 });
    }
  } else if (process.env.NODE_ENV === 'production') {
    return new NextResponse('TWILIO_AUTH_TOKEN is not configured', { status: 503 });
  }

  const from = params.From;
  const body = (params.Body ?? '').trim();
  if (!from || !body) return twiml('Send a text message and I will help.');
  if (!rateLimit(`wa:${from}`, 15).ok) return twiml('You are sending messages very quickly. Please wait a minute and try again.');

  // Map the verified WhatsApp number to a customer record in your CRM here.
  const result = await runPipeline({ sessionId: `wa:${from.replace(/\W/g, '')}`, channel: 'whatsapp', text: body, customer: DEMO_CUSTOMER });
  return twiml(result.reply);
}
