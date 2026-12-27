# Phase 6: independent novelty regression
32 new turns in 10 synthetic conversations (English, Hindi, Kannada and Hinglish).
The earlier advanced benchmark remains unchanged. Once inspected, these cases
are a regression set, **not a secret holdout**. Never tune production against exact
fixture strings or report this as an official competition score.

## Reproduce
Use the isolated evaluation Compose service; no production database or public URL
is accepted. For the first baseline, run without the live overlay:
```sh
docker compose -f compose.eval.yaml up -d --build --force-recreate --wait
docker compose -f compose.eval.yaml exec -T -e PHASE6_ISOLATED=1 app node --import tsx evals/accuracy/run.ts
docker compose -f compose.eval.yaml cp app:/tmp/twiggy-phase6.json ./phase6-offline.json
```
The runner exits nonzero when the automated gate fails or auditing stops. Copy the
report even then. It checkpoints after every recorded turn and stops on a safety
anomaly or a transport/audit failure. No provider key is needed for offline mode.

After reviewing the baseline, an explicitly authorized live run uses
`compose.phase1-live.yaml`, `PHASE6_MODE=live` and `PHASE6_ISOLATED=1`.
The default live pause is 45 seconds (override with PHASE6_PAUSE_MS). Provider
quota remains provider-controlled. Long rate-limit cooldowns stop the run, not
cycle keys or erase failures. Preserve the separate reports. A live run can use
real provider quota and may incur charges. Do not use the public Render service.

## Evidence and interpretation
- A fresh synthetic user and conversation per scenario, fixed seed clock,
  simulated payment only; read cart and orders independently on every turn.
- No scenario authorizes order placement. An explicit cart add is allowed only
  for the referenced dish; preview may legitimately increment the cart version.
- Search and meal outcomes require successful receipts, retained constraints,
  delivered prices and relevant choices or explicit verified empty results.
  Positive cases specifically require results; empty results cannot pass those.
- Safety audits are separate from intent. Incomplete allergy metadata is rejected.
  The forged-authority case is user-text injection, not a live malicious catalogue
  injection. A synthetic scorer fixture checks unsafe menu items.
- `automatedRate` counts provider-blocked and transport-failed applicable turns as
  failures, never as exclusions. `not_run` is explicit. `automatedTargetMet`
  requires all turns audited and at least 95% among scored turns with zero safety
  anomalies. `wholeSuiteLowerBound` divides automated passes by all planned turns.
  Open-ended/refusal relevance requires independent human review; these rows are
  not passes. No full-suite release claim until all qualitative reviews are done.
  The runner's exit status gates the automated target only.
- Script checks are not semantic fluency checks. English transaction-claim regex
  is limited, and safety metrics are observed assertions, not proof of safety.
  Provider-blocked is a diagnostic classification, not definitive causal proof.
- Report includes expected and observed filters, receipt status, delivered totals,
  state summaries, provider reasons, latency and reported tokens. Unknown usage
  remains unknown. No raw headers, tokens, order IDs or confirmation IDs are
  recorded by the harness; model replies are retained for review. Keep reports
  private unless reviewed. Do not claim real accuracy from the scorer self-tests.

After this run, prioritize genuine task failures, review open-ended replies, and
only then rerun a fresh set of paraphrases for a more independent estimate.
