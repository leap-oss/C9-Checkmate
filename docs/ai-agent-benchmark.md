# AI workflow evidence status

This file is a status note, not a benchmark result. The repository has Junie guidance in `.junie/guidelines.md`, but no dated task log, controlled baseline, elapsed-time measurements, failure log or independent review sufficient to substantiate claims about Junie's accuracy or time saved. Do not use the earlier draft benchmark matrix as empirical evidence.

Parts of this codebase were written and checked with non-JetBrains coding agents (Codex and Claude Code). Those sessions do not count as Junie experiments, and no claim is made here that Junie authored or verified that work.

## Evidence to collect before making a benchmark claim

For each real task, record:

| Field | Record |
|---|---|
| Date and tool/version | Exact IDE, Junie/Air version and model if shown |
| Task | The issue and acceptance criteria before the run |
| Conditions | Repository revision, tests, permissions and whether a human edited the result |
| Prompt and output | Store a redacted prompt and patch link; never include GRID data |
| Verification | Tests/build, review findings, defects and corrections |
| Time | Wall time and active human time, with start/stop method |
| Baseline | A comparable task completed without the agent, if making a comparison |

Report failed tasks and human corrections as well as successful ones. Do not estimate time saved from memory. GRID data must not be sent to an AI tool unless its terms satisfy the data license and any available training/retention opt-outs are enabled.
