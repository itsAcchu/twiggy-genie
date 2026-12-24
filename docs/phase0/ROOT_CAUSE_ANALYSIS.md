# Root-cause analysis

Priority is based on the audited source plus recorded evidence. Line numbers
are for the uploaded snapshot. A source-observed weakness is not proof that it
caused a particular live failure; use the discriminating experiments below.

| ID | Priority | Evidence | Finding |
| --- | --- | --- | --- |
| A01 | P0 | Recorded empirical failure | Live official benchmark: 1/40, with provider problems in 39 cases. |
| A02 | P0 | Source-observed | Provider fallback is per inference call, without a shared turn deadline. |
| A03 | P0 | Source-observed | Multiple routing and override stages can disagree about the user's action. |
| A04 | P0 | Source-observed | Conversation updates and commerce mutations do not form one atomic outcome. |
| A05 | P0 | Source-observed | The generic LLM quantity route asks a question instead of applying a supplied quantity. |
| A06 | P1 | Source-observed | Proposed restrictive constraints can become durable without explicit user evidence. |
| A07 | P1 | Source-observed | Recovery stops at the first verified proposal; incomplete probing is not exhaustive evidence. |
| A08 | P1 | Source-observed | Narration validation is partial and can reject natural but valid wording. |
| A09 | P1 | Source-observed | Chat SSE delivers final text after processing, rather than incremental generated text. |
| A10 | P0 | Historical evidence | Test counts and offline scores do not establish real-provider intelligence or release safety. |

## A01–A02: Provider reliability first

`VALIDATION.md`, "Transcript fixes and first live baseline", reports 37
provider-failure outcomes out of 40 official tasks, and 39 tasks with a
provider incident. It does not establish whether the primary cause is rate
limits, unsupported model IDs, credentials, upstream errors, or plan-schema
incompatibility. Do not blame dataset or model intelligence without traces.

`llm-orchestrator.ts:24–70,150–153` configures primary and fallback model IDs
using a single Groq client family. `withAvailableModel` tries a bounded list
sequentially for rate limits, transient provider errors or timeouts. Both
planner and narrator apply a 12-second timeout per model attempt; planner
schema retries and narrator validation retries add further work. The code does
not budget all attempts against one request deadline. A same-provider model
fallback can still share account quotas or outage conditions.

Provider error classification inspects the immediate error and limited cause
metadata; wrapped SDK exceptions may obscure the original status. Returned
usage does not fully expose per-attempt model, timing and failure details.
Some calls may fail before usage is known.

**Experiment:** run a capability probe for each configured model, then replay
one synthetic successful query at a time. Record the selected model, attempt,
HTTP status family, normalized failure, Retry-After where present, elapsed
time, usage known/unknown and stage. Compare planner-only, narrator-only and
end-to-end calls with the same fixtures. Separate auth/config invalid (no
retry), schema invalid (bounded repair/failover), throttling and transient
transport. Do not print provider secrets or raw exception bodies.

**Fix:** a single gateway with capability checks, absolute deadline, bounded
retry, provider-aware pacing, normalized telemetry, and a safe result when
inference cannot run. See Phase 1.

## A03–A05: Dialogue control and mutation semantics

`agent.ts:51–194,278–590,601–772,776–859` combines known routes, LLM plans,
post-plan overrides, constraint compilation, mutation gates, and an offline
path. `llm-orchestrator.ts:12–23` defines a flat action schema with many
optional fields and a separately written JSON schema. It does not enforce
all action-specific required/forbidden fields. An action may be valid to the
schema while unusable to the executor.

A concrete coverage gap: `intelligence.ts:64–72` recognizes particular
quantity wordings; `agent.ts:533–589` handles a known quantity route, but the
LLM-routed `case 'quantity'` at 731–732 asks "Which dish and how many
portions?" even if a plan contains a resolved quantity. Recent changes may
already handle the exact old transcript phrase "Make it two"; test paraphrases
before claiming it is still broken.

`agent.ts:60–62,69–142` uses an optimistic conversation update and emits
result text before awaiting persistence. Commerce tools can have succeeded
before a dialogue-state conflict or transport loss. This is a potential
inconsistent/outdated client view, not a reproduced duplicate order.
Preserve DB/MCP idempotency and confirmation gates; do not retry mutations
blindly.

**Experiment:** trace known-route candidate, raw LLM plan (redacted), final
action, resolved entity and pending decision before/after. Run "make it two",
"double that", "add the best one", "yes" after a search change, and "yes"
after a valid preview. Include concurrent tabs, lost transport and stale
cart versions. Independently inspect cart/order state.

**Fix:** typed discriminated actions and one state transition owner.
Distinguish search-only consent, selection, quote, cart mutation and order
approval; validate the current focus/quote and postcondition before claiming
success. If commerce already committed, reconcile the response from the
authoritative state instead of repeating the write.

## A06: Constraint memory needs provenance

`intelligence.ts:111–127` maintains live and sticky constraints, original
budget and relative cheaper-than objective. It may reconstruct context from
previous messages if stored state fails validation. `search-compiler.ts:130–146`
checks evidence for numeric constraints, but can merge a stricter
model-proposed diet and proposed allergen exclusions without corresponding
explicit user text. This can produce false empty results by over-filtering.
It is not evidence that hard diet or allergy protections are relaxed.

**Experiment:** inspect every persisted field after initial discovery,
spice change, lower price, correction, unrelated help, and a new search.
Compare actual profile restrictions to task restrictions, and compare the
compiled query to an authenticated exact-match control.

**Fix:** preserve typed provenance (profile, explicit turn, confirmed change,
or inferred soft ranking). Only validated user-supported changes alter
durable constraints; unknown allergy requests fail closed. Keep original
budget separate from cheaper-than threshold, and clear obsolete query terms
without clearing safety protections.

## A07: Candidate retrieval and recovery

`adaptive-recovery.ts:13–45` generates bounded read-only probes and stops
after the first verified proposal. Failed probes can yield no usable result.
The first valid relaxation need not be the best alternative. Absence of a
returned option is not equivalent to proving that all alternatives are absent.
Recovery consent is correctly distinguished from ordering at 49–55.

**Experiment:** compare candidate IDs and totals against exact SQL/catalogue
controls for fixed time, city, diet, allergens, prep/travel ETA and full
delivery-inclusive budget. Log per-filter counts, query terms and probe
outcome (matches, verified empty, failed/inconclusive). Measure recall of
dish aliases, multilingual names and variants on held-out inputs.

**Fix:** typed filters first; add lexical alias matching and ranking inside
eligible results. Evaluate bounded alternatives by user preference and
minimal deviation; only propose changes supported by verified rows. Never
relax saved safety constraints. Embeddings are optional after a demonstrated
semantic recall deficit; they cannot repair provider throttling or lost
dialogue context.

## A08–A09: Grounding and perceived responsiveness

`llm-orchestrator.ts:73–153` supplies extensive narrator rules and uses
regex checks, language validation, a global allowed-number set and some
specific cart/recommendation checks. Numeric membership alone cannot prove
that a value belongs to the correct dish or field. Exact name/wording checks
may reject natural localized paraphrases. A failed renderer may fall back to
existing deterministic text or a generic error (`agent.ts:69–142`).
The correct aim is natural wording for verified outcomes, not eliminating
all deterministic safety/error text.

`main.ts:91–93` owns SSE completion and generic sanitized errors.
`agent.ts:69–142` emits final narrative after composing it, while tool events
may be emitted earlier. `apps/web/app/page.tsx:43,123+` parses streams and
uses an AbortController for chat. Heartbeat/deadline and terminal-state
behavior need explicit tests; do not diagnose a screenshot as a provider
failure without checking SSE and server traces.

**Experiment:** capture timestamp of request acceptance, first SSE event,
first useful content, execution completion, narration completion and done.
For each reply check dish ID/price/ETA/rating associations, mutation truth,
language and whether the final question matches the pending state.
Distinguish provider failure from response-verification rejection, transport
interruption, database contention and genuinely empty results.

**Fix:** structured evidence/outcome, field-aware validation and natural
narration; keep prices, cart and confirmation as verified UI data. Use
progress from real completed stages, bounded provider deadlines and
terminal error status. Never stream unverified transaction-success claims.

## A10: Evidence gap

The deterministic scores and local fixture passes are valuable safety and
engineering signals. They cannot substitute for the actual model/provider
path. An old transcript is evidence of a past behavior, not a reproduction
on this archive. See the baseline for the exact experiments before declaring
any runtime root cause resolved.
