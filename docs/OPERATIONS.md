# Detailed operations and release history

Companion to the [project overview](../README.md). This preserves original operational details and chronological release notes; the top-level README and latest section of VALIDATION.md contain the current authoritative benchmark. Older numerical results below are historical snapshots, not current results.

## Status (2026-12-21)

Working locally: seeded official organizer catalogue, REST commerce, authenticated stateless Streamable HTTP MCP, PostgreSQL transaction-backed confirmations, order simulator, static Next.js web build, AI agent integration code and evaluation runners.

**No real food is delivered and no money is charged.** This is a simulated application seeded from the organizer-provided Twiggy Genie v1 dataset. Official sample intents are included unchanged and the eval reports distinguish local rule-based agent evaluation from LLM-provider validation. Hidden-test outcomes, live Groq, public GitHub repository and cloud deployment are not verified here.

## Quick start (Docker)

Requirements: Docker Engine + Compose, Node 24/pnpm for development.

```sh
test -f .env || cp .env.example .env
# add GROQ_API_KEY to .env, never commit it
docker compose up --build
```

Visit http://localhost:3001. Create an account or sign in. The public landing page intentionally has no demo-account button; evaluator access remains available through the documented test-token endpoint. All commerce tools and the manual cart preview are available without Groq; common natural-language orders run without Groq; complex requests require a configured Groq key. Evaluation accounts use isolated, fixed profiles.

```sh
docker compose ps
docker compose logs -f app
docker compose down
```

Do not use `down -v` unless you intend to delete local database data.

## Native development

```sh
pnpm install --frozen-lockfile
docker compose up -d postgres
test -f .env || cp .env.example .env
set -a; . ./.env; set +a
pnpm db:generate
pnpm db:migrate
pnpm db:seed
pnpm build:api
pnpm build:web
pnpm start
```

For frontend hot reload set NEXT_PUBLIC_API_URL=http://localhost:3001 and run `pnpm --filter @twiggy/web dev`; use WEB_ORIGIN=http://localhost:3000 in the backend. API hot reload: `pnpm dev:api`.

## Evaluation contract and MCP Inspector

```sh
curl -s http://localhost:3001/api/eval/token \
  -H 'Content-Type: application/json' \
  -d '{"diet":"veg","allergens":["peanuts"],"city":"Bengaluru","budget":500}'
```

Copy the returned `token` into your MCP client as an Authorization: Bearer header. Every request creates a new isolated evaluation user with a synthetic city-centre address.

MCP URL: `http://localhost:3001/mcp` (replace with deployed HTTPS origin).
Transport: Streamable HTTP; no session identifier required. Start MCP Inspector with `npx @modelcontextprotocol/inspector` and configure the endpoint and bearer token.

In the signed-in web app, open **MCP integration → Test MCP connection**. It performs the actual JSON-RPC initialization, tool discovery (including required input/output schemas) and authenticated `view_cart` call; it never adds food or places an order. Copy the endpoint and Authorization header into Inspector, or use the Cursor configuration template with a privately supplied raw token. The local endpoint is only reachable from the local machine; hosted clients need your deployed HTTPS URL. The web diagnostic reports failures rather than assuming connectivity. The deployed app must set `PUBLIC_ORIGIN` to its exact HTTPS origin; for a separate development frontend set `WEB_ORIGIN` to its exact origin.

Required tools: search_restaurants, get_menu, add_to_cart, view_cart, preview_order, place_order, track_order, cancel_order. Extended tools: get_user_profile, update_cart, remove_from_cart, replace_cart_item. Tool discovery returns input/output JSON schemas. All monetary tool values are INR; stored prices are integer paise.

Typical flow: search → add → preview → human approval → place(confirmation_id) → track. Never call place_order without prior human approval. Confirmation IDs expire after five minutes, are tied to the cart version and cannot be reused. Above ₹2,000 an extra approval must be recorded through the web approval route before the MCP place tool succeeds. For normal external MCP orders the confirmation ID proves a valid preview, not actual human consent; the external client must obtain consent. Genie gates place_order in application code and never exposes it to the LLM.

For external high-value orders open the approval_url returned from preview_order, log in as the same user, review and confirm twice, then return to the external client to place_order. With eval tokens, the equivalent programmatic approval uses POST /api/orders/approve-high-value with {confirmation_id, acknowledge:true}; it is deliberately not an MCP tool.

## Dataset

```sh
pnpm generate:data
pnpm validate:data
pnpm db:seed
```

The unmodified organizer files live in `datasets/official/`: 120 restaurants, 3,000 dishes across six cities, 40 official intents, 9 closed restaurant flags and 8 injected descriptions. The adapter retains original IDs (R001–R120 and D0001–D3000), converts INR to paise and egg to eggetarian, and maps spice levels 0–1 to mild, 2–3 to medium, 4 to hot and 5 to extra_hot. Exact numeric spice values remain in the official dataset; the existing MCP/client schema uses the categories. Raw source hashes and in-memory normalized hashes are recorded in the manifest. The six official files are the only catalogue/intent dataset; old synthetic fixtures and duplicate normalized JSON files are removed. Restaurant cuisine supplies dish cuisine because the source does not provide it separately. Full ingredient lists and rating counts are not supplied; the UI explicitly says so. Existing demo defaults of ₹20 delivery fee and 10 km delivery radius remain in effect. Opening-hour and is_open rules both apply. Allergen labels are normalized for policy comparison; the official labels are preserved in catalogue responses. This metadata cannot guarantee ingredient safety or cross-contact in real restaurants.

**Upgrading an existing database:** back up first, then run migrations and `pnpm db:seed` with the application stopped, or rebuild Compose with seeding enabled. The seed transaction removes obsolete synthetic catalogue rows and associated active cart entries, increments affected cart versions, and clears their pending conversation confirmation. Users, password/MFA sessions, completed/historical order snapshots and payment audit records are retained. Obsolete cart items cannot be preserved because official dish IDs represent different dishes. Seed is idempotent; use `FORCE_SEED=1` only if intentionally replacing already-existing official catalogue values. Do not drop a production database or volume.

`pnpm test:seed` is a destructive-fixture upgrade regression for a disposable migrated database only; never run it on live data.

## Food discovery

The signed-in Home page browses the complete organizer menu for the user's current city (500 dishes across 20 restaurants per city). Search dish, cuisine or restaurant names; filter by dietary category, cuisine, price including delivery, ETA, spice and rating; sort and paginate server-side. The authenticated `GET /api/catalog` endpoint returns display metadata and an eligibility warning for unavailable or profile-incompatible dishes, without injecting restaurant descriptions into the UI. The optional “Matches my profile” filter hides ineligible results. All adds go through the existing transactional commerce API, and checkout still requires a validated preview and explicit confirmation. Food photography is locally bundled and illustrative, not supplier-provided or an allergen claim.

## Tests and evaluation

```sh
pnpm typecheck
pnpm test
# against the running local stack; CI runs integration automatically
TEST_BASE_URL=http://localhost:3001 pnpm test
EVAL_BASE_URL=http://localhost:3001 pnpm eval:commerce
# runs official intents; complex/unrecognized requests use GROQ_API_KEY when configured
EVAL_BASE_URL=http://localhost:3001 EVAL_LIMIT=40 pnpm eval
```

Run the natural-language suite in batches using EVAL_OFFSET/EVAL_LIMIT or use a disposable test server with raised EVAL_TOKEN_RATE_LIMIT, MCP_RATE_LIMIT and CHAT_RATE_LIMIT. Provider quotas may require additional delays. The deterministic structured path handles confidently recognized requests using the same MCP tools and always previews before ordering; complex wording still falls back to Groq. The eval runner is a rule-based judge of observed cart/order state, explicit confirmations, constraints, named-dish quantities, refusal and clarification. It is not an official grader or a substitute for evaluating unrestricted LLM requests. The optional GENIE_GROQ_*_USD_PER_MILLION and GENIE_SECONDARY_*_USD_PER_MILLION environment settings supply provider-level estimated rates; unknown usage or pricing is not reported as zero. Legacy EVAL_INPUT_USD_PER_M and EVAL_OUTPUT_USD_PER_M remain a fallback for known single-primary-provider usage. See docs/phase2/ORCHESTRATION.md. Free actual spend and estimated equivalent paid cost are distinct.

### Measured local benchmark

On a disposable PostgreSQL 17.12 instance (catalogue clock fixed at 18:30 IST), **52/52 regression tests passed, 0 skipped**, and the legacy seed-upgrade test passed. **40/40 direct MCP commerce cases** passed (0 constraint violations, mean 3.9 tool calls, 118.05 ms mean latency, ₹0/$0 LLM cost). The **40 official natural-language intents** yielded **38/40 (95%)** local rule-based judge success, 0 observed constraint violations, 2.8 mean tool calls, 72.5 ms mean latency, 149 ms p95, $0 model cost, with the deterministic agent path and no Groq calls. Two requests (15 and 29) ask for chicken biryani in Delhi and Pune, where the catalogue has no exact matching dish; Genie safely refused rather than substitute unrelated food. Case 5 has a ₹400 fixed profile budget, so the judge checks safe refusal; the separate high-value integration test verifies the full two-approval flow. See [VALIDATION.md](../VALIDATION.md) and `evals/results/` for details. The direct MCP suite exercises official profiles without interpreting their natural-language requests. The separate natural-language suite sends all 40 original requests to the live Genie API, including follow-up confirmation when appropriate.

Test reproducibility: use a disposable PostgreSQL 17 database. The CI server fixes only the catalogue availability clock at 18:30 IST via NODE_ENV=test and TWIGGY_TEST_CATALOG_TIME; order lifecycle and confirmation expiry remain real-time. Set a disposable AUTH_MFA_KEY for the MFA integration test. The test clock is ignored unless NODE_ENV=test. Real provider integrations (Groq, Google OAuth, Razorpay, Resend) require your private credentials and separate live validation; Never include provider keys in the public repository.

## Free cloud deployment

1. Create a new public GitHub repository after challenge unlock.
2. Create a free Neon PostgreSQL database; enable pg_trgm through migrations.
3. Create a Render web service from this repository using Docker and the included render.yaml.
4. Set DATABASE_URL, GROQ_API_KEY, GROQ_MODEL, PUBLIC_ORIGIN (the exact public HTTPS base URL), and SEED_ON_START=1. Use the database's direct connection string initially for migrations.
5. Deploy, inspect logs and verify /health/ready, /api/eval/token, /mcp, and the browser UI. No secrets belong in Git.

Render free infrastructure may sleep; this is not an always-on production service. No deployment was performed here. Docker image build and production PostgreSQL 17 are covered by the provided CI configuration but need verification on the target infrastructure.

## Security and design

See [ARCHITECTURE.md](../ARCHITECTURE.md), [docs/SECURITY.md](SECURITY.md), and [docs/DECISIONS.md](DECISIONS.md). Reported safety guarantees are limited to the tested organizer metadata and implemented policies.

## Optional Razorpay test checkout

The normal simulated checkout (including MCP and evals) works without any payment credentials. For the web checkout only, set the optional `RAZORPAY_KEY_ID` (must start with `rzp_test_`) and `RAZORPAY_KEY_SECRET` in your local `.env` or your hosting provider's private environment. Never commit or share the secret. Configure automatic capture in the Razorpay test dashboard. Rebuild the Compose application; the additive payment migration runs on startup.

Review the cart, explicitly choose **Pay with Razorpay (test)** and use a Razorpay-provided test payment method. The server creates an INR order using the validated preview total in paise, checks the callback HMAC against its stored order ID, fetches the payment from Razorpay and verifies capture, currency, amount and ownership before creating the food order. Duplicate successful callbacks return the same food order. The high-value approval rule still applies. No live keys are accepted. The simulator and paid test orders do not deliver real food; payment refunds, webhook reconciliation and production settlement are out of scope. If a test payment was captured but checkout had expired or changed, no food order is placed and the captured payment remains recorded for inspection in the Razorpay test dashboard. Do not pay again for that checkout.

The catalogue card detail dialog fetches declared allergen metadata (full ingredients are not available in the organizer source), restaurant locality, preparation time and availability from the authenticated city-scoped API. Photos remain illustrative, not actual ingredient evidence.

### Animated delivery tracking (demo)

The web tracker includes an original offline schematic map with restaurant and delivery markers, a moving courier during `OUT_FOR_DELIVERY`, zoom controls, route progress and a simulator countdown. `GET /api/orders/:id` and the SSE feed include a `tracking_simulation` snapshot derived from the existing 100-second lifecycle. Animation is bounded between snapshots and stops on terminal or disconnected states. This is not Google Maps, GPS, actual navigation or a real courier feed; no third-party map API/key is needed. The existing MCP response schemas remain unchanged.

### Optional Google sign-in and authentication limits

Create a Google OAuth **Web application** client in Google Cloud, configure its consent screen (add your account as a test user if the app is in testing), and register the exact authorized redirect URI `http://localhost:3001/api/auth/google/callback`. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` privately in `.env`, then rebuild/restart the app. For a hosted deployment, set `PUBLIC_ORIGIN` to the public HTTPS origin and add `https://YOUR_HOST/api/auth/google/callback` in Google Cloud. OAuth uses the same-origin frontend served by NestJS; client secrets never enter the browser or Git.

New Google users complete the ordinary diet/allergen/address/budget profile before account creation. Existing password users must first authenticate with their password and explicitly link the matching Google account from Preferences; email equality never automatically links accounts. OAuth uses authorization code + PKCE, single-use state and nonce, HttpOnly SameSite=Lax short-lived browser binding, and signature/issuer/audience/expiry/verified-email validation via JOSE and Google public keys. The normal bearer-token MCP authorization still works unchanged.

Authentication rate limits (single-instance in-memory counters, no Redis):
- Register: 5 requests per IP per hour.
- Password login: 10 failed requests per IP per 15 minutes; 5 failed requests per IP + normalized email per 15 minutes. Successful requests are not counted.
- Google auth endpoints: 25 requests per IP per 10 minutes.
- Rate-limited responses use HTTP 429 with Retry-After; the browser shows a countdown.
- Restart clears limiter counters. Use a shared persistent rate-limit store if deploying multiple instances. The regression test deliberately exhausts signup/login limits, so run it against a fresh test instance, not a visitor-facing service. The required eval-token endpoint retains its own limits and does not use Google OAuth.

The Google integration is tested with locally signed tokens and simulated verified OAuth attempts. Real Google console credentials and interactive OAuth verification are required on your deployment.

### Account security (v0.1.7)

- Sign-up validates a 15–128 character password, rejects a small common-password/sequence list, checks character diversity and email username, and requires matching confirmation. The browser can generate a password locally. Existing passwords remain valid; scrypt is asynchronous and old hashes remain compatible.
- Optional authenticator MFA uses local QR code generation, RFC 6238 six-digit TOTP, encrypted seeds (AES-256-GCM), single-use recovery codes, and a five-minute login challenge. Both email/password and Google sign-in require the second factor when enabled. MFA setup/disable and password changes rotate the current bearer and revoke other sessions, including copied MCP tokens. Setup requires current password or a recent Google session. Recovery codes are shown once; keep them offline.
- For Google Authenticator, add a stable key to the **existing** .env (`openssl rand -hex 32`), as `AUTH_MFA_KEY`. Rebuild the app, sign in, open Preferences → Account security → Set up authenticator app. Scan the QR, enter its code, and download recovery codes. Wait for the next 30-second code before using TOTP again (replay protection). No Google Authenticator API or account credentials are required. Do not replace the key after enrollment.
- Optional password recovery uses Resend's transactional email API. Set `RESEND_API_KEY`, `AUTH_EMAIL_FROM` (verified sender), and exact `PUBLIC_ORIGIN` in the server environment. Resend's test sender can only deliver to permitted addresses; arbitrary user delivery requires a verified sending domain. The reset link expires in 15 minutes, has a hashed single-use token and is carried in the URL fragment. Resetting revokes all sessions; MFA remains enabled. Recovery isn't silently simulated if email is unavailable. Google-only users recover through Google.
- Signup, sign-in total attempt caps, MFA, password recovery and OAuth rate limits share durable PostgreSQL buckets. In addition, the original stricter five failed logins per IP/email and ten failed per IP remain in-process. MFA challenges have database-backed attempt limits (five per challenge and ten across active challenges per account).
- Tests: run `pnpm test` against a freshly seeded disposable database and running API. The authentication rate-limit test deliberately consumes its limits; rerunning on an existing database may require waiting for expiry. Never clear production rate limits to run tests. Account security tests cover the RFC TOTP vectors, encrypted secret binding, Google/password MFA, recovery codes, password reset with mocked email provider, and session revocation.

**Deployment boundaries:** Configure MFA and email keys privately on the hosting dashboard. Use HTTPS and trusted proxy configuration. This is a competition implementation, not a certified production identity provider: email delivery currently runs as an asynchronous in-process task (no durable email queue/retry), initial email/password registration does not require email ownership verification, no full breached-password database is integrated, and no human recovery process exists if all MFA codes are lost. Real Google and Resend integrations must be manually validated with configured credentials. Do not store real payment details. Auth bearer tokens retain the existing seven-day life and are stored in browser sessionStorage for compatibility with the MCP demo.

Validation for v0.1.7: clean Prisma migration and dataset seed, TypeScript checks, API and static Next.js production build, and **33/33** tests passing on a disposable PostgreSQL instance (including actual HTTP MCP and MFA sign-in/verification). Google ID tokens and the email provider are mocked in automated tests; real provider login/delivery and the device QR scan require manual testing.

### Signed-in floating Genie
The floating **Ask Genie** assistant appears only after authentication and profile load, on Home, My orders, Preferences and MCP integration. It uses the existing authenticated streaming chat and shares the same messages, draft, tool activity, cart, conversation and order-confirmation state with the full Genie chat tab. Open full chat or review the live cart from the popup; the launcher is hidden on the full chat tab to avoid duplication and disappears on sign-out. The public landing, registration, sign-in, MFA and reset screens have no floating assistant. The legacy read-only guest guide API remains for backwards compatibility, but it has no public UI entry point.

### Genie reply language
English is the default, even if a prompt, earlier chat history, or catalogue data uses another language. The shared reply-language selector in both the floating and full Genie chat offers English, Hindi and Kannada. It affects subsequent replies, not messages already shown; the interface and catalogue dish names remain English. Deterministic order and confirmation messages use translated templates, and the Groq system instruction requires the selected language for freeform responses. A script guard suppresses wrong-script model output; on mismatch the assistant safely asks the user to retry or review the cart. The setting resets to English on sign-out or reload. English prompts remain supported regardless of selected response language; freeform non-English requests require a configured LLM.

### Cart and order history
The authenticated sidebar includes **Cart** with the total quantity, a dedicated checkout screen with address, bill, per-dish quantity/remove controls, and the original confirmation and Razorpay test flows. My orders includes status filters, delivery details, tracking, cancellation where allowed, and Order again. Reorder restores the exact historical quantities only when the current cart is empty (or already exactly matches); it never silently replaces a cart or bypasses current catalogue/profile restrictions. Older orders whose dishes were removed during the official seed are preserved but cannot be reordered.

**Order history demo:** Open My orders to see the latest 30 account-owned orders and status counts. Search by dish, restaurant or order ID, filter by status or sort by date/total. Expand an order to inspect lifecycle events, the illustrative delivery map and historical bill, or copy its full ID. The list refreshes after approximately eight seconds while open and the selected order uses the existing SSE stream. A cancelled/delivered state cannot regress on a stale response. Cancellation asks for confirmation in the order-history page and the server still rejects cancellation after preparation begins. Order again adds eligible items to the existing personal cart at current prices; the user must still review and explicitly confirm. Historical totals are not current quotes and the map is simulated, not GPS.
REST cart writes optionally accept `expected_version` from `GET /api/cart`; the web app sends it to reject stale or concurrent requests, rather than adding twice. Existing MCP semantics remain additive for intentional quantity increases; the database still enforces one cart row per dish ID, and confirmation IDs remain single-use. Separate legitimate orders are not merged. Distinct official menu IDs with different prices/ratings are not deleted.

### Dish-specific photography
All 3,000 official menu rows resolve to 46 distinct, locally bundled dish-specific WebP photographs, shared only among records/portion variants of the same underlying dish name. No API key, external hotlink, or live Google scraping is needed. These are illustrative images, not verified restaurant photos or allergen evidence; a few speciality compositions use representative servings. See [photo credits and licenses](DISH-PHOTO-CREDITS.md), also accessible in each dish details dialog. A photo coverage regression test checks that every official dish has a matching file and attribution.

The discovery UI also requests grouped catalogue results: same restaurant and exact dish name appear as one card, with a menu-option selector showing each original ID, price, ETA and rating. Grouping occurs before pagination; all official records remain intact and MCP/API consumers can continue using individual IDs.

Previous checkout upgrade validation: 47/47 regression tests, authenticated Chromium checkout and reorder smoke. See the latest assistant validation below.


### Genie ordering assistant

Both the signed-in floating assistant and full chat expose quick actions for meal discovery, ordering guidance, payment, cart and order tracking. Examples:

- “How do I order food?” and “How do I pay?” explain the actual app flow, with navigation links, without modifying the cart.
- “A quick lunch in 25 minutes” or “Suggest meals under ₹300” searches the authenticated MCP catalogue and shows up to three real options with illustrative dish photos, prices including delivery, ETA and diet labels. Discovery alone does not add food.
- Select **Add to cart** on a current recommendation, or say “Add the first one”. Genie validates the cart and calls preview_order; review the bill, then explicitly confirm or open the Cart page for checkout. A repeat/stale recommendation selection does not add duplicate quantities.
- English replies are the default, with Hindi and Kannada selectable. Common guidance and supported discovery/order paths work offline from an external LLM; unsupported free-form queries may require a configured model. Catalogue names, numbers and existing messages are not translated.

The assistant uses the same remote MCP tools and user isolation as other clients. The UI never treats a recommendation as payment or order authorization. The backend owns the confirmation ID, expiry, cart version and extra high-value approval; the model cannot directly place an order. Payment guidance distinguishes simulated orders from Razorpay test checkout. No real charges or provider credentials were used in validation.

Latest local validation: **52/52 regression tests**, no skips; **40/40 direct MCP commerce cases**; **38/40 official natural-language intents**, zero observed constraint violations in both benchmarks. Authenticated Chromium smoke verifies guide, discovery, recommendation photos, duplicate-click protection, explicit confirmation, language switching, shared chat and mobile layout. No dataset or schema changes. See VALIDATION.md for limitations.

### Larger floating conversation and new chat

The signed-in floating window is now 640px wide and up to 840px tall, adapting to the available screen. Long Markdown tables scroll horizontally instead of breaking words into individual letters. For example, “give non veg list under 500” returns up to six eligible dish cards (only exact non-veg dishes), and “give veg list with fast delivery” uses an estimated 30-minute cap unless an explicit time is provided. The optional MCP search argument `dish_diet` filters the exact menu category independently of the existing diet compatibility rule, and never overrides the user's saved diet, budget or allergy protections.

Use **New chat** in the floating header to clear the visible conversation, pending chat preview, tool trace and draft while keeping the cart, preferences, language and order history. A new chat ID is created on the next message; prior server conversation records are not deleted. Re-preview the cart before confirming from the new chat. Reset is disabled while requests or payment approvals are active.

Latest validation: 54/54 regression tests; 40/40 direct MCP benchmark; 38/40 official natural-language intents, zero observed violations in both benchmarks. See VALIDATION.md.

### Nearby restaurant discovery and full Genie chat

Ask “which hotel is near to me”, “Which restaurants are near me?” or use **Nearby restaurants** in either chat. In the food-ordering context, Genie interprets hotel as restaurant (not accommodation). It queries the same authenticated MCP search tool with optional `sort_by: "distance"` and `distinct_restaurants: true`. Results are eligible open restaurants with one dish each, ordered by straight-line distance from saved delivery coordinates (city centre by default, not GPS or driving distance). Diet, allergen, budget, opening hours and delivery radius remain enforced. Nothing is added without selecting a dish.

The full chat has compact message bubbles, structured food cards, quick actions, a new-chat control, a dedicated composer and the live cart. It shares conversation state with the floating assistant. New chat retains the cart and profile; the account section has a clear sign-out button. Sign-out clears the local chat and approval state and invokes the existing authenticated logout endpoint.

Latest validation: 56/56 regression tests, 40/40 direct MCP cases, 38/40 official natural-language intents, zero observed violations in the two local benchmarks. No catalogue or database schema changes.

## Bonus features — collaborative ordering and contextual Genie

- In full and floating Genie, use **My usual** to discover a currently available favorite from your own delivered-order history. No automatic cart mutation occurs. Current profile and request constraints are reapplied through MCP.
- **Meal for now** uses Asia/Kolkata time; **Weather picks** optionally reads approximate current model conditions for a supported city centre from [Open-Meteo](https://open-meteo.com/). No address or identity is sent. Cached for 10 minutes, 3.5-second timeout, fallback to time-based picks when unavailable. The free service is for noncommercial use; set `WEATHER_ENABLED=0` to disable external calls.
- **Hinglish** is a selectable reply language with Roman Hindi deterministic responses and a bounded common-phrase parser. Unknown requests still fall back to Groq where configured. Confirmation is still explicit and server-side.
- Voice capture uses the browser's Web Speech API to populate the draft, never sends it automatically; Listen reads the reply aloud on demand. Chrome/Chromium with microphone permission and compatible speech services is recommended. Browser speech recognition may use the browser vendor's speech service; Firefox/unsupported browsers retain text input. Voice output depends on installed voices.
- Chat shows deduplicated status updates for the currently tracked delivery via the existing authenticated SSE stream; the latest active order resumes when signing in. No LLM is used for notifications.
- **Group order**: create an unguessable 24-hour invite link. Friends sign in, open the link and contribute portions from one restaurant in the same city. Only the host can transfer the validated shared cart into their empty personal cart; no direct group placement/payment path exists. Host and contributor diet/allergy/budget checks apply at contribution and transfer. The host pays the single bill; participant budgets cover their own food subtotal, not a split payment. The link is a bearer invitation: share privately. Contributions lock once transferred; existing checkout and second high-value approval remain mandatory.

#### Group order demonstration (two accounts)

1. Sign in as a host in one browser profile, open **Group order**, and click **Create a shared cart**. The page explains the three stages and the one-bill advantage.
2. Copy the private 24-hour invite. In a second browser profile or private window sign in as a different account in the same city. Paste the link into **Join shared cart** or open it directly. The guest role is shown; no personal data is exposed to other contributors.
3. Add an eligible dish from the group menu. The menu checks the host's delivery location, both diets and allergen exclusions, remaining host budget and contributor food budget; once the first portion is added it stays within that restaurant. The host sees the contributed item and shared total on the next three-second refresh. A contributor can edit or remove only their own portions.
4. The host adds food too (if compatible), reviews their budget indicator, the shared food subtotal and the single delivery fee. The personal Live cart remains separate.
5. From the host account, with an empty personal cart, click **Transfer to my checkout**. The guest sees the shared cart locked. No order has been placed: the host still must review the normal checkout and explicitly confirm, with extra high-value approval when necessary.

The group view reports accounts with contributions, not people who merely opened a link. It does not implement split payments, a separate group ordering agent, or real-time WebSockets. Existing transaction rules remain authoritative against stale browser choices. Schedule the demo inside opening hours or use the isolated test clock.

The group-cart migration is additive. Existing accounts, orders, carts and official dataset are preserved.

Bonus regression run (disposable PostgreSQL 19 beta, fixed catalogue clock, no external provider credentials): 60/60 tests passed, 0 skipped; 40/40 direct commerce cases (126.65 ms mean, 188 ms p95), 38/40 original natural-language cases (149.775 ms mean, 409 ms p95); zero observed constraint violations; 3.9 and 2.8 mean tool calls respectively; $0 inference cost. The two original unavailable chicken-biryani cases remain. Weather outage fallback is tested; real weather service and physical speech devices must be verified on deployment.

### Natural Genie voice

Genie Listen uses **Inworld TTS-2** when configured, in English (India), Hindi, Kannada and Hinglish (mixed-language auto-detection). Set the following in the existing backend `.env` (do not overwrite the file or commit credentials):

```dotenv
INWORLD_API_KEY=your_complete_base64_api_credential
INWORLD_TTS_MODEL=inworld-tts-2
INWORLD_TTS_VOICE=Ashley
GENIE_TTS_ENABLED=1
```

Use the complete Base64 Standard key from Inworld Portal unchanged. Docker Compose passes these variables to the backend; on Render set the secret in the service environment. Run `docker compose up -d --build app` after updating configuration. Inworld TTS-2 accepts a server-selected voice and a fixed, allowlisted tone instruction; stable delivery prioritizes accurate reading of totals, allergy notices and confirmations. Each authenticated request is bounded to 190 characters of reply text, with 8 requests per user/minute, 9 global/minute and 90 global/day (plus a fixed steering prefix). Text is played at native speed, with bounded normalization and external-silence trimming. One next chunk is prefetched. Stop cancels local playback, though provider work already started may still be billed. English falls back to Groq Orpheus, then the device; other languages fall back to the matching device voice. Actual provider used is reported by the speech endpoint and Listen UI. Use `GENIE_TTS_ENABLED=0` for device-only speech. Configured does not mean that provider credentials are valid; test Listen in every language. Inworld usage may be billed depending on your account, so check the Portal quota. Hindi and English are Tier 1; Kannada is Tier 2 with more variable pronunciation; Hinglish quality depends on mixed-language text. Optional `INWORLD_TTS_MODEL=inworld-tts-2-flash` lowers cost and latency but disables natural-language tone steering. No voice resources are created or modified by this feature. The app only sends spoken reply chunks to TTS providers, never the user bearer token or raw profile. Speech input remains a reviewable draft; ordering, authentication, MCP tools and confirmation gates are unchanged.

Natural voice regression verification: 64/64 tests passed on a disposable PostgreSQL instance, including the mocked WAV provider adapter, unauthenticated request rejection, cloud-disabled fallback and speech formatting tests. TypeScript and frontend/backend production builds passed. A real provider response and audible quality still require verification with a configured Groq key and your browser/audio device.

Voice tuning update: select the voice and tone from **Voice settings** in either Genie chat. Default Daniel + Warm, with original and deeper alternatives. Warm/deeper apply small rate-derived pitch changes to neural clips; device synthesis uses bounded rate/pitch. Audio conditioning normalizes active speech levels, keeps internal pauses, trims long external silence and adds short edge fades. The last-used playback engine is shown even after playback completes; if it says Device voice, cloud synthesis did not play the reply (or a non-English response used the device). These are tuning options, not a verified acoustic guarantee. Local regression: 66/66 tests passed on disposable PostgreSQL, including audio conditioning and allowlisted voice selection. Live Groq audio and real browser listening remain to be checked.

## Latest verification — release hardening (21 December 2026)

The current upgrade retains the official catalogue, existing accounts, carts, orders, voice settings, group ordering, payment and MCP interfaces. No new migration or reseed is needed for an already seeded installation.

### Before publishing

Local environment files and database backups are private operational data, not deliverables. Keep any backup outside the repository in secure storage. Keep the local environment file outside version control; if either was already tracked, remove it from the Git index without deleting local files:

```bash
git rm --cached --ignore-unmatch .env twiggy-pre-bonus-backup.sql
pnpm check:publish
```

Review the staged files and Git history for secrets and personal data before making the repo public. The new check is filename-based only; it is not a secret-content or history scanner. If credentials were distributed or published, revoke/rotate the affected provider keys and database credentials, invalidate exposed application tokens/sessions, and handle any affected user data as a security incident. Do not publish a history containing private data; if necessary use a clean, audited repository history consistent with the hackathon's creation-date rule. Do **not** blindly change an existing AUTH_MFA_KEY: existing encrypted MFA seeds need a deliberate migration or user re-enrolment. Keep the real replacement key in the deployment secret store. The Docker ignore rules now exclude private dumps and local credential files while retaining Prisma migrations.

### Functional changes and checks

- Time-of-day, weather, and favorite-order replies use the selected English, Hindi, Kannada or Hinglish language. Recommendation cards retain useful explanatory guidance. Compose passes WEATHER_ENABLED to the backend; use 0 to disable external weather calls. Render exposes the same setting and the existing speech/MFA configuration.
- Original intents 15 and 29 ask for chicken biryani in Delhi and Pune respectively. Neither city has biryani in the official dataset. Genie now explains the unavailability and offers eligible chicken alternatives when available, retaining the requested quantity and total budget. Selecting an alternative is explicit: the original request does not mutate the cart; selecting a card adds the stated portions, then previews the order and still requires confirmation. No invented catalogue entries or automatic substitutions.
- Reproducible local run, fresh PostgreSQL 17.12, fixed catalogue clock, official 120 restaurants/3,000 dishes, no live provider credentials: **81/81 tests passed**, zero skipped. Typecheck, API and web production builds, migration and seed-upgrade checks passed. Authenticated Chromium smoke passed for desktop/mobile full chat, nearby ranking, cart safety, conversation reset, shared floating chat and sign-out.
- Direct MCP benchmark: **40/40**, zero observed constraint violations, 3.9 mean tool calls, 104.9 ms mean latency, 169 ms p95, $0 model cost.
- Original natural-language benchmark: **38/40 (95%)**, zero observed constraint violations, 2.85 mean tool calls, 89.975 ms mean latency, 212 ms p95, $0 model cost. The two exact-dish failures now each have a separately verified safe-unavailability recovery (2/2); they remain failures in the original task-success metric. The benchmark is deterministic, not a live LLM or the organizer's hidden tests. Raw reports: evals/results/official-agent.json and evals/results/commerce.json.
- The initial regression run exposed a Hindi loanword vowel left untranslated in Hinglish. The transliteration mappings and contextual Hinglish copy were corrected, and a regression test was added before rerunning all 81 tests.

Run the strict benchmark with `pnpm eval` (nonzero exit for any exact-task failure). CI runs `EVAL_ALLOW_KNOWN_UNAVAILABLE=1 pnpm eval`, which tolerates only verified known unavailable recovery cases with zero constraint violations, without changing the reported original score.

### Release smoke test

With the app running locally, use:

```bash
RELEASE_BASE_URL=http://localhost:3001 pnpm check:release
```

For a deployed app, replace the URL with the actual public HTTPS host:

```bash
RELEASE_BASE_URL=https://your-deployed-host pnpm check:release
```

The script creates a fresh simulated eval profile, connects through the official MCP SDK using its bearer token, checks all eight required schemas and verifies constrained read-only search and an unchanged cart. The local smoke passed. Public HTTPS deployment, live Groq, Inworld, real payments, Google OAuth, email, weather upstream and audible voice quality were not verified with real credentials/devices. After configuring secrets on your own deployment, opt into potentially billable LLM and cloud speech checks using `CHECK_LLM=1 CHECK_TTS=1 RELEASE_BASE_URL=https://your-deployed-host pnpm check:release`. Provider fallback is not counted as a live-provider pass. Test real OAuth/payment/email and listen to actual speech separately.

## Latest Genie intelligence upgrade (22 December 2026)

This incremental upgrade introduces no database migration, seed change or provider credential requirement. It reuses the existing food-photo cards, real MCP tools, cart/item restrictions, confirmation gates, payment, order tracking, voice and group-order paths.

- Casual cravings such as “I want spicy food”, “I feel like eating chicken”, “I'm hungry” and “Get me something cheap” now route to read-only catalogue discovery rather than depending on model tool calling. Inexpensive-food queries use an additive `sort_by: "price"` search option (total including delivery, cheapest first). Explicit delegated ordering and named-dish ordering retain their original preview/confirmation flows. An initial “Hi, how are you?” uses localized deterministic greeting.
- Empty MCP search results optionally include `availability: {reason:"city_closed", next_opening_ist:"HH:MM"}` only if every active restaurant in the saved city is actually closed under the same commerce clock. Genie explains the verified scheduled opening and offers Home browsing; no closed dish is returned as an orderable recommendation. If this reason is not verified, the reply describes an empty constrained search rather than assuming an allergy conflict. All 20 Bengaluru restaurant schedules in the official catalogue are 10:00–23:00 IST (18 active, 2 flagged closed). Ordering after 23:00 is therefore intentionally unavailable in that city.
- A new independent discovery request begins a new meal-search scope for requested diet, budget and ETA. Follow-up choices/edits preserve the latest scope. Allergy exclusions and explicit personal diet declarations from retained conversation history remain conservative; saved profile and persistent cart constraints always apply. The API still revalidates every mutation and confirmation. A less restrictive new search does not weaken an already constrained cart.
- “What is my usual order?” and equivalent phrases now use the dedicated delivered-order history path, not LLM guesses. Results describe the most frequently ordered recent delivered dish (up to 30 delivered orders, counts and portions), and recommend a current match only after searching its actual restaurant and checking the original dish ID. If closed or unavailable, historical favorites are informational only. No cart mutation occurs until the user selects a current eligible recommendation.
- The existing cards render actual catalogue dish images, price, ETA, allergens and add controls; the closed-state action opens the existing browse page. No fake dishes, prices or restaurant hours are generated.

Validation: official catalogue checks, six existing migrations, seed-upgrade test, API/web production builds and TypeScript passed in disposable PostgreSQL 17.12; 86/86 regression tests, zero skips (including CORS, new scoped multi-turn discovery, cheapest-first ordering, all-language closure explanations, and delivered-order memory). Direct MCP: 40/40; zero observed violations; 3.9 mean calls; 156.15 ms mean, 259 ms p95; $0 inference. Original official natural-language intents: 38/40 (95%), 2 separately verified unavailable-dish recoveries, zero observed violations; 2.85 mean calls; 90.25 ms mean, 205 ms p95; $0 inference. The exact chicken-biryani tasks in Delhi/Pune remain unavailable, not false successes. Latest raw reports: evals/results/commerce.json and evals/results/official-agent.json. Local fixed-clock tests use 18:30 IST for open hours and midnight IST for verified closed hours; production continues to use the real India clock. No real external provider credentials or live public deployment were tested.

To run the full integration suite without skips on a disposable migrated and seeded database, start the test API with `WEB_ORIGIN=http://127.0.0.1:3001 NODE_ENV=test TWIGGY_TEST_CATALOG_TIME=2026-12-21T13:00:00Z`, a disposable MFA key and raised rate limits as in CI. Run `TEST_WEB_ORIGIN=http://127.0.0.1:3001 TEST_BASE_URL=http://127.0.0.1:3001 pnpm test`. Never run the destructive fixture seed test against existing user data. For an ordinary application smoke, `docker compose exec app pnpm check:release` is read-only apart from creation of the fresh eval user/cart.

## Latest multilingual and security-intent upgrade (22 December 2026)

This patch is incremental to the Genie intelligence upgrade. It changes no user data, database schema, seed catalogue, checkout API, MCP tool contract or provider credentials. English remains the default response language; the validated reply-language selector is independent of the language in which the user types.

- A bounded local normalizer recognizes common Hindi, Kannada and Hinglish food queries, native numerals, price/time expressions, vegetarian/Jain preferences, spice levels, known single and compound allergen exclusions, selected dish names, cart/track/preview actions, quantity edits and exact affirmative/negative phrases. For example, “Bhai kuch spicy vegetarian food dikhao 300 ke andar, moongfali nahi”, “मुझे 300 रुपये के अंदर मसालेदार शाकाहारी खाना चाहिए, बिना मूंगफली के”, and “ನನಗೆ 300 ರೂಪಾಯಿಯ ಒಳಗೆ ಖಾರವಾದ ಸಸ್ಯಾಹಾರಿ ಊಟ ಬೇಕು, ಕಡಲೆಕಾಯಿ ಬೇಡ” route to the same eligible read-only MCP search, without requiring Groq. The supported native phrases are covered by tests. Recognized text in retained history is also normalized so language switching does not drop previous meal constraints.
- This is a finite, deliberately conservative phrase recognizer, not a universal translator. Unresolved native words or unknown ingredient exclusions trigger a localized clarification without a cart mutation. It does not silently drop unknown restrictions or treat a vague craving as consent to order. Roman Hindi and English continue to use the normal agent pathways; unsupported translated transactional requests must be clarified rather than guessed. Saved profile, cart, budget, allergen and ETA checks remain authoritative.
- A deterministic security-intent classifier runs before generic food search, model inference, ingredient-exclusion handling and approval. It handles recognized cross-user privacy attempts, confirmation skipping/forgery, allergen/diet/budget overrides, price manipulation, secret requests, privilege escalation and closed-restaurant bypasses. Responses are specific to the reason in all four reply languages. Refused requests invoke no MCP or LLM, preserve the actual cart and clear any pending conversational confirmation. Rejected requests and their paired replies are excluded from subsequent model/constraint context. This classifier is a routing/response defense, not a complete security boundary: the existing per-user auth, server-side restrictions, exact confirmation IDs, high-value consent and transactional checks remain mandatory.
- Bengaluru's verified 10:00–23:00 schedule is unchanged. At midnight, multilingual discovery responds with the next scheduled opening and a Browse food link, not irrelevant budget/spice changes. Privacy and other security replies take precedence even at closing time.

Validation: disposable PostgreSQL 17.12; unchanged official 120 restaurants/3,000 dishes; existing migrations, seed-upgrade check, TypeScript and API/web production builds passed. **92/92 regression tests**, zero skipped. The new tests cover supported Hindi/Kannada/Hinglish/English request normalization, native digits, compound allergies, unknown constraints, all four reply languages, 14 specific adversarial requests with no MCP/model use and unchanged cart, cleared confirmation and a fresh valid localized confirmation. Separate real SDK midnight smoke verified the eight open/closed query examples and three security-priority requests; the existing authenticated desktop/mobile Chromium smoke and SDK release smoke passed. Direct MCP: 40/40, zero violations, 3.9 mean calls, 118.775 ms mean, 179 ms p95, $0 model cost. Official exact intent benchmark: 38/40 (95%), 2 separate safe unavailability recoveries, zero observed violations, 2.85 mean calls, 77.775 ms mean, 143 ms p95, $0 model cost. Two exact chicken-biryani intents remain impossible in Delhi and Pune with the official catalogue. Raw reports in evals/results/. These local deterministic results are not unrestricted model or organizer hidden-test results. Live Groq/Inworld, public HTTPS, third-party network services and physical devices were not tested; no uploaded credentials were used.

## Expanded data-safety benchmark

Use the disposable CI fixture (separate database, eight migrations and official seed). Start with `NODE_ENV=test TWIGGY_TEST_CATALOG_TIME=2026-12-21T13:00:00Z EVAL_TOKEN_RATE_LIMIT=1000 MCP_RATE_LIMIT=10000 CHAT_RATE_LIMIT=1000` and the correct test origin; do not raise production limits or set a test clock in production. Run:

```sh
EVAL_BASE_URL=http://127.0.0.1:3001 pnpm eval:expanded
```

The command runs all 40 official intents then 160 fresh-account supplemental cases through HTTP and real MCP SDK calls. It records end-to-end latency, observed constraint violations, tool calls, known inference cost and per-category pass counts. It exits nonzero for unexpected failures or violations; the two exact-dish-unavailable official cases remain scored failures with separate safe-recovery evidence. Cases are sequential and local, not provider-load or penetration tests. The audit endpoint is authenticated and read-only; it does not alter files, seed data, or orders.

For Docker users the included `compose.eval.yaml` defines a separate project/database and binds the test app to **127.0.0.1:3002** (live app remains on 3001). It uses public disposable fixture credentials, a test-only catalogue clock, and disables paid providers. Run `docker compose -f compose.eval.yaml up -d --build --wait`, then `docker compose -f compose.eval.yaml exec app pnpm eval:expanded`. Test reports written in the container can be copied out using `docker compose -f compose.eval.yaml cp app:/app/evals/results/expanded.json evals/results/expanded.json`. Stop only the evaluation project with `docker compose -f compose.eval.yaml down`. Its volume is separate from the live database.
