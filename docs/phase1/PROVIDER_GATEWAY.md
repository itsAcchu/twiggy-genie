# Phase 1 — Provider gateway and response reliability

Status: implemented and locally regression-tested; live release gate OPEN.

Baseline: the audited December 24 source archive and developer's subsequent
14-turn focused live Groq evaluation (10 passed, 2 degraded, 1 unavailable,
1 failed; 1,036 ms mean; 33,102 reported tokens). The focused result is not
a replacement for the official 40-intent benchmark. No new paid provider
was contacted during implementation.

## Scope

The planner and narrator share one InferenceScope for each chat turn.
The gateway has no commerce or MCP mutation tools, and cannot retry them.
Existing route selection, typed constraints, order authorization, preview
and cart/version checks remain unchanged. No migration, new dependencies,
dataset changes or replacement provider.

- At most five network attempts across both stages by default. The
  18-second inference deadline includes time spent between stages after
  scope construction. It is not a guarantee of total HTTP latency:
  database, commerce and response persistence have their own behavior.
- Individual attempts are capped at seven seconds. A disconnected SSE
  client cancels inference. A timeout does not retry while an uncooperative
  adapter still occupies a slot. If an operation ignores cancellation
  permanently, its slot remains occupied; restart/monitor the worker if
  this occurs. This is deliberately fail-closed.
- Model fallback covers rate limiting, transient provider failures, timeouts
  when the previous attempt settles, unavailable models and schema failures.
  Auth and unknown/request-invalid errors are not blindly retried. Schema
  repair is bounded. After a successful fallback the narrator prefers that
  model for this turn. A semantic narrator rejection remains at most one
  repair, and shares the same network-attempt budget.
- Process-local concurrency and spacing limits are configurable. Retry-After
  is honored for rate limits and transient provider failures without exceeding
  the turn deadline. A missing retry hint gets bounded jitter. These controls
  are not a distributed quota/token bucket; tune according to the account's
  actual rate limits. Multi-replica coordination remains deployment work.
- SSE provider_attempt events expose model, stage, attempt index, elapsed
  time, normalized result, optional retry hint and reported usage only.
  No prompt, raw provider exception, token, or user ID is included. The
  existing model_status event exposes the narrator rejection category
  (empty, language, pending_question or grounding_or_policy).
- Unknown attempt usage is explicit, so unknown costs are not presented
  as zero. The focused, official and advanced eval scripts retain attempt
  diagnostics; official terminal failures are separate from recovered
  provider incidents. Existing pass thresholds are not lowered.

## Configuration

All settings are optional. Defaults:
- GENIE_LLM_DEADLINE_MS=18000 (1000–60000)
- GENIE_LLM_ATTEMPT_MS=7000 (100–30000)
- GENIE_LLM_MAX_ATTEMPTS=5 (1–12)
- GENIE_LLM_CONCURRENCY=4 (1–32 per process)
- GENIE_LLM_SPACING_MS=50 (0–5000)

Invalid values use defaults. The primary and fallback model identifiers
retain their existing configured defaults; they have **not** been verified
against the developer's current Groq account. Empty GROQ_FALLBACK_MODELS
disables fallbacks. Do not add or change model IDs merely to make an
evaluation look better. Do not expose credentials.

## Reproduction

Use the disposable evaluation stack, not production. From the project root:

```bash
docker compose -f compose.eval.yaml -f compose.phase1-live.yaml up -d --build --wait
docker compose -f compose.eval.yaml -f compose.phase1-live.yaml exec -T app \
  node --import tsx --test tests/inference-gateway.test.ts tests/llm-orchestrator.test.ts tests/live-foundation.test.ts
docker compose -f compose.eval.yaml -f compose.phase1-live.yaml exec -T app pnpm eval:llm-probe
docker compose -f compose.eval.yaml -f compose.phase1-live.yaml exec -T app pnpm eval:llm-live
```

The explicit capability probe makes real synthetic planner/narrator requests
for each configured model, separately, without invoking commerce. It consumes
provider quota; run only when a key and quota are available. A nonzero exit
means at least one configured model failed the probe, including semantic
probe or narrator rejection. Inspect the normalized stage and attempt
reasons. It does not prove general reasoning quality. Reconcile configured
model IDs and account permissions before rerunning. Do not print .env.

Run full regression and baseline according to docs/phase0/INTELLIGENCE_BASELINE.md.
Run deterministic suites with the disposable offline stack as documented there.

## Local validation

- 12 new gateway tests passed, including a real Groq SDK adapter against a
  local HTTP fixture (429 then structured-output fallback), bounded attempts,
  explicit Retry-After, schema repair, auth classification, cancellation,
  concurrency and cooperative/uncooperative timeout paths.
- 21 existing orchestrator and live-foundation test assertions passed, including
  the local MCP SDK round-trip. Total targeted run: 33 passed, 0 failed.
- TypeScript API production project checking passed with the latest schema's
  Prisma client regenerated using the archived dependency versions.
- No local Docker, live Groq, PostgreSQL integration suite, full browser flow,
  or deployed MCP run. Full workspace type checking is not certified here.
  The local fixtures must not be reported as real Groq success.

## Next gates

1. Actual configured-model probe and focused live evaluation.
2. Establish official and held-out baselines using fresh eval accounts,
   recording complete usage, provider incidents and successful latency.
3. Phase 2: consolidate typed intent resolution and action validation.
   Phase 3: correct durable dialogue and entity state. Phase 4/5: improve
   retrieval and recovery. Phase 6: field-level grounding and naturalness.
   Phase 7: strengthen evals to catch incorrect comparisons even when
   tool calls succeed. Prompt/context compression is deferred until those
   evidence and semantic contracts are stable.

Phase 1 does not fix the observed cheaper-than loop, incorrect arithmetic,
false comparator claims or all natural-language problems. It makes the
inference boundary bounded and diagnosable. No claim of 95% live accuracy,
production readiness or a competition rank is made.
