import { randomUUID } from 'node:crypto';
import type { EscalationDecision, Entities, HandoffPacket, Intent, Session, Source } from './types';

const SLA: Record<string, number> = { urgent: 15, high: 30, normal: 120 };

export function supportAvailability(now = new Date()): { open: boolean; label: string } {
  const start = Number(process.env.SUPPORT_START_HOUR ?? 8);
  const end = Number(process.env.SUPPORT_END_HOUR ?? 18);
  let tz = process.env.SUPPORT_TIMEZONE || 'UTC';
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short', hour: 'numeric', hour12: false }).formatToParts(now);
  } catch {
    tz = 'UTC';
    parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short', hour: 'numeric', hour12: false }).formatToParts(now);
  }
  const weekday = parts.find((p) => p.type === 'weekday')?.value ?? 'Mon';
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? 0) % 24;
  const open = !['Sat', 'Sun'].includes(weekday) && hour >= start && hour < end;
  const pad = (n: number) => String(n).padStart(2, '0');
  return { open, label: `Monday to Friday, ${pad(start)}:00 to ${pad(end)}:00 (${tz})` };
}

export interface HandoffContext {
  session: Session;
  intent: Intent;
  entities: Entities;
  sources: Source[];
  decision: EscalationDecision;
  attempted: string[];
}

/** The packet an agent sees: summary, what the bot tried, sources, and the redacted transcript. */
export function buildHandoff(c: HandoffContext): HandoffPacket {
  const { session, decision } = c;
  const avail = supportAvailability();
  const id = `T-${randomUUID().slice(0, 8).toUpperCase()}`;
  const parts = [
    `${session.customer.tier === 'vip' ? 'VIP customer' : 'Customer'} ${session.customer.name} on ${session.channel}.`,
    `Detected intent: ${c.intent.replace('_', ' ')}.`,
    c.entities.orderId ? `Order: ${c.entities.orderId}.` : '',
    `Escalated because: ${decision.reasons.join('; ').toLowerCase()}.`,
  ];
  return {
    id,
    sessionId: session.id,
    channel: session.channel,
    createdAt: Date.now(),
    priority: decision.priority,
    slaMinutes: SLA[decision.priority],
    status: 'open',
    summary: parts.filter(Boolean).join(' '),
    intent: c.intent,
    entities: c.entities,
    attempted: c.attempted,
    sources: c.sources,
    reasons: decision.reasons,
    transcript: session.messages.slice(-20),
    customer: session.customer,
    afterHours: !avail.open,
  };
}

export function handoffMessage(h: HandoffPacket): string {
  const avail = supportAvailability();
  if (avail.open) {
    return `I've passed this to a support specialist along with a summary of our conversation, so you won't need to repeat yourself. Your ticket is ${h.id}, and you can expect a first reply within ${h.slaMinutes} minutes.`;
  }
  return `Our team is offline right now (support hours: ${avail.label}). I've created ticket ${h.id} with a summary of our conversation, so you won't need to repeat yourself. You'll get a reply on the next business day.`;
}
