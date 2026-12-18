/**
 * Tiny key-value layer. Uses Upstash Redis (REST) when configured, which is what
 * you want on Vercel because serverless instances do not share memory.
 * Falls back to in-process memory for local development and tests.
 */
export interface KV {
  readonly kind: 'memory' | 'upstash';
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds?: number): Promise<void>;
  sadd(key: string, member: string): Promise<void>;
  smembers(key: string): Promise<string[]>;
  incrby(key: string, n: number): Promise<number>;
}

type Mem = { kv: Map<string, { v: string; exp?: number }>; sets: Map<string, Set<string>> };
const g = globalThis as unknown as { __relayMem?: Mem };
const mem: Mem = (g.__relayMem ??= { kv: new Map(), sets: new Map() });

const memoryKV: KV = {
  kind: 'memory',
  async get(key) {
    const e = mem.kv.get(key);
    if (!e) return null;
    if (e.exp && e.exp < Date.now()) {
      mem.kv.delete(key);
      return null;
    }
    return e.v;
  },
  async set(key, value, ttl) {
    mem.kv.set(key, { v: value, exp: ttl ? Date.now() + ttl * 1000 : undefined });
  },
  async sadd(key, member) {
    let s = mem.sets.get(key);
    if (!s) mem.sets.set(key, (s = new Set()));
    s.add(member);
  },
  async smembers(key) {
    return [...(mem.sets.get(key) ?? [])];
  },
  async incrby(key, n) {
    const cur = Number((await memoryKV.get(key)) ?? 0) + n;
    await memoryKV.set(key, String(cur));
    return cur;
  },
};

function upstash(url: string, token: string): KV {
  async function cmd(args: (string | number)[]): Promise<unknown> {
    const res = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
      cache: 'no-store',
    });
    if (!res.ok) throw new Error(`KV request failed: ${res.status}`);
    const json = (await res.json()) as { result?: unknown; error?: string };
    if (json.error) throw new Error(`KV error: ${json.error}`);
    return json.result ?? null;
  }
  return {
    kind: 'upstash',
    get: async (k) => (await cmd(['GET', k])) as string | null,
    set: async (k, v, ttl) => {
      await cmd(ttl ? ['SET', k, v, 'EX', ttl] : ['SET', k, v]);
    },
    sadd: async (k, m) => {
      await cmd(['SADD', k, m]);
    },
    smembers: async (k) => ((await cmd(['SMEMBERS', k])) as string[] | null) ?? [],
    incrby: async (k, n) => Number(await cmd(['INCRBY', k, n])),
  };
}

const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
const token = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;

export const kv: KV = url && token ? upstash(url, token) : memoryKV;
