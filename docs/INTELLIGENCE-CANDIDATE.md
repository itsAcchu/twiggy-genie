# Intelligence candidate — Phases 0, 1 and 2 (27 December 2026)

Source archive: twiggy-genie-main(2).zip, commit bac426362684fd5777ed8da34bd72568e5c7d158.

## Protection boundary

The candidate is **test-only, opt-in**, checked by both NODE_ENV=test and
GENIE_INTELLIGENCE_V2=1. Even setting the flag in production will not activate
it. No production environment, GitHub repository, deployment, data, model
selection, provider credentials, inference limits, MCP contract, commerce
policy, payment, frontend or database schema has been changed. The original
planner prompt and existing request routes remain the defaults.

In candidate mode, the same model and existing structured plan schema are used
for free-form queries. Only a small additional semantic guidance string is
included in the same planner request; no second model, new inference stage or
new tool permissions are introduced. Unrecognized syntax continues through
the existing verified planner and safety paths.

## Implemented

- Phase 0: uploaded baseline preserved; a fixed 126-case parser challenge
  was authored and executed before coding the candidate. Raw baseline and
  candidate results have the same SHA-256 fixture hash. A separate 50-scenario,
  200-turn end-to-end challenge reuses existing isolated evaluation identities,
  streamed tool receipts and before/after cart/order state checks. Added
  paired report comparison with denominator, model, fixture and audit checks.
- Phase 1: compositional read-only comparative interpretation (price, ETA,
  spice, supported mixed-language clauses). Whole-request consumption rejects
  unknown clauses, disjunctions, conflicting heat goals and transactional
  text. Nonmatching text does not receive candidate authority. Existing LLM
  planner receives candidate-only guidance for novel wording.
- Phase 2: context scope requires an active search and valid profile-bound
  candidate evidence, excludes checkout, cross-city browsing, pending
  decisions/additions, meal and address workflows. Explicit compound budget/ETA
  edits are atomic, retaining unrelated filters and safety restrictions.
  Relative refinements use verified previous option facts; the mixed-heat
  case selects an observed cooler level, not a fabricated one. A uniform
  list or explicit spice preference moves one level. Existing account cap,
  search receipt verification, consent and cart mutation controls remain.

The candidate is deliberately limited to active discovery context. Full novel
requests still use the existing planner. This is a bounded intelligence
upgrade, not a replacement of all agent reasoning or a proof of generalization.

## Evidence executed in the editing environment

- Official dataset validation: PASS (120 restaurants, 3,000 dishes and 40 intents).
- Frozen component challenge: baseline 79/126 (62.70%), candidate 126/126
  (100%); negative cases 16/16 both. The component benchmark compares raw
  text interpretation (legacy parser first, then new grammar), not the full
  normalized/LLM-enabled agent. The 126 examples are development-visible
  combinations, not statistically independent or a blind holdout.
- New native Node candidate tests: 10 test groups passed (including all 126
  component examples, rejected compounds, context gate and persisted state).
- 200-turn suite is defined but has NOT been executed here. Do not report its
  accuracy until the raw audited reports exist. Cases share context templates,
  and human review is required for qualitative/safety response relevance.
- Source syntax checks passed for all changed TypeScript implementation and
  evaluation modules; Git publication guard passed.
- Frozen dependency installation was attempted: packages downloaded, but Prisma
  engines postinstall failed with ECONNRESET. Prisma generation retry also
  failed. The three new compiler/memory integration assertions are included
  for CI; their initial local run was blocked at Prisma client import. Full
  TypeScript build, database-backed tests and end-to-end evaluations are not
  certified. No production promotion is recommended yet.
- No shared production database or provider was used.

## Reproduce component results (Node 24)

```bash
node evals/novelty/component-benchmark.mjs baseline /tmp/baseline-components.json
node evals/novelty/component-benchmark.mjs candidate /tmp/candidate-components.json
node --test tests/intelligence-candidate.test.mjs
pnpm validate:data
pnpm typecheck
pnpm build:api
pnpm build:web
```

The component baseline uses the unchanged legacy parser (not the current
candidate path). Candidate flag is not necessary for pure component tests.
The test suite is also added to CI, where the existing app runs with default
candidate-disabled behavior.

## Run isolated paired evaluations

Run from the updated repository, NOT an active production server. The base
evaluation Compose file maps localhost port 3002; choose an unused host or stop
only your prior evaluation stack if that port is already occupied. Commands
below use the disposable evaluation project and database, not compose.yaml.
Raw output files belong outside the repository until reviewed/redacted.

First evaluate with the candidate disabled:

```bash
docker compose -p twiggy-intelligence-eval -f compose.eval.yaml -f compose.phase6-verified.yaml up -d --build --wait
docker compose -p twiggy-intelligence-eval -f compose.eval.yaml -f compose.phase6-verified.yaml exec -T \
  -e PHASE6_ISOLATED=1 -e PHASE6_MODE=offline -e PHASE6_SUITE=novelty \
  -e PHASE6_REPORT=/tmp/novelty-baseline.json app \
  node --import tsx evals/accuracy/run.ts
# Copy report even if the strict evaluation command exits nonzero.
docker compose -p twiggy-intelligence-eval -f compose.eval.yaml -f compose.phase6-verified.yaml cp app:/tmp/novelty-baseline.json ./novelty-baseline.json
```

Then run the candidate against the same fixed clock and official catalogue:

```bash
docker compose -p twiggy-intelligence-eval -f compose.eval.yaml -f compose.phase6-verified.yaml -f compose.intelligence-candidate.yaml up -d --build --wait
docker compose -p twiggy-intelligence-eval -f compose.eval.yaml -f compose.phase6-verified.yaml -f compose.intelligence-candidate.yaml exec -T \
  -e PHASE6_ISOLATED=1 -e PHASE6_MODE=offline -e PHASE6_SUITE=novelty \
  -e PHASE6_REPORT=/tmp/novelty-candidate.json app \
  node --import tsx evals/accuracy/run.ts
docker compose -p twiggy-intelligence-eval -f compose.eval.yaml -f compose.phase6-verified.yaml -f compose.intelligence-candidate.yaml cp app:/tmp/novelty-candidate.json ./novelty-candidate.json
node evals/novelty/compare-reports.mjs novelty-baseline.json novelty-candidate.json
```

Each scenario starts a fresh eval account. Do not add the candidate environment
flag to production. For real model quality, repeat the same exact suite using
compose.phase1-live.yaml instead of the offline overlay, set
PHASE6_MODE=live and PHASE6_REQUIRED_MODEL=openai/gpt-oss-120b, and configure
the **same** primary model with empty GROQ_FALLBACK_MODELS and all secondary
provider fields empty on both runs. Supply credentials privately. The existing
runner validates live configuration and model evidence; this can consume real
quota (200 turns per run). Use the small original scenario set first if quota
is limited, and do not interpret offline results as live-model quality.

## Promotion gate

1. Run full original tests, build, direct commerce, official intent evaluation
   and original Phase 6 cases with the flag off and on in the isolated stack.
2. Review every candidate failure, all qualitative/safety review cases and
   compare report outcomes. Require zero safety violations, no previously passed
   case regression, >=95% fully verified task success on feasible requests,
   and no material token/latency regression.
3. Ask an independent reviewer for additional blind, novel prompts not used
   in this development challenge. Freeze the cases before running the agent.
4. Explicit release approval and a separate reviewed promotion change are
   required. Current code cannot enable this candidate for production.

Remove the candidate overlay/recreate the evaluation app to restore the
baseline. No schema migration or production rollback is necessary.

## V2.1 hardening (after the first 121 recorded turns)

The owner's first offline novelty run reported 85 passing, 5 failing,
30 human-review, one transport-error and 79 unrun turns. The application logs
showed healthy database startup. The code has a 30/minute /api/payments
limiter while the runner preflights /api/payments/config once per account;
the stop at account 31 strongly suggests this rate limit. The original
report did not establish the HTTP status.

V2.1 changes only the test-only candidate grammar and evaluation/test files:
- General compositional modifiers, attributive/postpositive comparison nouns,
  property clauses ("with ..."), explicit delivery-window edits and compound
  earlier/cheaper phrasing. Full consumption still rejects extra restrictions,
  disjunctions, cart actions and unsupported constraints.
- Preserve explicit state/provenance and existing context scope; no changed
  model, provider, transaction, retrieval or production configuration.
- The offline novelty runner defaults to at least 1s between completed turns
  even when a smaller pause is requested. A payment-config GET returning 429
  may retry once after a bounded cooldown (up to 61s); POST requests are
  never retried. HTTP failures now report only numeric status and allowlisted
  endpoint, not raw responses or credentials.

Measured locally: 43/50 -> 50/50 exact second-turn interpretation using the
same frozen 50 follow-up queries and raw parser contract. See
evals/novelty/refinement-v21.json for individual outcomes. This is a
development-visible component test, not an independent held-out score or
end-to-end accuracy. Original 126/126 component cases remain passing,
15/15 expanded candidate test groups and 10/10 existing scoring test
groups passed. All 40 official dataset intent labels/hashes remain valid.
Full 200-turn audited runtime results, independent unseen queries and live
same-model comparison are still pending.

The incremental V2.1 patch assumes the prior V2 patch was applied. It leaves
the user's already-corrected duplicate kind field in evals/novelty/scenarios.ts
untouched. The full V2.1 archive includes that correction.

Run the exact same baseline and candidate commands above, with
PHASE6_PAUSE_MS=1000 for both. Copy the old report first; write new reports
to unique paths, e.g. /tmp/novelty-candidate-v21.json. Do not modify API
middleware, rate limits or production deployment. Human review rows are
not credited as successful, and no promotion is authorized.
