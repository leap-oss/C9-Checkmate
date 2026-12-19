/**
 * Rolling backtest of the pick recommender against recorded Fearless drafts.
 *
 * For every verified-Fearless series that includes one of the six profiled
 * teams, the profile is rebuilt with a cutoff just before that series (so no
 * result from the series or later is visible), then each recorded pick of that
 * team is replayed: given the draft so far, does the real pick appear in the
 * recommender's top-1 / top-3?
 *
 * Run with `npm run backtest:recs`. Needs the GRID data folder locally and
 * writes aggregate counts only to src/data/recommendation-backtest.json.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildVerifiedFearlessCohort, parseCsv } from "./grid-backtest.mjs";
import { buildTeamAggregates, loadChampionCatalog } from "./build-team-profiles.mjs";
import { extractSeriesDraftRecordFromZst } from "./build-draft-records.mjs";
import { buildProfile, TEAM_CONFIGS, type TeamAggregate } from "../src/data/team-profiles";
import { PRO_CHAMPIONS } from "../src/data/champions";
import {
  getCurrentDraftStep,
  getUnavailableChampionSet,
  getUnfilledRolesForSide,
  RIOT_TOURNAMENT_DRAFT_SEQUENCE,
} from "../src/engine/fearless-rules";
import { DEFAULT_PICK_WEIGHTS, getC9TacticalRecommendations, type PickWeights } from "../src/engine/opponent-clone";
import type { CompletedDraftAction, DraftSide, ProTeamProfile, Role } from "../src/types/esports";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ROLES: Role[] = ["TOP", "JNG", "MID", "BOT", "SUP"];

interface Counter {
  n: number;
  top1: number;
  top3: number;
  expectedTop1: number;
  expectedTop3: number;
}
const newCounter = (): Counter => ({ n: 0, top1: 0, top3: 0, expectedTop1: 0, expectedTop3: 0 });

function wilson(successes: number, total: number): [number, number] | null {
  if (total === 0) return null;
  const z = 1.96;
  const p = successes / total;
  const denom = 1 + (z * z) / total;
  const centre = (p + (z * z) / (2 * total)) / denom;
  const margin = (z * Math.sqrt((p * (1 - p)) / total + (z * z) / (4 * total * total))) / denom;
  return [Number((100 * Math.max(0, centre - margin)).toFixed(2)), Number((100 * Math.min(1, centre + margin)).toFixed(2))];
}

function summarize(c: Counter) {
  const rate = (hits: number) => (c.n ? Number(((100 * hits) / c.n).toFixed(2)) : null);
  return {
    decisions: c.n,
    top1: { hits: c.top1, hitRatePct: rate(c.top1), ci95Pct: wilson(c.top1, c.n) },
    top3: { hits: c.top3, hitRatePct: rate(c.top3), ci95Pct: wilson(c.top3, c.n) },
  };
}
function summarizeExpected(c: Counter) {
  const rate = (value: number) => (c.n ? Number(((100 * value) / c.n).toFixed(2)) : null);
  return { top1ExpectedPct: rate(c.expectedTop1), top3ExpectedPct: rate(c.expectedTop3) };
}

async function mapLimit<T>(items: T[], limit: number, worker: (item: T) => Promise<void>) {
  const queue = [...items];
  await Promise.all(
    Array.from({ length: limit }, async () => {
      while (queue.length) await worker(queue.shift() as T);
    })
  );
}

const TUNE = process.argv.includes("--tune");

interface TuneContext {
  seriesIndex: number;
  params: Parameters<typeof getC9TacticalRecommendations>[0];
  actual: string;
  baseTop1: boolean;
  baseTop3: boolean;
}

function evaluateWeights(contexts: TuneContext[], weights: Partial<PickWeights>) {
  let top1 = 0, top3 = 0;
  for (const c of contexts) {
    const ids = getC9TacticalRecommendations({ ...c.params, weights }).slice(0, 3).map((r) => r.championId);
    if (ids[0] === c.actual) top1 += 1;
    if (ids.includes(c.actual)) top3 += 1;
  }
  const n = contexts.length;
  return { n, top1: top1 / n, top3: top3 / n };
}

// Grid search on the earliest 70% of series, judged on the latest 30%, which the search never sees.
function tune(contexts: TuneContext[], seriesCount: number) {
  const cut = Math.floor(seriesCount * 0.7);
  const train = contexts.filter((c) => c.seriesIndex < cut);
  const test = contexts.filter((c) => c.seriesIndex >= cut);
  const grid: Array<Partial<PickWeights>> = [];
  for (const signature of [0, 6, 12])
    for (const popularity of [0, 15, 30, 45])
      for (const synergyPer of [0, 2, 4])
        for (const counterPer of [0, 2, 4]) grid.push({ signature, popularity, synergyPer, counterPer });
  const scored = grid.map((w) => ({ weights: w, train: evaluateWeights(train, w) }));
  scored.sort((a, b) => b.train.top3 - a.train.top3 || b.train.top1 - a.train.top1);
  const best = scored[0];
  const baseline = (set: TuneContext[]) => ({ n: set.length, top1: set.filter((c) => c.baseTop1).length / set.length, top3: set.filter((c) => c.baseTop3).length / set.length });
  return {
    split: { trainSeries: cut, testSeries: seriesCount - cut, trainDecisions: train.length, testDecisions: test.length },
    default: { weights: DEFAULT_PICK_WEIGHTS, train: evaluateWeights(train, {}), test: evaluateWeights(test, {}) },
    best: { weights: best.weights, train: best.train, test: evaluateWeights(test, best.weights) },
    mostPlayedBaseline: { train: baseline(train), test: baseline(test) },
    top5ByTrain: scored.slice(0, 5).map((s) => ({ weights: s.weights, train: s.train })),
  };
}

async function main() {
  const dataDir = path.resolve(process.env.STL_DATA_DIR || path.join(projectRoot, "../stl-hackathon-2026-grid-starter"));
  const read = (file: string) => parseCsv(fs.readFileSync(path.join(dataDir, file), "utf8"));
  const series = read("lol/series.csv");
  const games = read("meta/games.csv");
  const rosters = read("meta/rosters.csv");
  const catalog = loadChampionCatalog(fs.readFileSync(path.join(projectRoot, "src/data/champions.ts"), "utf8"));
  const config = { teams: TEAM_CONFIGS };
  const teamIds = new Set(TEAM_CONFIGS.map((team) => team.id));
  const idByName = catalog.byName as Map<string, string>;

  const cohort = buildVerifiedFearlessCohort({ games, rosters, series });
  const gamesBySeries = new Map<string, Array<Record<string, string>>>();
  for (const game of cohort.games as Array<Record<string, string>>) {
    const list = gamesBySeries.get(game.series_id) ?? [];
    list.push(game);
    gamesBySeries.set(game.series_id, list);
  }
  const targetSeries = [...gamesBySeries.entries()]
    .filter(([, list]) => list.some((g) => teamIds.has(g.team1_id) || teamIds.has(g.team2_id)))
    .map(([id, list]) => ({ id, games: list.sort((a, b) => Number(a.game_number) - Number(b.game_number)) }))
    .sort((a, b) => a.games[0].started_at.localeCompare(b.games[0].started_at));

  // Recorded drafts for those series.
  const drafts = new Map<string, { games: Array<{ gameNumber: number; blueTeam: { id: string }; redTeam: { id: string }; draftActions: Array<{ sequenceNumber: number; type: string; teamId: string; championName: string }> }> }>();
  await mapLimit(targetSeries, 4, async ({ id }) => {
    const record = await extractSeriesDraftRecordFromZst(path.join(dataDir, "lol", `events_${id}_grid.jsonl.zst`), { seriesId: id });
    if (record) drafts.set(id, record);
  });

  // Active roster rows by game, to check that the profiled lineup actually played.
  const playersByGameTeam = new Map<string, Set<string>>();
  for (const row of rosters as Array<Record<string, string>>) {
    if (row.title !== "lol" || row.participation_status?.toLowerCase() !== "active") continue;
    const key = `${row.series_id}|${row.game_id}|${row.team_id}`;
    const set = playersByGameTeam.get(key) ?? new Set<string>();
    set.add(row.player_id);
    playersByGameTeam.set(key, set);
  }

  const overall = newCounter();
  const baselineMostPlayed = newCounter();
  const poolReachable = newCounter();
  const poolReachableBaseline = newCounter();
  const poolReachableRandom = newCounter();
  const perTeam = new Map<string, { rec: Counter; base: Counter }>();
  const skipped = { gamesWithoutDraft: 0, gamesUnknownChampion: 0, gamesLineupMismatch: 0, gamesSideMismatch: 0 };
  let evaluatedGames = 0;
  const contexts: TuneContext[] = [];

  for (const [index, { id: seriesId, games: seriesGames }] of targetSeries.entries()) {
    const draftRecord = drafts.get(seriesId);
    if (!draftRecord) { skipped.gamesWithoutDraft += seriesGames.length; continue; }
    const asOf = seriesGames[0].started_at;
    const aggregates = buildTeamAggregates({ games, rosters, config, catalog, asOf, targetSeriesId: seriesId });
    const profiles = new Map<string, ProTeamProfile>(
      TEAM_CONFIGS.map((team) => [team.id, buildProfile(team, (aggregates.teams as Record<string, TeamAggregate>)[team.id])])
    );
    const locks: string[] = [];

    for (const game of seriesGames) {
      const draft = draftRecord.games.find((g) => g.gameNumber === Number(game.game_number));
      const actions = draft ? [...draft.draftActions].sort((a, b) => a.sequenceNumber - b.sequenceNumber) : [];
      if (!draft || actions.length !== 20) { skipped.gamesWithoutDraft += 1; continue; }
      const ids = actions.map((a) => idByName.get(a.championName));
      if (ids.some((x) => !x)) { skipped.gamesUnknownChampion += 1; continue; }
      const sideOf = (teamId: string): DraftSide => (draft.blueTeam.id === teamId ? "BLUE" : "RED");
      if (actions.some((a, i) => sideOf(a.teamId) !== RIOT_TOURNAMENT_DRAFT_SEQUENCE[i].side)) { skipped.gamesSideMismatch += 1; continue; }

      const full: CompletedDraftAction[] = actions.map((_, i) => ({ ...RIOT_TOURNAMENT_DRAFT_SEQUENCE[i], championId: ids[i] as string }));

      for (const teamId of [draft.blueTeam.id, draft.redTeam.id]) {
        const profile = profiles.get(teamId);
        if (!profile) continue;
        const played = playersByGameTeam.get(`${seriesId}|${game.game_id}|${teamId}`);
        const expected = new Set(ROLES.map((role) => profile.roster[role].id));
        if (!played || played.size !== 5 || [...played].some((p) => !expected.has(p))) { skipped.gamesLineupMismatch += 1; continue; }
        evaluatedGames += 1;

        const other = [...profiles.values()].find((p) => p.id !== teamId) as ProTeamProfile;
        // The real opponent is usually not profiled, so give the recommender an
        // opponent with no recorded pools: it then ranks on the team's own pool,
        // synergy and counter tags only.
        const blankOpponent: ProTeamProfile = {
          ...other,
          roster: Object.fromEntries(ROLES.map((r) => [r, { ...other.roster[r], championPool: [] }])) as unknown as ProTeamProfile["roster"],
        };
        const side = sideOf(teamId);

        for (let i = 0; i < 20; i += 1) {
          const step = RIOT_TOURNAMENT_DRAFT_SEQUENCE[i];
          if (step.side !== side || step.action !== "PICK") continue;
          const before = full.slice(0, i);
          const actual = full[i].championId;
          if (getCurrentDraftStep(before)?.stepIndex !== i) continue;

          const recs = getC9TacticalRecommendations({
            c9Team: profile, opponentTeam: blankOpponent, c9Side: side,
            currentGameNumber: Number(game.game_number), fearlessLockedChampions: locks, completedActions: before,
          });
          const top3 = recs.slice(0, 3).map((r) => r.championId);
          const recParams = {
            c9Team: profile, opponentTeam: blankOpponent, c9Side: side,
            currentGameNumber: Number(game.game_number), fearlessLockedChampions: [...locks], completedActions: before,
          };

          const unavailable = getUnavailableChampionSet(locks, before, "PICK");
          const myPicks = before.filter((a) => a.action === "PICK" && a.side === side).map((a) => a.championId);
          const unfilled = getUnfilledRolesForSide(myPicks, profile);

          // Baseline: most-played available recorded champion among open roles.
          const seen = new Map<string, { games: number; wins: number }>();
          for (const role of unfilled) {
            for (const stat of profile.roster[role].championPool) {
              if (unavailable.has(stat.championId)) continue;
              const current = seen.get(stat.championId);
              if (!current || stat.games > current.games) seen.set(stat.championId, { games: stat.games, wins: stat.wins });
            }
          }
          const baseOrder = [...seen.entries()].sort((a, b) => b[1].games - a[1].games || b[1].wins - a[1].wins || a[0].localeCompare(b[0])).map(([cid]) => cid);

          // Random baseline: uniform over legal catalog champions for an open role.
          const legal = PRO_CHAMPIONS.filter((c) => !unavailable.has(c.id) && c.roles.some((r) => unfilled.includes(r)));
          const randTop1 = legal.length && legal.some((c) => c.id === actual) ? 1 / legal.length : 0;
          const randTop3 = legal.length && legal.some((c) => c.id === actual) ? Math.min(3, legal.length) / legal.length : 0;

          const tally = (counter: Counter, order: string[]) => {
            counter.n += 1;
            if (order[0] === actual) counter.top1 += 1;
            if (order.slice(0, 3).includes(actual)) counter.top3 += 1;
          };
          tally(overall, top3);
          tally(baselineMostPlayed, baseOrder);
          if (TUNE) contexts.push({ seriesIndex: index, params: recParams, actual, baseTop1: baseOrder[0] === actual, baseTop3: baseOrder.slice(0, 3).includes(actual) });
          overall.expectedTop1 += randTop1; overall.expectedTop3 += randTop3;

          const team = perTeam.get(teamId) ?? { rec: newCounter(), base: newCounter() };
          tally(team.rec, top3); tally(team.base, baseOrder);
          perTeam.set(teamId, team);

          if (seen.has(actual)) {
            tally(poolReachable, top3);
            tally(poolReachableBaseline, baseOrder);
            poolReachable.expectedTop1 += randTop1; poolReachable.expectedTop3 += randTop3;
          }
        }
      }

      for (const a of full) if (a.action === "PICK") locks.push(a.championId);
    }
    if ((index + 1) % 20 === 0) console.log(`series ${index + 1}/${targetSeries.length}, decisions so far: ${overall.n}`);
  }

  if (TUNE) {
    const result = { generatedAt: new Date().toISOString(), ...tune(contexts, targetSeries.length) };
    fs.writeFileSync(path.join(projectRoot, "src/data/recommendation-tuning.json"), `${JSON.stringify(result, null, 2)}\n`);
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  void poolReachableRandom;
  const summary = {
    generatedAt: new Date().toISOString(),
    method: [
      "For each verified-Fearless series with a profiled team, the profile is rebuilt with a cutoff at the first game's start, so nothing from that series or later is visible.",
      "Each recorded pick by a profiled team (all five players matching the roster mapping) is replayed in order, with the real draft so far and the series' earlier picks Fearless-locked.",
      "A hit means the real pick is in the recommender's top-1 or top-3. The real opponent is not profiled, so the recommender sees an opponent with no recorded pools; synergy, counter tags and Fearless denial against the opponent's pool are not exercised.",
      "Baseline 'most played' ranks the player pools of the open roles by games played. Random is the exact expected rate over legal catalog champions for an open role.",
    ],
    cohort: {
      seriesWithProfiledTeam: targetSeries.length,
      seriesWithDraftRecord: drafts.size,
      teamGamesEvaluated: evaluatedGames,
      skipped,
    },
    allDecisions: {
      recommender: summarize(overall),
      mostPlayedBaseline: summarize(baselineMostPlayed),
      randomBaseline: summarizeExpected(overall),
    },
    realPickWasInRecordedPool: {
      recommender: summarize(poolReachable),
      mostPlayedBaseline: summarize(poolReachableBaseline),
      randomBaseline: summarizeExpected(poolReachable),
      note: "Decisions where the real pick was one of the recorded champions of a player with an open role.",
    },
    perTeam: Object.fromEntries(
      [...perTeam.entries()].map(([teamId, value]) => [
        TEAM_CONFIGS.find((t) => t.id === teamId)?.acronym ?? teamId,
        { recommender: summarize(value.rec), mostPlayedBaseline: summarize(value.base) },
      ])
    ),
    limitations: [
      "Recommendations are checked against what teams actually picked, which is not the same as what was best.",
      "Wilson intervals treat decisions as independent; picks within one draft are correlated, so the intervals are optimistic.",
      "Only six teams have profiles, so the sample is limited to their Fearless series.",
      "Profiles use players' whole recorded history, including games for earlier teams.",
    ],
  };

  fs.writeFileSync(path.join(projectRoot, "src/data/recommendation-backtest.json"), `${JSON.stringify(summary, null, 2)}\n`);
  console.log(JSON.stringify({ cohort: summary.cohort, all: summary.allDecisions, reachable: summary.realPickWasInRecordedPool }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
