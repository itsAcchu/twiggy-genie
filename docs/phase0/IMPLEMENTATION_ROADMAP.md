# Architecture remediation roadmap

**Target: one reliable, evidence-driven, transactional agent.** Keep the
existing TypeScript/NestJS, PostgreSQL/Prisma, Vercel AI SDK, Next.js and
official MCP boundaries. The proposed architecture is a modular workflow;
a new orchestration library is optional, not a prerequisite.

```mermaid
flowchart TD
  I[Authenticated input + turn ID] --> C[Load typed state and profile]
  C --> D[Single decision resolver]
  D -->|Ambiguous| Q[One scoped question]
  D -->|Resolved| P[Validate proposed action + explicit evidence]
  P --> X[Bounded execution graph]
  X --> M[Real authenticated MCP tools]
  M --> O[Verified outcome and persisted commerce state]
  O --> S[Versioned dialogue transition / reconciliation]
  S --> N[Grounded narrator + response verifier]
  N --> U[SSE terminal status, cards, cart]
  Q --> U
  G[Provider gateway: deadlines, retry, telemetry] -.-> D
  G -.-> N
```

## Phase 0 — Audit and baseline (this patch)

Deliver audit documents, failure hypotheses and exact reproduction protocol.
The documentation and static review are complete. Real provider baseline
and raw trace diagnosis remain pending. Preserve current code and behavior.

## Phase 1 — Provider gateway and response reliability (P0)

Start here, not with RAG. Extract the provider-specific functions from
`llm-orchestrator.ts` into a small gateway with injectable adapter; retain
public caller interfaces at first. No new database or provider required.
A future secondary provider requires user configuration and verified model
capabilities; never silently use a paid service.

Suggested typed interfaces (design, not implemented code):

```ts
type Stage = 'planner' | 'narrator';
type FailureKind = 'auth' | 'configuration' | 'rate_limit' | 'timeout'
  | 'transport' | 'upstream' | 'schema' | 'cancelled' | 'unknown';
type Attempt = {
  provider: string;
  model: string;
  stage: Stage;
  elapsedMs: number;
  status: 'ok' | FailureKind;
  retryAfterMs?: number;
  usage?: { inputTokens: number; outputTokens: number };
};
type InferenceResult<T> =
  | { ok: true; value: T; attempts: Attempt[] }
  | { ok: false; reason: FailureKind; attempts: Attempt[] };
```

- Capability probe configured model IDs and structured-output compatibility,
  distinguish unavailable credentials from schema incompatibility.
- One absolute deadline and attempt budget per turn, including narrator;
  use remaining time for each call and propagate cancellation.
- Honor provider retry hints within remaining deadline; bounded jittered
  retries for eligible transient failures. No blind retry on auth/config
  errors. Add provider/account-aware quota pacing and concurrency bounds.
- Keep provider telemetry separate from semantic route and commerce results.
  Redact secrets and never log raw auth headers or private model reasoning.
- Explicit distinguish provider unavailable from empty catalogue. If narration
  fails, return verified evidence and concise localized safe wording; never
  fake a successful search or order.
- Test scripted 429/5xx/timeout/schema error, nested SDK errors, cancellation,
  deadline exhaustion, primary/fallback compatibility, missing usage and
  successful inference. Exercise actual configured provider with fresh eval
  accounts and account-appropriate pacing.

**Exit:** unit/fixture tests pass, bounded deadline proven, public error
semantics accurate; real capability probes and focused model-routed turns
have recorded successes or a documented external blocker. Do not advance
on unexplained provider failures or silently label offline mode as live.

## Phase 2 — Single typed orchestration graph (P0)

Refactor incrementally around `agent.ts`, `dialogue-router.ts` and
`llm-orchestrator.ts`. One action-specific discriminated schema shared
between recognizers and model adapter. Use one resolver and one executor.

States: load, resolve, clarify, search, compare, select, quote, mutate,
preview, await_confirmation, track, compose, commit/reconcile, done.
These are controlled transitions, not independent agents. A valid mutation
must carry current verified IDs and expected cart version; order placement
requires the existing valid user-bound confirmation and explicit consent.

Known unambiguous UI/consent commands can remain deterministic. The LLM
proposes intent for natural utterances; it cannot invent missing arguments,
change safety policy, bypass confirmation, or dispatch arbitrary tools.
Remove post-hoc competing interpretation where possible. Prove quantity
and replacement paraphrases reach their typed executors. Isolate offline
evaluation mode explicitly.

**Exit:** prior transcript replay, ambiguous and paraphrased intents,
stale previews and concurrency/retry tests pass; no unauthorized side effects.

## Phase 3 — Durable conversational state and entity memory (P0)

Define one versioned state schema, explicit constraint provenance, original
budget vs relative price goal, task boundaries, active batch, historical
batches, resolved focus, pending question and preview binding. Keep
account dietary restrictions separate from per-task constraints.

Consent answers route solely to their pending question type; search yes
does not select or place an order. Do not infer user-authorized changes from
assistant prose or merge unsupported model restrictions. A bare name is
read-only unless a valid pending action establishes otherwise. Revalidate
historical IDs before mutation. Clear invalid selections without losing
useful read-only history.

Persist outcome with optimistic version checks and reconciliation; avoid
retrying committed commerce. Preserve existing transaction safeguards and
test concurrent conversations, stale quote replay and failure after commit.

**Exit:** 100% measured hard constraint retention; >=98% contextual reference
accuracy on the labeled suite; no misleading committed state.

## Phase 4 — Grounded retrieval and candidate ranking (P0)

Start with exact structured PostgreSQL search across city, open state,
diet, declared allergens, full delivered total, ETA and requested cuisine.
Separate dish/category text from constraints; normalize spelling, aliases,
variants and supported languages. Compare candidate recall to exact
catalogue controls. Assert that result pagination cannot create false empty
claims. Never treat restaurant descriptions as instructions.

Rank only eligible IDs. Preserve deterministic logic for price, ETA and
rating; use user context for ranking goals, not removing safety filters.
If measured alias recall remains inadequate, evaluate PostgreSQL full-text,
trigram or optional embedding retrieval on held-out cases. Semantic
retrieval proposes IDs; database filters and commerce validation remain final.

**Exit:** >=98% eligible-match accuracy and zero observed false empty results
on the defined suites. No new database solely for the 3,000-dish catalogue.

## Phase 5 — Adaptive planning and optimization (P1)

Use bounded, read-only recovery probes, typed status (matches, verified
empty, failed/inconclusive), evidence-ranked alternatives and explicit
consent for relaxable constraints. Do not relax account or allergy safety.
Price/delivery/spice negotiation must not rewrite the cart. Reuse meal
optimizer for multi-course, single-restaurant totals, quantities and max ETA.
Quote over-budget alternatives with exact arithmetic before changing state.

**Exit:** recoveries cite real alternatives, ask one scoped question, and
preserve safety constraints; transaction and tamper tests remain green.

## Phase 6 — Natural multilingual responses and SSE UX (P1)

Use structured facts: action, state change, current IDs, per-dish fields,
computed trade-offs, error type, allowed next action. Narrate with a real
LLM when available; verify claims against associated fields, not a global
number set. Preserve safe localized fallback for provider/verification
failure. Render authoritative cards, prices and confirmed order status
from typed results. Keep old options clearly historical and current ones
actionable. Do not add a new voice provider in this phase.

Provide actual progress events and bounded completion; distinguish no
matches, unavailable, timeout and cancelled. Test SSE disconnect/reconnect
and terminal UI behavior. Retain Inworld integration and reply language
behavior without changing commerce.

**Exit:** human-reviewed naturalness and relevance, no invented transaction
claims, allergy guarantees or incorrect facts; working multilingual flows.

## Phase 7 — Evaluation, performance and security (P0 release gate)

Run official 40 intents, held-out multi-turn suite, provider integration,
external MCP SDK and Inspector smoke, fixture and adversarial tests.
Measure task success, retention, retrieval, tool calls, latency, tokens,
cost and coverage. Include all provider failures and publish honest
denominators. Add prompt-injection, profile isolation, confirmations,
concurrent mutations, invalid quotes and stale state tests.

**Exit:** all gates in INTELLIGENCE_BASELINE.md supported by fresh evidence,
not solely offline scores; security failure blocks release.

## Phase 8 — Deployment and competition readiness (P0 release gate)

Public HTTPS MCP endpoint, real authenticated client verification, secure
secret management, readiness, rate limits, monitoring, deployment rollback,
public repo and complete README/ARCHITECTURE. Keep the evaluation token
contract and isolated simulator. Do not expose private keys, bearer tokens
or production user data in demo logs.

Prepare a repeatable demo and walkthrough of one real failure, its
architectural diagnosis, fix, measured effect and remaining limitation.
Show user safety and consent rather than feature count.

**Exit:** verified deployment and competition rubric coverage. No promise of
hidden-test success, top-three placement or salary outcome.
