# Phase 1 follow-through and Phase 2 — bounded orchestration

## What changes

- **Provider isolation:** the existing Groq path remains the default. An
  explicitly configured secondary OpenAI-compatible chat-completions endpoint
  gets its own admission queue, retry cooldown and circuit breaker. Provider
  rate limits, authentication failures and eligible outages can use the
  independent provider within the existing per-turn deadline/attempt budget.
  A timed-out adapter that does not honor cancellation is not replayed.
- **Action contract:** provider structured-output transport stays compatible
  with the existing flat JSON schema. One resolver applies user-evidenced
  corrections and projects proposals into a discriminated, action-specific
  application contract. Irrelevant fields are discarded. Known deterministic
  commands keep their existing precedence and do not require inference.
- **Execution graph:** resolve → execute → observe (bounded repeat) → compose →
  commit → done. Resolved actions have a fixed MCP capability allowlist.
  Cart mutations require an observed current cart version and, where relevant,
  an eligible dish receipt or the existing versioned meal quote. The
  server still enforces all commerce policy and transactional checks. Order
  placement remains exclusively in the deterministic consent handler with
  an exact user-bound preview and high-value approval when applicable.
  Uncertain writes are not replayed within a turn.
- **Publication and recovery:** normal composed text and result cards follow
  the optimistic conversation commit rather than preceding it. Search
  transport failures are not treated as verified empty catalogue results
  in contextual discovery. Quantity paraphrases are recognized without
  accepting hypothetical or compound confirmation requests.
- **Observability:** bounded execution phase events contain no user text,
  IDs or arbitrary tool arguments. Provider attempt metadata identifies
  the provider; account-scoped metrics show estimated cost only with
  known usage and configured rates for every turn in the selected window.
  No new dependency, migration, catalogue modification, port or payment
  behavior is introduced.

## Configuration (optional)

Do not change 3001 or enable another Compose stack for normal app use.
The primary route and existing environment settings are unchanged.

Only if you authorize a trusted secondary provider, set these locally in
`.env` (not in Git):

- `GENIE_SECONDARY_BASE_URL`: trusted HTTPS API base URL, usually ending in
  `/v1`. It must support the SDK's OpenAI-compatible chat completions
  requests, including structured-object and text responses.
- `GENIE_SECONDARY_API_KEY`, `GENIE_SECONDARY_MODEL`: credentials and exact
  supported model ID. All three settings are required.
- `GENIE_GROQ_INPUT_USD_PER_MILLION`,
  `GENIE_GROQ_OUTPUT_USD_PER_MILLION`,
  `GENIE_SECONDARY_INPUT_USD_PER_MILLION`,
  `GENIE_SECONDARY_OUTPUT_USD_PER_MILLION`: optional nonnegative operator-
  supplied rates. These are flat per-provider estimates, not bills;
  if models on the same provider have different prices, a single rate is
  not a model-specific cost. Unreported usage is unknown, not zero.

A secondary endpoint receives the same necessary planner/narrator context
as the primary only when explicitly configured. Verify the provider's data
handling and model capabilities before enabling it. The default circuit
threshold is 3 consecutive eligible failures with a 30-second cooldown
(or a longer provider retry hint); the half-open probe is single-admission.
The controller is process-local, not a distributed provider quota manager.

## Apply and verify (main app, 3001)

Back up local edits and verify the patch against the uploaded revision before
applying it. From the repository root:

```sh
git apply --check ~/Downloads/twiggy-genie-phase2-v081.patch &&
git apply ~/Downloads/twiggy-genie-phase2-v081.patch &&
docker compose up -d --build
docker compose exec app pnpm validate:data
```

Run DB-mutating integration/eval suites against **disposable PostgreSQL**,
not an account's existing production database. Use the repository's
existing evaluation Compose configuration as needed; its port is for
isolated testing only, not a second application to deploy. See
`docs/phase1/PROVIDER_GATEWAY.md` for the fixture/live commands and
`VALIDATION.md` for the established gates. The hosted-provider probe and
`pnpm eval:llm-live` require valid operator credentials and quota. Use
`EVAL_RESULTS_DIR` for separate official benchmark artifacts; never
overwrite reference evidence with a live or fixture result accidentally.

## Validation scope and remaining exit gates

The unmodified uploaded source was evaluated independently against the
same seeded catalogue, fixed open-hours clock, local PostgreSQL and offline
agent mode. It scored **36/40** (30 task successes and 6 expected safe
refusals); the patched run had the same 36/40 and the same four unsuccessful
cases: IDs 15/29 verified catalogue unavailability and IDs 20/34 dessert
requests not fulfilled. Neither run recorded a constraint violation. The
historical 38/40 record is not reproduced by this upload under these test
conditions; do not interpret 36/40 as live model accuracy or edit the
benchmark to hide failures. The two dessert cases belong to the subsequent
retrieval/ranking remediation and need independent catalogue-control
diagnosis.

| Executed check | Result |
| --- | --- |
| Fresh isolated PostgreSQL general regression suite | 248 passed, 0 failed, 7 skipped (255 cases) |
| Dedicated HTTP/MCP live-mode fixture suite | 22/22 passed, no skips |
| Provider and execution-graph focused rerun | 25/25 passed (overlaps general suite) |
| Offline deterministic commerce benchmark | 40/40, zero observed violations |
| Offline intelligence feature benchmark | 5/5 (no separate violation score) |
| Official offline natural-language benchmark | 36/40, zero observed violations, same as untouched baseline |
| Official dataset integrity and all ten migrations | Passed; 120 restaurants, 3,000 dishes; seed-upgrade and repeat-seed checks passed |
| API and Next.js production builds; workspace TypeScript check | Passed |
| Public-filename check and clean-archive patch application | Passed; filename scan is not a secrets/history audit |

The general suite skips provider-dependent tests under offline settings; the
dedicated fixture run exercises the selected live-mode HTTP journeys with a
dummy key and local HTTP provider. The dashboard report assertion was corrected
to compare the actual recorded report instead of assuming two failures. The
existing AI SDK test schema was simplified to avoid TypeScript excessive
instantiation, preserving its HTTP fallback assertion. Checked-in reference
benchmark JSON files are intentionally unchanged.
No real secondary or Groq credentials were used in this environment.
Local fixture endpoints prove protocol and routing behavior, not hosted
model intelligence, provider SLA, payment settlement, browser UX or
competition hidden-test performance. The live Phase 1 exit gate is therefore
still open. Phase 2 establishes the shared execution boundary; full
migration of legacy deterministic recognizers, a durable typed state graph
across turns, and transaction/conversation reconciliation after a lost
response remain incremental work (Phase 3). Existing atomic MCP
transactions and version checks remain authoritative, rather than claiming
cross-system atomicity. Do not claim release readiness without the real
provider, held-out conversational and security/performance gates.
