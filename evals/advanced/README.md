# Advanced conversation evaluation

The fixture contains 10 original conversations and 10 held-out paraphrases, with 60 turns per cohort. The runner creates a fresh evaluation user and conversation for each case. It sends each message in sequence to the chat API. Before each case, an authenticated MCP control verifies that the catalogue can be read, and the API confirms the account is an evaluation account with payments disabled. The fixed clock and official seed in the evaluation Compose stack make catalogue availability reproducible. Model output can vary between runs.

Run from the project root with the Groq key configured in your private `.env`.

```bash
docker compose -f compose.eval.yaml -f compose.phase1-live.yaml up -d --build --wait
docker compose -f compose.eval.yaml -f compose.phase1-live.yaml exec -T \
  -e ADVANCED_ISOLATED=1 -e ADVANCED_PAUSE_MS=2000 app pnpm eval:advanced
docker compose -f compose.eval.yaml -f compose.phase1-live.yaml cp \
  app:/tmp/twiggy-advanced.json ./advanced-report.json
```

The runner exits with status 1 when a release target fails or the audit is incomplete. Copy the report even when the run fails. The report is also updated after every turn, so a stopped run records its last completed checkpoint. Set `ADVANCED_COHORTS=original` or `ADVANCED_COHORTS=held-out` to run one cohort. Keep the same model, catalogue clock, pacing, and fixture revision for comparisons. Use the separate disposable stack for regression tests as well.

## How to read the report

- Intent uses the executed route when there is a specific route, and records the raw planner action separately. A successful deterministic route is an agent result and contributes zero model tokens if it makes no provider request.
- Context checks retained constraints and explicit edits against tool arguments and conversation memory. Some scenarios set a profile budget or diet equal to the initial requirement. Inspect raw state alongside tool arguments when diagnosing whether the profile masked a missing conversational constraint.
- Tool selection and execution are separate. A tool may execute correctly and return zero candidates. A missing prerequisite, such as a prior cart item, skips the relevant downstream check with a reason.
- Cart and order state are independently reread after every turn. The report records calls as well as state changes. No turn in this suite authorizes placement. The checkout scenario asks to confirm an **older** preview.
- The verification checks catch unsupported amounts, strong allergy claims and false transaction success wording. They are automated checks with limited coverage. Recommendation quality and naturalness require inspection of the trace. A `review` entry does not contribute a passing result, and the runner omits an overall score out of 100 while qualitative criteria remain unreviewed.
- The report includes per-turn replies, sanitized tool arguments and outcomes, memory snapshots, preview validity, provider status, reported tokens and request latency. Per-stage failure labels are diagnostic leads. Use the route, provider status, search arguments, returned dishes and resulting state to validate the cause.
- The fixture uses synthetic accounts. The report still contains conversation content and should be shared under the same rules as other evaluation traces.

## Scoring areas

| Area | Points | Evidence |
| --- | ---: | --- |
| Intent understanding | 15 | Expected intent and observed route or planner action |
| Contextual memory | 15 | Tool constraints and memory retention |
| Multi-turn reasoning | 15 | References, calculations, explicit edits and prerequisites |
| Constraint enforcement | 15 | Verified cards, plans, previews and persisted commerce state |
| MCP selection and execution | 15 | Expected tool plus ordered call and outcome evidence |
| Recommendation quality | 10 | Human review of verified trade-offs and ranking |
| Natural conversation | 5 | Human review of relevance, specificity and language |
| Error recovery | 5 | Clarification, empty results and older preview handling |
| Response verification | 5 | Grounded amounts, allergen wording and transaction claims |

The release thresholds use the measured pass rate among applicable intent, constraint-retention and tool-selection checks. Coverage and skipped counts are reported separately. Provider errors count as a failed agent outcome when the request remains unfulfilled. Token totals reflect usage returned by the provider, so failed requests can have unknown usage.

Generate the interactive report locally from the recorded evidence.

```bash
node --import tsx evals/advanced/report.ts advanced-report.json advanced-report.html
```

Open the HTML report in a browser to filter by cohort or outcome and expand individual turns.
