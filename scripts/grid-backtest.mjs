import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export const VERIFIED_FEARLESS_EVENT_RULES = [
  {
    event: "LCK - LCK Cup 2025",
    rule: "Riot's 2025 Split 1 announcement specifies Fearless Draft across all regions.",
    sourceUrl: "https://lolesports.com/news/looking-ahead-lol-esports-2025",
  },
  {
    event: "LCK - Split 2 2025",
    rule: "Riot extended Fearless Draft to regional leagues from Split 2 for the rest of 2025.",
    sourceUrl: "https://lolesports.com/news/fearless-draft-takes-over-2025",
  },
  {
    event: "LCK - Split 3 2025",
    rule: "Riot extended Fearless Draft to regional leagues from Split 2 for the rest of 2025.",
    sourceUrl: "https://lolesports.com/news/fearless-draft-takes-over-2025",
  },
  {
    event: "LEC - Winter 2025",
    stageAllowlist: ["Playoffs"],
    rule: "Riot specifies Fearless Draft for all Winter playoff matches; the best-of-one regular season is excluded.",
    sourceUrl: "https://lolesports.com/en-GB/news/2025-lec-season-changes-all-you-need-to-know",
  },
  {
    event: "LEC - Spring 2025",
    rule: "Riot's Spring primer confirms Fearless in all EMEA multi-game series throughout Spring and the 2025 season.",
    sourceUrl: "https://lolesports.com/en-GB/news/lec-2025-spring-split-primer",
  },
  {
    event: "LEC - Summer 2025",
    rule: "Riot extended Fearless Draft to regional leagues from Split 2 for the rest of 2025.",
    sourceUrl: "https://lolesports.com/news/fearless-draft-takes-over-2025",
  },
  {
    event: "LTA North - Split 1 2025",
    rule: "Riot's LTA Split 1 format specifies Fearless Draft for best-of series.",
    sourceUrl: "https://lolesports.com/en-US/news/introducing-league-of-legends-championship-of-the-americas",
  },
  {
    event: "LTA South - Split 1 2025",
    rule: "Riot's LTA Split 1 format specifies Fearless Draft for best-of series.",
    sourceUrl: "https://lolesports.com/en-US/news/introducing-league-of-legends-championship-of-the-americas",
  },
  {
    event: "LTA Cross-Conference - Split 1 2025",
    rule: "Riot's 2025 Split 1 announcement and LTA Split 1 format specify Fearless Draft.",
    sourceUrl: "https://lolesports.com/en-US/news/introducing-league-of-legends-championship-of-the-americas",
  },
  {
    event: "LTA North - Split 2 2025",
    rule: "The Split 2 update applies Fearless; the LTA event has a best-of-one phase followed by best-of-three/series phases, and only multi-game series are included.",
    sourceUrl: "https://lolesports.com/news/fearless-draft-takes-over-2025",
    formatSourceUrl: "https://lolesports.com/en-AU/tournament/113486836942544193/overview",
  },
  {
    event: "LTA South - Split 2 2025",
    rule: "The Split 2 update applies Fearless; the LTA event has best-of-one and best-of-three/series phases, and only multi-game series are included.",
    sourceUrl: "https://lolesports.com/news/fearless-draft-takes-over-2025",
    formatSourceUrl: "https://lolesports.com/en-PH/tournament/113486838366247730/overview",
  },
  {
    event: "LTA North - Split 3 2025",
    rule: "Riot extended Fearless Draft to regional leagues from Split 2 for the rest of 2025.",
    sourceUrl: "https://lolesports.com/news/fearless-draft-takes-over-2025",
  },
  {
    event: "LTA South - Split 3 2025",
    rule: "Riot extended Fearless Draft to regional leagues from Split 2 for the rest of 2025.",
    sourceUrl: "https://lolesports.com/news/fearless-draft-takes-over-2025",
  },
  {
    event: "LTA Cross-Conference - Regional Championship 2025",
    rule: "Riot extended Fearless Draft to regional leagues from Split 2 for the rest of 2025.",
    sourceUrl: "https://lolesports.com/news/fearless-draft-takes-over-2025",
  },
  {
    event: "LCS - Split 1 2026",
    rule: "Riot's LCS Lock-In announcement specifies a modern Fearless format for Split 1.",
    sourceUrl: "https://lolesports.com/news/lcs-2026-updates",
  },
  {
    event: "LCS - Promotion 2026",
    rule: "Riot specifies Full Fearless for all best-of-five Promotion Tournament matches.",
    sourceUrl: "https://lolesports.com/en-US/news/lcs-promotion-tournament-wsci",
  },
];

const gameKey = (row) => `${row.series_id}|${row.game_id}|${row.session ?? "1"}`;
const seriesKey = (row) => `${row.series_id}|${row.session ?? "1"}`;

export function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        cell += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      row.push(cell);
      cell = "";
    } else if (char === "\n") {
      row.push(cell.replace(/\r$/, ""));
      if (row.some((value) => value !== "")) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += char;
    }
  }
  if (cell !== "" || row.length > 0) {
    row.push(cell.replace(/\r$/, ""));
    if (row.some((value) => value !== "")) rows.push(row);
  }

  const [header = [], ...body] = rows;
  return body.map((values) => Object.fromEntries(header.map((key, index) => [key.replace(/^\uFEFF/, ""), values[index] ?? ""])));
}

function rankedCounts(map) {
  return [...map.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

function rankedWinRates(map) {
  return [...map.entries()]
    .map(([champion, stat]) => [champion, (stat.wins + 1) / (stat.games + 2), stat.games])
    .sort((a, b) => b[1] - a[1] || b[2] - a[2] || a[0].localeCompare(b[0]));
}

function wilsonInterval(successes, total) {
  if (total === 0) return null;
  const z = 1.96;
  const p = successes / total;
  const z2 = z * z;
  const denominator = 1 + z2 / total;
  const center = (p + z2 / (2 * total)) / denominator;
  const margin = (z * Math.sqrt((p * (1 - p) / total) + z2 / (4 * total * total))) / denominator;
  return [Math.max(0, center - margin), Math.min(1, center + margin)].map((value) => Number((value * 100).toFixed(2)));
}

function newCounter() {
  return { top1: 0, top3: 0 };
}

function metrics(counter, n) {
  const rate = (hits) => n ? Number((100 * hits / n).toFixed(2)) : null;
  return {
    n,
    top1: { hits: counter.top1, hitRatePct: rate(counter.top1), ci95Pct: wilsonInterval(counter.top1, n) },
    top3: { hits: counter.top3, hitRatePct: rate(counter.top3), ci95Pct: wilsonInterval(counter.top3, n) },
  };
}

export function buildVerifiedFearlessCohort({
  games,
  rosters,
  series,
  eventRules = VERIFIED_FEARLESS_EVENT_RULES,
}) {
  const seriesById = new Map(series.map((item) => [item.series_id, item]));
  const rulesByEvent = new Map(eventRules.map((rule) => [rule.event, rule]));
  const groups = new Map();
  const stageExcludedSeries = new Set();
  const validGameRows = new Map();

  for (const game of games) {
    const metadata = seriesById.get(game.series_id);
    const rule = metadata ? rulesByEvent.get(metadata.event) : undefined;
    if (
      game.title !== "lol" ||
      game.finished?.toLowerCase() !== "true" ||
      game.session_valid?.toLowerCase() !== "true" ||
      !game.series_id ||
      !game.game_id ||
      !Number.isFinite(Date.parse(game.started_at)) ||
      !metadata ||
      !rule
    ) {
      continue;
    }
    if (rule.stageAllowlist && !rule.stageAllowlist.includes(metadata.stage)) {
      stageExcludedSeries.add(metadata.series_id);
      continue;
    }

    const key = gameKey(game);
    if (validGameRows.has(key)) continue;
    validGameRows.set(key, game);
    const keyForSeries = seriesKey(game);
    const group = groups.get(keyForSeries) ?? { metadata, rule, games: new Map() };
    group.games.set(key, game);
    groups.set(keyForSeries, group);
  }

  const multiGameGroups = [];
  let singleGameSeriesExcluded = 0;
  for (const group of groups.values()) {
    if (group.games.size < 2) {
      singleGameSeriesExcluded += 1;
      continue;
    }
    multiGameGroups.push(group);
  }

  const candidateGameRows = new Map(
    multiGameGroups.flatMap((group) => [...group.games.entries()])
  );
  const picksByGame = new Map();
  for (const row of rosters) {
    if (
      row.title !== "lol" ||
      row.participation_status?.toLowerCase() !== "active" ||
      !candidateGameRows.has(gameKey(row))
    ) {
      continue;
    }
    const champion = row.character_id || row.character_name;
    if (!champion) continue;
    const picks = picksByGame.get(gameKey(row)) ?? [];
    picks.push({ champion, gameId: row.game_id });
    picksByGame.set(gameKey(row), picks);
  }

  const selectedGroups = [];
  let repeatedPickSeriesExcluded = 0;
  for (const group of multiGameGroups) {
    const seenChampionInGame = new Map();
    let repeated = false;
    for (const game of group.games.values()) {
      for (const pick of picksByGame.get(gameKey(game)) ?? []) {
        const previousGameId = seenChampionInGame.get(pick.champion);
        if (previousGameId && previousGameId !== pick.gameId) repeated = true;
        seenChampionInGame.set(pick.champion, pick.gameId);
      }
    }
    if (repeated) {
      repeatedPickSeriesExcluded += 1;
      continue;
    }
    selectedGroups.push(group);
  }

  const selectedGames = selectedGroups.flatMap((group) => [...group.games.values()]);
  const selectedSeries = selectedGroups.map((group) => ({
    ...group.metadata,
    fearlessVerified: true,
    fearlessRuleSource: group.rule.sourceUrl,
  }));
  const eventEvidence = eventRules
    .map((rule) => {
      const groupsForEvent = selectedGroups.filter((group) => group.rule.event === rule.event);
      return {
        event: rule.event,
        rule: rule.rule,
        sourceUrl: rule.sourceUrl,
        ...(rule.formatSourceUrl ? { formatSourceUrl: rule.formatSourceUrl } : {}),
        ...(rule.stageAllowlist ? { includedStages: rule.stageAllowlist } : {}),
        series: groupsForEvent.length,
        games: groupsForEvent.reduce((total, group) => total + group.games.size, 0),
      };
    })
    .filter((entry) => entry.series > 0);
  const unverifiedEventsExcluded = [...new Set(
    series
      .filter((item) => !rulesByEvent.has(item.event))
      .map((item) => item.event)
  )].sort();

  return {
    games: selectedGames,
    series: selectedSeries,
    metadata: {
      gameCount: selectedGames.length,
      seriesCount: selectedGroups.length,
      eventEvidence,
      exclusions: {
        unverifiedEvents: unverifiedEventsExcluded,
        singleGameSeries: singleGameSeriesExcluded,
        stageFilteredSeries: stageExcludedSeries.size,
        repeatedPickSeries: repeatedPickSeriesExcluded,
      },
    },
  };
}

function recordHit(counter, prediction, actual) {
  if (prediction[0]?.[0] === actual) counter.top1 += 1;
  if (prediction.slice(0, 3).some(([champion]) => champion === actual)) counter.top3 += 1;
}

/**
 * Evaluate player pick-history baselines in chronological order. All picks from
 * games with the same timestamp are scored before those games enter history.
 * This prevents a game from using its own picks or any later match as evidence.
 */
export function runChronologicalBacktest({ games, rosters, series = [] }) {
  const validGamesByKey = new Map(games
    .filter((game) => game.title === "lol" && game.finished?.toLowerCase() === "true" && game.session_valid?.toLowerCase() === "true")
    .map((game) => ({ ...game, timestamp: Date.parse(game.started_at) }))
    .filter((game) => Number.isFinite(game.timestamp))
    .map((game) => [gameKey(game), game]));
  const validGames = [...validGamesByKey.values()].sort(
    (a, b) => a.timestamp - b.timestamp || a.series_id.localeCompare(b.series_id) || Number(a.game_number) - Number(b.game_number)
  );

  const validByKey = new Map(validGames.map((game) => [gameKey(game), game]));
  const picksByGame = new Map();
  for (const row of rosters) {
    if (row.title !== "lol" || row.participation_status?.toLowerCase() !== "active") continue;
    const key = gameKey(row);
    if (!validByKey.has(key) || !row.player_id || !row.team_id) continue;
    const champion = row.character_id || row.character_name;
    if (!champion) continue;
    const picks = picksByGame.get(key) ?? [];
    picks.push({ teamId: row.team_id, playerId: row.player_id, champion });
    picksByGame.set(key, picks);
  }

  const gamesWithPicks = validGames.filter((game) => (picksByGame.get(gameKey(game)) ?? []).length > 0);
  const gamesBySeries = new Map();
  for (const game of gamesWithPicks) {
    const key = seriesKey(game);
    const list = gamesBySeries.get(key) ?? [];
    list.push(game);
    gamesBySeries.set(key, list);
  }

  const eligibleMultiGameSeries = [...gamesBySeries.entries()].filter(([, rows]) => rows.length >= 2);
  let noRepeatPickSeries = 0;
  for (const [, rows] of eligibleMultiGameSeries) {
    const seen = new Map();
    let repeated = false;
    for (const game of rows) {
      for (const pick of picksByGame.get(gameKey(game)) ?? []) {
        if (seen.has(pick.champion) && seen.get(pick.champion) !== game.game_id) repeated = true;
        seen.set(pick.champion, game.game_id);
      }
    }
    if (!repeated) noRepeatPickSeries += 1;
  }

  const playerHistory = new Map();
  const globalCounts = new Map();
  const fearlessHistory = new Map();
  const playerFrequency = newCounter();
  const globalFrequency = newCounter();
  const playerWinRate = newCounter();
  const randomExpected = { top1: 0, top3: 0 };
  let scoredPicks = 0;
  let eligibleActivePicks = 0;

  for (let index = 0; index < gamesWithPicks.length;) {
    const timestamp = gamesWithPicks[index].timestamp;
    let end = index + 1;
    while (end < gamesWithPicks.length && gamesWithPicks[end].timestamp === timestamp) end += 1;
    const batch = gamesWithPicks.slice(index, end);

    for (const game of batch) {
      const picks = picksByGame.get(gameKey(game)) ?? [];
      eligibleActivePicks += picks.length;
      for (const pick of picks) {
        const key = `${pick.teamId}|${pick.playerId}`;
        const history = playerHistory.get(key);
        if (!history || history.counts.size === 0) continue;
        scoredPicks += 1;

        const unavailable = fearlessHistory.get(seriesKey(game)) ?? new Set();
        const playerPrediction = rankedCounts(history.counts).filter(([champion]) => !unavailable.has(champion));
        const overallPrediction = rankedCounts(globalCounts).filter(([champion]) => !unavailable.has(champion));
        const winRatePrediction = rankedWinRates(history.results).filter(([champion]) => !unavailable.has(champion));
        recordHit(playerFrequency, playerPrediction, pick.champion);
        recordHit(globalFrequency, overallPrediction, pick.champion);
        recordHit(playerWinRate, winRatePrediction, pick.champion);

        const remainingPool = [...globalCounts.keys()].filter((champion) => !unavailable.has(champion));
        if (remainingPool.includes(pick.champion) && remainingPool.length > 0) {
          randomExpected.top1 += 1 / remainingPool.length;
          randomExpected.top3 += Math.min(3, remainingPool.length) / remainingPool.length;
        }
      }
    }

    // Only after scoring the whole timestamp batch can these rows become past data.
    for (const game of batch) {
      const picks = picksByGame.get(gameKey(game)) ?? [];
      const availableForSeries = fearlessHistory.get(seriesKey(game)) ?? new Set();
      for (const pick of picks) {
        const key = `${pick.teamId}|${pick.playerId}`;
        const history = playerHistory.get(key) ?? { counts: new Map(), results: new Map() };
        history.counts.set(pick.champion, (history.counts.get(pick.champion) ?? 0) + 1);
        const result = history.results.get(pick.champion) ?? { wins: 0, games: 0 };
        result.games += 1;
        if (game.winner_team_id === pick.teamId) result.wins += 1;
        history.results.set(pick.champion, result);
        playerHistory.set(key, history);
        globalCounts.set(pick.champion, (globalCounts.get(pick.champion) ?? 0) + 1);
        availableForSeries.add(pick.champion);
      }
      fearlessHistory.set(seriesKey(game), availableForSeries);
    }
    index = end;
  }

  const firstSeen = gamesWithPicks[0]?.started_at ?? null;
  const lastSeen = gamesWithPicks.at(-1)?.started_at ?? null;
  const eventRulesVerified =
    series.length > 0 &&
    series.every((item) => item.fearlessVerified === true && Boolean(item.fearlessRuleSource));
  return {
    generatedAt: new Date().toISOString(),
    dataWindow: { firstGameAt: firstSeen, lastGameAt: lastSeen },
    filters: [
      "title=lol",
      "finished=true",
      "session_valid=true",
      "rosters.participation_status=active",
      "score using only games with started_at strictly earlier than target; equal timestamps are scored as a batch",
      "exclude champions already picked in earlier games of the same Fearless series from all baselines",
    ],
    coverage: {
      validFinishedGames: gamesWithPicks.length,
      seriesWithGames: gamesBySeries.size,
      seriesWith2PlusGames: eligibleMultiGameSeries.length,
      seriesWith3PlusGames: eligibleMultiGameSeries.filter(([, rows]) => rows.length >= 3).length,
      hardFearlessNoRepeatSeries: noRepeatPickSeries,
      hardFearlessNoRepeatDefinition: "Observed hard-Fearless data check: no champion is repeated by either team in a later game of the series.",
      verifiedFearlessEvents: [...new Set(series.map((item) => item.event).filter(Boolean))].sort(),
      eventRulesVerified,
    },
    backtest: {
      eligibleActivePicks,
      playerPicksWithPriorHistory: scoredPicks,
      playerMostFrequent: metrics(playerFrequency, scoredPicks),
      globalMostFrequent: metrics(globalFrequency, scoredPicks),
      playerSmoothedWinRate: metrics(playerWinRate, scoredPicks),
      randomFromRemainingPoolExpected: {
        n: scoredPicks,
        top1ExpectedHitRatePct: scoredPicks ? Number((100 * randomExpected.top1 / scoredPicks).toFixed(2)) : null,
        top3ExpectedHitRatePct: scoredPicks ? Number((100 * randomExpected.top3 / scoredPicks).toFixed(2)) : null,
        note: "Expected rate from previously observed champion IDs not already picked in the current series; not a patch-specific legal draft pool.",
      },
      interpretation: "Exploratory player-history baselines, not product recommendation validation. Start-time ordering cannot exclude overlap between different series because metadata lacks game end timestamps. Wilson intervals treat picks as independent and do not account for clustering by series/player.",
    },
  };
}

function loadCsv(file) {
  return parseCsv(fs.readFileSync(file, "utf8"));
}

function main() {
  const dataDir = path.resolve(process.env.STL_DATA_DIR || path.resolve(projectRoot, "../stl-hackathon-2026-grid-starter"));
  const required = ["lol/series.csv", "meta/games.csv", "meta/rosters.csv"];
  for (const relative of required) {
    if (!fs.existsSync(path.join(dataDir, relative))) {
      throw new Error(`Required local metadata file is missing: ${path.join(dataDir, relative)}`);
    }
  }

  const series = loadCsv(path.join(dataDir, "lol/series.csv"));
  const games = loadCsv(path.join(dataDir, "meta/games.csv"));
  const rosters = loadCsv(path.join(dataDir, "meta/rosters.csv"));
  const cohort = buildVerifiedFearlessCohort({ games, rosters, series });
  if (cohort.games.length === 0) {
    throw new Error("No multi-game series with verified Fearless rules and valid pick data were found.");
  }

  const result = runChronologicalBacktest({
    series: cohort.series,
    games: cohort.games,
    rosters,
  });
  if (!result.coverage.eventRulesVerified) {
    throw new Error("Backtest input contains a series without verified Fearless event evidence.");
  }
  if (result.coverage.hardFearlessNoRepeatSeries !== result.coverage.seriesWith2PlusGames) {
    throw new Error("Backtest input contains a multi-game series with a repeated champion.");
  }
  result.cohort = cohort.metadata;

  const summary = {
    generatedAt: result.generatedAt,
    dataWindow: result.dataWindow,
    cohort: {
      games: cohort.metadata.gameCount,
      series: cohort.metadata.seriesCount,
      decisions: result.backtest.playerPicksWithPriorHistory,
      eventRulesVerified: result.coverage.eventRulesVerified,
      eventEvidence: cohort.metadata.eventEvidence,
      exclusions: cohort.metadata.exclusions,
    },
    baselines: {
      opponentMostFrequent: result.backtest.playerMostFrequent,
      randomFromRemainingPool: result.backtest.randomFromRemainingPoolExpected,
      highestSmoothedWinRate: result.backtest.playerSmoothedWinRate,
    },
    limitations: [
      "Player-pick history baselines only; this does not evaluate CHECKMATE recommendations.",
      result.backtest.interpretation,
      "The random pool contains only champion IDs seen in earlier games, minus current-series Fearless picks; it is not a patch-specific legal pool.",
    ],
  };

  const outputDir = path.join(projectRoot, ".local-grid");
  fs.mkdirSync(outputDir, { recursive: true });
  const outputFile = path.join(outputDir, "grid-backtest.json");
  fs.writeFileSync(outputFile, `${JSON.stringify(result, null, 2)}\n`, "utf8");
  const summaryFile = path.join(projectRoot, "src/data/backtest-summary.json");
  fs.writeFileSync(summaryFile, `${JSON.stringify(summary, null, 2)}\n`, "utf8");
  console.log(`Wrote local aggregate report: ${outputFile}`);
  console.log(`Wrote public aggregate-only summary: src/data/backtest-summary.json`);
  console.log(JSON.stringify(result.cohort, null, 2));
  console.log(JSON.stringify(result.coverage, null, 2));
  console.log(JSON.stringify(result.backtest, null, 2));
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : "";
if (invokedPath === fileURLToPath(import.meta.url)) main();
