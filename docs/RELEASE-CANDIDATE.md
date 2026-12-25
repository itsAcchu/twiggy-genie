# v0.9.0 release candidate — deployment gates

This is a release candidate for the existing port 3001 application. No new database migration, dataset change, service port, provider or API contract is required. Payment and delivery are simulations. Do not present them as real transactions.

## Checklist and evidence

| Rubric | Local evidence / release gate |
| --- | --- |
| Auth and data model (10) | Auth/profile and per-user isolation integration tests; fresh eval tokens; never share user credentials. |
| Commerce (15) | Official 120/3,000 catalogue; integer-paise totals; ETA, availability, lifecycle and cancellation integration tests. |
| MCP (20) | Eight required typed tools, bearer auth and Streamable HTTP; real SDK smoke proves invalid, reused and foreign confirmation rejection and foreign tracking/cancellation protection. Repeat through public HTTPS before submission. |
| Agent (20) | Search and refinements, current/historical references, budget and quantity, meal plans, one clarification and explicit consent regression suites. Compact mode avoids a redundant narrator call for verified search cards. Actual provider quality requires a live run. |
| Guardrails (15) | Code-level allergy/diet/budget constraints, unknown allergen coverage, approval above ₹2,000, stale and replayed confirmations, adversarial input and catalogue injection regressions. |
| Evals (10) | 40 official intents, 160 supplemental cases, commerce and intelligence reports; retain failed and unavailable cases in the denominator; no fabricated live costs. |
| Engineering (10) | Typed code, production build, isolated verification, README and architecture, publication guard. Public GitHub, HTTPS, migrations and secrets must be verified on the target deployment. |
| Bonus | Voice, multilingual delivery, group orders and contextual suggestions; demonstrate locally, verify configured cloud providers only if using them. |

No rubric points or hidden-test success are guaranteed. Recorded local test and eval results are not a competition grade or live-model benchmark.

## Run a clean verification without port 3002 or paid API usage

From the repository:

```sh
docker compose -f compose.eval.yaml run --rm --build app sh scripts/verify-release.sh
docker compose -f compose.eval.yaml down
```

The one-off evaluation container does not publish service ports. It uses the disposable evaluation database, **not** the main 3001 database, and disables cloud providers. The existing optional 3002 eval UI is not needed. Do not use `down -v` on the main project. For publication checks run Git on the host, not in the production container.

## Low-token deployment

```sh
git diff --check
node scripts/check-public-files.mjs --history
docker compose up -d --build app
curl -fsS http://localhost:3001/health/ready
docker compose exec app pnpm check:release
```

`GENIE_REPLY_MODE=compact` is the Docker/Render default. Verified discovery cards, prices and constraints can be rendered directly from MCP receipts; open-ended interpretation, review and other model-routed requests may still use inference. Set `GENIE_REPLY_MODE=natural` to restore the earlier narrator behavior. The model cannot place an order; the server owns consent and confirmation IDs. The publication guard checks paths and selected high-confidence credential patterns in the index and optional reachable Git history; it is not a comprehensive secret scanner. Review staged files and rotate exposed keys before making a repository public.

For deployment on Render or equivalent, configure `DATABASE_URL`, `AUTH_MFA_KEY`, `GROQ_API_KEY`, HTTPS `PUBLIC_ORIGIN` and trust-proxy configuration privately. Optional cloud speech/weather may be disabled when quotas are limited. Never enable the test-only catalogue clock in production. Set `SEED_ON_START=1` for initial verified seed, disable it after successful setup if desired. Back up the target database before migrations, and retain the prior image/revision for rollback. Do not publish private backups or secrets.

## Only necessary final external checks

Using the target URL from the host or app container (replace with the actual deployed HTTPS endpoint):

```sh
RELEASE_BASE_URL=https://YOUR-HOST CHECK_CHECKOUT=1 CHECK_LLM=1 pnpm check:release
```

This creates fresh simulated eval users and one confirmed simulated order, checks the public MCP endpoint with the official SDK, and makes a single chat request to check actual provider usage and model success. Run during catalogue opening hours. A closed or empty catalogue fails the optional checkout gate rather than pretending it passed. Run without `CHECK_LLM=1` when conserving quota; that does not verify real inference. The full `pnpm eval:llm-live` is a separate optional multi-turn provider benchmark and costs more tokens. `CHECK_TTS=1` additionally exercises configured cloud speech and is optional. Use MCP Inspector or another real external client for the walkthrough. The README includes the eval token contract.

**Deployable code is not the same as a verified deployment:** public HTTPS, repository creation-date/public visibility, real LLM and optional cloud providers require a target and actual credentials. Do not label them as passed without evidence. Report current local scoring honestly: an unavailable exact dish or absent cuisine stays a failed task, even if the app refuses safely.
