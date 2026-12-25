# Live agent reliability follow-up

## Observed baseline (25 December 2026)

The reported live 40-intent run scored 12/40 (30%): 23 task failures,
3 provider failures, 2 catalogue-unavailable outcomes, zero recorded constraint
violations, 1.2 average tool calls, 5,121 ms mean task latency and 18,063 ms p95.
Cost was unknown. The separate earlier offline report scored 36/40 with four
verified catalogue gaps and no constraint violations. The provided detailed
JSON was that earlier offline report, so exact attribution of the live failures
is not available. Low tool counts and the difference between modes warrant
reducing unnecessary planner dependency; they do not establish the cause of
every failed task.

## Changes

- A conservative fresh-request route handles fully parsed named portion orders,
  explicitly delegated meals, and browse-only diet/cuisine requests. It uses the
  ordinary execution graph and authenticated MCP calls, with no planner or
  narrator request. The bounded parser does not authorize checkout, and compound,
  conditional, question and ongoing conversation intents are handled elsewhere.
- A directly named excluded ingredient is rejected in code. All other catalogue
  eligibility, allergy metadata, diet, budget, ETA, closed restaurants and
  per-user isolation remain subject to the existing server checks.
- The search tool quotes the entire requested quantity and delivery fee, so
  top results fit the actual budget. Exact names are checked before selection;
  eligible related options preserve the count and never silently substitute.
- Live cards and previews use verified results; an existing cart is not
  overwritten. A separate user approval, and a second approval above ₹2,000,
  are still required by the existing checkout workflow.
- The report now includes lightweight per-turn provider and tool diagnostics,
  without copying raw tool payloads or changing any scoring conditions.
- Original official data and evaluation criteria are unchanged.

## Verify against the disposable database with live inference configured

From the repo root, ensure the local .env has your real provider credentials.
The evaluation container runs a fixed **test-only** catalogue clock and a
separate simulated database. No production orders or real payments are created.
Do not use `down -v` against the main application.

```bash
pnpm db:generate
pnpm typecheck
node --import tsx --test tests/structured-catalogue.test.ts tests/catalog-order.test.ts

docker compose -f compose.eval.yaml -f compose.phase1-live.yaml up --build -d --wait

docker compose -f compose.eval.yaml -f compose.phase1-live.yaml exec \
  -e GENIE_LLM_TEST_BASE_URL=http://127.0.0.1:3001 app \
  node --import tsx --test --test-name-pattern='bounded live catalogue requests' tests/llm-live.integration.test.ts

docker compose -f compose.eval.yaml -f compose.phase1-live.yaml exec \
  -e EVAL_RESULTS_DIR=/tmp/twiggy-live-results app pnpm eval
```

The strict runner intentionally exits nonzero when any exact task is unfulfilled.
Copy the newly generated **live** report after the run, even after a nonzero exit:

```bash
docker compose -f compose.eval.yaml -f compose.phase1-live.yaml cp \
  app:/tmp/twiggy-live-results/official-agent.json ./official-agent-live.json
```

Inspect `date`, `outcomes`, `turn_diagnostics` and transcript before comparing
or publishing results. A safe fallback is not an exact-dish success. Four
genuine unavailable requests were observed in the earlier fixed-clock offline
run; don't inflate the score or alter the dataset. Use the live rerun to
determine the actual improvement and investigate any remaining failures.
Run `pnpm check:release` with `CHECK_LLM=1` separately to prove a real provider
call works, since the fast path is deliberately provider-independent.

No new live-provider eval numbers are claimed until the real rerun completes.
