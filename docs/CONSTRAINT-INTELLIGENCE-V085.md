# v0.8.5 — Constraint and conversation reliability

This change targets the main application (3001). It does not alter the official
dataset, database schema, account preferences, cart policy, payment flow, or
the explicit confirmation requirement.

- Explicit chat budget revisions replace the chat cap, not the saved account
  limit. The original chat budget remains available for recall. Delivery fees
  are included. A new explicit cap clears the obsolete relative cheaper target.
- Exact delivery-limit statements, compact forms such as `30min delivery`
  and answers to a pending ETA clarification are understood locally. Other
  constraints survive. No alternative becomes authorized without consent.
- Search results are independently validated against the effective MCP
  arguments and account diet, allergens, and budget before cards or narration.
  A contradictory receipt is rejected, not quietly included.
- A higher-rating request uses the selected/recommended dish, or the highest
  rating of the previous batch, as the comparison baseline. A strict upgrade
  is required; a no-match response does not relax other constraints. Without
  a reference the request is interpreted as highest-rated eligible options.
- Recommendation explanations use refreshed catalogue facts. Ambiguous
  numbered reviews accept up to the existing 30-item listing limit, with
  price, delivery estimate and rating shown to distinguish offers. Normal
  recommendation cards use the existing distinct-dish grouping, while explicit
  listings and pagination retain distinct catalogue IDs.
- The current-chat order question reads only server-confirmed order IDs
  recorded by the chat since this upgrade, up to the most recent 100 per
  conversation. Account history is a separate, explicitly labelled read-only
  operation. Older chats without receipt metadata cannot prove attribution;
  they are not retroactively credited with orders. Receipt lookup is user-scoped.

Regression coverage: `tests/constraint-refinement-v085.test.ts` exercises
explicit edits, independent validation, clarification round-trip, order receipt
persistence and a database-backed Pune conversation. Run the complete test
suite as well as the live-router tests using isolated test data. The existing
Docker evaluation target includes Git for the publication guard; the production
runtime intentionally does not. Do not expose evaluation endpoints in production.

Manual reproduction in a fresh chat: My budget is ₹500 → Find spicy vegetarian
food without peanuts → I need delivery within 30 minutes → 30min delivery →
Actually, reduce my budget to ₹300 → Find something better rated → What was my
original budget? → What is my current budget? → Did you place any order?
Expect original ₹500, current ₹300 (or lower saved account cap), ETA at most
30 minutes, unchanged dietary protections and no current-chat receipt until
an explicitly confirmed order succeeds.
