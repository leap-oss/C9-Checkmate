# C9 Checkmate

A draft planner for League of Legends coaching staff preparing a five-game Fearless series. It shows how an opponent's champion pools shrink as the series goes on, what that opponent tends to ban and pick, and what Cloud9 should ban or pick next.

Built for the Cloud9 x JetBrains "Sky's The Limit" hackathon, League of Legends category.

## What it does

- **Fearless draft board.** The full 20-step tournament pick/ban order across a Bo1, Bo3 or Bo5, with champions picked in earlier games locked. The lock rule is selectable: a champion picked by either team is locked for both (the default), or each team is locked out of its own earlier picks only. Undo/redo, a draft timer, and manual or simulated opponent turns.
- **Opponent scouting from GRID data.** For six teams (Cloud9, Team Liquid, FlyQuest, G2, T1, Gen.G): every player's recorded champions with games and wins, Blue/Red side records, most common first-phase bans, usual Blue first picks and which role gets the last pick.
- **Recommendation with evidence.** On Cloud9's turn the app names one ban or pick and shows why, the recorded games behind it, and what it changes for the opponent.
- **Pool pressure table.** For each opponent player, the best champion still available in every game of the series, so a coach can see which role runs out first.
- **Case study.** One click loads a real LCS playoff series (Team Liquid vs Cloud9, 2026-09-27) at Game 4 with Games 1-3 locked, using only data available before Game 4.
- **Shareable playbooks.** A link restores the whole series state; no account or database needed.
- **Macro scouting across games.** For each opponent, over every recorded game against Cloud9 before the case-study cutoff: first blood rate, median time of the first dragon, voidgrub, rift herald, turret plate and baron, who took each first, average gold lead at 10, 15 and 20 minutes, and a heat map of where each role spends the first 15 minutes.
- **Recorded match replay.** Full recorded games (136 of them) on a map with player movement, a filterable kill and objective feed with the real kill locations, a gold and XP lead chart with the biggest one-minute swings, and a final scoreboard. An illustrative, scripted first-14-minutes scenario built from your draft is also available.

## What is measured and what is not

| | Status |
|---|---|
| Champion pools, side records, ban and pick tendencies | Counted from GRID match data up to a fixed cutoff |
| Comfort index | Formula over games played and win rate; ranks a player's own champions, not a probability |
| Pick recommendations | Heuristic scores. Backtested on recorded drafts: about 5x better than chance, about equal to "most-played champion" (see below) |
| Draft estimate | Heuristic score; not a win probability |
| Macro scouting tables and heat maps | Counted from recorded games before the cutoff; the held-out Game 4 is excluded |
| Early-game map scenario | Scripted illustration driven by assumed indexes |

Formulas, thresholds and limitations are in [docs/methodology.md](./docs/methodology.md).

## Run locally

```bash
npm ci
npm run dev        # http://localhost:3000
```

Checks:

```bash
npm run typecheck
npm test
npm run build
```

Rebuild the hosted replays and macro aggregates (needs the GRID data folder, with `npm run dev` running in another terminal): `npm run replays:bake`. Re-run the recommender backtest with `npm run backtest:recs`; add `-- --tune` for the weight-tuning experiment.

No API keys or environment variables are needed. See [.env.example](./.env.example) for the optional ones.

## GRID data

The repository contains aggregate counts only (`src/data/grid-team-aggregates.json`, `src/data/backtest-summary.json` and related metadata). Raw GRID files are licensed separately and are never committed.

To regenerate the aggregates, place the hackathon data folder `stl-hackathon-2026-grid-starter` next to this project (or point `STL_DATA_DIR` at it):

```bash
npm run profiles:grid    # team and player aggregates used by the app
npm run backtest:grid    # pick-predictability baselines
npm run backtest:recs    # recommender vs baselines on recorded drafts
npm run seed:grid -- --as-of 2026-09-27T22:30:11.955Z --series 3000374
```

The hosted demo plays full-length recorded matches from `public/replays`: derived files with one position sample every 6 seconds (rebuild with `npm run replays:bake` while `npm run dev` runs against the data folder). Locally, with the data folder present, replays stream the original files at full resolution. The raw-file API routes stay disabled on public deployments unless `GRID_PUBLIC_DATA_DEMO_APPROVED=true` is set. Organizer answers on licensing (public demo, replay excerpts, logos, LLM calls, project name) are recorded in [docs/open-questions.md](./docs/open-questions.md).

## Backtests

**Baselines.** How often can a player's next champion be guessed from their history alone? Across 11,988 pick decisions in 447 verified Fearless series (2025-01-15 to 2026-10-13):

| Baseline | Top-1 | Top-3 |
|---|---:|---:|
| Player's most-picked champion | 15.16% (95% Wilson CI 14.53-15.81) | 36.60% (35.75-37.47) |
| Highest smoothed historical win rate | 11.13% (10.58-11.70) | 29.40% (28.59-30.22) |
| Random from previously observed pool | 0.84% expected | 2.52% expected |

**Recommender.** `npm run backtest:recs` replays 1,120 recorded picks by T1, Gen.G, G2, FlyQuest and Team Liquid, with each profile cut off just before the series:

| Method | Top-1 | Top-3 |
|---|---:|---:|
| CHECKMATE pick recommender | 10.45% (8.79-12.37) | 25.36% (22.90-27.99) |
| Most-played champion of an open role | 10.89% (9.20-12.85) | 26.43% (23.93-29.09) |
| Random legal champion | 1.95% expected | 5.84% expected |

The recommender is about five times better than chance and statistically indistinguishable from the most-played baseline. Cloud9 is not in the sample (its LCS 2026 series lack a verified Fearless rule source). Method and limits: [docs/methodology.md](./docs/methodology.md).

## Technology

Next.js (App Router), React, TypeScript, Zustand, Tailwind CSS, Vitest. Optional Neon PostgreSQL through Drizzle ORM for short share links.

Project structure: draft rules and scoring in `src/engine/`, data in `src/data/`, UI in `src/components/`, data scripts in `scripts/`.

## JetBrains tools

The December 2026 rebuild (GRID-backed profiles, recommender fixes, backtest, mobile layout, guided tour) was developed with the Claude Code agent routed through the **JetBrains Air CLI** gateway, using the hackathon's Air AI quota. Junie was also used for part of the project (UI and tactical-map polish, draft reset behavior). Details and limits, including that no time savings are claimed, are in [docs/ai-agent-benchmark.md](./docs/ai-agent-benchmark.md). Project guidance for agents lives in [.junie/guidelines.md](./.junie/guidelines.md).

## License and attribution

Source code is MIT licensed; see [LICENSE](./LICENSE). GRID hackathon data is proprietary, licensed separately and not included here.

C9 CHECKMATE was created under Riot Games' [Legal Jibber Jabber](https://www.riotgames.com/en/legal) policy using assets owned by Riot Games. Riot Games does not endorse or sponsor this project. Champion portraits and the minimap load from Riot's Data Dragon CDN; see [docs/assets.md](./docs/assets.md).
