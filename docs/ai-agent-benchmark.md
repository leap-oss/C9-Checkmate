# AI workflow evidence status

This file states which tools were used and what has and has not been measured.

## Tool usage statement

- **JetBrains Air.** The development sessions that audited, rebuilt and tested this project in December 2026 ran the Claude Code agent through the JetBrains Air CLI gateway, consuming the hackathon's Air AI quota (quota period 11 Dec 2026 to 10 Jan 2027; `air limit` output is attached to the Devpost submission). This is the developer's statement. The Air desktop app and JetBrains IDEs were not used.
- **Junie.** `.junie/guidelines.md` exists, but no Junie sessions are claimed.
- **Earlier work.** The first version of the project was written with other agents (Codex) outside JetBrains tools.
- **What was done in the Air sessions.** Replaced hand-entered team profiles with GRID aggregates and a reproducible generator, fixed role assignment and the recommender, corrected the Game 4 case study against the recorded draft, added the rolling recommendation backtest, rebuilt the mobile header, added the first-visit tour, and grew the test suite from 32 to 40 tests.
- **Not measured.** No controlled baseline or time measurement exists, so no time-saved or accuracy claim is made for any agent.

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
