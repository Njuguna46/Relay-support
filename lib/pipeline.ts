import { track, type MetricKey } from './analytics';
import { formatReply } from './channels';
import { decideEscalation } from './escalation';
import { generateReply } from './generate';
import { checkOutput, inspectInput } from './guardrails';
import { buildHandoff, handoffMessage } from './handoff';
import { parseConfirmation, understand } from './nlu';
import { retrieve } from './retrieval';
import { getHandoff, getSession, saveHandoff, saveSession } from './store';
import { executePending, runTools } from './tools';
import type {
  Channel, Customer, EscalationDecision, Entities, HandoffPacket, Intent, Message, PipelineResult, Session, Source, TraceStep,
} from './types';

export interface PipelineInput {
  sessionId: string;
  channel: Channel;
  text: string;
  customer: Customer;
}

const SAFE_FALLBACK =
  "I want to give you accurate information, and I'm not confident I can here. Would you like me to connect you with a person?";
const OFF_LIMITS =
  'I can help with orders, refunds, shipping, billing, and account access. What do you need help with?';
const GREETING = "Hi, I'm Relay. I can check an order, start a refund, help with a password reset, or answer questions about shipping and billing. What can I do for you?";
const NO_ESCALATION: EscalationDecision = { escalate: false, reasons: [], priority: 'normal' };

function newSession(i: PipelineInput): Session {
  const now = Date.now();
  return {
    id: i.sessionId, channel: i.channel, customer: i.customer, messages: [], failedTurns: 0,
    escalated: false, context: {}, createdAt: now, lastUserAt: now,
  };
}

export async function runPipeline(input: PipelineInput): Promise<PipelineResult> {
  const started = Date.now();
  const trace: TraceStep[] = [];

  const step = async <T>(
    stage: string,
    fn: () => T | Promise<T>,
    describe: (r: T) => { detail: string; status?: TraceStep['status'] },
  ): Promise<T> => {
    const t = Date.now();
    const r = await fn();
    const d = describe(r);
    trace.push({ stage, ms: Date.now() - t, status: d.status ?? 'ok', detail: d.detail });
    return r;
  };

  // 1. Session and identity
  const session = (await getSession(input.sessionId)) ?? newSession(input);
  session.channel = input.channel;
  session.customer = { ...session.customer, ...input.customer };
  trace.push({ stage: 'Session', ms: 0, status: 'ok', detail: `${session.messages.length} earlier messages, ${session.customer.tier} customer, ${input.channel}` });

  // 2. Input guardrails: PII is redacted before anything is stored or sent to a model
  const raw = input.text.trim().slice(0, 2000);
  const guard = await step('Input guardrails', () => inspectInput(raw), (g) => ({
    detail: g.flags.length ? g.flags.join(', ') : 'clean',
    status: g.flags.length ? 'flag' : 'ok',
  }));
  const userMsg: Message = { role: 'user', content: guard.redacted, ts: Date.now() };
  session.messages.push(userMsg);
  session.lastUserAt = userMsg.ts;

  const counters: Partial<Record<MetricKey, number>> = {
    pii_redactions: guard.pii.length ? 1 : 0,
    injections: guard.injection ? 1 : 0,
  };

  const finish = async (p: {
    reply: string; intent: Intent; entities: Entities; sources: Source[]; confidence: number;
    llm: 'anthropic' | 'mock' | 'none'; escalation: EscalationDecision; failed: boolean;
    handoff?: HandoffPacket; newHandoff?: boolean; pending?: Session['pendingAction']; tools?: number;
  }): Promise<PipelineResult> => {
    const t = Date.now();
    const formatted = formatReply(p.reply, session.channel, { name: session.customer.name });
    trace.push({
      stage: 'Channel adapter', ms: Date.now() - t, status: 'ok',
      detail: formatted === p.reply ? `${session.channel}: no change` : `${session.channel}: reformatted (${p.reply.length} to ${formatted.length} chars)`,
    });
    session.messages.push({ role: 'assistant', content: formatted, ts: Date.now(), meta: { intent: p.intent, confidence: p.confidence, llm: p.llm } });
    session.messages = session.messages.slice(-60);
    session.pendingAction = p.pending;
    await saveSession(session);
    const totalMs = Date.now() - started;
    await track({
      ...counters,
      turns: 1,
      escalated: p.newHandoff ? 1 : 0,
      bot_resolved: !p.escalation.escalate && !p.failed ? 1 : 0,
      failed_turns: p.failed ? 1 : 0,
      tool_calls: p.tools ?? 0,
      latency_ms: totalMs,
    });
    return {
      sessionId: session.id, reply: formatted, messages: session.messages, intent: p.intent, entities: p.entities,
      sources: p.sources, confidence: Math.round(p.confidence * 100) / 100, escalation: p.escalation,
      handoffId: p.handoff?.id ?? session.handoffId, pendingAction: p.pending, trace, llm: p.llm, totalMs,
    };
  };

  // 3. Already with a human: keep the bot quiet and add the message to the ticket
  if (session.escalated && session.handoffId) {
    const h = await getHandoff(session.handoffId);
    if (h && h.status !== 'resolved') {
      h.transcript.push(userMsg);
      await saveHandoff(h);
      trace.push({ stage: 'Routing', ms: 0, status: 'skip', detail: `with human agent, added to ${h.id}` });
      return finish({
        reply: `Your conversation is with our support team (ticket ${h.id}). I've added your message so the agent will see it.`,
        intent: h.intent, entities: h.entities, sources: [], confidence: 1, llm: 'none',
        escalation: { escalate: true, reasons: h.reasons, priority: h.priority }, failed: false, handoff: h,
      });
    }
    session.escalated = false;
    session.handoffId = undefined;
  }

  // 4. Prompt injection: refuse to run the model on this turn
  if (guard.injection) {
    session.failedTurns += 1;
    return finish({
      reply: OFF_LIMITS, intent: 'other', entities: {}, sources: [], confidence: 0.2, llm: 'none',
      escalation: NO_ESCALATION, failed: true,
    });
  }

  // 5. Confirmation of a pending state-changing action
  if (session.pendingAction) {
    const pending = session.pendingAction;
    const verdict = parseConfirmation(raw);
    if (verdict === 'yes') {
      const r = await step('Tool (confirmed action)', () => executePending(pending, session.customer), (x) => ({ detail: `${pending.tool}: ${x.ok ? 'executed' : 'not executed'}` }));
      session.failedTurns = 0;
      return finish({
        reply: r.summary, intent: 'refund', entities: { orderId: pending.args.orderId }, sources: [], confidence: 0.95,
        llm: 'none', escalation: NO_ESCALATION, failed: false, tools: 1,
      });
    }
    if (verdict === 'no') {
      trace.push({ stage: 'Tool (confirmed action)', ms: 0, status: 'skip', detail: 'customer declined' });
      return finish({
        reply: "No problem, I haven't changed anything. Is there anything else I can help with?", intent: 'refund',
        entities: { orderId: pending.args.orderId }, sources: [], confidence: 0.9, llm: 'none', escalation: NO_ESCALATION, failed: false,
      });
    }
    session.pendingAction = undefined; // the customer moved on
  }

  // 6. Intent, entities, sentiment
  const nlu = await step('Intent and entities', () => understand(raw, session.context), (n) => ({
    detail: `${n.intent} (${Math.round(n.confidence * 100)}%), sentiment ${n.sentiment.toFixed(1)}${n.entities.orderId ? `, ${n.entities.orderId}` : ''}`,
  }));
  if (nlu.entities.orderId) session.context.orderId = nlu.entities.orderId;
  const entities = nlu.entities;
  const safeEntities: Entities = { ...entities, email: entities.email ? '[email]' : undefined };

  // 7. Fast paths that need no retrieval or generation
  const escalateNow = async (decision: EscalationDecision, base: { intent: Intent; sources: Source[]; attempted: string[]; reply?: string; confidence: number; tools?: number }) => {
    const handoff = await step('Handoff', () => buildHandoff({ session, intent: base.intent, entities: safeEntities, sources: base.sources, decision, attempted: base.attempted }), (h) => ({
      detail: `${h.id}, ${h.priority} priority, SLA ${h.slaMinutes} min${h.afterHours ? ', after hours' : ''}`, status: 'flag',
    }));
    await saveHandoff(handoff);
    session.escalated = true;
    session.handoffId = handoff.id;
    session.failedTurns = 0;
    const reply = [base.reply, handoffMessage(handoff)].filter(Boolean).join('\n\n');
    return finish({
      reply, intent: base.intent, entities: safeEntities, sources: base.sources, confidence: base.confidence, llm: 'none',
      escalation: decision, failed: false, handoff, newHandoff: true, tools: base.tools,
    });
  };

  if (nlu.intent === 'human_request') {
    const decision = decideEscalation({ intent: nlu.intent, text: raw, sentiment: nlu.sentiment, confidence: 1, failedTurns: session.failedTurns, tier: session.customer.tier });
    trace.push({ stage: 'Escalation decision', ms: 0, status: 'flag', detail: decision.reasons.join('; ') });
    return escalateNow(decision, { intent: nlu.intent, sources: [], attempted: ['Customer asked for a human before the bot tried anything'], confidence: 1 });
  }

  if (nlu.intent === 'greeting') {
    session.failedTurns = 0;
    return finish({ reply: GREETING, intent: 'greeting', entities: safeEntities, sources: [], confidence: 0.95, llm: 'none', escalation: NO_ESCALATION, failed: false });
  }

  // 8. Retrieval and tools
  const retrieved = await step('Retrieval', () => retrieve(guard.redacted, 3), (r) => ({
    detail: r.length ? r.map((s) => `${s.id} ${s.score}`).join(', ') : 'no relevant articles',
    status: r.length ? 'ok' : 'flag',
  }));
  const tools = await step('Tools', () => runTools(nlu.informational && nlu.intent === 'refund' ? 'other' : nlu.intent, entities, session.customer), (t) => ({
    detail: t.results.length ? t.results.map((r) => `${r.name}: ${r.ok ? 'ok' : 'no match'}`).join(', ') : t.missing ? `waiting for ${t.missing}` : 'none needed',
    status: t.results.length || t.missing ? 'ok' : 'skip',
  }));

  // 9. Generation
  const gen = await step('Generation', () => generateReply({
    history: session.messages, sources: retrieved, tools: tools.results, missing: tools.missing,
    channel: session.channel, intent: nlu.intent, sentiment: nlu.sentiment,
  }), (g) => ({ detail: g.llm === 'anthropic' ? `${process.env.ANTHROPIC_MODEL || 'claude-sonnet-4-6'}` : 'mock mode (no ANTHROPIC_API_KEY)' }));

  // 10. Confidence: tools that answered or a clarifying question are strong signals; otherwise blend intent and retrieval
  const top = retrieved[0]?.score ?? 0;
  let confidence = tools.results.length ? 0.9 : tools.missing ? 0.7 : 0.4 * nlu.confidence + 0.6 * top;
  if (nlu.intent === 'complaint' && !retrieved.length) confidence = Math.max(confidence, 0.5);

  // 11. Output guardrails (grounding)
  let reply = gen.text;
  const out = await step('Output guardrails', () => checkOutput(reply, retrieved.map((r) => r.body), tools.results), (o) => ({
    detail: o.ok ? 'grounded in sources and tool results' : o.issues.join('; '), status: o.ok ? 'ok' : 'flag',
  }));
  if (!out.ok) {
    reply = SAFE_FALLBACK;
    confidence = Math.min(confidence, 0.3);
  }

  const failed = confidence < 0.4;
  session.failedTurns = failed ? session.failedTurns + 1 : 0;

  // 12. Escalation decision
  const decision = await step('Escalation decision', () => decideEscalation({
    intent: nlu.intent, text: raw, sentiment: nlu.sentiment, confidence, failedTurns: session.failedTurns, tier: session.customer.tier,
  }), (d) => ({ detail: d.escalate ? `escalate (${d.priority}): ${d.reasons.join('; ')}` : `stay with bot, confidence ${Math.round(confidence * 100)}%`, status: d.escalate ? 'flag' : 'ok' }));

  if (decision.escalate) {
    const attempted = [
      `Intent classified as ${nlu.intent}`,
      ...(retrieved.length ? [`Retrieved ${retrieved.map((r) => r.id).join(', ')}`] : ['No relevant knowledge base article']),
      ...tools.results.map((t) => `Tool ${t.name}: ${t.summary}`),
      `Bot confidence ${Math.round(confidence * 100)}%`,
    ];
    return escalateNow(decision, { intent: nlu.intent, sources: retrieved.map(({ body, ...s }) => s), attempted, reply: failed ? undefined : reply, confidence, tools: tools.results.length });
  }

  return finish({
    reply, intent: nlu.intent, entities: safeEntities, sources: retrieved.map(({ body, ...s }) => s), confidence, llm: gen.llm,
    escalation: decision, failed, pending: tools.pending, tools: tools.results.length,
  });
}
