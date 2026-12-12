import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseCsv } from "./grid-backtest.mjs";

/**
 * Shared as-of game filter. Only finished, valid LoL games that started before
 * the cutoff are accepted; other same-day series are excluded because the
 * metadata has no end timestamp and they could still have been running.
 */
export function selectAcceptedGames({ games, asOf, targetSeriesId }) {
  const cutoff = Date.parse(asOf);
  if (!Number.isFinite(cutoff)) throw new Error("--as-of must be a valid ISO timestamp");
  if (!targetSeriesId) throw new Error("Provide --series <id> to prevent same-day lookahead");
  const cutoffDate = new Date(cutoff).toISOString().slice(0, 10);
  const accepted = games.filter((game) => {
    const timestamp = Date.parse(game.started_at);
    return game.title === "lol" && game.finished?.toLowerCase() === "true" &&
      game.session_valid?.toLowerCase() === "true" && timestamp < cutoff &&
      (new Date(timestamp).toISOString().slice(0, 10) < cutoffDate || game.series_id === targetSeriesId);
  });
  const key = (row) => `${row.series_id}|${row.game_id}|${row.session ?? "1"}`;
  const byKey = new Map(accepted.map((game) => [key(game), game]));
  return { cutoff, key, byKey, uniqueAccepted: [...byKey.values()] };
}

/** Metadata-only aggregates. No fabricated KDA, GD@15, lane roles or macro rates. */
export function buildHistoricalSeed({ games, rosters, asOf, targetSeriesId }) {
  const { cutoff, key, byKey, uniqueAccepted } = selectAcceptedGames({ games, asOf, targetSeriesId });
  const seriesIds = [...new Set(uniqueAccepted.map((game) => game.series_id))].sort(
    (a, b) => Number(a) - Number(b)
  );
  const hasInvalidDuplicate2885343Session = games.some(
    (game) =>
      game.title === "lol" &&
      game.series_id === "2885343" &&
      game.session === "2" &&
      game.session_valid?.toLowerCase() !== "true"
  );
  const players = new Map();
  const seen = new Set();
  for (const roster of rosters) {
    if (roster.title !== "lol" || roster.participation_status?.toLowerCase() !== "active") continue;
    const game = byKey.get(key(roster));
    if (!game || !roster.player_id || !roster.team_id || !roster.character_id) continue;
    const unique = `${key(roster)}|${roster.team_id}|${roster.player_id}`;
    if (seen.has(unique)) continue;
    seen.add(unique);
    const playerKey = `${roster.team_id}|${roster.player_id}`;
    const player = players.get(playerKey) ?? { teamId: roster.team_id, playerId: roster.player_id, totalGames: 0, champions: new Map() };
    const champion = player.champions.get(roster.character_id) ?? { characterId: roster.character_id, games: 0, wins: 0 };
    champion.games += 1;
    champion.wins += Number(game.winner_team_id === roster.team_id);
    player.totalGames += 1;
    player.champions.set(roster.character_id, champion);
    players.set(playerKey, player);
  }
  const generatedAt = new Date().toISOString();
  const acceptedTimestamps = uniqueAccepted.map((game) => game.started_at).sort();
  const validSeries = new Set(uniqueAccepted.map((game) => game.series_id));
  return {
    source: "GRID meta/games.csv and meta/rosters.csv",
    generatedAt,
    asOf: new Date(cutoff).toISOString(),
    targetSeriesId,
    seriesIdRange: {
      first: seriesIds[0] ?? null,
      last: seriesIds.at(-1) ?? null,
    },
    filters: [
      "game.title=lol",
      "game.finished=true",
      "game.session_valid=true",
      "roster.participation_status=active and roster matches an accepted game session",
      "started_at < asOf (exclusive)",
      "other series must start before the asOf UTC date; target-series games must still start before asOf",
      "deduplicate by series_id, game_id and session",
      ...(hasInvalidDuplicate2885343Session
        ? ["exclude invalid duplicate session 2 for series 2885343 via session_valid=false"]
        : []),
      "exclude rolled-back game starts: final GRID meta/games.csv lists only games actually played",
    ],
    sourceNotes: [
      "GRID meta/games.csv lists final games actually played; rolled-back game starts are omitted (GRID data README).",
    ],
    coverage: { validGames: uniqueAccepted.length, validSeries: validSeries.size },
    dateWindow: {
      firstStartedAt: acceptedTimestamps[0] ?? null,
      lastStartedAt: acceptedTimestamps.at(-1) ?? null,
    },
    players: [...players.values()].map((player) => ({
      teamId: player.teamId,
      playerId: player.playerId,
      totalGames: player.totalGames,
      champions: [...player.champions.values()].map((champion) => ({
        ...champion,
        winRatePct: Number((100 * champion.wins / champion.games).toFixed(2)),
        smoothedWinRatePct: Number((100 * (champion.wins + 2) / (champion.games + 4)).toFixed(2)),
        pickSharePct: Number((100 * champion.games / player.totalGames).toFixed(2)),
      })).sort((a, b) => b.games - a.games || a.characterId.localeCompare(b.characterId)),
    })).sort((a, b) => a.teamId.localeCompare(b.teamId) || a.playerId.localeCompare(b.playerId)),
    limitations: ["Champion IDs are GRID IDs, not Data Dragon keys.", "Lane roles, KDA, GD@15 and macro metrics are unavailable in these metadata tables.", "Counts describe past appearances, not causal champion skill or win probability."],
  };
}

function main() {
  const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const args = process.argv.slice(2);
  const asOf = args[args.indexOf("--as-of") + 1];
  if (!args.includes("--as-of") || !asOf) throw new Error("Provide --as-of <ISO timestamp> to prevent a full-period seed from being presented as historical evidence.");
  const targetSeriesId = args.includes("--series") ? args[args.indexOf("--series") + 1] : undefined;
  if (!targetSeriesId) throw new Error("Provide --series <id> to prevent same-day lookahead.");
  const dataDir = path.resolve(process.env.STL_DATA_DIR || path.join(projectRoot, "../stl-hackathon-2026-grid-starter"));
  const result = buildHistoricalSeed({
    games: parseCsv(fs.readFileSync(path.join(dataDir, "meta/games.csv"), "utf8")),
    rosters: parseCsv(fs.readFileSync(path.join(dataDir, "meta/rosters.csv"), "utf8")),
    asOf, targetSeriesId,
  });
  const outputDir = path.join(projectRoot, ".local-grid");
  fs.mkdirSync(outputDir, { recursive: true });
  fs.writeFileSync(path.join(outputDir, "historical-seed.json"), `${JSON.stringify(result, null, 2)}\n`);
  const metadata = {
    source: result.source,
    generatedAt: result.generatedAt,
    asOf: result.asOf,
    targetSeriesId: result.targetSeriesId,
    seriesIdRange: result.seriesIdRange,
    coverage: result.coverage,
    dateWindow: result.dateWindow,
    filters: result.filters,
    sourceNotes: result.sourceNotes,
  };
  fs.writeFileSync(
    path.join(projectRoot, "src/data/historical-grid-seed-metadata.json"),
    `${JSON.stringify(metadata, null, 2)}\n`
  );
  console.log(
    `Built local historical seed as of ${result.asOf}: ${result.coverage.validGames} valid games across ${result.coverage.validSeries} series. Output: .local-grid/historical-seed.json`
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
