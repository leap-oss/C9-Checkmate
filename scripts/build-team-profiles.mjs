import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseCsv } from "./grid-backtest.mjs";
import { selectAcceptedGames } from "./build-grid-seed.mjs";
import { extractSeriesDraftRecordFromZst } from "./build-draft-records.mjs";

/**
 * Builds the aggregate-only team/player scouting profile used by the app.
 *
 * Inputs (local only, never committed): GRID meta/games.csv, meta/rosters.csv
 * and the draft actions inside each series event file.
 * Output (committed): counts per team, player and champion. No game rows,
 * series rows, positions or event streams are written.
 */

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ROLES = ["TOP", "JNG", "MID", "BOT", "SUP"];
const MAX_POOL = 12;

export function loadChampionCatalog(source) {
  const byName = new Map();
  const primaryRole = new Map();
  const pattern = /id: "([^"]+)",\s*(?:ddragonId: "[^"]+",\s*)?name: "([^"]+)",\s*roles: \[[^\]]*\],\s*primaryRole: "([A-Z]+)"/g;
  for (const match of source.matchAll(pattern)) {
    byName.set(match[2], match[1]);
    primaryRole.set(match[1], match[3]);
  }
  return { byName, primaryRole };
}

function topCounts(map, limit) {
  return [...map.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([championId, count]) => ({ championId, count }));
}

export function buildTeamAggregates({ games, rosters, config, catalog, asOf, targetSeriesId, draftsBySeries = new Map() }) {
  const { key, byKey, uniqueAccepted } = selectAcceptedGames({ games, asOf, targetSeriesId });
  const activeRows = [];
  const seen = new Set();
  for (const row of rosters) {
    if (row.title !== "lol" || row.participation_status?.toLowerCase() !== "active") continue;
    const game = byKey.get(key(row));
    if (!game || !row.player_id || !row.team_id || !row.character_name) continue;
    const unique = `${key(row)}|${row.team_id}|${row.player_id}`;
    if (seen.has(unique)) continue;
    seen.add(unique);
    activeRows.push({ row, game });
  }

  const teams = {};
  for (const team of config.teams) {
    const roleByPlayer = new Map(ROLES.map((role) => [team.roster[role].id, role]));
    const teamGames = uniqueAccepted.filter((g) => g.team1_id === team.id || g.team2_id === team.id);
    const sides = { blue: { games: 0, wins: 0 }, red: { games: 0, wins: 0 } };
    for (const game of teamGames) {
      const side = (game.team1_id === team.id ? game.team1_side : game.team2_side)?.toLowerCase();
      if (!sides[side]) continue;
      sides[side].games += 1;
      sides[side].wins += Number(game.winner_team_id === team.id);
    }

    // Player pools use each player's whole recorded history, including earlier teams.
    const players = {};
    for (const role of ROLES) {
      const playerId = team.roster[role].id;
      const champions = new Map();
      let total = 0;
      let uncatalogued = 0;
      for (const { row, game } of activeRows) {
        if (row.player_id !== playerId) continue;
        total += 1;
        const championId = catalog.byName.get(row.character_name);
        if (!championId) { uncatalogued += 1; continue; }
        const entry = champions.get(championId) ?? { championId, games: 0, wins: 0 };
        entry.games += 1;
        entry.wins += Number(game.winner_team_id === row.team_id);
        champions.set(championId, entry);
      }
      const sorted = [...champions.values()].sort(
        (a, b) => b.games - a.games || b.wins - a.wins || a.championId.localeCompare(b.championId)
      );
      players[playerId] = {
        games: total,
        distinctChampions: sorted.length,
        gamesOnUncataloguedChampions: uncatalogued,
        champions: sorted.slice(0, MAX_POOL),
      };
    }

    // Champion pairs the team fielded together.
    const lineupByGame = new Map();
    for (const { row } of activeRows) {
      if (row.team_id !== team.id) continue;
      const championId = catalog.byName.get(row.character_name);
      if (!championId) continue;
      const list = lineupByGame.get(key(row)) ?? [];
      list.push(championId);
      lineupByGame.set(key(row), list);
    }
    const pairs = new Map();
    for (const [gameKey, lineup] of lineupByGame) {
      const won = byKey.get(gameKey).winner_team_id === team.id;
      const sorted = [...lineup].sort();
      for (let i = 0; i < sorted.length; i += 1) {
        for (let j = i + 1; j < sorted.length; j += 1) {
          const id = `${sorted[i]}|${sorted[j]}`;
          const entry = pairs.get(id) ?? { champions: [sorted[i], sorted[j]], games: 0, wins: 0 };
          entry.games += 1;
          entry.wins += Number(won);
          pairs.set(id, entry);
        }
      }
    }
    const topPairs = [...pairs.values()]
      .filter((pair) => pair.games >= 3)
      .sort((a, b) => b.games - a.games || b.wins - a.wins || a.champions.join().localeCompare(b.champions.join()))
      .slice(0, 5);

    // Draft-order tendencies from recorded pick/ban sequences.
    const phase1Bans = new Map();
    const blueFirstPicks = new Map();
    const lastPickRoles = Object.fromEntries(ROLES.map((role) => [role, 0]));
    const firstRotationRoles = Object.fromEntries(ROLES.map((role) => [role, 0]));
    let draftGames = 0;
    const roleOfPick = (game, championName) => {
      const hit = activeRows.find(
        ({ row }) => row.series_id === game.series_id && row.game_id === game.game_id &&
          row.team_id === team.id && row.character_name === championName
      );
      const rosterRole = hit ? roleByPlayer.get(hit.row.player_id) : undefined;
      if (rosterRole) return rosterRole;
      const championId = catalog.byName.get(championName);
      return championId ? catalog.primaryRole.get(championId) : undefined;
    };
    for (const game of teamGames) {
      const record = draftsBySeries.get(game.series_id);
      const draft = record?.games.find((g) => String(g.gameNumber) === String(game.game_number));
      if (!draft || draft.draftActions.length !== 20) continue;
      const actions = [...draft.draftActions].sort((a, b) => a.sequenceNumber - b.sequenceNumber);
      draftGames += 1;
      for (const action of actions.slice(0, 6)) {
        if (action.type !== "ban" || action.teamId !== team.id) continue;
        const championId = catalog.byName.get(action.championName);
        if (championId) phase1Bans.set(championId, (phase1Bans.get(championId) ?? 0) + 1);
      }
      const picks = actions.filter((action) => action.type === "pick");
      const first = picks[0];
      if (first?.teamId === team.id) {
        const championId = catalog.byName.get(first.championName);
        if (championId) blueFirstPicks.set(championId, (blueFirstPicks.get(championId) ?? 0) + 1);
      }
      for (const pick of picks.slice(0, 3)) {
        if (pick.teamId !== team.id) continue;
        const role = roleOfPick(game, pick.championName);
        if (role) firstRotationRoles[role] += 1;
      }
      const last = picks.at(-1);
      if (last?.teamId === team.id) {
        const role = roleOfPick(game, last.championName);
        if (role) lastPickRoles[role] += 1;
      }
    }

    teams[team.id] = {
      games: teamGames.length,
      blue: sides.blue,
      red: sides.red,
      draftGames,
      phase1Bans: topCounts(phase1Bans, 5),
      blueFirstPicks: topCounts(blueFirstPicks, 5),
      lastPickRoles,
      firstRotationRoles,
      pairs: topPairs,
      players,
    };
  }

  const timestamps = uniqueAccepted.map((game) => game.started_at).sort();
  return {
    source: "GRID meta/games.csv, meta/rosters.csv and per-series draft actions",
    scope: "Aggregate counts only. No game rows, series rows, positions or event streams.",
    generatedAt: new Date().toISOString(),
    asOf: new Date(Date.parse(asOf)).toISOString(),
    targetSeriesId,
    coverage: {
      validGames: uniqueAccepted.length,
      validSeries: new Set(uniqueAccepted.map((game) => game.series_id)).size,
      firstStartedAt: timestamps[0] ?? null,
      lastStartedAt: timestamps.at(-1) ?? null,
    },
    notes: [
      "Player pools count every accepted game the player appeared in, including games for earlier teams.",
      "Team side records, champion pairs and draft tendencies count only games played for the listed team.",
      `Player pools list at most ${MAX_POOL} champions by games played; champions outside the app catalog are counted in gamesOnUncataloguedChampions.`,
      "Roles for draft-order tendencies come from the current roster mapping, falling back to the champion's catalog primary role for former players.",
    ],
    teams,
  };
}

async function mapLimit(items, limit, worker) {
  const queue = [...items];
  await Promise.all(
    Array.from({ length: limit }, async () => {
      while (queue.length) await worker(queue.shift());
    })
  );
}

async function main() {
  const args = process.argv.slice(2);
  const metadata = JSON.parse(
    fs.readFileSync(path.join(projectRoot, "src/data/historical-grid-seed-metadata.json"), "utf8")
  );
  const asOf = args.includes("--as-of") ? args[args.indexOf("--as-of") + 1] : metadata.asOf;
  const targetSeriesId = args.includes("--series") ? args[args.indexOf("--series") + 1] : metadata.targetSeriesId;
  const dataDir = path.resolve(process.env.STL_DATA_DIR || path.join(projectRoot, "../stl-hackathon-2026-grid-starter"));
  const games = parseCsv(fs.readFileSync(path.join(dataDir, "meta/games.csv"), "utf8"));
  const rosters = parseCsv(fs.readFileSync(path.join(dataDir, "meta/rosters.csv"), "utf8"));
  const config = JSON.parse(fs.readFileSync(path.join(projectRoot, "src/data/team-roster-config.json"), "utf8"));
  const catalog = loadChampionCatalog(fs.readFileSync(path.join(projectRoot, "src/data/champions.ts"), "utf8"));

  const teamIds = new Set(config.teams.map((team) => team.id));
  const { uniqueAccepted } = selectAcceptedGames({ games, asOf, targetSeriesId });
  const seriesIds = [...new Set(
    uniqueAccepted.filter((g) => teamIds.has(g.team1_id) || teamIds.has(g.team2_id)).map((g) => g.series_id)
  )];
  const draftsBySeries = new Map();
  if (!args.includes("--skip-drafts")) {
    await mapLimit(seriesIds, 4, async (seriesId) => {
      const record = await extractSeriesDraftRecordFromZst(
        path.join(dataDir, "lol", `events_${seriesId}_grid.jsonl.zst`),
        { seriesId }
      );
      if (record) draftsBySeries.set(seriesId, record);
    });
  }

  const result = buildTeamAggregates({ games, rosters, config, catalog, asOf, targetSeriesId, draftsBySeries });
  fs.writeFileSync(
    path.join(projectRoot, "src/data/grid-team-aggregates.json"),
    `${JSON.stringify(result, null, 2)}\n`
  );
  console.log(
    `Built team aggregates as of ${result.asOf}: ${result.coverage.validGames} games, ` +
      `${draftsBySeries.size}/${seriesIds.length} series with draft records.`
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
