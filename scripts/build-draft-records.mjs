import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import readline from "node:readline";
import { fileURLToPath } from "node:url";
import { parseCsv } from "./grid-backtest.mjs";

const projectRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  ".."
);

const DEFAULT_FEATURED_SERIES_IDS = [
  "3000374",
  "3000378",
  "3000372",
  "2980509",
  "2964606",
  "2964589",
  "2958260",
  "2958259",
  "2958255",
  "2953535",
  "2950569",
  "2950561",
  "2949975",
  "2847267",
  "2847266",
  "2847265",
  "2847263",
  "2847259",
];

/**
 * Streams a single `.jsonl.zst` series file and extracts ONLY the final valid
 * draft record (20 pick/ban steps + team names/IDs per game) without copying
 * any spatial coordinates, kills, or raw event feeds.
 */
export async function extractSeriesDraftRecordFromZst(zstPath, seriesMeta = {}) {
  if (!fs.existsSync(zstPath)) return null;

  let latestValidFullState = null;
  let currentSessionState = null;

  const rl = readline.createInterface({
    input: fs.createReadStream(zstPath).pipe(zlib.createZstdDecompress()),
    crlfDelay: Infinity,
  });

  for await (const line of rl) {
    if (!line.trim()) continue;
    if (
      !line.includes('"includesFullState":true') &&
      !line.includes("grid-started-feed")
    ) {
      continue;
    }
    const env = JSON.parse(line);
    for (const ev of env.events ?? []) {
      if (ev.type === "grid-started-feed" && currentSessionState) {
        if ((currentSessionState.games?.length ?? 0) > 0) {
          latestValidFullState = currentSessionState;
        }
        currentSessionState = null;
      }
      if (ev.includesFullState && ev.seriesState) {
        currentSessionState = ev.seriesState;
      }
    }
  }

  const chosen =
    currentSessionState &&
    currentSessionState.valid !== false &&
    (currentSessionState.games?.length ?? 0) > 0
      ? currentSessionState
      : latestValidFullState ?? currentSessionState;

  if (!chosen || !Array.isArray(chosen.games) || chosen.games.length === 0) {
    return null;
  }

  const seriesTeamNames = new Map(
    (chosen.teams ?? []).map((t) => [String(t.id ?? ""), String(t.name ?? "")])
  );

  const games = chosen.games
    .filter((g) => Array.isArray(g.draftActions) && g.draftActions.length > 0)
    .map((g, index) => {
      const gameNumber = Number(g.sequenceNumber ?? index + 1);
      const blue =
        (g.teams ?? []).find((t) => String(t.side ?? "").toLowerCase() === "blue") ??
        g.teams?.[0] ??
        {};
      const red =
        (g.teams ?? []).find((t) => String(t.side ?? "").toLowerCase() === "red") ??
        g.teams?.[1] ??
        {};

      const blueId = String(blue.id ?? "");
      const redId = String(red.id ?? "");

      return {
        gameNumber,
        blueTeam: {
          id: blueId,
          name: String(blue.name || seriesTeamNames.get(blueId) || "Blue Team"),
          won: Boolean(blue.won),
        },
        redTeam: {
          id: redId,
          name: String(red.name || seriesTeamNames.get(redId) || "Red Team"),
          won: Boolean(red.won),
        },
        draftActions: (g.draftActions ?? [])
          .filter((da) => da.draftable?.name)
          .map((da, idx) => ({
            sequenceNumber: Number(da.sequenceNumber ?? idx + 1),
            type: String(da.type ?? "").toLowerCase() === "ban" ? "ban" : "pick",
            teamId: String(da.drafter?.id ?? ""),
            championName: String(da.draftable.name),
          })),
      };
    });

  if (games.length === 0) return null;

  return {
    seriesId: String(chosen.id ?? seriesMeta.seriesId ?? ""),
    event: String(seriesMeta.event ?? ""),
    stage: String(seriesMeta.stage ?? ""),
    scheduledStart: String(seriesMeta.scheduledStart ?? ""),
    teamsLabel: String(seriesMeta.teamsLabel ?? ""),
    games,
  };
}

async function main() {
  const dataDir = path.resolve(
    process.env.STL_DATA_DIR ||
      path.join(projectRoot, "../stl-hackathon-2026-grid-starter")
  );
  const seriesCsvPath = path.join(dataDir, "lol", "series.csv");
  if (!fs.existsSync(seriesCsvPath)) {
    throw new Error(
      `STL_DATA_DIR lol/series.csv not found at ${seriesCsvPath}`
    );
  }

  const args = process.argv.slice(2);
  const seriesArgIdx = args.indexOf("--series");
  const requestedIds =
    seriesArgIdx >= 0 && args[seriesArgIdx + 1]
      ? args[seriesArgIdx + 1].split(",").map((s) => s.trim()).filter(Boolean)
      : DEFAULT_FEATURED_SERIES_IDS;

  const seriesRows = parseCsv(fs.readFileSync(seriesCsvPath, "utf8"));
  const metaById = new Map(
    seriesRows.map((r) => [
      r.series_id,
      {
        seriesId: r.series_id,
        event: r.event,
        stage: r.stage,
        scheduledStart: r.scheduled_start,
        teamsLabel: r.teams,
      },
    ])
  );

  // Output MUST remain in gitignored `.local-grid/drafts/` until organizers confirm
  // whether static draft records may be committed to a public repository.
  const outDir = path.join(projectRoot, ".local-grid", "drafts");
  fs.mkdirSync(outDir, { recursive: true });

  const index = [];
  for (const sid of requestedIds) {
    const safeId = sid.replace(/[^0-9]/g, "");
    const zstPath = path.join(dataDir, "lol", `events_${safeId}_grid.jsonl.zst`);
    const record = await extractSeriesDraftRecordFromZst(
      zstPath,
      metaById.get(safeId) ?? { seriesId: safeId }
    );
    if (!record) continue;

    fs.writeFileSync(
      path.join(outDir, `${safeId}.json`),
      `${JSON.stringify(record, null, 2)}\n`,
      "utf8"
    );
    index.push({
      seriesId: record.seriesId,
      event: record.event,
      stage: record.stage,
      scheduledStart: record.scheduledStart,
      teamsLabel: record.teamsLabel,
      gameNumbers: record.games.map((g) => g.gameNumber),
    });
  }

  fs.writeFileSync(
    path.join(outDir, "index.json"),
    `${JSON.stringify({ generatedAt: new Date().toISOString(), series: index }, null, 2)}\n`,
    "utf8"
  );

  console.log(
    `Extracted ${index.length} series draft records into .local-grid/drafts/ (gitignored).`
  );
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
