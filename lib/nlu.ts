import type { Entities, Intent } from './types';

interface Rule {
  intent: Intent;
  patterns: RegExp[];
}

const RULES: Rule[] = [
  {
    intent: 'human_request',
    patterns: [
      /\b(talk|speak|chat|connect me) (to|with) (a |an )?(human|person|agent|someone|representative|manager|rep)\b/i,
      /\b(human|live|real) (agent|person|being)\b/i,
      /\b(customer service|support) (rep|representative|agent)\b/i,
      /\bget me (a |an )?(human|agent|manager|person)\b/i,
    ],
  },
  { intent: 'greeting', patterns: [/^\s*(hi|hello|hey|good (morning|afternoon|evening)|habari)\b[\s!.,]*$/i] },
  {
    intent: 'cancel_account',
    patterns: [/\b(cancel|close|delete|end)\b.{0,30}\b(account|subscription|membership|plan)\b/i],
  },
  {
    intent: 'refund',
    patterns: [/\brefund/i, /\bmoney back\b/i, /\breimburs/i, /\b(return|send back)\b.{0,20}\b(item|order|it|product)\b/i],
  },
  {
    intent: 'order_status',
    patterns: [
      /\bwhere('?s| is| are)\b.{0,20}\b(order|package|parcel|delivery)\b/i,
      /\btrack(ing)?\b/i,
      /\border status\b/i,
      /\bhas (it|my order|my package) (shipped|arrived)\b/i,
      /\bORD-?\d{4,8}\b/i,
    ],
  },
  {
    intent: 'password_reset',
    patterns: [/\bpassword\b/i, /\b(can'?t|cannot|unable to) (log ?in|sign ?in)\b/i, /\blocked out\b/i],
  },
  { intent: 'billing', patterns: [/\b(invoice|billing|billed|charged|charge|receipt|payment)\b/i] },
  { intent: 'shipping', patterns: [/\bshipping\b/i, /\bdelivery (time|options?)\b/i, /\bhow long.{0,25}(deliver|ship)/i, /\bexpress\b/i] },
  { intent: 'product_info', patterns: [/\b(warranty|compatible|specs?|battery|manual|defect|faulty|broken)\b/i] },
  { intent: 'complaint', patterns: [/\b(terrible|awful|unacceptable|worst|furious|angry|disappointed|complain|ridiculous)\b/i] },
];

const NEGATIVE: [RegExp, number][] = [
  [/\bfurious\b/i, -0.9],
  [/\bworst\b/i, -0.8],
  [/\bscam\b/i, -0.8],
  [/\bangry\b/i, -0.8],
  [/\b(terrible|awful|unacceptable|useless)\b/i, -0.7],
  [/\bfrustrat/i, -0.6],
  [/\b(ridiculous|pathetic)\b/i, -0.6],
  [/\b(second|third|fourth|fifth) time\b/i, -0.5],
  [/\bdisappointed\b/i, -0.5],
  [/\bstill (not|haven'?t|no)\b/i, -0.3],
  [/!{2,}/, -0.2],
];
const POSITIVE: [RegExp, number][] = [
  [/\b(thanks|thank you|thx)\b/i, 0.4],
  [/\b(great|perfect|awesome|appreciate)\b/i, 0.4],
];

export function sentimentScore(text: string): number {
  let s = 0;
  for (const [re, w] of NEGATIVE) if (re.test(text)) s += w;
  for (const [re, w] of POSITIVE) if (re.test(text)) s += w;
  return Math.max(-1, Math.min(1, s));
}

export function extractEntities(text: string): Entities {
  const e: Entities = {};
  const order = text.match(/\bORD-?(\d{4,8})\b/i);
  if (order) e.orderId = `ORD-${order[1]}`;
  const email = text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  if (email) e.email = email[0].toLowerCase();
  const amount = text.match(/\$\s?\d+(?:\.\d{2})?/);
  if (amount) e.amount = amount[0].replace(/\s/g, '');
  return e;
}

export interface Understanding {
  intent: Intent;
  confidence: number;
  entities: Entities;
  sentiment: number;
  /** True for policy questions ("how long do refunds take?") as opposed to requests to act. */
  informational: boolean;
}

export function understand(raw: string, carried: { orderId?: string } = {}): Understanding {
  let best: { intent: Intent; hits: number } = { intent: 'other', hits: 0 };
  for (const rule of RULES) {
    const hits = rule.patterns.filter((p) => p.test(raw)).length;
    if (hits > best.hits) best = { intent: rule.intent, hits };
  }
  const entities = extractEntities(raw);
  if (!entities.orderId && carried.orderId) entities.orderId = carried.orderId;
  const confidence = best.hits === 0 ? 0.15 : Math.min(0.95, 0.55 + best.hits * 0.2);
  const informational = /^\s*(how|what|when|why|do you|does|is there|are there|can i)\b|\bpolicy\b/i.test(raw) && !entities.orderId;
  return { intent: best.intent, confidence, entities, sentiment: sentimentScore(raw), informational };
}

export function parseConfirmation(text: string): 'yes' | 'no' | null {
  if (/^\s*(yes|y|yep|yeah|confirm(ed)?|go ahead|do it|sure|ok(ay)?)\b/i.test(text)) return 'yes';
  if (/^\s*(no|n|nope|cancel|stop|never ?mind|don'?t)\b/i.test(text)) return 'no';
  return null;
}
