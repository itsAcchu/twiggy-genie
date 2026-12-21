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
- Agent: AI SDK streaming and dynamically discovered MCP tool schemas adapted to AI SDK tools. Official MCP client executes real HTTP calls; place_order withheld from the model, handled by explicit user acknowledgement in application code. A deterministic fast path handles confidently recognized delegated and structured food orders, single-item quantity edits and requests for less spice; it calls the same MCP client, never places orders and emits a validated preview. Supported native Hindi/Kannada and Hinglish input is normalized separately from reply language. Security intent precedes other routes; unrecognized native modifiers or unsupported exclusions require clarification. Complex free-form requests use Groq when configured, subject to tool exposure and backend policy. Independent discovery can start a new meal scope while retained personal-diet/allergy statements and persistent cart constraints remain conservative.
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
