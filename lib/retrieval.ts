import { KB } from './kb';
import type { Source } from './types';

export interface Retrieved extends Source {
  body: string;
}

const STOP = new Set(
  'a an the and or but if of to in on at for with from by is are was were be been am do does did my me i you your we our it its this that these those can could would should will how what when where why who which about as so not no please help need want just get got have has had there their them they'.split(
    ' ',
  ),
);

function stem(w: string): string {
  if (w.length <= 3) return w;
  const s = w.replace(/(ing|ed|es|s)$/, '').replace(/e$/, '');
  return s.replace(/(.)\1$/, '$1');
}

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w && !STOP.has(w))
    .map(stem);
}

const docs = KB.map((a) => {
  const tokens = tokenize(`${a.title} ${a.title} ${a.tags.join(' ')} ${a.body}`);
  const tf = new Map<string, number>();
  tokens.forEach((t) => tf.set(t, (tf.get(t) ?? 0) + 1));
  return { article: a, tf, len: tokens.length };
});
const N = docs.length;
const avgLen = docs.reduce((s, d) => s + d.len, 0) / N;
const df = new Map<string, number>();
docs.forEach((d) => d.tf.forEach((_, t) => df.set(t, (df.get(t) ?? 0) + 1)));
const idf = (t: string) => {
  const n = df.get(t);
  return n ? Math.log(1 + (N - n + 0.5) / (n + 0.5)) : Math.log(1 + N); // unknown words count against coverage
};

const K1 = 1.2;
const B = 0.75;

/** BM25 ranking blended with idf-weighted query coverage, scaled to 0..1. */
export function retrieve(query: string, k = 3, minScore = 0.2): Retrieved[] {
  const q = [...new Set(tokenize(query))];
  if (!q.length) return [];
  const totalIdf = q.reduce((s, t) => s + idf(t), 0);
  const scored = docs.map((d) => {
    let bm25 = 0;
    let covered = 0;
    for (const t of q) {
      const f = d.tf.get(t);
      if (!f) continue;
      covered += idf(t);
      bm25 += idf(t) * ((f * (K1 + 1)) / (f + K1 * (1 - B + (B * d.len) / avgLen)));
    }
    const norm = Math.min(1, bm25 / (totalIdf * 1.6));
    const coverage = covered / totalIdf;
    return { d, score: 0.5 * norm + 0.5 * coverage };
  });
  return scored
    .filter((s) => s.score >= minScore)
    .sort((a, b) => b.score - a.score)
    .slice(0, k)
    .map(({ d, score }) => ({
      id: d.article.id,
      title: d.article.title,
      score: Math.round(score * 100) / 100,
      body: d.article.body,
    }));
}
