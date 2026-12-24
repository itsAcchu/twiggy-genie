# Security and limitations

Threat model: malicious or mistaken assistants, hostile catalogue text, cross-user IDs, stale or reused previews, conflicting diet/allergens, budget overflow and concurrent checkout.

Controls: typed input/output schemas, random opaque bearer tokens hashed at rest, scrypt passwords, per-user scopes, limited token lifetime, API rate limits, server-side validation at cart changes/preview/place, fail closed on incomplete allergen data when relevant, stateless MCP auth, serialized transactions and unique confirmation-to-order relationship. Confirmation replay and cross-user access are exercised by remote MCP tests.

A deterministic security-intent layer refuses recognized cross-user/privacy, secret, privilege, budget, dietary, confirmation, price and closure bypass attempts before model or MCP calls. It is not the enforcement boundary: server policy and transaction checks are always authoritative. Refusal clears pending conversational confirmation without mutating the cart.

No trust is placed in arbitrary restaurant text: descriptions are stored but excluded from MCP result schemas. No credentials or user contact details are sent to Groq; only needed profile constraints and order history summaries.

External MCP clients are responsible for genuine human consent on normal orders, since preview IDs alone cannot prove a human interaction. A separate high-value approval endpoint is not advertised as an MCP tool. Browser approval and Genie chat enforce an extra confirmation above ₹2,000. A bearer token inherently grants its holder the corresponding API privileges; production-grade proof-of-human approval would require stronger separate-channel authentication.

Limitations: free-host cold starts, finite LLM quota, simulated data/ETA, no verified real-food cross-contact, Razorpay test checkout only, optional Google OAuth with live verification pending, no universal external-client OAuth compatibility guarantee. Tokens in sessionStorage need further hardening for a real payment service. Authentication/authorization and frontend browser E2E testing must be expanded before real deployment.


Meal planning is read-only. The new atomic meal-add operation trusts neither client prices nor model-selected quantities without server revalidation; it checks current eligibility and compares the expected cart version, total and ETA in the same transaction. Genie permits selecting only recent server-issued choices, then requires the existing preview/confirmation flow, including high-value approval. The added tools never place orders. Telemetry is account-scoped, aggregate-only and does not include prompts, tool arguments, credentials or order contents; recorded benchmark results are public synthetic test data.


Dashboard observability is scoped to the authenticated account. Time filters do not change authorization. Detailed metrics count recognized chat refusals and codes returned by the authenticated MCP client, not arbitrary model text, all external MCP/REST traffic, or proof that every attack was detected. The process-local active trace map is bounded and cleared when a turn finishes; no private messages, model reasoning, tool arguments/results or credentials are recorded. Benchmarks are public synthetic evaluation summaries, with transcripts excluded from dashboard exports.
