import type { EscalationDecision, Intent, Priority } from './types';

const SENSITIVE: [string, RegExp][] = [
  ['legal', /\b(lawyer|attorney|sue|lawsuit|legal action|chargeback|dispute (the|this) charge)\b/i],
  ['safety', /\b(injur(y|ed)|burn(ed|t)|caught fire|on fire|smoke|allergic|unsafe|electric shock)\b/i],
  ['fraud', /\b(fraud|unauthori[sz]ed|stolen|hacked|scam)\b/i],
  ['privacy', /\b(gdpr|delete my data|data (request|deletion))\b/i],
];

export function sensitiveTopics(text: string): string[] {
  return SENSITIVE.filter(([, re]) => re.test(text)).map(([k]) => k);
}

export interface EscalationInput {
  intent: Intent;
  text: string;
  sentiment: number;
  confidence: number;
  failedTurns: number;
  tier: 'standard' | 'vip';
}

/** Escalation is more than low confidence: it also watches sentiment, repeats, topic risk and customer value. */
export function decideEscalation(i: EscalationInput): EscalationDecision {
  const reasons: string[] = [];
  if (i.intent === 'human_request') reasons.push('Customer asked for a human');
  if (i.sentiment <= -0.5) reasons.push('Strong negative sentiment');
  if (i.failedTurns >= 2) reasons.push('Two unresolved turns in a row');
  const topics = sensitiveTopics(i.text);
  topics.forEach((t) => reasons.push(`Sensitive topic: ${t}`));
  if (i.tier === 'vip' && (i.confidence < 0.6 || i.sentiment <= -0.3)) {
    reasons.push('VIP customer with low confidence or frustration');
  }

  let priority: Priority = 'normal';
  if (i.tier === 'vip' || i.sentiment <= -0.5) priority = 'high';
  if (topics.some((t) => t === 'legal' || t === 'safety' || t === 'fraud')) priority = 'urgent';

  return { escalate: reasons.length > 0, reasons, priority };
}
