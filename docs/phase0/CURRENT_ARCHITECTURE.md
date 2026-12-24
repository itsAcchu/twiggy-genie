# Current architecture and trust boundaries

## Execution path

```mermaid
flowchart TD
  U[Next.js Genie chat] --> H[Authenticated POST /api/chat - SSE]
  H --> A[agent.ts - chatTurn]
  A --> M[Persisted conversation + profile + cart context]
  A --> R[Known dialogue routes and constraint extraction]
  R -->|Known action| X[Execution and outcome]
  R -->|Model-routed turn| L[Groq structured planner]
  L --> V[Plan validation and overrides]
  V --> X
  X --> C[Authenticated MCP client]
  E[External MCP clients] --> S[Streamable HTTP /mcp]
  C --> S
  S --> P[Commerce and policy checks]
  P --> DB[(PostgreSQL / Prisma)]
  X --> N[Verified outcome + optional Groq narrator]
  N --> G[Response checks / localized fallback]
  G --> U
  X --> M
```

Genie is an application with an LLM, not a trained proprietary model. The
catalogue is structured, live commerce state in PostgreSQL. External MCP
clients do not traverse the Genie planner and narrator. They share the MCP
and commerce boundary, where policy must be authoritative.

## Component inventory

| Area | Current source | Role |
| --- | --- | --- |
| Transport | `apps/backend/src/main.ts`, `apps/web/app/page.tsx` | Authenticated chat SSE, web stream parser and cart UI |
| Orchestration | `apps/backend/src/agent.ts` | Route selection, memory, MCP calls, outcomes, narration and persistence |
| Provider | `apps/backend/src/llm-orchestrator.ts` | Groq planning and text generation, fallback model selection, response checks |
| Dialogue | `dialogue-router.ts`, `live-dialogue.ts`, `intelligence.ts` | Exact routes, scope/selection, conversational constraints and pending decisions |
| Retrieval | `search-compiler.ts`, `catalog.ts`, `adaptive-recovery.ts` | Typed filters, search, catalogue facts, read-only recovery |
| Decisions | `dish-comparison.ts`, `meal-planner.ts` | Comparisons, meal plans and arithmetic |
| Commerce | `mcp.ts`, `commerce.ts`, `order-flow.ts`, `policy.ts` | Tool contracts, eligibility, cart, preview and order safety |
| Storage | `db.ts`, `packages/database/prisma/schema.prisma` | Durable account, catalogue, cart, orders and conversation state |
| Evidence | `turn-observations.ts`, `intelligence-metrics.ts`, `evals/` | Traces, offline and live evaluations |

Backend paths in the table are relative to `apps/backend/src/` unless otherwise
specified.

## What already works architecturally

- The official tool contract and authenticated MCP path exist. Preserve
  search_restaurants, get_menu, add_to_cart, view_cart, preview_order,
  place_order, track_order, cancel_order, and POST /api/eval/token.
- Code-level validation, user isolation, quote/version checks, high-value
  approval and preview confirmation are the correct foundation. They must
  remain authoritative for both Genie and external MCP clients.
- The agent already has typed constraints, active suggestion state, historical
  batches, focus/recommendation, pending decisions, price refinements and
  structured comparisons. Do not replace these with an unstructured transcript
  or an LLM-owned cart.
- There is existing deterministic and fixture-provider coverage plus live and
  held-out evaluation infrastructure. Reuse them.

## Where responsibilities overlap

The current chat turn combines routing, constraint extraction, validation,
tool I/O, dialogue transitions, localization and response generation. Known
routes may execute before the LLM; the LLM plan may then be overridden.
The offline path is useful as a separate deterministic benchmark but should
not become a second implicit live intent interpreter. A single typed decision
must describe the selected action regardless of which recognizer produced it.

The LLM is a probabilistic interpreter and narrator. It must have neither
authority to change hard constraints nor authority to claim a mutation
succeeded. Typed application state and MCP results own those facts.

## Non-goals

No migration to a vector database, multi-agent swarm, model fine-tuning,
new authentication system, new payment provider, or new front end in Phase 0.
Retain PostgreSQL and the existing commerce implementation. Consider semantic
retrieval only after measuring candidate recall against an exact structured
catalogue baseline.
