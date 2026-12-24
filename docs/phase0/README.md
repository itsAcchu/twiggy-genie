# Phase 0 — Architecture audit (2026-12-24)

**Decision: HOLD intelligence release; continue architecture work.** Existing commerce
and MCP behavior must be preserved. The most urgent demonstrated problem is live
provider reliability, not a lack of food embeddings or UI features.

Audited snapshot: `twiggy-genie-main.zip`, SHA-256
`cf76c66f5cb278a377ee5d3fc7fb32429464a622504e564843fc9e9561c1f95a`.
The archive does not contain Git metadata; this is not a claim about a deployed commit.

## Deliverables

- [Current architecture](CURRENT_ARCHITECTURE.md): actual execution paths and
  architectural boundaries.
- [Root-cause analysis](ROOT_CAUSE_ANALYSIS.md): ranked, source-backed risks,
  confirmed mechanisms, and experiments needed to establish causality.
- [Intelligence baseline](INTELLIGENCE_BASELINE.md): reproducible isolated
  commands, denominators, metrics and release gates.
- [Implementation roadmap](IMPLEMENTATION_ROADMAP.md): phased remediation,
  concrete contracts, regression coverage and acceptance criteria.

## Status

- [x] Inspect current agent, provider, dialogue state, retrieval, guardrails,
  transport and recorded evaluations.
- [x] Identify architectural failure modes and rank remediation.
- [x] Establish a baseline protocol and measurable acceptance gates.
- [ ] Run the baseline on the exact candidate revision with real Groq.
- [ ] Inspect live failure traces and manually judge recommendation quality.
- [ ] Verify external MCP clients and public HTTPS deployment.

This documentation-only patch does not fix runtime failures, change model
configuration, install dependencies, modify the official dataset, alter API
contracts or reset the database. The historical measurements below are taken
from the archive, not new execution. Docker and a real provider were not
available for a fresh integration run in the audit environment.

Read the baseline before implementing Phase 1. Do not claim production readiness,
95% live accuracy, or a competition ranking until the corresponding evidence exists.
