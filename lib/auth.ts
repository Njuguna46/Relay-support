import { timingSafeEqual } from 'node:crypto';

/** Agent endpoints need AGENT_API_KEY in production. In local dev with no key set, they are open. */
export function agentAuthorized(req: Request): boolean {
  const key = process.env.AGENT_API_KEY;
  if (!key) return process.env.NODE_ENV !== 'production';
  const given = req.headers.get('x-agent-key') ?? '';
  const a = Buffer.from(given);
  const b = Buffer.from(key);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function validSessionId(id: unknown): id is string {
  return typeof id === 'string' && /^[\w:+.@-]{8,100}$/.test(id);
}
