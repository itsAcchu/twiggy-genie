# Genie checkout intelligence v0.8.6

Incremental update after the v0.8.5 constraint-intelligence patch. No schema migration,
dataset changes, dependency changes, new services or additional public ports.

## Checkout and tracking contract

- An exact confirmation of a current verified preview retains existing one-time
  confirmation, cart fingerprint, budget, allergen and high-value checks.
- Explicit confirmation without an active preview (including after decline or
  expiry) generates a fresh review only. A separate confirmation is required.
  A bare yes without a pending checkout/decision does not place an order.
- Declining or superseding chat checkout revokes the unused, unpaid prior
  preview in the same transaction as updating conversation state. Established
  Razorpay payment records keep their existing verification/reconciliation path.
- The web client clears the checkout controls when the server closes a preview.
- Tracking prefers verified order receipts recorded in this conversation.
  With an unplaced cart and no current-chat receipt, generic tracking explains
  that checkout is not complete; explicit latest-order tracking uses the account.
- The singular last-order question returns only the newest account receipt,
  while order history remains available separately.
- Quantity-over-budget alternatives are verified, read-only replacement
  quotes at the requested quantity and current cart constraints. No automatic
  cart replacement or add-to-cart option is issued.

## Regression checks

Use the evaluation image for tests (it includes Git for the publication-guard
test). Keep the production application on port 3001. A standalone test image
runs unit tests; database-dependent checks are skipped without a test API.

```sh
docker compose up -d --build
docker compose exec app pnpm validate:data
docker build --target evaluation -t twiggy-genie-test .
docker run --rm twiggy-genie-test pnpm test
```

For database-backed tests, run the isolated evaluation compose service without
publishing any host port. A unique project name avoids the production database.

```sh
docker compose -p twiggy-genie-v086-check -f compose.eval.yaml run --rm --build app sh -c '
  pnpm db:migrate && pnpm db:seed || exit 1
  node dist/apps/backend/src/main.js & api=$!
  trap "kill $api 2>/dev/null || true" EXIT
  for i in $(seq 1 60); do
    node -e "fetch(process.env.TEST_BASE_URL+\"/health/ready\").then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))" && break
    sleep 1
  done
  pnpm test
'
docker compose -p twiggy-genie-v086-check -f compose.eval.yaml down -v
```

The database-backed checkout test needs a disposable seeded database and test
API with evaluation tokens enabled, not a production account.
Set TEST_BASE_URL or GENIE_ROUTER_TEST_BASE_URL in that test environment.
The test covers decline/replay, stale preview recovery, quantity quotes,
session-vs-account receipt tracking and confirmed order placement.
