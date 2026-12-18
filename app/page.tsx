'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Channel, Message, PipelineResult } from '@/lib/types';

const SUGGESTIONS = [
  'Where is my order ORD-10042?',
  'I want a refund for ORD-10043',
  'How do I reset my password? My email is amina@example.com',
  "This is the third time I'm asking and nobody helps. I want to talk to a person.",
];

const newId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `web-${Math.random().toString(36).slice(2)}${Date.now()}`;

export default function Home() {
  const [sessionId, setSessionId] = useState('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [last, setLast] = useState<PipelineResult | null>(null);
  const [input, setInput] = useState('');
  const [channel, setChannel] = useState<Channel>('web');
  const [vip, setVip] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [escalated, setEscalated] = useState(false);
  const [rated, setRated] = useState<Record<number, 'up' | 'down'>>({});
  const feedEnd = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSessionId(newId());
  }, []);
  useEffect(() => {
    feedEnd.current?.scrollIntoView({ block: 'end' });
  }, [messages, busy]);

  // While a human owns the conversation, poll so their replies appear here.
  useEffect(() => {
    if (!escalated || !sessionId) return;
    const t = setInterval(async () => {
      const r = await fetch(`/api/session?id=${encodeURIComponent(sessionId)}`).catch(() => null);
      if (!r?.ok) return;
      const d = (await r.json()) as { messages: Message[]; escalated: boolean };
      if (d.messages.length) setMessages(d.messages);
      setEscalated(d.escalated);
    }, 4000);
    return () => clearInterval(t);
  }, [escalated, sessionId]);

  const send = useCallback(
    async (text: string) => {
      const message = text.trim();
      if (!message || busy || !sessionId) return;
      setBusy(true);
      setError('');
      setInput('');
      setMessages((m) => [...m, { role: 'user', content: message, ts: Date.now() }]);
      try {
        const res = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId, message, channel, vip }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? 'Request failed');
        const result = data as PipelineResult;
        setMessages(result.messages);
        setLast(result);
        setEscalated(result.escalation.escalate || !!result.handoffId);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Request failed');
      } finally {
        setBusy(false);
      }
    },
    [busy, sessionId, channel, vip],
  );

  async function rate(index: number, rating: 'up' | 'down') {
    setRated((r) => ({ ...r, [index]: rating }));
    await fetch('/api/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId, messageIndex: index, rating }),
    }).catch(() => undefined);
  }

  function reset() {
    setSessionId(newId());
    setMessages([]);
    setLast(null);
    setEscalated(false);
    setRated({});
    setError('');
  }

  const pending = last?.pendingAction && messages[messages.length - 1]?.role === 'assistant';

  return (
    <main className="shell">
      <section className="chat" aria-label="Conversation">
        <header className="bar">
          <h1>Relay Support</h1>
          <label>
            Channel
            <select value={channel} onChange={(e) => setChannel(e.target.value as Channel)}>
              <option value="web">Web chat</option>
              <option value="whatsapp">WhatsApp</option>
              <option value="email">Email</option>
              <option value="voice">Voice</option>
            </select>
          </label>
          <label>
            <input type="checkbox" checked={vip} onChange={(e) => setVip(e.target.checked)} /> VIP customer
          </label>
          <button className="linkbtn" onClick={reset}>New conversation</button>
          <Link href="/agent">Agent desk</Link>
        </header>

        <div className="feed" role="log" aria-live="polite">
          {messages.length === 0 && (
            <div className="empty">
              <h2>Try a real support request</h2>
              <p>Each message runs through guardrails, intent detection, retrieval, tools and escalation. The pipeline on the right shows what happened.</p>
              <div className="chips">
                {SUGGESTIONS.map((s) => (
                  <button key={s} className="chip" onClick={() => send(s)}>{s}</button>
                ))}
              </div>
            </div>
          )}
          {messages.map((m, i) => (
            <div key={`${m.ts}-${i}`} className={`msg ${m.role}`}>
              {m.role === 'agent' && <span className="who">Support agent</span>}
              {m.content}
              {m.role === 'assistant' && m.meta?.intent && m.meta.intent !== 'greeting' && (
                <div className="rate">
                  <span>Was this helpful?</span>
                  <button aria-pressed={rated[i] === 'up'} onClick={() => rate(i, 'up')}>Yes</button>
                  <button aria-pressed={rated[i] === 'down'} onClick={() => rate(i, 'down')}>No</button>
                </div>
              )}
              {i === messages.length - 1 && pending && (
                <div className="confirm">
                  <button className="btn primary" disabled={busy} onClick={() => send('yes')}>Confirm</button>
                  <button className="btn" disabled={busy} onClick={() => send('no')}>Cancel</button>
                </div>
              )}
            </div>
          ))}
          {busy && <div className="typing">Working on it…</div>}
          {escalated && <div className="notice">A person now owns this conversation. Replies will appear here.</div>}
          {error && <div className="error" role="alert">{error}</div>}
          <div ref={feedEnd} />
        </div>

        <form className="composer" onSubmit={(e) => { e.preventDefault(); send(input); }}>
          <textarea
            aria-label="Message"
            rows={1}
            placeholder="Describe what you need"
            value={input}
            maxLength={2000}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(input); } }}
          />
          <button className="btn primary" disabled={busy || !input.trim()}>Send</button>
        </form>
      </section>

      <aside className="rail" aria-label="Pipeline inspector">
        <h2>Pipeline</h2>
        {!last ? (
          <p className="sub">Send a message to see each stage, its timing, and what it decided.</p>
        ) : (
          <>
            <p className="sub">Last message, {last.totalMs} ms, {last.llm === 'anthropic' ? 'Claude' : last.llm === 'mock' ? 'mock generator' : 'no model call'}</p>
            <ol className="steps">
              {last.trace.map((t, i) => (
                <li key={`${t.stage}-${i}`} className={t.status}>
                  <div className="step-h">{t.stage}<span>{t.ms} ms</span></div>
                  <div className="step-d">{t.detail}</div>
                </li>
              ))}
            </ol>
            <dl className="facts">
              <dt>Confidence</dt>
              <dd>{Math.round(last.confidence * 100)}%</dd>
              <dt>Sources</dt>
              <dd>{last.sources.length ? last.sources.map((s) => `${s.title} (${s.score})`).join('; ') : 'None used'}</dd>
              <dt>Decision</dt>
              <dd>
                {last.escalation.escalate
                  ? <span className="pill flag">Handed to human, {last.escalation.priority}</span>
                  : <span className="pill">Handled by assistant</span>}
                {last.escalation.reasons.length > 0 && <div className="step-d">{last.escalation.reasons.join('; ')}</div>}
              </dd>
              {last.handoffId && (<><dt>Ticket</dt><dd>{last.handoffId}</dd></>)}
            </dl>
          </>
        )}
      </aside>
    </main>
  );
}
