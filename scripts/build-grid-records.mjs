import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseCsv } from "./grid-backtest.mjs";

export function buildGridRecordMetadata({ games, asOf, targetSeriesId }) {
  const cutoff = Date.parse(asOf);
  if (!Number.isFinite(cutoff)) throw new Error("--as-of must be a valid ISO timestamp");
  if (!targetSeriesId) throw new Error("Provide --series <id> to apply the study-case cutoff");

  const cutoffDate = new Date(cutoff).toISOString().slice(0, 10);
  const uniqueGames = new Map();
  for (const game of games) {
    const startedAt = Date.parse(game.started_at);
    if (
      game.title !== "lol" ||
      game.finished?.toLowerCase() !== "true" ||
      game.session_valid?.toLowerCase() !== "true" ||
      !Number.isFinite(startedAt) ||
      startedAt >= cutoff ||
      (new Date(startedAt).toISOString().slice(0, 10) >= cutoffDate &&
        game.series_id !== targetSeriesId) ||
      ![game.team1_id, game.team2_id].includes(game.winner_team_id)
    ) {
      continue;
    }

    const key = `${game.series_id}|${game.game_id}|${game.session ?? "1"}`;
    if (!uniqueGames.has(key)) uniqueGames.set(key, game);
  }

  const acceptedGames = [...uniqueGames.values()];
  const records = new Map();
  for (const game of acceptedGames) {
    for (const [teamId, name] of [
      [game.team1_id, game.team1_name],
      [game.team2_id, game.team2_name],
    ]) {
      if (!teamId) continue;
      const record = records.get(teamId) ?? { name, games: 0, wins: 0, losses: 0 };
      record.games += 1;
      if (game.winner_team_id === teamId) record.wins += 1;
      else record.losses += 1;
      records.set(teamId, record);
    }
  }

  const timestamps = acceptedGames.map((game) => game.started_at).sort();
  return {
    source: "GRID meta/games.csv",
    generatedAt: new Date().toISOString(),
    asOf: new Date(cutoff).toISOString(),
    throughDate: timestamps.at(-1)?.slice(0, 10) ?? null,
    targetSeriesId,
    gamesAnalyzed: acceptedGames.length,
    seriesAnalyzed: new Set(acceptedGames.map((game) => game.series_id)).size,
    dateWindow: {
      firstStartedAt: timestamps[0] ?? null,
      lastStartedAt: timestamps.at(-1) ?? null,
    },
    filters: [
      "title=lol",
      "finished=true",
      "session_valid=true",
      "winner_team_id matches a participating team",
      "started_at < asOf",
      "exclude other series on the asOf UTC date",
      "deduplicate by series_id, game_id and session",
    ],
    teams: Object.fromEntries(
      [...records.entries()].sort(([a], [b]) => a.localeCompare(b))
    ),
  };
}

function main() {
  const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const args = process.argv.slice(2);
  const argument = (name) => args[args.indexOf(name) + 1];
  const asOf = argument("--as-of");
  const targetSeriesId = argument("--series");
  if (!args.includes("--as-of") || !asOf) throw new Error("Provide --as-of <ISO timestamp>");

  const dataDir = path.resolve(
    process.env.STL_DATA_DIR || path.join(projectRoot, "../stl-hackathon-2026-grid-starter")
  );
  const result = buildGridRecordMetadata({
    games: parseCsv(fs.readFileSync(path.join(dataDir, "meta/games.csv"), "utf8")),
    asOf,
    targetSeriesId,
  });
  const output = path.join(projectRoot, "src/data/grid-records-metadata.json");
  fs.writeFileSync(output, `${JSON.stringify(result, null, 2)}\n`);
  console.log(
    `Built GRID record metadata through ${result.throughDate}: ${result.gamesAnalyzed} games, ${result.seriesAnalyzed} series. Output: src/data/grid-records-metadata.json`
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();