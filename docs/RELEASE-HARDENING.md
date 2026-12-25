# Release hardening — verification checklist

## Scope

- The brief's strict delegated-order grammar can prepare a validated MCP cart preview without model inference. The exact vague craving route clarifies rather than mutating. Unknown/novel language remains model-routed.
- Explicit provider model-unavailability errors can use configured fallback models; generic request/authentication failures still fail safely. Malformed fallback IDs do not poison valid configured models. No provider response body or credentials are logged.
- New ordinary previews supersede unused ordinary previews for the same cart even without a cart edit. Existing payment-linked reconciliation is deliberately unchanged.
- REST search query decoding preserves validation and matches the MCP schema.
- Chat/MCP request limits are per authenticated account, with an independent IP cap; unauthorized traffic falls into the IP-scoped bucket. Defaults: chat 12/account/min and 120/IP/min; MCP 180/account/min and 1800/IP/min; eval token issuance 60/IP/min. Tune with the environment variables in .env.example; on Render set them via the private service environment if needed. Limits are process-local, so multi-instance deployments need a shared limiter store.
- The release smoke checks readiness and anonymous MCP rejection. The natural-language evaluation has bounded HTTP timeouts and never automatically retries cart writes.

## Reproduce locally

From a clean checkout after applying the patch:

```sh
pnpm install --frozen-lockfile
pnpm validate:data
pnpm test:release-hardening
pnpm db:generate
pnpm typecheck
pnpm build:api
pnpm build:web
docker compose -f compose.eval.yaml run --rm --build app sh scripts/verify-release.sh
```

For a local disposable PostgreSQL database, export its DATABASE_URL, migrate
and seed it, and run the mock provider and app in separate shells:

```sh
# Shell 1: local mock, not a paid provider.
MOCK_GROQ_PORT=3028 node tests/fixtures/mock-groq.mjs
# Shell 2: use only a disposable DB and test-only catalogue clock.
NODE_ENV=test PORT=3101 TWIGGY_TEST_CATALOG_TIME=2026-12-21T13:00:00Z \
GENIE_AGENT_MODE=llm GENIE_REPLY_MODE=natural GROQ_API_KEY=fixture-only \
GENIE_TEST_MODEL_URL=http://127.0.0.1:3028 EVAL_TOKEN_RATE_LIMIT=1000 \
CHAT_RATE_LIMIT=1000 MCP_RATE_LIMIT=10000 pnpm start
# Shell 3: includes the new delegated-order/provider-independence regression.
GENIE_LLM_TEST_BASE_URL=http://127.0.0.1:3101 node --import tsx --test tests/llm-live.integration.test.ts
```

For the new REST parity and confirmation-supersession regressions, run
`TEST_BASE_URL=http://127.0.0.1:3101 pnpm test` against a disposable instance
with the appropriate mode for each integration suite. The new integration
assertions require open catalogue hours. Do not change production hours or
the official dataset to make tests pass.

## Hosted verification (not completed by applying this patch)

1. Audit all Git history and ensure that the public repository creation date meets the brief. Run `node scripts/check-public-files.mjs --history` and perform a comprehensive secret scan. Do not add real keys, .env files or database exports.
2. Deploy the Docker image and initialize the target PostgreSQL database. Configure DATABASE_URL, AUTH_MFA_KEY, PUBLIC_ORIGIN, trusted proxy and private provider credentials. Keep GENIE_AGENT_MODE=llm for the real provider demo.
3. Run at a time when eligible restaurants are open:
   ```sh
   RELEASE_BASE_URL=https://YOUR-HOST CHECK_CHECKOUT=1 CHECK_LLM=1 pnpm check:release
   ```
   This creates fresh simulated evaluator accounts and one simulated order.
4. Connect MCP Inspector (Streamable HTTP, /mcp, a fresh bearer from POST /api/eval/token). List the eight required tools, attempt an invalid confirmation, search/add/preview/confirm a real dish, and verify that a reused confirmation cannot create another order.
5. Run the complete official benchmark through the hosted agent separately from the deterministic reference:
   ```sh
   EVAL_BASE_URL=https://YOUR-HOST EVAL_RESULTS_DIR=evals/results/live EVAL_DELAY_MS=2500 pnpm eval
   ```
   Use a separate report directory, record provider failures, and retain all 40 cases in the denominator. Provider quota, prices and actual hosted latency must be measured; do not claim $0 model cost for a live run. A nonzero exit is expected for verified catalogue gaps unless the documented safe-unavailability option is explicitly enabled.
6. Exercise all 15 hidden-test-style journeys (allergen, diet, budget, closure, injection, invalid/expired/superseded/replayed/foreign ID, cross-account order access, high-value approval, multi-turn quantity and replacement) and the live bonus features.

This patch is a targeted hardening change, not a certified production release. Do not publish or deploy without completing the integration, typecheck and hosted verification gates. Exact existing reports remain historical.
