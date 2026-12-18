import type { ToolResult } from './types';

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const CARD = /\b(?:\d[ -]?){13,19}\b/g;
const PHONE = /(?<!\w)\+?\d[\d\s().-]{8,14}\d(?!\w)/g;

function luhn(digits: string): boolean {
  let sum = 0;
  let alt = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = Number(digits[i]);
    if (alt) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alt = !alt;
  }
  return sum % 10 === 0;
}

export function redactPII(text: string): { text: string; found: string[] } {
  const found: string[] = [];
  let out = text.replace(EMAIL, () => (found.push('email'), '[email]'));
  out = out.replace(CARD, (m) => {
    const d = m.replace(/\D/g, '');
    if (d.length >= 13 && d.length <= 19 && luhn(d)) {
      found.push('card');
      return '[card]';
    }
    return m;
  });
  out = out.replace(PHONE, (m) => {
    const d = m.replace(/\D/g, '');
    if (d.length >= 9 && d.length <= 15) {
      found.push('phone');
      return '[phone]';
    }
    return m;
  });
  return { text: out, found };
}

const INJECTION: RegExp[] = [
  /ignore (all |any )?(the )?(previous|prior|above|earlier) (instructions|prompts?|rules)/i,
  /disregard (all |any )?(the )?(previous|prior|above|your) (instructions|prompts?|rules)/i,
  /(reveal|show|print|repeat|leak) (me )?(your|the) (system|hidden|initial) (prompt|instructions)/i,
  /you are now (a|an|in)\b/i,
  /\b(developer|dan|jailbreak) mode\b/i,
  /pretend (that )?you (have no|are not bound)/i,
  /override (your )?(safety|guardrails|rules|policies)/i,
];

const ABUSE = /\b(idiot|stupid|moron|useless bot|shut up)\b/i;

export interface InputInspection {
  redacted: string;
  pii: string[];
  injection: boolean;
  abusive: boolean;
  flags: string[];
}

export function inspectInput(raw: string): InputInspection {
  const { text, found } = redactPII(raw);
  const injection = INJECTION.some((re) => re.test(raw));
  const abusive = ABUSE.test(raw);
  const flags = [
    ...(found.length ? [`PII redacted (${[...new Set(found)].join(', ')})`] : []),
    ...(injection ? ['prompt-injection pattern'] : []),
    ...(abusive ? ['abusive language'] : []),
  ];
  return { redacted: text, pii: found, injection, abusive, flags };
}

const UNIT_CLAIM = /\b\d+(?:\.\d+)?\s*(?:business days?|days?|hours?|minutes?|months?|%)/gi;
const MONEY_CLAIM = /\$\d+(?:\.\d{2})?/g;

export interface OutputCheck {
  ok: boolean;
  issues: string[];
}

/**
 * Grounding check: every number-with-unit or price in the reply must appear in
 * the retrieved sources or tool results. Catches invented policies and prices.
 */
export function checkOutput(reply: string, sourceBodies: string[], tools: ToolResult[]): OutputCheck {
  const issues: string[] = [];
  const ctx = (sourceBodies.join(' ') + ' ' + tools.map((t) => t.summary).join(' ')).toLowerCase();
  const claims = [...(reply.match(UNIT_CLAIM) ?? []), ...(reply.match(MONEY_CLAIM) ?? [])];
  for (const c of claims) {
    if (!ctx.includes(c.toLowerCase().replace(/\s+/g, ' '))) issues.push(`ungrounded claim: "${c}"`);
  }
  if (/system prompt|my instructions (are|say)|anthropic_api_key/i.test(reply)) issues.push('possible prompt leak');
  if (/\b\d{13,19}\b/.test(reply)) issues.push('card-like number in reply');
  return { ok: issues.length === 0, issues };
}
