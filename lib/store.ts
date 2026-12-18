import { kv } from './kv';
import type { HandoffPacket, Session } from './types';

const DAY = 60 * 60 * 24;

export async function getSession(id: string): Promise<Session | null> {
  const raw = await kv.get(`session:${id}`);
  return raw ? (JSON.parse(raw) as Session) : null;
}

export async function saveSession(s: Session): Promise<void> {
  await kv.set(`session:${s.id}`, JSON.stringify(s), DAY);
}

export async function getHandoff(id: string): Promise<HandoffPacket | null> {
  const raw = await kv.get(`handoff:${id}`);
  return raw ? (JSON.parse(raw) as HandoffPacket) : null;
}

export async function saveHandoff(h: HandoffPacket): Promise<void> {
  await kv.set(`handoff:${h.id}`, JSON.stringify(h), DAY * 7);
  await kv.sadd('handoffs', h.id);
}

export async function listHandoffs(): Promise<HandoffPacket[]> {
  const ids = await kv.smembers('handoffs');
  const all = await Promise.all(ids.map((id) => getHandoff(id)));
  return all.filter((h): h is HandoffPacket => !!h).sort((a, b) => b.createdAt - a.createdAt);
}

export interface FeedbackEntry {
  sessionId: string;
  messageIndex: number;
  rating: 'up' | 'down';
  comment?: string;
  intent?: string;
  ts: number;
}

export async function addFeedback(f: FeedbackEntry): Promise<void> {
  const id = `${f.ts}-${Math.random().toString(36).slice(2, 8)}`;
  await kv.set(`feedback:${id}`, JSON.stringify(f), DAY * 30);
  await kv.sadd('feedback', id);
}

export async function listFeedback(limit = 50): Promise<FeedbackEntry[]> {
  const ids = await kv.smembers('feedback');
  const all = await Promise.all(ids.map(async (id) => kv.get(`feedback:${id}`)));
  return all
    .filter((r): r is string => !!r)
    .map((r) => JSON.parse(r) as FeedbackEntry)
    .sort((a, b) => b.ts - a.ts)
    .slice(0, limit);
}
