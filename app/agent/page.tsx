'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import type { HandoffPacket } from '@/lib/types';

interface Metrics {
  turns: number; escalated: number; failed_turns: number; injections: number; pii_redactions: number;
  containmentRate: number | null; avgLatencyMs: number | null; helpfulRate: number | null; store: string;
}

const pct = (n: number | null) => (n === null ? 'n/a' : `${Math.round(n * 100)}%`);

export default function AgentDesk() {
  const [key, setKey] = useState('');
  const [needKey, setNeedKey] = useState(false);
  const [tickets, setTickets] = useState<HandoffPacket[]>([]);
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [reply, setReply] = useState('');
  const [error, setError] = useState('');

  const headers = useCallback((): Record<string, string> => (key ? { 'x-agent-key': key } : {}), [key]);

  const load = useCallback(async () => {
    const [h, m] = await Promise.all([
      fetch('/api/agent/handoffs', { headers: headers() }),
      fetch('/api/metrics', { headers: headers() }),
    ]);
    if (h.status === 401) { setNeedKey(true); return; }
    setNeedKey(false);
    setTickets(((await h.json()) as { handoffs: HandoffPacket[] }).handoffs);
    if (m.ok) setMetrics(((await m.json()) as { metrics: Metrics }).metrics);
  }, [headers]);

  useEffect(() => {
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [load]);

  async function act(action: 'claim' | 'reply' | 'resolve') {
    if (!selected) return;
    setError('');
    const res = await fetch('/api/agent/handoffs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers() },
      body: JSON.stringify({ id: selected, action, message: reply }),
    });
    if (!res.ok) { setError(((await res.json()) as { error?: string }).error ?? 'Action failed'); return; }
    if (action === 'reply') setReply('');
    load();
  }

  const t = tickets.find((x) => x.id === selected) ?? null;

  return (
    <main className="desk">
      <h1>Agent desk</h1>
      <Link href="/">Back to the customer chat</Link>
      {needKey && (
        <div className="auth">
          <input type="password" placeholder="Agent API key" aria-label="Agent API key" value={key} onChange={(e) => setKey(e.target.value)} />
          <button className="btn primary" onClick={load}>Unlock</button>
        </div>
      )}
      {metrics && (
        <div className="stats">
          <div className="stat"><b>{metrics.turns}</b><span>Messages handled</span></div>
          <div className="stat"><b>{pct(metrics.containmentRate)}</b><span>Resolved without a human</span></div>
          <div className="stat"><b>{metrics.escalated}</b><span>Handoffs</span></div>
          <div className="stat"><b>{metrics.avgLatencyMs ?? 'n/a'}{metrics.avgLatencyMs !== null && ' ms'}</b><span>Average response time</span></div>
          <div className="stat"><b>{pct(metrics.helpfulRate)}</b><span>Rated helpful</span></div>
          <div className="stat"><b>{metrics.injections}</b><span>Injection attempts blocked</span></div>
        </div>
      )}
      <div className="cols">
        <div className="queue" role="list" aria-label="Ticket queue">
          {tickets.length === 0 && <p style={{ padding: 12, margin: 0, color: 'var(--muted)' }}>No handoffs yet. Ask for a human in the customer chat and the ticket appears here.</p>}
          {tickets.map((x) => (
            <button key={x.id} aria-current={x.id === selected} onClick={() => setSelected(x.id)}>
              <b>{x.id}</b> <span className={`pill ${x.priority !== 'normal' ? 'flag' : ''}`}>{x.priority}</span>
              <small>{x.status}, {x.channel}, {x.customer.name}</small>
            </button>
          ))}
        </div>
        <div className="ticket">
          {!t ? <p style={{ color: 'var(--muted)', margin: 0 }}>Select a ticket to see the summary, what the assistant tried, and the conversation.</p> : (
            <>
              <h2>{t.id}</h2>
              <p style={{ margin: 0 }}>{t.summary}</p>
              <p style={{ color: 'var(--muted)', fontSize: 13 }}>First reply due within {t.slaMinutes} minutes{t.afterHours ? ' (created after hours)' : ''}</p>
              <h3>Why it was escalated</h3>
              <ul>{t.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
              <h3>What the assistant already tried</h3>
              <ul>{t.attempted.map((r) => <li key={r}>{r}</li>)}</ul>
              <h3>Conversation (PII redacted)</h3>
              <div className="log">
                {t.transcript.map((m, i) => <p key={i}><b>{m.role}</b>{m.content}</p>)}
              </div>
              {t.status !== 'resolved' && (
                <>
                  <div className="reply">
                    <textarea aria-label="Reply to customer" placeholder="Write a reply to the customer" value={reply} onChange={(e) => setReply(e.target.value)} />
                  </div>
                  <div className="confirm">
                    {t.status === 'open' && <button className="btn" onClick={() => act('claim')}>Claim</button>}
                    <button className="btn primary" disabled={!reply.trim()} onClick={() => act('reply')}>Send reply</button>
                    <button className="btn" onClick={() => act('resolve')}>Resolve</button>
                  </div>
                </>
              )}
              {error && <p className="error" role="alert">{error}</p>}
            </>
          )}
        </div>
      </div>
    </main>
  );
}
