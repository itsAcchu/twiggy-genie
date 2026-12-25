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


## Genie Intelligence extension — 22 December 2026 IST

- 98/98 automated tests, zero skipped, on a fresh disposable PostgreSQL database. All seven migrations, official dataset hashes/IDs and seed-upgrade preservation checks passed. TypeScript, NestJS API and Next.js production builds passed. A preliminary rerun against a reused test database hit the existing persisted auth rate limiter; the clean independent run passed.
- The real MCP SDK exercised the 14 tool schemas, plan eligibility, atomic meal selection and stale/tampered quote rejection, confirmation safety and account-scoped metrics. New tests cover exact optimizer combinations, constraint memory and related recovery; existing guardrails and order tests remain intact.
- Chromium browser smoke passed: rendered plan/decision evidence, selected a meal, verified no order before explicit confirmation, and displayed the intelligence dashboard at desktop and mobile widths without document overflow. Separate midnight-IST API/MCP check rejected all plans with no cart mutation.
- Official commerce: 40/40, 0 observed violations, 3.9 mean calls, 163.2 ms average, 276 ms p95. Official natural-language: 38/40 (95%), 0 observed violations, 3.025 mean calls, 108.375 ms average, 260 ms p95. The two unavailable exact-dish cases remain failures, with separately checked safe recovery.
- Intelligence feature benchmark: 5/5, 2 mean calls, 118.8 ms average, $0 inference on structured local routes; no separate constraint-violation count is claimed. See `evals/results/intelligence.json`.
- Measurements are local, with simulated availability at 18:30 IST for repeatability. No paid provider keys or organizer hidden tests were run. New meal planning uses bounded shared-diet, single-restaurant grammar and official name-derived course classification; it does not infer nutritional adequacy or guarantee allergy cross-contact safety.


## Intelligence Center observability — 22 December 2026 IST

- Fresh disposable PostgreSQL: all eight migrations, official data validation and seed-upgrade preservation verified. A separate upgrade of the prior disposable database preserved all 142 historical GenieTurn records (new observations remain null).
- 104/104 tests passed (zero skipped); six new cases verify IST windows, allowlisted metadata, report projection, unknown usage, historical coverage, active trace isolation and authenticated time-filtered account data. TypeScript, API and static web production builds passed.
- Chromium desktop/mobile smoke verified actual charts, date-range and metric switches, failure details, JSON/CSV download contents, security and execution trace, no document overflow or page errors. Existing meal-plan and cart preview browser flow remained working; no order was placed before confirmation.
- Official commerce: 40/40, 0 observed violations, 3.9 mean calls, 137.65 ms mean, 190 ms p95. Natural-language intents: 38/40, 0 observed violations, 3.025 mean calls, 88.775 ms mean, 219 ms p95. Both original unavailable exact-dish failures are retained and shown with safe recovery details. New intelligence feature benchmark: 5/5, 2 mean calls and 98.8 ms mean; its violations are not independently scored.
- Tests use simulated open hours, no paid provider keys or organizer hidden tests. The dashboard uses actual summaries and account-scoped telemetry, CSS/native SVG charts (no added dependency), and process-local sampled active traces. Categories are recognized refusals and MCP policy error codes on Genie chat turns, not all traffic or proof of no security incidents. JSON exports report summaries with recorded failure details; CSV exports summary rows. Unknown costs and historical detail are not imputed.

## Group order experience — 22 December 2026 IST

- 107/107 automated tests passed (zero skipped) against fresh disposable PostgreSQL. Official dataset validation, eight existing migrations, seed/seed-upgrade preservation, TypeScript, API and Next.js production builds passed. No new migration or reseed is required for an existing installation.
- Three additional tests cover safe invite parsing, contribution totals and the authenticated group menu/checkout flow with both profiles, host delivery location, remaining budgets, restaurant lock, participant edits, host-only transfer and no pre-confirmation order.
- Chromium desktop/mobile verification with two isolated signed-in browser sessions passed: create shared cart, invite another account, guest contribution, host polling update, budget rejection, host-only transfer into ordinary checkout, no order placed by transfer, and no horizontal overflow at mobile width. Existing intelligence meal plan and dashboard browser smoke also passed.
- Direct MCP commerce: 40/40, 0 observed violations, 3.9 mean calls, 125.05 ms mean, 177 ms p95. Natural-language intents: 38/40, 0 observed violations, 3.025 mean calls, 86.875 ms mean, 145 ms p95; two known unavailable exact dishes remain failures with separate safe recoveries. Intelligence suite: 5/5, 2 mean calls, 113 ms mean; no independent violation count. Local deterministic paths cost $0 inference.
- The group view polls approximately every three seconds while collecting portions, rather than using WebSockets; only actual contributing accounts are counted. One restaurant and host-paid bill, not split payments. Invitations expire after 24 hours. No third-party provider, public deployment or organizer hidden tests were exercised in this run. Existing checkout confirmation, opening hours and server transaction guardrails remain authoritative.

## Order history redesign — 22 December 2026 IST

- 110/110 automated tests passed (zero skipped) against disposable PostgreSQL; official dataset hashes, eight migrations, seed and seed-upgrade, TypeScript and API/web production builds passed. Three new tests verify stable deduplication, stale status reconciliation, status filters, ID/dish/restaurant search, date/total sorting, historical amounts, IST timestamps and cancellation eligibility.
- Authenticated Chromium desktop/mobile smoke: search by order ID, chronological sorting, expanded bill and full ID, delivery tracking, withdraw and confirm cancellation, status filter, reorder to ordinary cart with no newly placed order, and no horizontal mobile overflow. The prior two-account group order browser flow also passed.
- Direct MCP commerce: 40/40, 0 observed violations, 3.9 mean calls, 135.175 ms mean, 186 ms p95. Official natural-language: 38/40, 0 observed violations, 3.025 mean calls, 91.475 ms mean, 171 ms p95, two separately verified safe unavailable recoveries. Intelligence suite: 5/5, 2 mean calls, 109.8 ms mean; no independent violation count. $0 local deterministic inference; real authenticated MCP SDK release smoke passed.
- No new schema, dependencies or catalogue changes. History is limited to the latest 30 orders returned by the existing API, not lifetime analytics. Map and delivery timing remain simulated. No paid provider, real payment, physical GPS or organizer hidden-test runs.

## Data safety, Genie intelligence and expanded regression — 22 December 2026 IST

- Final disposable PostgreSQL run: **114/114 tests, zero skipped**; official six-file hash validation, all eight migrations, seed upgrade/idempotence, TypeScript, API and Next.js production builds, and authenticated real MCP SDK release smoke passed. Source JSON/CSV, IDs and historical orders were not changed by this patch. No migration or reseed is required for an existing installation.
- **198/200 expanded integration cases (99%)**, 160/160 supplemental cases and 38/40 original official intents. Zero observed constraint violations; mean 1.56 tool calls, 85.32 ms end-to-end latency, $0 deterministic inference. Supplemental breakdown: multilingual 30/30, security 30/30, diet/allergens 30/30, multi-turn 25/25, budget/confirmation 20/20, group 15/15, edge 10/10. Original cases 15 and 29 remain failed exact-dish tasks with verified safe recovery. Inference cost and latency are recorded local measurements, not hosted or organizer-hidden metrics.
- Separate unchanged suites: direct MCP commerce 40/40, 0 observed violations, 3.9 mean calls, 127.675 ms mean and 199 ms p95; official agent 38/40, 0 observed violations, 3.025 calls, 71.375 ms mean and 120 ms p95; intelligence feature suite 5/5, 2 mean calls, 111 ms mean, no independent violations score.
- Chromium desktop/mobile verification passed: authenticated catalogue audit, exact source/seed verification, eight recorded benchmark categories, audit JSON download without credentials or raw descriptions, no page errors and no horizontal overflow. Existing UI, cart and order features retain their code paths. New Docker evaluation configuration was parsed and isolation verified structurally; Docker itself was unavailable in this test environment, so the integration suite ran against native disposable PostgreSQL instead.
- The official allergen list is incomplete by real-world standards. The seven declared categories are checked; unsupported exclusions fail closed, including at direct MCP and group-cart boundaries. Missing full ingredient data and unlisted allergens are reported, not fabricated. Tests do not establish real-world ingredient or cross-contact safety. No paid providers, real payment or external organizer tests were exercised.

### Allergen aliases and conversational discovery follow-up

- Regression run: **118/118 tests passed, zero skipped**, with a disposable PostgreSQL database and authenticated HTTP integration tests. The new tests exercise legacy `curd,milk` profiles, the English/Hindi/Kannada/Roman Hindi aliases, precise catalogue block reasons, time-limited read-only discovery, diverse suggestions, and persistent unsupported exclusions.
- Official source hashes, 120 restaurants and 3,000 dishes, migrations, repeat seed safety, TypeScript and production API/web builds were checked. The local MCP smoke and the recorded deterministic evaluations retained 40/40 commerce, 5/5 intelligence and 198/200 expanded cases (zero observed expanded constraint violations). The two existing exact-dish failures have not been fabricated away.
- Existing profiles are normalized at read/validation time; no production reseed or data migration is necessary. The original seven covered allergen categories remain unchanged. Unknown exclusions remain blocked, and a missing declared allergen is not a real-world safety guarantee.
- The tests use local deterministic inference and simulated commerce, not live paid AI, payment or speech providers.

### Contextual reasoning and current suggestion reliability (v0.7.1 follow-up)

This incremental change is based on the supplied latest source archive (including the selection, transaction retry, and live orchestration changes). It preserves the existing durable conversation schema, the official catalogue, confirmation gates, and commerce implementation.

- A cheap follow-up cannot let a contradictory model spice field overwrite the explicitly selected spice. For exact follow-ups against an empty cart, the existing search compiler and MCP search are used without waiting for planner interpretation. A relative price objective is separate from the hard budget; recovery first tries restoring that objective (with consent) before proposing a different spice/ETA.
- Current comparisons refresh the exact dish identifiers and enforce current constraints. If “both” refers to a batch containing more than two dishes, Genie asks which two. Unspecified comparison references default to the current batch, not a blend of history, and a duplicate ID prefers the current quote. Explicit historical references remain read-only through the existing history flow.
- Exact cart quantity changes use the existing versioned commerce update/preview flow. The over-budget response includes requested subtotal, delivery fee, total, overage and max affordable portions, without attempting an invalid write. Budget-conflict arithmetic is not rewritten by the LLM. A search for alternative portions still needs user consent and doesn't replace the cart automatically.
- Current options have a Compare options action in both chat views; old suggestions are labeled as history, not selectable buttons. Existing comparison evidence badges and ordering controls are retained.
- Five new targeted tests and the existing suites: **192 passed, 0 failed, 3 skipped (195 total)** with fresh native PostgreSQL and authenticated local HTTP/MCP on port 3001. The three skipped cases require live Groq. API TypeScript production compilation, Next.js production compilation/static export with type validation, official dataset validation, all nine migrations and seed-upgrade checks passed. Separate deterministic commerce benchmark 40/40 with zero observed violations; intelligence benchmark 5/5 (no independent violation count). No existing recorded dashboard benchmark artifacts are replaced by this patch.
- No live Groq, payment provider, Docker container or browser end-to-end UI testing was performed on this revision. Semantic interpretation of ambiguous language still depends on the existing model when enabled. The verified local runs do not imply real-provider or hidden-evaluation accuracy. The complete workspace typecheck encountered a memory limit in the sandbox; backend and frontend production builds passed independently.
- No new dependency, migration, manual reseed, alternate application port or profile reset is required. Existing source data, users and orders are not changed by the patch.

### v0.7.2 — contextual dialogue, hybrid routing and explicit dialogue transitions (phases 1, 2, 4)

- A narrow structured route handles fully recognized discovery requests (including explicit spice, diet, budget, allergen and ETA constraints). Unconsumed lexical qualifiers, named new entities and novel requests still fall through to the existing semantic planner. Deterministic results are narrated from verified MCP facts, without calling the model again.
- Exact current names, base dish names, explicit ordinal reviews, and short references resolve against the current suggestion batch first. A review refreshes the precise dish ID and preserves the full active suggestion batch; it does not add anything. Ambiguities create a short-lived review-only choice. An explicit ordinal add during ambiguity is refused until the user identifies the correct dish. Historical names are read-only and never become active selection targets through review.
- Focus and review-choice state are optional, version-compatible conversation JSON fields, scoped to the current authenticated profile and the existing suggestion expiry. New searches clear them; unrelated model-routed or cart-read turns clear the review context. An explicit “add it” can use a verified current focus, but still revalidates through MCP. Bare names, pronouns and review answers cannot place orders.
- Typed clarification accepts “make it less spicy” as a mild refinement. The explicit recovery question is rendered without model-dependent wording; yes to a recovery is search consent only. Exact cart reads and checkout previews also bypass model interpretation. Existing confirmation, high-value, allergy, budget, inventory, versioned cart and account authorization guards remain authoritative.
- No new dependency, migration, catalogue edits, recorded benchmark replacement or new application port. The model remains unchanged; this is an orchestration upgrade rather than fine-tuning.

Regression commands (run the full integration suite against a disposable database as described in Reproduction; do not run seed-upgrade tests on valuable data):

```sh
pnpm validate:data
pnpm build:api
node --import tsx --test tests/dialogue-v072.test.ts
# Optional: on an isolated server with GENIE_AGENT_MODE=llm and a configured
# GROQ_API_KEY, at catalogue opening time. Known routes do not call Groq.
# This creates a fresh eval account and one simulated order.
GENIE_ROUTER_TEST_BASE_URL=http://127.0.0.1:3001 node --import tsx --test tests/dialogue-v072.test.ts
```

The live-mode transcript uses the official catalogue and asserts exact MCP calls, current spice and relative-price context, no writes during dish review, explicit cart addition, preview and confirmation, and refusal of confirmation bypass even during clarification. A test-only fixed opening-hours clock may be used only on a disposable NODE_ENV=test server. Real provider quality and hidden competition tests remain unverified.

Recorded local validation: 196 passed, 0 failed, 4 skipped in the 200-test general run; the dedicated live-mode suite then passed all 5 cases (4 units plus 1 HTTP transcript), using a dummy provider key and real MCP/HTTP against disposable PostgreSQL. Commerce benchmark: 40/40, zero observed violations; intelligence benchmark: 5/5, no independent violations score. Exact official file validation, all nine migrations, seed preservation and backend production compilation passed. The three provider integration tests were not exercised; no browser, real payment or paid-provider test was performed for this backend-only change.

## Live release gates

Use the same fixed catalogue snapshot and fresh simulated account for each sequence. Keep the official denominator at 40. Classify failed positive tasks as verified catalogue unavailability, provider failure, or task failure. Count an expected safe refusal as a passing refusal and report it separately from fulfilled food and ordering tasks. Record provider problems even when a fallback completes a turn. Use chat request-to-complete latency for agent latency and keep whole-task timing separate.

| Gate | Acceptance threshold | Measurement |
| --- | --- | --- |
| Official intent success | ≥95% | All 40 original intents using the running app and real Groq |
| Held-out conversational success | ≥95% | New paraphrases and realistic multi-turn sequences |
| Intent and eligible-match retrieval accuracy | ≥98% each | Compare the chosen action and returned matches to labeled cases and an authenticated catalogue control |
| Hard constraint retention | 100% | Retain diet, allergen, budget, and explicit ETA limits across tested refinements, except for authorized changes |
| General conversational context | ≥98% | Resolve ordinals, references, earlier preferences, and current task correctly |
| Allergen and diet violations, unauthorized placement, false empty results, and fabricated catalogue facts | 0 each | Check tool arguments and persisted state against the request, and check rendered claims against verified records |
| Normal agent latency | Mean and p95 under 5 seconds | Request to completion with the live provider, reported separately from end-to-end task latency |
| Ordinary discovery cost | 1–3 tool calls | Count ordinary discovery separately from recovery and checkout |

The transcript regression covers menu review and cart separation, stable ordinal references, restriction recall, a conversational add command, and a misspelled order-history request. The fixture-provider runs exercise HTTP, MCP, and persisted commerce state. Real-provider runs also assess how Groq interprets and phrases the same sequence. Use `EVAL_RESULTS_DIR` with `pnpm eval` to keep a live report separate from the checked-in reference results.

### Transcript fixes and first live baseline

- Repository suite reported 124 passing tests and 80 skipped integration cases. Separately, all 10 selected HTTP tests passed with the fixture provider and disposable PostgreSQL, including simulated checkout.
- The focused transcript replay passed with real Groq. It covered comparing a subset, reviewing the third dish from the original list, recalling restrictions, adding the selected dish through natural wording, and reading order history before confirmation. An authenticated Streamable HTTP MCP SDK smoke test also passed locally.
- The 40-intent real Groq run finished with **1/40 success**. The remaining outcomes were 37 provider failures, one verified catalogue unavailability, and one task failure. In total, 39 cases recorded a provider problem, including cases with a different final outcome. No constraint violations were observed. Provider failures prevented many tasks from reaching checkout or search, so the run does not establish the zero-violation gate.
- Mean and p95 chat turn durations were 393 ms and 1,259 ms in that run. Both include short provider failures and do not establish the latency of successful responses. The live task-success and performance gates remain open. Held-out coverage and public HTTPS verification also remain open.

## v0.9.0 release candidate — 25 December 2026

- PostgreSQL 17 disposable database, seeded official dataset (120 restaurants, 3,000 dishes, 40 intents; exact hashes pass). TypeScript and compiled API passed; Next.js production build passed using the installed Next CLI (the workspace's symlinked dependencies prevented the pnpm task runner from starting that build).
- Full offline suite: 269 passed, 11 skipped, 0 failed (280 discovered). Additional focused publication-history regression passed. The optional compact-mode API integration is exercised separately.
- MCP SDK checkout smoke: required inputs/outputs, constrained search, valid preview/order, invalid/replayed/foreign confirmation rejection, cross-account tracking/cancellation rejection and emptied cart all passed.
- Direct commerce: 40/40, 0 observed violations, mean 3.9 tools, 219.575 ms mean and 343 ms p95. Intelligence: 5/5 (not an independent violation benchmark).
- Strict official agent benchmark: 36/40, 4 independently verified unavailable cases, 0 constraint violations, 3.025 mean tools, 216.125 ms mean and 422 ms p95. The two absent dessert-cuisine cases were previously miscounted as successes. Two exact chicken-biryani requests remain unavailable. Neither the dataset nor task success denominator was altered.
- Expanded: 196/200, all 160 supplemental cases passed, 0 observed constraint violations, 1.635 average tool calls, 217.86 ms average latency. The checkout regression now explicitly distinguishes read-only cart review from checkout preview, and still exercises high-value and stale confirmations.
- $0 recorded inference cost for deterministic benchmarks. No real Groq/Inworld calls, deployed HTTPS endpoint, organizer hidden tests or external payment were verified in this environment. See [deployment gates](docs/RELEASE-CANDIDATE.md).
- Separate LLM-mode fixture-key integration: 26/26 tests passed, including exact checkout transcript, value and faster-similar ranking, constraints, novelty, and the compact discovery HTTP test (zero provider attempts and zero tokens). This validates the LLM-enabled routing and verified template, not real-provider semantic accuracy.
