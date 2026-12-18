# Relay Support

AI-powered customer support: multi-channel input, a guarded RAG + tools pipeline, and human handoff with full context. Runs with **no API keys** (deterministic mock mode) and upgrades to Claude when you add one.

## Architecture

| Layer in your diagram | Where it lives |
|---|---|
| Channels (web, email, WhatsApp, voice) | `app/page.tsx`, `app/api/webhooks/*`, `lib/channels.ts` |
| Orchestration (sessions, rate limit, auth, analytics) | `lib/store.ts`, `lib/ratelimit.ts`, `lib/auth.ts`, `lib/analytics.ts` |
| AI pipeline | `lib/pipeline.ts` (orchestrator), `lib/guardrails.ts`, `lib/nlu.ts`, `lib/retrieval.ts`, `lib/tools.ts`, `lib/generate.ts`, `lib/escalation.ts` |
| Knowledge and data | `lib/kb.ts` (BM25 retrieval, swap for a vector DB), mock orders in `lib/tools.ts` |
| Human handoff | `lib/handoff.ts`, `app/agent/page.tsx`, `app/api/agent/handoffs` |

### Pipeline order

Input guardrails (PII redaction, injection check) → intent, entities, sentiment → pending-action confirmation → retrieval and tools → generation → output guardrails (grounding check) → escalation decision → reply or handoff → channel formatting.

### Improvements over the original diagram

1. **Tool/action layer** with permission checks (customers only see their own orders) and a **confirmation step** before state-changing actions such as refunds.
2. **Input-side guardrails**: PII is redacted before storage or model calls, and prompt-injection patterns are refused without calling the model.
3. **Grounding check** on output: numbers, durations and prices must appear in the retrieved sources or tool results, otherwise a safe fallback is sent.
4. **Richer escalation**: explicit human request (always works), negative sentiment, two unresolved turns, sensitive topics (legal, safety, fraud, privacy), and VIP rules. Priority and SLA derive from these.
5. **Handoff packet**: summary, intent, entities, what the bot tried, sources, and redacted transcript. After-hours tickets get honest messaging.
6. **Feedback loop**: per-answer helpful/not helpful, stored with intent, and surfaced as metrics.
7. **Observability**: every turn returns a stage-by-stage trace, shown live in the pipeline inspector. `/api/metrics` reports containment, latency, handoffs and blocked injections.
8. **Evaluation**: `npm test` and `npm run eval` run a golden conversation set. Run them before changing prompts, models or the knowledge base.
9. **Channel specifics**: voice replies are shortened and stripped of markdown, WhatsApp uses its own bold syntax and enforces the 24-hour window for agent replies, email strips quoted text and adds a greeting and signature.
10. **Graceful fallbacks**: if the LLM call fails or times out, the mock generator answers from sources, and persistence falls back to memory if no Redis is configured.

## Run locally

```bash
npm install
cp .env.example .env.local   # optional
npm run dev                  # http://localhost:3000
npm test                     # unit tests + golden conversations
```

Demo data: orders `ORD-10042` (shipped), `ORD-10043` (delivered 5 days ago, refundable), `ORD-10044` (processing), `ORD-10045` (delivered 45 days ago, outside refund window), `ORD-20001` (belongs to another customer).

## Deploy to Vercel

**Option A: Vercel dashboard (simplest)**
1. Push this repo to GitHub.
2. In Vercel choose **Add New → Project**, import the repo. The Next.js preset is detected automatically.
3. Add environment variables (see `.env.example`). At minimum set `AGENT_API_KEY`. Add `ANTHROPIC_API_KEY` for real model answers.
4. **Storage → Marketplace → Upstash Redis**, connect it to the project. It injects `KV_REST_API_URL` and `KV_REST_API_TOKEN`, which the app picks up. This is required for sessions, tickets and metrics to persist, because serverless instances do not share memory.
5. Deploy. Check `https://<your-app>/api/health`: it reports `store: upstash` and `llm: anthropic` when configured.

**Option B: Vercel CLI**
```bash
npm i -g vercel
vercel link
vercel env add AGENT_API_KEY
vercel --prod
```

## Deploy from GitHub Actions

- `.github/workflows/ci.yml` runs typecheck, tests and build on every push and pull request.
- `.github/workflows/deploy.yml` deploys previews for pull requests and production for `main` using the Vercel CLI. Add repository secrets `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID` (run `vercel link`, then read `.vercel/project.json`).
- If you use Vercel's built-in Git integration, delete `deploy.yml` and keep `ci.yml`.

> GitHub Pages cannot host this app: it serves static files only, and the chat needs server API routes. Use Vercel (or any Node host) for deployment, and GitHub for source control and CI.

## Connect channels

- **WhatsApp (Twilio)**: set the sandbox or sender webhook to `POST https://<app>/api/webhooks/whatsapp`. Set `TWILIO_AUTH_TOKEN` and `PUBLIC_BASE_URL` so signatures are verified.
- **Email**: forward inbound mail (SendGrid Inbound Parse, Postmark, Mailgun routes, or a Zapier step) as JSON to `POST /api/webhooks/email` with header `x-webhook-secret`. The response contains the reply for your outbound step to send.
- **Voice**: point your speech-to-text provider at `/api/chat` with `"channel": "voice"` and speak the returned `reply`, which is already short and plain.

## Before real customers

- Replace the demo identity in the route handlers with your auth session, and replace mock orders in `lib/tools.ts` with your order system.
- Outbound delivery of agent replies to email and WhatsApp is a marked stub in `app/api/agent/handoffs/route.ts`. The web widget already receives them by polling.
- Swap `lib/retrieval.ts` for a vector store (pgvector, Pinecone, Upstash Vector) and keep the `retrieve()` signature.
- Replace the shared `AGENT_API_KEY` with real agent SSO.
- Review data retention, consent per channel, and your privacy policy. Transcripts here are PII-redacted, but order IDs and names are stored for 24 hours (sessions) and 7 days (tickets).
- The rate limiter is per serverless instance. Use Upstash Ratelimit for a global limit.
- Grow `tests/golden.ts` from real conversations, and review thumbs-down feedback weekly.
