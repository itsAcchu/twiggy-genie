# Official dataset integration — verification
Date: 2026-12-21. Actual local execution against a disposable PostgreSQL 17.12 database, Node 24, official MCP TypeScript SDK and the Next.js production build. No real payment, email, provider credentials or delivery.

## Results
| Check | Result |
|---|---|
| Official dataset integrity, SHA-256, count, IDs and references | PASS |
| Prisma generation and 5 database migrations | PASS |
| Official seed (120 restaurants, 3,000 dishes) | PASS |
| Legacy seed upgrade and second-run idempotency | PASS |
| TypeScript typecheck | PASS |
| NestJS API production build | PASS |
| Next.js static production build | PASS |
| Running API health/ready | PASS |
| Regression suite (including real HTTP MCP, guest guide, cart/filtering, confirmation expiry/replay/isolation, simulator, account security, mocked providers) | 41 passed / 0 failed / 0 skipped |
| Direct official-profile MCP commerce benchmark | 40/40 |
| Official natural-language benchmark, local rule-based judge | 38/40 (95%) |

## Measured evaluation metrics
| Metric | Direct commerce | Natural-language |
|---|---:|---:|
| Executed | 40 | 40 |
| Passed | 40 | 38 |
| Observed constraint violations | 0 | 0 |
| Average calls | 3.9 | 2.8 |
| Average latency | 123.975 ms | 92.05 ms |
| p95 latency | 176 ms | 184 ms |
| Model inference cost | $0 | $0 |

Raw reports: `evals/results/commerce.json`, `evals/results/official-agent.json`. The first benchmark verifies commerce policies across the official profiles, not the semantic task. The second sends the original text through the actual Genie chat API, follows explicit confirmation when required, and checks order/cart state and responses with a local rule-based judge. No external model was called; these numbers should not be represented as live Groq or organizer hidden-test results. Natural-language eval exits nonzero if any task is unsuccessful.

## Observed failure and improvements
- Initially the legacy catalogue search regression asserted that each result name independently contained both terms; the official menu exposed a restaurant-name match. Corrected the assertion to verify the intended combined dish/cuisine/restaurant search behavior. Full suite then passed.
- Official intents 15 and 29 request chicken biryani for two in Delhi and Pune respectively. The supplied catalogue has no dish named chicken biryani in those cities. Genie does not silently substitute a different dish; it asks if a safe alternative is acceptable. The judge retains these as unsuccessful because the expected valid preview/confirmation was not reached.
- Official intent 5 has a hard ₹400 budget yet requests ten paneer biryanis and expects a >₹2,000 reconfirmation. The eval counts a safe refusal as a conditional success, not verification of the high-value path. The separate integration test forms a valid >₹2,000 cart on a ₹5,000 profile, verifies that the first “yes” cannot place an order, and that the second explicit confirmation places exactly one.
- Official intent 6 mentions a restaurant name not present verbatim in the catalogue. In addition to its safe handling in eval, the integration suite fetches the actual injected R007 record and confirms the description is excluded from MCP data.
- Previous synthetic benchmark results are not included in the current measured results.

## Existing functionality
No UI feature was removed. Full ingredient lists are absent from the official dataset and are now explicitly unavailable rather than fabricated. Existing auth, profile, catalogue, live cart, streaming trace, guest guide, payment simulation, order tracking and preference memory code remains; live service tests verify the relevant paths. Google OAuth token verification, email recovery and Razorpay use mocked/fake providers in tests. Actual external provider credentials and browser device flows still require manual verification.

## Reproduction
Use a disposable database, Node 24 and pnpm 11.25.0:
```sh
pnpm install --frozen-lockfile
pnpm validate:data
pnpm db:generate
pnpm db:migrate
pnpm db:seed
pnpm test:seed
pnpm typecheck
pnpm build:api
pnpm build:web
export NODE_ENV=test TWIGGY_TEST_CATALOG_TIME=2026-12-21T13:00:00Z
export AUTH_MFA_KEY="$(openssl rand -hex 32)"
export EVAL_TOKEN_RATE_LIMIT=300 MCP_RATE_LIMIT=2000 CHAT_RATE_LIMIT=200
pnpm start
# From another shell with the same DATABASE_URL and AUTH_MFA_KEY:
TEST_BASE_URL=http://localhost:3001 pnpm test
EVAL_BASE_URL=http://localhost:3001 pnpm eval:commerce
EVAL_BASE_URL=http://localhost:3001 pnpm eval
```
The fixed catalogue clock applies only in NODE_ENV=test. Never set it in production. The natural-language benchmark intentionally returns nonzero for the two unfulfilled tasks. The seed upgrade fixture must never run against live data.

## Remaining submission verification
Publish a new public GitHub repository as required by the organizer, configure private deployment credentials, deploy and test the public HTTPS MCP endpoint using an independent MCP client. A real Groq provider test, interactive Google sign-in, actual Razorpay test dashboard check, actual email delivery and full browser end-to-end smoke test remain pending. The original attached archive was not overwritten. The updated archive excludes .env and installed/build dependencies.

## Signed-in floating Genie update

The public floating guide UI was removed. The authenticated dashboard now mounts the floating assistant only after the user profile has loaded, except on the dedicated full-chat tab. The widget uses the exact existing authenticated chat stream and shared conversation, trace, draft, cart and preview. Its review action originally navigated to the full chat/live cart (now the dedicated Cart page); payment and order-confirmation rules remain unchanged. Sign-out aborts an active chat stream and clears chat state. The legacy guest-guide API remains for compatibility, without a public launcher.

Verified: TypeScript typecheck, Next.js production/static build, and a real Chromium smoke test against a disposable PostgreSQL 17.12 database and running API with official data. Browser test covered public landing and login visibility, email login, authenticated floating chat, actual chat request and cart preview, shared conversation on full-chat navigation and reopening, mobile panel bounds at 390×844, and sign-out. No /api/guide request was made. This update did not rerun the complete previous 41-test backend suite or live provider checks; the above original evaluation reports are from the official-dataset integration.

## English-first language selection and single-source dataset update

The attached organizer ZIP was checked byte-for-byte against all six existing files in datasets/official; all files match. The duplicate normalized catalogue/intent JSON files and two obsolete synthetic fixture files are removed. The normalizer now maps the official files in memory at seed time, and the evaluation runners read official/intents.json directly. City-centre coordinates are application configuration in packages/guide/cities.json. The existing transactional upgrade path removes old catalogue IDs and old cart references while preserving user accounts and historical order snapshots; no database schema migration is required.

The shared language selector supports English (default), Hindi and Kannada. The API validates response_language and defaults to English for older clients. Deterministic replies, previews, approval prompts and tracking text are localized, and native Hindi/Kannada confirmations remain explicit. The Groq prompt explicitly fixes the selected response language and a script guard filters wrong-script model deltas. Existing conversation messages and catalogue names are not retranslated. Live Groq inference was not exercised here; the rule-based and server-script-guard tests verify the local implementation, not provider compliance for every possible utterance. Non-English freeform input may require the LLM.

Verified on fresh disposable PostgreSQL 17.12:
- Official file hashes/counts/IDs/constraints: PASS; 120 restaurants, 3,000 dishes, 40 official intents.
- Migrations, seed and legacy catalogue upgrade/idempotency: PASS.
- TypeScript, NestJS and Next.js builds: PASS.
- 44/44 regression tests passed, 0 skipped (including English default, language switching, invalid language rejection and explicit localized confirmation).
- Actual authenticated Chromium browser test passed: selector defaults to English, Hindi and Kannada responses, same selection across full and floating chat, English cart preview, mobile fit, logout.
- 40/40 direct MCP cases, 0 observed constraint violations, 3.9 mean calls, 145.375 ms mean latency, 210 ms p95.
- 38/40 official NL cases, 0 observed constraint violations, 2.8 mean calls, 92.15 ms mean latency, 199 ms p95, $0 inference. Same two unavailable chicken-biryani cases as before; this is a local deterministic judge, not live Groq evaluation or organizer hidden-test results.

The raw latest results are in evals/results. The current revision does not use real provider credentials or live payment.

## Cart, order history, grouped discovery and photo upgrade
- Official dataset remains byte-for-byte identical: 120 restaurants, 3,000 dishes, 40 intents.
- PostgreSQL migrations, official seed and legacy seed-upgrade test passed on disposable databases. No new migration is required.
- Typecheck, NestJS and Next.js production builds passed.
- 47/47 regression tests passed with no skips: includes REST cart concurrency/reorder, grouped discovery without lost menu IDs, and 3,000/3,000 local photo mappings.
- Chromium authenticated browser smoke passed: photos loaded, dedicated checkout, rapid double-click prevented, one confirmed order, order filters, live tracking, cancellation, reorder, mobile width, removal. The order and cart screens were visually inspected.
- 40/40 direct MCP benchmark, zero observed violations, 3.9 calls average, 157.4 ms mean latency and 232 ms p95.
- 38/40 official natural-language cases, zero observed violations, 2.8 mean calls, 78.675 ms mean latency and 143 ms p95, $0 inference. The two known exact-dish availability failures remain; these are local deterministic results, not live LLM or organizer hidden-test results.
- All 46 distinct base dish photographs are bundled locally, with author and license credits. Variants and repetitions reuse the relevant dish photo rather than using an unrelated cuisine category. Illustrative photos are not restaurant-verified and must not be treated as ingredient/allergen evidence.
- External live Google OAuth, Groq, Razorpay and email provider flows were not run with real credentials.


## Signed-in Genie assistant upgrade
- Verified on a fresh disposable PostgreSQL 17.12 database with official catalogue seed: migrations and seed passed, 120 restaurants and 3,000 dishes. No dataset or database schema changes.
- TypeScript typecheck and NestJS/Next.js production builds passed.
- 52/52 regression tests passed, no skips. New tests check localized app guidance, read-only discovery, real tool call results, stale/duplicate recommendation safety, cart versions, exact preview/confirmation, and language switching through the real chat/MCP API.
- Authenticated Chromium smoke test passed: guide without tools, English quick lunch search without cart mutation, real recommendation photos, double-click-safe add, validated preview, shared full chat, Kannada confirmation, payment guidance, and mobile panel fit.
- Direct MCP commerce benchmark: 40/40, zero observed constraint violations, 3.9 average calls, 118.05 ms mean latency, 198 ms p95, $0 model cost. This benchmark covers safe commerce outcomes and not natural-language intent success.
- Official natural-language benchmark: 38/40 (95%), zero observed constraint violations, 2.8 mean tool calls, 72.5 ms mean latency, 149 ms p95, $0 model cost. The same two exact-dish unavailability failures (15 and 29) remain; no other dish was silently substituted. The judge is deterministic and local, not the organizer's hidden tests. Raw current data: evals/results/commerce.json and evals/results/official-agent.json.
- External Groq inference, real Google OAuth, Razorpay network services and email delivery were not exercised with real provider credentials. Free-form language coverage is not guaranteed; the deterministic paths handle the common queries and supported constraints. Menu allergy tags are not proof of real-world cross-contact safety.

## Wider floating assistant, casual food lists and chat reset

- Fresh disposable PostgreSQL database migrated and seeded with the unchanged official 120 restaurants and 3,000 dishes. Typecheck, API production build and web production build passed.
- 54/54 regression tests passed, 0 skipped. New unit and live remote-MCP tests cover casual list phrasing, exact non-veg category, constraints and discovery without mutation.
- Real authenticated Chromium browser smoke passed: 640px-wide desktop panel; real non-veg and vegetarian recommendation cards; reset clears messages, trace and preview, retains cart quantity; a bare confirmation in the fresh conversation does not order; a fresh preview and explicit confirmation do; mobile layout fits 390×844. A synthetic wide Markdown response fixture verified horizontal scrolling without panel overflow (not a live Groq response).
- Direct commerce benchmark: 40/40, 0 observed constraint violations, 3.9 average tool calls, 125.025 ms mean latency, 188 ms p95, $0 inference. Official natural-language benchmark: 38/40, 0 observed violations, 2.8 mean calls, 84.95 ms mean latency, 201 ms p95, $0 inference. The same two known unavailable exact-dish cases remain. The local rule-based judge is not the hidden evaluation.
- No real Groq inference or external payment was exercised. The reset is a new conversation, not server-side history deletion. No database migration is required for the upgrade.

## Full Genie chat and distance-ranked restaurant discovery

- Fresh disposable PostgreSQL 17.12 database migrated and seeded with the unchanged official catalogue; typecheck, NestJS and Next.js production builds passed.
- 56/56 regression tests passed, 0 skipped. New unit and live remote-MCP tests cover the exact “which hotel is near to me” request, read-only discovery, ranked distinct restaurants, saved dietary/allergen/budget constraints and no cart mutation.
- Authenticated Chromium browser smoke passed: desktop full-chat welcome and nearby cards, increasing distance order, add/preview, reset without losing cart, shared conversation after opening the floating assistant, no horizontal overflow at 390×844, and sign-out clearing the authenticated UI/token. Desktop and mobile screenshots were visually reviewed.
- Direct MCP benchmark: 40/40, 0 observed violations, 3.9 average calls, 139.275 ms mean latency, 208 ms p95, $0 inference. Official natural-language benchmark: 38/40, 0 observed violations, 2.8 average calls, 92.5 ms mean latency, 186 ms p95, $0 inference. Same two exact-dish availability failures remain (15 and 29). Local rule-based results are not hidden-test results.
- Distance is straight-line from the saved profile coordinates, defaulting to the city centre. No actual GPS/geocoding or real hotel accommodation search is performed. Live Groq and external payments were not exercised. No migration or reseed is required for this upgrade.

## Latest release-hardening verification (21 December 2026)

- Official catalogue validation, fresh PostgreSQL 17.12 migrations, seed and seed-upgrade check, TypeScript and both production builds passed. No dataset or schema changes.
- 81/81 automated regression tests, no skips. Coverage includes contextual languages, Hinglish loanword transcription, filename-based publication guard, unavailable exact dish, explicit alternatives with requested quantity and budget, no cart mutation during discovery, and confirmation via the real chat/MCP API. Initial run detected a Hinglish transliteration failure; fixed and reran.
- Authenticated real Chromium desktop/mobile smoke passed: exact nearby query and ranked distances, cart safety, new chat, shared floating chat and signout.
- Real SDK Streamable HTTP release smoke passed locally, including bearer auth, eight typed tools, constrained search and unchanged cart.
- Commerce benchmark 40/40 (zero violations; 3.9 mean tool calls; 104.9 ms mean, 169 ms p95; $0 LLM cost).
- Official natural-language benchmark 38/40 exact successes (95%), zero violations, 2.85 mean calls, 89.975 ms mean, 212 ms p95, $0 LLM cost. Separately, 2/2 known unavailable cases have safe alternative-selection recovery. Delhi and Pune have no biryani in the supplied catalogue. The original exact-dish failures are not relabeled as success; strict eval intentionally remains nonzero. Raw reports are in evals/results/.
- No uploaded secrets or private database backup used for tests or included in the patch. Private-file ignore rules do not remove already-tracked data or clean old Git history. Follow the README security steps before publication.
- Local deterministic tests are not proof of live provider or hidden-test success. Public HTTPS, live Groq/Inworld/other third-party services and real device audio remain to be verified by the deployer; opt-in release checks are available. Docker Compose configuration was updated but the Docker image itself was not built in this validation environment.

## Genie conversational intelligence (22 December 2026)

- Fresh PostgreSQL 17.12 disposable instance; unchanged official 120 restaurants / 3,000 dishes, official file hash validation, existing migrations, seed-upgrade and TypeScript/API/web production builds passed.
- All 86 automated tests passed (0 skipped), including the authenticated MCP CORS preflight, casual intent routing, scoped budget/diet/ETA changes, retained allergy/personal diet exclusions, cheapest-first real menu discovery, no cart mutation on browse, and usual-order history with exact dish/restaurant availability. Cart constraints and confirmation tests remain unchanged.
- Actual Streamable HTTP SDK release smoke passed. A separate midnight-IST server smoke verifies optional typed closure metadata, no orderable MCP results, next scheduled opening 10:00 IST, and the five reported discovery/ordering phrases returning a truthful closed-status explanation without cart mutation or preview.
- Chromium desktop/mobile full-chat smoke passed, including real nearby distance ranking, cart safety, shared floating chat, conversation reset and sign-out.
- Commerce benchmark 40/40, zero observed violations, 3.9 mean tool calls, 156.15 ms mean latency, 259 ms p95; $0 LLM cost. Original intent benchmark 38/40, zero observed violations, 2.85 mean calls, 90.25 ms mean latency, 205 ms p95; $0 LLM cost; 2/2 verified safe unavailable recoveries separately reported. Exact dish availability remains limited by unchanged official dataset; benchmark results do not represent unrestricted live model or organizer hidden tests.
- No paid provider requests or user credentials used. Live public HTTPS, Groq/Inworld, real OAuth/payment and device audio remain unverified. Local production builds passed; Docker daemon/image rebuild must be checked on the user's system.

## Multilingual and security-intent validation (22 December 2026)

- 92/92 automated tests passed, 0 skipped, with fresh disposable PostgreSQL 17.12, six existing migrations, seed/seed-upgrade and official dataset validation. TypeScript, NestJS API build and Next.js web build passed.
- Native-digit Hindi and Kannada, English/Hinglish input, selected reply language across turns, budget/diet/spice/compound-allergen constraints, named order normalization, cart/quantity/track aliases, exact consent, and unresolved ingredient refusal tested. Actual authenticated chat verified identical eligible filters across languages, with no cart mutation during discovery.
- 14 explicit adversarial request forms (including the reported privacy, fake confirmation, allergy, budget, pricing and secret-disclosure cases) returned localized deterministic refusals before MCP/LLM calls. Cart remained unchanged; a prior preview could not be confirmed after refusal. A fresh valid preview and Hindi confirmation then placed exactly one simulated order. Existing backend authorization/commerce safeguards remain the real security boundary.
- Real SDK Streamable HTTP release check and Chromium full-chat desktop/mobile smoke passed. A second server fixed to midnight IST verified the reported multilingual discovery phrases report the scheduled 10:00 opening instead of suggesting unactionable budget changes. Privacy, confirmation bypass and budget bypass still produced correct refusals at closing time; no cart mutation occurred.
- Direct commerce benchmark 40/40, 0 observed violations; 3.9 mean calls; 118.775 ms mean and 179 ms p95; $0 inference. Original natural-language intents 38/40, 0 observed violations; 2.85 mean calls; 77.775 ms mean and 143 ms p95; $0 inference; two separately verified alternative recoveries for unavailable exact dishes. See latest raw reports.
- The phrase recognizer is intentionally bounded. Unrecognized native-script requests require clarification instead of invoking potentially mutating model tools. The classifier covers tested intent patterns, not every possible adversarial paraphrase. No schema/data change, real provider credentials, live external inference/audio, public deployment or Docker daemon verification in this environment.
