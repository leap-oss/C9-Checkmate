# Model and backtest methodology

## Data status

| Input | Source | Status |
|---|---|---|
| Player champion pools (games, wins) | GRID `meta/rosters.csv` + `meta/games.csv` | Measured, as of the cutoff |
| Team Blue/Red side records | GRID `meta/games.csv` | Measured |
| First-phase ban targets, Blue first picks, last-pick role, first-rotation roles | Recorded pick/ban sequence in each GRID series file | Measured |
| Champion pairs | GRID `meta/rosters.csv` | Measured |
| Roster and role mapping | `src/data/team-roster-config.json` | Entered by hand (public knowledge) |
| Champion tactical attributes and tags | `src/data/champions.ts` | Entered by hand |
| Early-game `scenarioAssumptions` (lane-swap, objective and aggression indexes) | `src/data/team-roster-config.json` | Assumed, not measured; used only by the illustrative map scenario |

All measured values use one cutoff, 2026-09-27T22:30:11.955Z, immediately before Game 4 of series `3000374`, so the Game 4 case study never sees later results. The aggregate file `src/data/grid-team-aggregates.json` contains counts only; raw GRID tables and per-game rows stay outside Git. Player pools list up to 12 champions per player and cover each player's whole recorded history, including games for earlier teams.

## Comfort index and Fearless pool drop

- `comfortScore = round(45 + 30 * sqrt(games / mostPlayedGames) + 25 * (wins + 2) / (games + 4))`. It rewards repetition first and results second. It is an ordinal index for ranking a player's own champions, not a probability, and it is not calibrated against outcomes.
- The Fearless pool drop is `max(0, bestAvailableComfort - nextAvailableComfort)` after removing Fearless locks, bans and picks. Missing best/second champions use fallback scores of 42/40. A role is labelled critical when no champion remains, its best score is at most 64, or at most one champion remains; it is pinched at a drop of at least 14 points or two unavailable pool champions. A removal is suggested at a drop of at least 10 points. These thresholds are heuristics.
- Pool health uses the best available score relative to the player's top score, minus 9 points per unavailable pool champion, clamped to 12-100.

## Role assignment and recommendations

- Picks are assigned to roles by searching every assignment for the highest total fit: a champion the role's player has recorded games on scores 100 plus its comfort index, the catalog primary role 60, a listed flex role 40, anything else 0.
- A pick is only recommended if the resulting lineup leaves every Cloud9 pick in a role with non-zero fit. The score starts at the player's comfort index (45 when the player has no recorded games on the champion), plus 6 for the player's two highest-comfort champions, up to 8 for shared synergy tags, up to 8 for counter tags, and a Fearless denial bonus of `10 + 0.4 * drop` when the pick is also an opponent's best remaining champion (4 if the Cloud9 player has no recorded games on it).
- Ban recommendations rank the opponent's available pool champions for their open roles by `0.85 * comfort`, plus 12 for the two highest-comfort champions and `0.75 * drop` when the ban removes a best remaining champion with a drop of at least 14.
- The simulated opponent uses the same pools plus its measured tendencies (first-phase bans, Blue first picks, pairs, last-pick role). None of these weights are fitted. The ranking is evaluated in [Recommender backtest](#recommender-backtest).

## Draft estimate

With no picks, `evaluateC9WinProbability` returns 51.8% for Blue and 49.4% for Red. Those near-52/48 values are hand-set starting estimates, not measured match odds. With picks, the raw score is `50 + sideBonus + comfortEdge + synergyEdge + counterEdge + compBalanceEdge`, then clamped to 18–86%. `sideBonus` is +1.4 for Blue and −0.4 for Red; `comfortEdge` is 0.35 times the difference in average comfort scores (empty side defaults to 75; a pick with no recorded games for that player defaults to 66). Each synergy tag occurring at least twice contributes `(count − 1) × 1.8`; each counter-tag hit against an enemy synergy/archetype tag adds 1.7. Composition balance adds 2.2 for mixed damage or subtracts 3.5 otherwise at three or more picks, then adds 1.8 for engage ≥8, or subtracts 2.5 at five picks when engage is <6. These terms are not fitted to match outcomes, so the percentage is not calibrated.

## Fearless backtest cohort

`npm run backtest:grid` builds the cohort from event metadata and the official event/stage allowlist in `scripts/grid-backtest.mjs`. It requires `title=lol`, `finished=true`, `session_valid=true`, valid game timestamps and active roster rows. It requires at least two distinct valid games in a series, excludes series with any champion repeated in a later game, and applies the explicit `Playoffs` stage restriction to LEC Winter 2025. Games with the same start timestamp are evaluated as a batch before any picks from that timestamp enter the history. Prediction baselines also remove champions already selected in earlier games of that same Fearless series.

The current cohort contains **1,228 games, 447 series and 11,988 player-pick decisions** from 16 event formats. It spans 2025-01-15 through 2026-10-13. Official source URLs and per-event series/game counts are published in `src/data/backtest-summary.json`. Four formats are excluded because an official Fearless rule source was not verified: LCS Split 2 2026, LCS Split 3 2026, LEC Versus 2026 and LEC Spring 2026. LEC Winter 2025 contributes Playoffs only. LEC Spring 2025 is included based on its later official primer, which explicitly confirms Fearless in multi-game series. For LTA Split 2, the official phase format includes best-of-one and multi-game phases; the minimum-two-game filter excludes the best-of-one matches.

### Baseline results

Each observed baseline is scored on the same 11,988 decisions. The intervals are 95% Wilson intervals; the random baseline is an exact expected rate and has no interval.

| Baseline | Top-1 | Top-3 |
|---|---:|---:|
| Opponent's most-picked champion | 15.16% (1,817/11,988; 14.53–15.81%) | 36.60% (4,388/11,988; 35.75–37.47%) |
| Random from remaining previously observed champions | 0.84% expected | 2.52% expected |
| Highest smoothed historical win rate | 11.13% (1,334/11,988; 10.58–11.70%) | 29.40% (3,524/11,988; 28.59–30.22%) |

The win-rate baseline ranks champions by `(wins + 1) / (games + 2)` using only the player's prior picks. The random baseline samples uniformly in expectation from champion IDs seen in earlier games, after removing champions already picked in the current series. That pool is not a patch-specific legal champion pool.

## Recommender backtest

`npm run backtest:recs` (`scripts/backtest-recommendations.ts`) replays recorded picks of the profiled teams against the pick recommender.

- **Cohort.** The verified-Fearless series from the baseline cohort that include one of the six profiled teams (156 series). A team-game counts only if all five players match the roster mapping, which leaves 224 team-games and 1,120 pick decisions. Games are skipped for a missing draft record (3), a champion outside the catalog (64), a different lineup (159) or an unexpected draft order (19).
- **No lookahead.** For each series the profile is rebuilt with the cutoff at that series' first game, using the same game filter as the case study.
- **Replay.** Each recorded pick is scored with the real draft so far and the series' earlier picks Fearless-locked. A hit is the real pick being in the recommender's top 1 or top 3.
- **Opponent.** The real opponent is usually not profiled, so the recommender sees an opponent with no recorded pools. This tests the team's own pool, role safety, synergy and counter tags, but not Fearless denial against the opponent.
- **Baselines.** "Most played" ranks the open-role players' recorded champions by games played. "Random" is the exact expected rate over legal catalog champions for an open role.

| Method | Top-1 | Top-3 |
|---|---:|---:|
| Recommender | 10.45% (8.79-12.37) | 25.36% (22.90-27.99) |
| Most-played champion of an open role | 10.89% (9.20-12.85) | 26.43% (23.93-29.09) |
| Random legal champion | 1.95% expected | 5.84% expected |

When the real pick was one of the recorded champions of a player with an open role (852 decisions), hit rates are 13.73% / 32.86% for the recommender and 14.32% / 34.74% for the baseline. Per-team results are in `src/data/recommendation-backtest.json`.

**Reading.** The recommender is far better than chance but does not beat simply suggesting each player's most-played champion. Its value is role-safe lineups, Fearless denial and showing the evidence behind a suggestion, not predicting what teams pick. Real picks are also not necessarily the best picks. Cloud9 contributes no decisions (its LCS 2026 series have no verified Fearless rule source and its 2025 lineup differs), and T1, Gen.G and G2 supply 95% of them. Wilson intervals treat decisions as independent although picks within a draft are correlated.

## Limitations

- These are player-history baselines, not a backtest of CHECKMATE recommendations and not evidence of product lift.
- GRID metadata has game start times but no end times. Chronological ordering prevents future starts and batches equal timestamps, but cannot identify overlaps between different series.
- Wilson intervals treat picks as independent; repeated player and series observations make those intervals optimistic.
- The baseline does not model patch-specific availability, role, bans, pick order, champion matchup or tournament-specific draft constraints. The random pool is an observed-history proxy, not the legal draft pool.
- Event sources verify the published format for the named event/stage; the no-repeat check is a data-quality filter, not an independent rules source.

For local regeneration and the separate as-of seed details, see [GRID methodology](./grid-methodology.md). Official rule references are linked per event in the aggregate JSON; key sources include Riot's [2025 season announcement](https://lolesports.com/news/looking-ahead-lol-esports-2025), [2025 Fearless extension](https://lolesports.com/news/fearless-draft-takes-over-2025), [LEC format](https://lolesports.com/en-GB/news/2025-lec-season-changes-all-you-need-to-know), [LTA format](https://lolesports.com/en-US/news/introducing-league-of-legends-championship-of-the-americas), [LCS 2026 update](https://lolesports.com/news/lcs-2026-updates) and [LCS Promotion Tournament](https://lolesports.com/en-US/news/lcs-promotion-tournament-wsci).

## Weight tuning experiment

`npm run backtest:recs -- --tune` searches 108 combinations of four pick weights (most-played bonus 0/6/12, a games-played term 0/15/30/45, synergy 0/2/4 per hit, counter 0/2/4 per hit) on the oldest 70% of the series (109 series, 725 decisions) and then scores the best and the shipped weights on the newest 30% (47 series, 395 decisions), which the search never sees. Result in `src/data/recommendation-tuning.json`: the best training weights reached 25.9% top-3 in training, but on the held-out series they scored 24.8% against 25.3% for the shipped weights, and the most-played baseline scored 27.6%. A difference of one point on 395 decisions is within noise, so no weights were changed. Fearless denial and ban scoring are not exercised by this test (the real opponent is not profiled), so they were not tuned.

## Series length and Fearless lock rule

- The series can be Bo1, Bo3 or Bo5. The series ends after the last game and the pool-pressure table shows one column per game of the chosen length. Changing the length starts a new series (undo restores it). With Bo3 only two games of picks can lock champions before the last game, so pool pressure is much milder than in a Bo5.
- Lock rule `BOTH` (default): every champion picked by either team in an earlier game is locked for both teams. Rule `OWN`: a team is locked out of its own earlier picks only, so a champion the opponent used is still open to Cloud9. Bans are never locked by either rule. Which version a league uses differs by event, and this app does not check each event.
- Under `OWN` the opponent's pool pressure counts only the opponent's own picks. Share links store the length and the rule; links made before these options existed read as Bo5 with `BOTH`. Playbooks saved to the optional database do not store them yet and read as Bo5 with `BOTH`.

## Macro aggregates and replay statistics

See `docs/grid-methodology.md` for how `public/replays/macro.json` and the gold and XP series are built, and their limits.

