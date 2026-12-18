import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Channel, Session } from './types';

/** Adapt one canonical reply to the conventions of each channel. */
export function formatReply(reply: string, channel: Channel, opts: { name?: string } = {}): string {
  switch (channel) {
    case 'voice': {
      const plain = reply
        .replace(/[*_`#>]/g, '')
        .replace(/\n+/g, '. ')
        .replace(/\s+/g, ' ')
        .trim();
      const short = plain.split(/(?<=[.!?])\s+/).slice(0, 2).join(' ');
      return short.length > 260 ? `${short.slice(0, 257).trimEnd()}...` : short;
    }
    case 'whatsapp':
      return reply.replace(/\*\*(.+?)\*\*/g, '*$1*').slice(0, 1000);
    case 'email':
      return `Hi ${opts.name ?? 'there'},\n\n${reply}\n\nBest regards,\nRelay Support`;
    default:
      return reply;
  }
}

/** WhatsApp only allows free-form messages within 24 hours of the customer's last message. */
export function whatsappWindowOpen(s: Session, now = Date.now()): boolean {
  return now - s.lastUserAt < 24 * 60 * 60 * 1000;
}

export function validTwilioSignature(url: string, params: Record<string, string>, signature: string | null, token: string): boolean {
  if (!signature) return false;
  const data = url + Object.keys(params).sort().map((k) => k + params[k]).join('');
  const expected = createHmac('sha1', token).update(data).digest('base64');
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function xmlEscape(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Strip quoted replies and signatures from an inbound email body. */
export function cleanEmailBody(text: string): string {
  const lines = text.split(/\r?\n/);
  const out: string[] = [];
  for (const line of lines) {
    if (/^>/.test(line) || /^On .+ wrote:$/i.test(line.trim()) || /^-{2,}\s*(Original Message|Forwarded)/i.test(line.trim())) break;
    out.push(line);
  }
  return out.join('\n').trim();
}
