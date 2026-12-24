# Architecture

## Primary design

Modular monolith. Browser → REST/SSE → Genie orchestrator → real MCP client over Streamable HTTP → MCP server → commerce service → PostgreSQL. External clients call the exact same MCP endpoint. NestJS also exposes REST endpoints for signup/profile, cart, checkout and live order tracking. There is no second commerce implementation.

```mermaid
flowchart TD
 Web[Next.js static web] --> Api[NestJS REST and SSE]
 Api --> Agent[Genie workflow plus AI SDK/Groq]
 Agent --> Mcp[Official MCP SDK /mcp]
 External[External MCP client] --> Mcp
 Mcp --> Commerce[Commerce and policy]
 Api --> Commerce
 Commerce --> PG[(PostgreSQL)]
 Agent --> PG
 Simulator[Order simulator] --> PG
```

## Boundaries

- Auth: password scrypt, random bearer tokens, SHA-256 token hashes, expiry and revocation. Eval profiles cannot be modified.
- Search: PostgreSQL FTS and trigram matching, city and availability, dietary and allergen intersections, pricing, ETA. All inputs parameterized.
- Commerce: serializable transactions with retry for conflicts, user-bound cart, immutable order item snapshots.
- MCP: stateless HTTP transport, typed schemas, reauth every request; descriptive text excluded from model-facing food records.
- Agent. Live chat uses Groq for structured intent and natural-language narration through the AI SDK. The server executes validated actions through its authenticated MCP client. Routine reads can resolve directly to a verified outcome before narration. Checkout, profile policy and write authorization are enforced by application and commerce code. Input normalization for Hindi, Kannada and Hinglish is separate from the reply-language setting. The live conversation preserves accumulated limits and relative search objectives across refinements.
- Simulator: persisted timestamps drive sequential lifecycle transitions, including catch-up after restart. Simulated lifecycle uses accelerated time (15, 35, 65, 100 seconds), not the displayed ETA.
- Database: one authoritative PostgreSQL store, Prisma models and migrations, integer paise. Search indexing and agent history use native relational/JSON features.
- Frontend: same-origin static export, React state and SSE, authenticated fetch and temporary sessionStorage token.
- Deployment: one Docker container on Render + external Neon + Groq. Free tier limits are explicit.

## Safety rules

The user's profile is authoritative and all mutations derive the user from authentication. Constraints supplied at add/update/preview tighten the current cart and cannot silently loosen a profile. Cart revision changes invalidate confirmation IDs; fingerprint also includes authoritative prices, relevant profile details and item data. Order creation consumes a valid confirmation exactly once inside a serializable transaction. No real external payments or deliveries occur; optional Razorpay checkout is test-only.

## Consent state machine

```mermaid
sequenceDiagram
    actor User
    participant Genie
    participant MCP
    participant Commerce
    participant DB as PostgreSQL

    User->>Genie: Food intent plus restrictions
    Genie->>MCP: search_restaurants
    MCP->>Commerce: Validate profile and filters
    Commerce-->>Genie: Eligible candidates via MCP
    Genie->>MCP: add_to_cart (when authorized)
    MCP->>Commerce: Validate and update cart
    Genie->>MCP: preview_order
    Commerce->>DB: Persist fingerprint, version, expiry
    Commerce-->>Genie: Preview plus confirmation ID via MCP
    Genie-->>User: Cart, total, ETA, explicit confirmation request
    alt User gives valid confirmation
        User->>Genie: Yes
        Genie->>MCP: place_order (application code, not LLM)
        MCP->>Commerce: Revalidate and atomically consume
        Commerce->>DB: Create exactly one simulated order
        Commerce-->>User: Order result via MCP and Genie
    else Edit, reject, expiry or security refusal
        Note over Genie,DB: No order; require a fresh valid preview as applicable
    end
```

For totals above ₹2,000, the additional high-value acknowledgement must be recorded before placement. External clients receive a preview but are responsible for genuine human consent; the backend cannot infer human interaction from a bearer token alone.

## Interfaces

See README and tool discovery for MCP input/output schemas. Restaurant and dish IDs are original organizer IDs (R001–R120 and D0001–D3000). Confirmation IDs and order IDs are random UUIDs. Money exposed in INR; order storage in paise. Exact API contract: POST /api/eval/token creates a fresh user and returns {token}; /mcp authenticates that bearer token.

## Future scale

Extract read-oriented search to Elasticsearch only when workload demonstrates the need; PostgreSQL remains transactional source. Add cache/queue and independent worker once throughput requires it. Multi-provider LLM selection, OAuth discovery and always-on production hosting are follow-up work.

### Authentication state transitions
Password or verified Google identity → if TOTP enabled, hashed short-lived challenge → valid unused TOTP/recovery code → bearer token. No challenge can authenticate commerce or MCP endpoints. TOTP enrollment requires reauthentication, encrypted pending seed, and a successful scan-code verification. The serializable transaction consumes the challenge, records the accepted TOTP step or consumes a recovery code, and issues/revokes tokens atomically. Password reset preserves MFA and revokes all bearer sessions. Authentication request caps use atomic PostgreSQL upserts with expiring, hashed rate keys; tighter legacy failed-login counters also apply. QR generation is local, and the reset sender is optional.

### Official catalogue import
The organizer source remains unchanged in datasets/official. The deterministic adapter maps the source to the existing Prisma model, retains original IDs and flags, and does not invent ingredients. The transactional seed deletes only obsolete catalogue rows and active cart items referencing them, invalidates affected previews and leaves immutable order snapshots and account records intact. Numeric source spice levels are retained in the original organizer JSON and categorized for existing interfaces. See datasets/README.md for defaults and mappings.

### Bonus paths
The contextual assistant reads delivered-order history and city-level time/weather, then uses authenticated MCP catalogue search to construct read-only recommendations. Browser voice uses explicit draft review and the existing chat/confirmation route. SSE tracking status is rendered as deduplicated UI notices separate from the model transcript. Collaborative carts use PostgreSQL GroupCart/GroupCartItem rows, UUID invite capabilities, same-city authentication and serializable contribution/transfer transactions. The host imports once into the normal cart through the same validation summary, then requests a separate confirmation; group links cannot place orders.


### Genie Intelligence layer

Structured meal planning calls the real MCP `plan_meal` tool. The commerce search applies the user profile, city, opening hours, budget, distance and dietary filters before the solver enumerates eligible single-restaurant course combinations. Money is computed in paise; one delivery charge and maximum item ETA model the combined order. The course taxonomy is intentionally conservative and limited to known official names. Distinct best-value, quickest and highest-mean-rating options are returned with typed policy evidence. No model-generated price, ingredient or rating is authoritative.

Genie persists structured constraint memory per conversation, separate from the truncated transcript. New independent meal scopes may replace task preferences; self-declared dietary restrictions and exclusions remain conservative. Explicit selection from recent unexpired server options invokes `add_meal_to_cart`. The serializable commerce transaction checks empty cart, expected version, unique dish IDs, same restaurant, quantities, current availability, constraints, quoted total and ETA before committing the entire group. Successful selection produces a normal preview, never an order. External callers remain subject to the same transaction checks.

The additive migration preserves all existing records and introduces per-user GenieTurn telemetry. No messages, credentials or reasoning traces are stored in the telemetry table. The authenticated no-store metrics endpoint aggregates the latest 500 turns for that account and reads only summary fields from checked-in evaluation reports. Completion is a processing metric rather than a quality grade. Inference usage is recorded when available; unknown costs are not fabricated.


### Observability dashboard

The eighth additive migration adds nullable structured observation metadata to each GenieTurn. The recorder stores only enumerated security-refusal categories, recognized commerce error codes, allowlisted MCP tool names, elapsed times and outcome flags. No user/model text, tool arguments/results, IDs from orders or confirmations, credentials, or hidden reasoning are copied into telemetry. The existing per-account turn index bounds all reads to the latest 500 records in the selected IST calendar window (501 queried to detect truncation); older turns remain usable with unknown detailed coverage. Refused prompts and rejected tool calls are distinct metrics, not all-system security incident counts. Normal handler completion does not imply successful user intent.

The dashboard polls an authenticated no-store endpoint every ten seconds. Time buckets distinguish no activity and unknown token usage from true zero. A bounded process-local active trace shows actual in-flight orchestration events when sampled, with durable finished-turn traces as fallback; multi-replica distributed tracing and full historical capture are not claimed. Each trace records at most 80 events. The offline charts and export expose report summaries and recorded failure reasons only, never transcripts. Combined success across suites is descriptive, not a single official evaluator result. Responsive CSS and native chart primitives avoid introducing a chart-runtime dependency.

### Catalogue quality and coverage boundary

The original six source files and IDs remain immutable. `policy.ts` declares the seven canonical supported allergen categories and aliases. Unsupported saved/requested exclusions fail closed in `checkDish` and search, so direct MCP, REST, preview/place, meal plans and groups cannot bypass the rule. Genie rejects unsupported constraints before mutation, and does not silently relax them. Browsing may display unavailable dishes but eligibility remains server-derived.

Authenticated `GET /api/intelligence/catalogue-quality` computes source SHA-256 comparisons, structural counts, seeded field comparisons and city/ingredient gaps; it exposes counts, not raw descriptions. The dashboard loads an independent read-only snapshot and links its exported JSON to the actual audit. The expanded evaluation report aggregates the original official suite and 160 supplemental integration cases; it is not combined with the older overlapping suite totals.


## Context-aware refinement state (v0.4.0)

`Conversation.constraintMemory` now contains a versioned envelope (schemaVersion 2): task limits, sticky dietary/exclusion constraints, mutable food preferences (spice, query, cuisine, category, sort, quantity, relative price ceiling), and an expiring active recommendation batch bound to a profile fingerprint. Existing memory is upgraded lazily; no database migration is needed. The bounded transcript is presentation context, not the authoritative state for follow-up searches.

The deterministic refinement route merges the new preference into that envelope and runs authenticated MCP search. Search supports exact dish ID and quantity with fee-inclusive quotes. Comparison and selection revalidate the exact candidate through MCP; selection checks profile signature and expiry. The ranking path is read-only, and cannot invoke order placement. Quantity mutation calculates the prospective total in paise and submits an expected cart version. Commerce enforces budget again inside its serializable transaction and returns structured budget error details. No client-supplied price or comparison text authorizes a mutation.

A successful search sends a new suggestion batch by SSE; invalidation marks older cards inactive in both chat surfaces. Informational turns do not invalidate current suggestions. The backend still owns expiry and safety checks, so a stale UI button cannot bypass them.

## Agent orchestration: pending decisions and failure recovery (v0.5.0)

Keep the existing versioned JSON envelope and add optional fields for the last successful recommendation batch and a typed pending decision. A failed refinement invalidates selection, not references. Profile-bound read-only reference history lives for 30 minutes; selectable quotes still expire after 15 minutes. A pending decision expires after five minutes and contains only a bounded ETA proposal, a restore-relative-price decision or a clarification state. No schema migration is required.

On zero matches for a cheaper search, the recovery planner may probe a 15-minute longer ETA using read-only MCP, without changing persisted task constraints. The tool gateway scopes the probe override to search only; budget, allergy and diet protections remain enforced. Only the user's affirmative response to that exact question changes its ETA ceiling or drops the relative price objective. Cancellation, a new task or a superseding request does not authorize an order. The order-confirmation field and high-value approval flow stay separate.

The model-assisted interpreter uses a validated 11-command enum for unresolved contextual comparison/refinement/review requests. It cannot produce a confirmation ID or cart mutation authorization. Candidate comparisons and suggestions remain grounded in MCP tool data; history-based comparisons cannot reactivate a stale batch. Deterministic paths remain available without the provider. Production model coverage is separate from the regression benchmark.


## LLM-first orchestration (v0.6.0)

Authenticated message → input safety checks / explicit consent gate → Groq structured planner → strict action validation and monotonic constraint merge → deterministic action executor → authenticated Streamable HTTP MCP → verified catalogue/cart/order state → Groq grounded narrator → SSE events and persistent conversation memory.

The planner sees bounded, sanitized reference batches and never receives bearer tokens or confirmation IDs. Separate historical cards cannot authorize writes; selection is restricted to current options and explicit user authorization. The only chat path to place_order is the version-bound, unexpired preview confirmation gate; high-value orders require additional approval. Monetary/diet/allergen/availability policies still execute inside commerce, independently of the model. Narration checks language, numeric grounding and common false safety/transaction claims; these are defense-in-depth heuristics, not a full semantic verifier. Checkout and exact consent questions remain deterministic. Provider failures are surfaced without replaying mutations. Model-generated text is validated before it is emitted; tool activity streams in real time.

## Adaptive reasoning on empty results (v0.6.1)

An empty validated discovery result enters bounded adaptive recovery. The server issues at most five additional read-only MCP searches using the original diet, allergens, budget, quantity, and explicit query/cuisine; only the soft search dimensions in each probe vary. The authenticated search gateway applies profile constraints independently. The first verified candidate provides conditional facts to the LLM narrator, not a selectable recommendation ID. A pending decision stores the exact proposed soft change, user-profile fingerprint and expiration in existing conversation JSON. Explicit acceptance authorizes a fresh search using that change; order preview and checkout confirmation are separate gates.

The narrator is supplied with verified attempts and candidate facts instead of relying on the exact-query empty-result template. A rejected narration may be regenerated once without repeating any tool action; provider failures fall back to verified facts or a safe failure message. Read-only cart and help intents can recover independently of search context. The live evaluator reports planner/narrator status and actual search coverage, and does not treat zero-result discovery as a successful recommendation. No new persistence migration is necessary.

## v0.7.0 Phase 1 — authoritative live search state

The live path is now: authenticated input → independent restrictive policy extraction → profile-bound pending-question resolution (when applicable) → single structured LLM planner → evidence-checked preference patch → shared typed search compiler → authenticated MCP → verified outcome → LLM narrator → SSE and persistent memory. Offline deterministic evaluation remains a separate route; its inferred preferences are not merged into the live planner's state.

The compiler shares the MCP search input schema. Free-text query and cuisine are entity fields, not a serialization of diet/spice/price/ETA. Entirely generic legacy phrases are sanitized without deleting named dishes such as Hot Dog. A model-proposed new entity must be supported by the user's current utterance; independent hard constraints always take precedence. Budget and ETA evidence is associated with its own numeric units rather than accepting unrelated numbers.

Clarification kinds distinguish a field selection, spice answer, cuisine answer, and ETA answer. A generic affirmative does not choose a field. A short typed answer updates the corresponding slot only while the exact pending decision is valid, re-runs MCP search, and leaves safety constraints intact. Search decisions and order preview IDs remain separate; checkout is never delegated to the planner. Fixed localized policy and exact consent text remain legitimate deterministic boundaries rather than ordinary canned dialogue. Existing JSON memory is lazily repaired; no database schema migration is required. Provider/schema faults are classified and only an invalid structured response may receive one bounded correction; no mutation is replayed.

Phase 1 verification status: local compiler, state, protocol-fixture and regression tests passed. Live provider and database-backed verification is a release gate, covered by the disposable-stack live evaluator and real server integration cases; it was not executable in the candidate workspace. Phase 2 advanced retrieval, ranking and semantic response verification are deliberately not claimed as complete.

## Contextual chat and grounded replies

The live planner interprets paraphrases using recent conversation, the focused dish and ordered suggestion batches. The executor applies only supported intent fields and refreshes referenced dishes against the current catalogue. Comparison results preserve the order and membership of the active suggestion batch, so a subsequent ordinal still resolves to the dish the user saw. The conversation JSON retains the first explicit budget independently of the current cap and tracks temporary cheaper and faster objectives. The optional fields are compatible with existing conversation records.

The narrator receives structured dish prices, ratings, delivery estimates, declared allergens, catalogue descriptions and the verified cart totals. It writes the customer-facing response using those facts. Cart questions about price or ETA preserve the checkout preview, which is revalidated before explicit confirmation. Policy refusals and checkout prompts use application copy. Groq rate limits on the default 120B model can fall back to the 20B model in the same family. When generation remains unavailable, verified facts or an availability message provide continuity.
