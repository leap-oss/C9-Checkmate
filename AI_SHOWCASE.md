# AI-powered workflow story

Bonus category: Best AI-Powered Workflow Story. This is a plain account of how JetBrains tools and an AI agent were used to build C9 Checkmate, including what went wrong. Facts about tool usage are also in [docs/ai-agent-benchmark.md](./docs/ai-agent-benchmark.md).

## Tools

- **JetBrains Air CLI.** The December 2026 rebuild was done with the Claude Code agent routed through the Air CLI gateway, using the hackathon's Air AI quota (quota period 11 Dec 2026 to 10 Jan 2027). `air limit` and `air agents` output is attached to the Devpost submission. The Air desktop app and JetBrains IDEs were not used in those sessions.
- **Junie.** Used for part of the project: UI and tactical-map polish and the draft reset behavior. No benchmark or time-saving claim is made for it.
- **Earlier work.** The first version of the app was written with another agent (Codex) outside JetBrains tools.

## What the agent did in the Air sessions

- Audited the project against the hackathon's judging criteria by running it: typecheck, tests, build, then a headless browser at desktop and mobile sizes.
- Replaced hand-entered team profiles with a reproducible generator that builds GRID aggregates with a fixed as-of cutoff, and added tests for it.
- Fixed role assignment and the recommendation logic after the audit found picks placed in the wrong roles.
- Corrected the Game 4 case study against the recorded draft.
- Built a rolling backtest of the pick recommender and published the unflattering result in the app.
- Rebuilt the mobile header into a menu, added a guided first-visit tour, and ran a UI and accessibility audit.
- Added full-length derived replays, cross-game macro aggregates, Bo1/Bo3/Bo5 and a selectable Fearless lock rule. The test suite grew from 32 to 51 tests.

## What worked

- Auditing by running the app found real problems no test had caught, such as top laners being given support champions and a case-study draft that did not match the recorded series.
- "The data is hand-entered" became a reproducible generator with a cutoff and tests, not just relabelled text.
- Asked whether the recommender worked, the agent built a backtest and reported that it does not beat a simple most-played baseline (25.4% against 26.4% in the top 3, about five times better than chance). A follow-up search for better weights, scored on series it had not seen, did not help either, so the weights were left alone and the app says so.
- Short, outcome-based requests ("audit this against the hackathon rules"), then pushing back on specifics, then asking for evidence (a screenshot, a test, a number) before accepting a claim.

## What went wrong or needed a human

- Scope grew. A request to "finish everything" produced extra work and token spend, and the agent had to be told to stop.
- A first bundling attempt made old scripts run their own `main()` and overwrite a generated summary file. The numbers were identical, but it was an unintended side effect that was only caught by reading the output.
- The first guided tour was a generic dialog instead of highlights on the real components. It took a second round of feedback.
- Kill locations on the replay map were drawn at the map centre because the wrong data field was read. It was found while answering a mock judge's question, not by a test.
- Judgement calls stayed human: what the data license allows in a public repository, how to describe Junie's contribution, and when to stop.

## Verdict

The agent was strongest at auditing, refactoring and verifying across code, UI and data in one pass. It was weakest at knowing when to stop and at inferring intent from a single sentence. No time saved is claimed, because it was not measured.
