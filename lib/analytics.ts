import { kv } from './kv';

const KEYS = [
  'turns',
  'escalated',
  'bot_resolved',
  'failed_turns',
  'injections',
  'pii_redactions',
  'latency_ms',
  'tool_calls',
  'feedback_up',
  'feedback_down',
] as const;
export type MetricKey = (typeof KEYS)[number];

export async function track(counters: Partial<Record<MetricKey, number>>): Promise<void> {
  try {
    await Promise.all(
      Object.entries(counters)
        .filter(([, n]) => n)
        .map(([k, n]) => kv.incrby(`m:${k}`, n as number)),
    );
  } catch (err) {
    console.error('metrics failed', err);
  }
}

export async function getMetrics() {
  const entries = await Promise.all(KEYS.map(async (k) => [k, Number((await kv.get(`m:${k}`)) ?? 0)] as const));
  const m = Object.fromEntries(entries) as Record<MetricKey, number>;
  const rated = m.feedback_up + m.feedback_down;
  return {
    ...m,
    containmentRate: m.turns ? m.bot_resolved / m.turns : null,
    avgLatencyMs: m.turns ? Math.round(m.latency_ms / m.turns) : null,
    helpfulRate: rated ? m.feedback_up / rated : null,
    store: kv.kind,
  };
}
