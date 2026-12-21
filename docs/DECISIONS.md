# Engineering decision log

- PostgreSQL only: no distributed data synchronization for 3,000 dishes; native FTS, trigram and JSON suffice.
- Stateless MCP: no server-memory session assumptions across cold starts.
- Official MCP client + AI SDK tool adapter: avoid incompatible @ai-sdk/mcp and AI SDK major versions; actual transport still used rather than direct backend calls.
- Opaque high-entropy bearer tokens and scrypt rather than the originally proposed JWT/Argon2id: immediate revocation and fewer runtime dependencies.
- Plain responsive CSS rather than installing shadcn/Tailwind: faster MVP UI delivery with functional accessible controls.
- Single production image serving static frontend: one origin and one free compute service; local PostgreSQL uses Compose.
- Official data only: the original generator was replaced with the organizer catalogue adapter. Original IDs, allergen and closure flags, and all 40 intents are preserved; raw hashes are validated.
- Confirmation: five-minute expiry and cart fingerprint; atomic consumption. LLM is never given Genie's write-order tool.
- Evaluation: direct MCP fixtures and original natural-language tasks are separate suites. Latest local intent results use deterministic agent routes and a rule-based judge, not unrestricted LLM accuracy.
- Agent routing: normalize supported multilingual phrases independently of reply language, route security and clarification before food discovery, and use read-only or transactional MCP based on intent. The parser is intentionally bounded.
- Unavailable exact dish: keep original evaluation failures honest; offer eligible same-quantity alternatives without silently changing the order.
