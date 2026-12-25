# Genie v0.8.2 — contextual dialogue reliability

This is an incremental follow-up to the v0.8.1 Phase 2 patch. It changes
backend dialogue handling and tests, not the official catalogue, authentication,
payments, checkout confirmation, group order, cart schema, or the application's
port. Apply it only to the project with v0.8.1 already applied.

## What changed

| Observed failure | Expected behaviour |
| --- | --- |
| “Bro, I'm starving. Pick something good for me.” | Read-only catalogue recommendation, with the best-ranked candidate identified as the pick (English reply). |
| “I have ₹250 and only half an hour before my meeting.” | Extract ₹250 and 30 minutes independently; search only within both limits, inclusive of delivery and subject to the saved profile. |
| “I want something crispy, spicy and affordable.” | Preserve budget and delivery constraints; search for hot food without a bogus lexical query. The catalogue does not verify texture, so do not claim crispness. |
| “Find me something worth the money, not just the cheapest.” | Balance delivered price and listed rating within a transparent sample of up to 30 eligible candidates. Never call it the absolute best across the whole city. |
| “I don't know what to eat. Help me decide.” | Return a useful recommendation or a grounded no-match recovery. |
| “Shw me chiken biryani undr 400.” | Correct bounded discovery spelling and replace the named search target and explicitly stated search budget. Preserve the earlier deadline, allergy/diet protections and the saved budget cap. |
| “Suggest something different from what I usually order.” | Exclude dish names (including portion variants) from the user's most recent 30 delivered orders, across restaurants; page through eligible alternatives without repeating those dishes. If history is empty, say so. |
| Counted list search yields zero results | Trigger the existing bounded recovery logic instead of a dead end; a proposed relaxation requires consent and does not add food. |

High-confidence read-only goals use the existing tool execution graph, with
`search_restaurants` as the only permitted tool. Unsupported or compound
requests continue through the existing semantic interpreter. No new route
can add items, change a profile, erase an allergy, or place orders.

The persisted search scope distinguishes lexical preferences from constraints.
A deliberate “start a new meal search” clears temporary budget, ETA, relative
ranking and dish scope; retains dietary/allergen protections, original budget
recall and the user's saved profile. It does not change the cart or any
existing cart constraints. An explicit named search with a new budget may
change the query budget but never the saved profile's cap. Older JSON state
remains readable; no schema migration is required.

A fresh suggestion batch must emit an active suggestions event after any
invalidation. Older batches remain intentionally non-selectable **Past
suggestions** when a later search invalidates them. This is a safety feature,
not an error; the HTTP regression checks that the newly emitted batch stays
active until a later invalidating action.

## Apply on the main application (3001)

From the project's root, with v0.8.1 applied:

```sh
git apply --check ~/Downloads/twiggy-genie-phase3-contextual-v082.patch &&
git apply ~/Downloads/twiggy-genie-phase3-contextual-v082.patch &&
docker compose up -d --build
docker compose exec app pnpm validate:data
docker compose exec app pnpm test
```

For isolated integration testing, run the supported test environment with
`NODE_ENV=test`, fresh PostgreSQL, and a deterministic catalogue-opening
clock as needed. The following test suite uses the existing fixture provider
or a configured provider on that isolated application's port 3001. It creates
fresh test accounts and simulated orders. **Do not run it against production
or a database containing valuable customer data.**

```sh
GENIE_ROUTER_TEST_BASE_URL=http://127.0.0.1:3001 node --import tsx --test tests/phase3-dialogue.test.ts
```

The tests cover explicit budgets and natural time expressions, spelling,
goal recognition, contextual constraint retention, a fresh batch's event
order, absence of commerce writes in read-only turns, value ranking, counted
no-match recovery, history-based novelty and pagination. The existing
multilingual routes and safety guards remain in place. These new English
goal patterns are deliberately bounded; arbitrary multilingual paraphrases
still use the pre-existing interpreter and translation support.

## Validation boundaries

Local disposable PostgreSQL tests and the mock-provider HTTP/MCP sequence
exercise the application, not real food deliveries or payments. Official
dataset hashes and exact IDs are unchanged. The offline official sample
benchmark has an existing 36/40 baseline in this environment; it is not a
claim of live provider performance, hidden test coverage, or any competition
ranking. No changes to checked-in benchmark results are included in this patch.

Final local validation using a clean, disposable database:

- Official catalogue validation, all ten migrations, seed-upgrade preservation
  and repeat seed, TypeScript typecheck and backend build: pass.
- Full general suite: 254 passed, 0 failed, 9 skipped (environment-dependent).
- Live-routing fixture suite: 30 passed, 0 failed, including the exact reported
  seven-turn sequence and an actual simulated delivered-order history.
- Deterministic MCP commerce benchmark: 40/40, zero observed constraint violations.
- Intelligence benchmark: 5/5 (violations not separately scored).
- Offline official natural-language benchmark: 36/40, unchanged from the
  v0.8.1 rerun. Two exact-dish tasks could not be fulfilled with the catalogue,
  and two other tasks did not meet the expected behaviour. Zero observed
  violations, not a guarantee for all inputs.
- No paid Groq request, live deployment, real payment or browser UI change was
  tested. The fixture integration uses the production HTTP and MCP code with
  a deterministic model fixture and the official dataset.
