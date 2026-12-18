type G = typeof globalThis & { __rl?: Map<string, number[]> };
const buckets = ((globalThis as G).__rl ??= new Map<string, number[]>());

/**
 * Sliding-window limiter, per serverless instance. Good enough to blunt abuse;
 * swap for Upstash Ratelimit when you need a global limit.
 */
export function rateLimit(key: string, limit = 20, windowMs = 60_000): { ok: boolean; retryAfter: number } {
  const now = Date.now();
  const hits = (buckets.get(key) ?? []).filter((t) => now - t < windowMs);
  if (hits.length >= limit) {
    buckets.set(key, hits);
    return { ok: false, retryAfter: Math.ceil((windowMs - (now - hits[0])) / 1000) };
  }
  hits.push(now);
  buckets.set(key, hits);
  return { ok: true, retryAfter: 0 };
}
