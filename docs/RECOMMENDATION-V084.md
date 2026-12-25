# Genie v0.8.4 — recommendation quality

Changes are limited to chat recommendation and read-only search paths. There
are no database migrations, official dataset edits, changes to payment or
confirmation rules, or a second application port.

- Value: sample at most 30 offers from each of the rating, delivered-price,
  and ETA orders; deduplicate by exact dish ID. Score relative delivered
  price (38%), catalogue rating (35%), and relative ETA (27%). This is a
  bounded shortlist, not a guarantee of the global best value. A personal
  recommendation rechecks the displayed candidates and explains the actual
  trade-offs without generating speculative claims about delivery.
- Similar/faster: use a current focused/recommended dish (or a single
  current option). Require strictly faster estimated delivery, same diet
  category, and same base name or conservative inferred dish family.
  Keep the user's existing hard constraints. No unrelated fallback is
  silently substituted; ask for a reference when ambiguous.
- Affordability: prefer lower delivered prices within the existing budget;
  for texture requests, prioritize likely crisp names and sort by price
  within each confidence group. Crispness is not verified.
- Novelty: continue excluding delivered-order dish variants; prefer names
  not recently suggested within retained conversation history. History is
  bounded, not a permanent dislike or complete lifetime record.
- Personal recommendation: keep the existing cards and recommendation
  reference; do not emit a duplicate card grid for the direct English
  personal-recommendation request. All additions still require explicit
  selection and backend revalidation.

## Regression

```sh
pnpm validate:data
pnpm typecheck
pnpm test
pnpm eval:commerce
pnpm eval:intelligence
```

The integration portion in `tests/recommendation-v084.test.ts` runs only
against an isolated test deployment with a seeded catalogue and the eval
token endpoint enabled. Set `GENIE_ROUTER_TEST_BASE_URL` to that deployment's
base URL. Never enable test-mode token issuance in production. The test
validates read-only tool calls, active option grounding, and unchanged cart
and order history. No real provider key is needed for those deterministic
routes; an unavailable provider must not be treated as a passing live-model
evaluation.
