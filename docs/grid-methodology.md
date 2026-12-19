# Data and model methodology

## Current status

Team profiles are built from GRID aggregates with the same as-of cutoff as the Game 4 case study (2026-09-27T22:30:11.955Z, just before Game 4 of series `3000374`). `npm run profiles:grid` writes `src/data/grid-team-aggregates.json`; `src/data/team-profiles.ts` joins it with the roster mapping in `src/data/team-roster-config.json`. See [methodology.md](./methodology.md) for what is measured and what is assumed.

The scripts produce aggregate counts only. `.local-grid/` is ignored by Git and the full GRID dataset must remain outside this repository.

## Reproducing metadata reports

Place the data starter beside this project, or set `STL_DATA_DIR` to its path. From the project root:

```bash
npm run backtest:grid
npm run seed:grid -- --as-of 2026-09-27T22:30:11.955Z --series 3000374
npm run profiles:grid
```

`backtest:grid` filters to LoL games with `finished=true` and `session_valid=true`, active roster rows, and a multi-game Fearless cohort whose event/stage rules have official sources. It excludes invalid sessions, one-game series, and any series with a repeated champion across games. The full report is written to ignored `.local-grid/grid-backtest.json`; the public aggregate-only summary is regenerated at `src/data/backtest-summary.json`.

`seed:grid` requires an explicit timestamp and target series. A champion is included only from a valid game whose `started_at` is earlier than that timestamp. For the case series it includes earlier starts on the same UTC date; other same-day series are excluded because the metadata has no end time and they could overlap. Duplicate session/game keys are counted once. It reports counts, wins and a Beta(2,2)-smoothed win rate, plus `src/data/historical-grid-seed-metadata.json`. It does not infer player roles.

`profiles:grid` reuses the same game filter. For the six teams in the roster config it counts champion games and wins per rostered player (whole recorded history, including earlier teams), Blue/Red side records, champion pairs, and draft-order tendencies read from each series' recorded pick/ban sequence: first-phase bans, Blue first picks, the role of the last pick and the roles picked in the first rotation.

## Exploratory chronological baseline

An earlier exploratory run against all mounted metadata contained 1,697 finished valid games from 728 series (2025-01-15 through 2026-10-13). That all-event run is **not** the public baseline. The current public run uses only sourced Fearless formats and is documented in [methodology.md](./methodology.md); its source allowlist and event-level counts are also in `src/data/backtest-summary.json`.

The historical all-event exploratory baseline below is retained as a separate reference only. At each game's start time, it predicted each player's champion using only that player's prior picks. Games with the same start timestamp were all scored before any of them were added to history. Among 16,640 picks with prior player history:

| Baseline | Top-1 hit rate | Top-3 hit rate |
|---|---:|---:|
| Player's most-picked champions | 11.03% (95% Wilson interval 10.57–11.52) | 30.07% (29.37–30.77) |
| Global most-picked champions | 2.67% (2.44–2.93) | 7.76% (7.36–8.17) |
| Player's highest smoothed historical win-rate champions | 9.11% (8.68–9.56) | 24.98% (24.33–25.65) |
| Expected random choice from player's prior champion set | 6.91% | 20.20% |

These are descriptive champion-history baselines, **not** a backtest of C9 Checkmate's recommendations. They ignore role, patch, bans, draft order and tournament format. GRID metadata has no game end timestamps, so a prior-start game from an overlapping series may leak its eventual result. Wilson intervals treat picks as independent and are therefore optimistic for clustered player and series data. Use the values for exploration only; do not claim model lift or Fearless coverage from this run.

The `3000374` Game 4 cutoff report gives Josedeodo's Pantheon record before Game 4 as 5 wins in 6 games. The later Game 4 win adds another result and changes the full-period record to 6/7. This is one concrete reason a full-period profile cannot be used to justify a Game 4 recommendation.

## Application heuristics

Formulas for the comfort index, pool drop, draft estimate and recommendation ranking are documented in [methodology.md](./methodology.md).

## Known data gaps

The metadata supports game outcomes, champion appearances, teams and player IDs. It does not provide lane roles, lane swaps, early jungle paths, objective times, gold at minute 10/14 or GD@15. Those require appropriately scoped event-feed analysis, license review and additional validation. The recommendation ranking has not been backtested against recorded drafts.


## Hosted replays (derived data)

`public/replays` holds 136 games from the 50 most recent Cloud9 series, one file per game plus `index.json`. Each file keeps the whole match: one position sample every 6 seconds per player (plus the samples just around a death or respawn and any teleport), the draft actions, the kill, objective and tower plate events, and the final score. The original event files are not committed. Rebuild with `npm run dev` (with `STL_DATA_DIR` set) and `npm run replays:bake`. Movement between samples is interpolated, as in the local replay.

## Macro aggregates

`public/replays/macro.json` is built by `npm run replays:bake` from the full recorded games, before they are down-sampled. Games count only if their series started before the profile cutoff, and Game 4 of the case-study series is held out. Per team it holds: games and wins, first blood count and median time, per objective (dragon, voidgrub, rift herald, baron, turret plate, turret) the median time of the first one, in how many games the team took it before the other team, and the average count per game; the average gold lead over the other team at 10, 15 and 20 minutes; and 12x12 heat grids of time spent per role, side and window (0 to 5, 5 to 10, 10 to 15 minutes), each scaled 0 to 99. A heat grid is only kept when the team has at least two games on that side.

Limits: every opponent's numbers come from their games against Cloud9, so the sample is small (2 to 30 games per team) and the comparison with Cloud9 (all its recorded games) is not like for like. Voidgrub kills within 8 seconds are grouped into one event, so their counts are not exact. Heat maps use time spent between position samples (capped at 15 s), so they show where a role stood, not where it was strongest.

## Replay statistics

Each baked game also carries `stats`: team net worth and experience about every 10 seconds, plus final net worth, experience and vision score per player, all read from GRID's series state. The replay page turns that into a lead chart (Cloud9 minus the opponent) and the biggest one-minute gold swings. Kill and objective positions now come from `state.game.position` of the event's target and actor; earlier builds read the wrong field and drew every kill at the map centre. Damage and item purchases are in the raw feed but are not shown, because their meaning was not verified. Ward placements are not in the feed at all (only the vision score), so they cannot be shown.

