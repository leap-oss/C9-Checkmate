import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import readline from "node:readline";
import { CHAMPION_BY_ID, PRO_CHAMPIONS } from "@/data/champions";
import { DraftSide, Role } from "@/types/esports";
import {
  HeroActivityState,
  MatchRecapTimeline,
  RecapFeedEvent,
  RecapKeyframe,
} from "@/engine/match-recap-sim";
import { RawGridSeriesPayload } from "@/engine/grid-normalizer";

export interface RealGridSeriesListItem {
  seriesId: string;
  event: string;
  stage: string;
  scheduledStart: string;
  teamsLabel: string;
  isHeadToHead: boolean;
  isCloud9Match: boolean;
  games: Array<{
    gameNumber: number;
    gameId: string;
    patch: string;
    team1Id: string;
    team1Name: string;
    team1Side: DraftSide;
    team2Id: string;
    team2Name: string;
    team2Side: DraftSide;
    winnerTeamId: string;
  }>;
}

export interface RealGridGameReplayPayload {
  source: "stl-grid-jsonl-zst";
  seriesId: string;
  gameNumber: number;
  durationSec: number;
  blueTeam: { id: string; name: string; kills: number; won: boolean };
  redTeam: { id: string; name: string; kills: number; won: boolean };
  draftActions: Array<{
    sequenceNumber: number;
    type: "ban" | "pick";
    teamId: string;
    championName: string;
    championId: string;
  }>;
  players: Array<{
    playerId: string;
    handle: string;
    teamId: string;
    side: DraftSide;
    role: Role;
    championName: string;
    championId: string;
    kills: number;
    deaths: number;
    assists: number;
    netWorth?: number;
    experiencePoints?: number;
    visionScore?: number;
  }>;
  /** Team gold and XP over time: [t, blueNetWorth, redNetWorth, blueXp, redXp], about every 10 s. */
  stats?: Array<[number, number, number, number, number]>;
  timeline: MatchRecapTimeline;
}

function parseCsvLine(line: string): string[] {
  const res: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === "," && !inQuotes) {
      res.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  res.push(cur);
  return res;
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

/**
 * Maps GRID character display name (e.g., "K'Sante", "Xin Zhao", "Kai'Sa", "Jarvan IV", "Renata Glasc")
 * to our canonical ChampionMeta ID so Riot Data Dragon icons resolve cleanly.
 */
export function mapGridCharacterNameToId(rawName: string): string {
  const trimmed = rawName.trim();
  if (CHAMPION_BY_ID[trimmed]) return trimmed;

  const normalized = trimmed.toLowerCase().replace(/[^a-z0-9]/g, "");
  for (const c of PRO_CHAMPIONS) {
    if (
      c.id.toLowerCase() === normalized ||
      c.name.toLowerCase().replace(/[^a-z0-9]/g, "") === normalized
    ) {
      return c.id;
    }
  }
  // Standard PascalCase fallback for Data Dragon (e.g., "Twisted Fate" -> "TwistedFate")
  return trimmed.replace(/[^A-Za-z0-9]/g, "");
}

/**
 * Resolves the sibling `stl-hackathon-2026-grid-starter` directory per AGENTS.md
 * (`STL_DATA_DIR`, defaulting to `../stl-hackathon-2026-grid-starter`).
 * Returns null if the proprietary data repo is not mounted locally.
 */
export function resolveStlDataDir(): string | null {
  const explicit = process.env.STL_DATA_DIR?.trim();
  if (explicit === "none" || explicit === "false" || explicit === "0") {
    return null;
  }
  const candidates = explicit
    ? [explicit]
    : [
        path.resolve(process.cwd(), "../stl-hackathon-2026-grid-starter"),
        path.resolve(process.cwd(), "stl-hackathon-2026-grid-starter"),
      ];

  for (const dir of candidates) {
    if (
      fs.existsSync(path.join(dir, "lol", "series.csv")) &&
      fs.existsSync(path.join(dir, "meta", "games.csv"))
    ) {
      return dir;
    }
  }
  return null;
}

/**
 * Reads `lol/series.csv` and `meta/games.csv` (filtering `session_valid == True` per AGENTS.md)
 * without touching or globbing `.zst` feeds.
 */
export function listRealGridSeries(params: {
  c9TeamId?: string;
  opponentTeamId?: string;
  limit?: number;
}): { available: boolean; dataDir: string | null; series: RealGridSeriesListItem[] } {
  const dataDir = resolveStlDataDir();
  if (!dataDir) {
    return { available: false, dataDir: null, series: [] };
  }

  const c9Id = params.c9TeamId ?? "47351";
  const oppId = params.opponentTeamId;
  const limit = params.limit ?? 20;

  const gamesLines = fs
    .readFileSync(path.join(dataDir, "meta", "games.csv"), "utf8")
    .trim()
    .split(/\r?\n/);
  const gHeaders = parseCsvLine(gamesLines[0]);
  const gIdx = Object.fromEntries(gHeaders.map((h, i) => [h, i]));

  const gamesBySeries = new Map<
    string,
    RealGridSeriesListItem["games"]
  >();

  for (let i = 1; i < gamesLines.length; i++) {
    const row = parseCsvLine(gamesLines[i]);
    if (row[gIdx.title] !== "lol") continue;
    if (
      row[gIdx.session_valid]?.toLowerCase() !== "true" ||
      row[gIdx.finished]?.toLowerCase() !== "true"
    ) {
      continue;
    }

    const sid = row[gIdx.series_id];
    const t1Id = row[gIdx.team1_id];
    const t2Id = row[gIdx.team2_id];

    const list = gamesBySeries.get(sid) ?? [];
    list.push({
      gameNumber: Number(row[gIdx.game_number] || list.length + 1),
      gameId: row[gIdx.game_id],
      patch: row[gIdx.patch] || "",
      team1Id: t1Id,
      team1Name: row[gIdx.team1_name],
      team1Side: row[gIdx.team1_side]?.toUpperCase() === "RED" ? "RED" : "BLUE",
      team2Id: t2Id,
      team2Name: row[gIdx.team2_name],
      team2Side: row[gIdx.team2_side]?.toUpperCase() === "RED" ? "RED" : "BLUE",
      winnerTeamId: row[gIdx.winner_team_id],
    });
    gamesBySeries.set(sid, list);
  }

  const seriesLines = fs
    .readFileSync(path.join(dataDir, "lol", "series.csv"), "utf8")
    .trim()
    .split(/\r?\n/);
  const sHeaders = parseCsvLine(seriesLines[0]);
  const sIdx = Object.fromEntries(sHeaders.map((h, i) => [h, i]));

  const matched: RealGridSeriesListItem[] = [];

  for (let i = 1; i < seriesLines.length; i++) {
    const row = parseCsvLine(seriesLines[i]);
    const sid = row[sIdx.series_id];
    const games = gamesBySeries.get(sid);
    if (!games || games.length === 0) continue;

    const teamIdsInSeries = new Set<string>();
    for (const g of games) {
      teamIdsInSeries.add(g.team1Id);
      teamIdsInSeries.add(g.team2Id);
    }

    const hasC9 = teamIdsInSeries.has(c9Id);
    const hasOpp = oppId ? teamIdsInSeries.has(oppId) : false;
    if (!hasC9 && !hasOpp) continue;

    matched.push({
      seriesId: sid,
      event: row[sIdx.event],
      stage: row[sIdx.stage],
      scheduledStart: row[sIdx.scheduled_start],
      teamsLabel: row[sIdx.teams],
      isHeadToHead: Boolean(hasC9 && hasOpp),
      isCloud9Match: hasC9,
      games: games.sort((a, b) => a.gameNumber - b.gameNumber),
    });
  }

  // Sort: Direct Head-to-Head first, then Opponent/C9 matches by most recent date
  matched.sort((a, b) => {
    if (a.isHeadToHead !== b.isHeadToHead) return a.isHeadToHead ? -1 : 1;
    return b.scheduledStart.localeCompare(a.scheduledStart);
  });

  return {
    available: true,
    dataDir,
    series: matched.slice(0, limit),
  };
}

function worldToPct(
  x: number,
  y: number,
  bounds: { minX: number; maxX: number; minY: number; maxY: number }
): { x: number; y: number } {
  const spanX = Math.max(1, bounds.maxX - bounds.minX);
  const spanY = Math.max(1, bounds.maxY - bounds.minY);
  const nx = ((x - bounds.minX) / spanX) * 100;
  // Invert Y so bottom-left Blue Nexus maps to (x ~ 8%, y ~ 92%)
  const ny = 100 - ((y - bounds.minY) / spanY) * 100;
  return {
    x: Math.max(2, Math.min(98, Number(nx.toFixed(2)))),
    y: Math.max(2, Math.min(98, Number(ny.toFixed(2)))),
  };
}

const KNOWN_ROLE_BY_HANDLE: Record<string, Role> = {
  // Cloud9 Kia
  thanatos: "TOP",
  blaber: "JNG",
  loki: "MID",
  apa: "MID",
  tactical: "BOT",
  zven: "BOT",
  vulcan: "SUP",
  // Team Liquid Alienware
  morgan: "TOP",
  impact: "TOP",
  josedeodo: "JNG",
  umti: "JNG",
  quid: "MID",
  yeon: "BOT",
  corejj: "SUP",
  // FlyQuest
  gakgos: "TOP",
  bwipo: "TOP",
  gryffinn: "JNG",
  inspired: "JNG",
  quad: "MID",
  massu: "BOT",
  cryogen: "SUP",
  busio: "SUP",
  // G2 Esports
  brokenblade: "TOP",
  skewmond: "JNG",
  caps: "MID",
  hanssama: "BOT",
  "hans sama": "BOT",
  labrov: "SUP",
  // T1
  doran: "TOP",
  oner: "JNG",
  faker: "MID",
  gumayusi: "BOT",
  smash: "BOT",
  keria: "SUP",
  // Gen.G
  kiin: "TOP",
  canyon: "JNG",
  chovy: "MID",
  ruler: "BOT",
  duro: "SUP",
};

/**
 * Streams a single `lol/events_{seriesId}_grid.jsonl.zst` file in memory via
 * Node's native `zlib.createZstdDecompress()` (zero disk decompression!),
 * reconstructing real player movement trajectories, kills, respawns, jungle/boss clears,
 * turret plates, and draft actions for `gameNumber`.
 */
export async function streamRealGridGameReplay(params: {
  seriesId: string;
  gameNumber: number;
  c9TeamId?: string;
  maxSeconds?: number;
}): Promise<RealGridGameReplayPayload | null> {
  const dataDir = resolveStlDataDir();
  if (!dataDir) return null;

  const safeId = params.seriesId.replace(/[^0-9]/g, "");
  const zstPath = path.join(dataDir, "lol", `events_${safeId}_grid.jsonl.zst`);
  if (!fs.existsSync(zstPath)) return null;

  const targetSeq = params.gameNumber || 1;
  const maxSeconds = params.maxSeconds ?? 7200; // Full match duration by default
  const c9TeamId = params.c9TeamId ?? "47351";

  interface SessionCapture {
    valid: boolean;
    bounds: { minX: number; maxX: number; minY: number; maxY: number };
    targetGameId: string | null;
    rolledBackGames: Set<string>;
    maxClockSec: number;
    blueTeam: { id: string; name: string; kills: number; won: boolean };
    redTeam: { id: string; name: string; kills: number; won: boolean };
    draftActions: RealGridGameReplayPayload["draftActions"];
    playerMeta: Map<
      string,
      {
        playerId: string;
        handle: string;
        teamId: string;
        side: DraftSide;
        championName: string;
        kills: number;
        deaths: number;
        assists: number;
        netWorth?: number;
        experiencePoints?: number;
        visionScore?: number;
      }
    >;
    rawPoints: Map<string, RecapKeyframe[]>;
    events: RecapFeedEvent[];
    firstBloodRecorded: boolean;
    stats: Array<[number, number, number, number, number]>;
    latest: Partial<Record<DraftSide, { nw: number; xp: number }>>;
  }

  const createEmptySession = (): SessionCapture => ({
    valid: true,
    bounds: { minX: 0, maxX: 15000, minY: -300, maxY: 14700 },
    targetGameId: null,
    rolledBackGames: new Set(),
    maxClockSec: 0,
    blueTeam: { id: "", name: "Blue", kills: 0, won: false },
    redTeam: { id: "", name: "Red", kills: 0, won: false },
    draftActions: [],
    playerMeta: new Map(),
    rawPoints: new Map(),
    events: [],
    firstBloodRecorded: false,
    stats: [],
    latest: {},
  });

  const sessions: SessionCapture[] = [];
  let cur = createEmptySession();
  sessions.push(cur);

  let currentClock = 0;

  const recordPoint = (
    pid: string,
    t: number,
    worldPos: { x?: number; y?: number } | undefined,
    state: HeroActivityState = "ALIVE",
    snap = false,
    label?: string
  ) => {
    if (t > maxSeconds) return;
    const pts = cur.rawPoints.get(pid) ?? [];
    let coords: { x: number; y: number } | null = null;
    if (
      worldPos &&
      typeof worldPos.x === "number" &&
      typeof worldPos.y === "number"
    ) {
      coords = worldToPct(worldPos.x, worldPos.y, cur.bounds);
    } else if (pts.length > 0) {
      coords = { x: pts[pts.length - 1].x, y: pts[pts.length - 1].y };
    }
    if (!coords) return;

    const prev = pts[pts.length - 1];
    // Avoid spamming duplicate stationary sub-second points unless state changed or snap
    if (
      prev &&
      !snap &&
      prev.state === state &&
      Math.abs(t - prev.t) < 2 &&
      Math.hypot(coords.x - prev.x, coords.y - prev.y) < 0.6
    ) {
      return;
    }

    // Don't overwrite a DEAD state before game-respawned-player arrives!
    if (prev && prev.state === "DEAD" && !snap && state === "ALIVE") {
      return;
    }

    pts.push({
      t,
      x: coords.x,
      y: coords.y,
      state,
      snap,
      label,
    });
    cur.rawPoints.set(pid, pts);
  };

  const rl = readline.createInterface({
    input: fs.createReadStream(zstPath).pipe(zlib.createZstdDecompress()),
    crlfDelay: Infinity,
  });

  for await (const line of rl) {
    if (!line.trim()) continue;
    const env = JSON.parse(line) as {
      events?: Array<{
        id?: string;
        type?: string;
        includesFullState?: boolean;
        actor?: {
          id?: string;
          type?: string;
          state?: {
            name?: string;
            position?: { x?: number; y?: number };
            game?: { position?: { x?: number; y?: number } };
          };
        };
        target?: {
          id?: string;
          type?: string;
          state?: {
            name?: string;
            position?: { x?: number; y?: number };
            game?: { position?: { x?: number; y?: number } };
          };
        };
        seriesState?: Record<string, unknown>;
        seriesStateDelta?: Record<string, unknown>;
      }>;
    };

    for (const ev of env.events ?? []) {
      const evType = ev.type ?? "";

      // Multi-session boundary per AGENTS.md
      if (evType === "grid-started-feed" && cur.playerMeta.size > 0) {
        cur = createEmptySession();
        sessions.push(cur);
        currentClock = 0;
      }

      // Rollback handling per AGENTS.md (`series-!started-game`)
      if (evType === "series-!started-game" && ev.target?.id) {
        cur.rolledBackGames.add(String(ev.target.id));
        if (cur.targetGameId === String(ev.target.id)) {
          cur.targetGameId = null;
          cur.rawPoints.clear();
          cur.events = [];
          cur.firstBloodRecorded = false;
        }
        continue;
      }

      const sState = (ev.seriesState ?? ev.seriesStateDelta) as
        | {
            valid?: boolean;
            games?: Array<{
              id?: string;
              sequenceNumber?: number;
              finished?: boolean;
              clock?: { currentSeconds?: number };
              map?: {
                bounds?: {
                  min?: { x?: number; y?: number };
                  max?: { x?: number; y?: number };
                };
              };
              draftActions?: Array<{
                sequenceNumber?: number;
                type?: string;
                drafter?: { id?: string };
                draftable?: { name?: string };
              }>;
              teams?: Array<{
                id?: string;
                name?: string;
                side?: string;
                won?: boolean;
                kills?: number;
                netWorth?: number;
                experiencePoints?: number;
                players?: Array<{
                  id?: string;
                  name?: string;
                  character?: { name?: string };
                  position?: { x?: number; y?: number };
                  alive?: boolean;
                  kills?: number;
                  deaths?: number;
                  killAssistsReceived?: number;
                  netWorth?: number;
                  experiencePoints?: number;
                  visionScore?: number;
                }>;
              }>;
            }>;
          }
        | undefined;

      if (typeof sState?.valid === "boolean") {
        cur.valid = sState.valid;
      }

      const games = sState?.games ?? [];
      let matchedGame = cur.targetGameId
        ? games.find((g) => String(g.id) === cur.targetGameId)
        : undefined;

      if (!matchedGame) {
        const candidate = games.find(
          (g) =>
            g.sequenceNumber === targetSeq &&
            g.id &&
            !cur.rolledBackGames.has(String(g.id))
        );
        if (candidate?.id) {
          cur.targetGameId = String(candidate.id);
          matchedGame = candidate;
        }
      }

      if (!matchedGame) continue;

      if (typeof matchedGame.clock?.currentSeconds === "number") {
        currentClock = matchedGame.clock.currentSeconds;
        if (currentClock > cur.maxClockSec) {
          cur.maxClockSec = currentClock;
        }
      }

      const b = matchedGame.map?.bounds;
      if (
        typeof b?.min?.x === "number" &&
        typeof b?.max?.x === "number" &&
        typeof b?.min?.y === "number" &&
        typeof b?.max?.y === "number"
      ) {
        cur.bounds = {
          minX: b.min.x,
          maxX: b.max.x,
          minY: b.min.y,
          maxY: b.max.y,
        };
      }

      if (
        matchedGame.draftActions &&
        matchedGame.draftActions.length > cur.draftActions.length
      ) {
        cur.draftActions = matchedGame.draftActions
          .filter((da) => da.draftable?.name)
          .map((da, idx) => ({
            sequenceNumber: da.sequenceNumber ?? idx + 1,
            type: da.type?.toLowerCase() === "ban" ? "ban" : "pick",
            teamId: String(da.drafter?.id ?? ""),
            championName: da.draftable!.name!,
            championId: mapGridCharacterNameToId(da.draftable!.name!),
          }));
      }

      // Extract team & player state + spatial positions
      for (const tm of matchedGame.teams ?? []) {
        const tid = String(tm.id ?? cur.playerMeta.get(tm.players?.[0]?.id ?? "")?.teamId ?? "");
        const sideUpper: DraftSide | null =
          tm.side?.toLowerCase() === "blue"
            ? "BLUE"
            : tm.side?.toLowerCase() === "red"
            ? "RED"
            : tid && tid === cur.blueTeam.id
            ? "BLUE"
            : tid && tid === cur.redTeam.id
            ? "RED"
            : null;

        if (sideUpper === "BLUE") {
          if (tid) cur.blueTeam.id = tid;
          if (tm.name) cur.blueTeam.name = tm.name;
          if (typeof tm.kills === "number") cur.blueTeam.kills = tm.kills;
          if (typeof tm.won === "boolean") cur.blueTeam.won = tm.won;
        } else if (sideUpper === "RED") {
          if (tid) cur.redTeam.id = tid;
          if (tm.name) cur.redTeam.name = tm.name;
          if (typeof tm.kills === "number") cur.redTeam.kills = tm.kills;
          if (typeof tm.won === "boolean") cur.redTeam.won = tm.won;
        }

        if (sideUpper && (typeof tm.netWorth === "number" || typeof tm.experiencePoints === "number")) {
          const was = cur.latest[sideUpper] ?? { nw: 0, xp: 0 };
          cur.latest[sideUpper] = { nw: tm.netWorth ?? was.nw, xp: tm.experiencePoints ?? was.xp };
        }

        for (const p of tm.players ?? []) {
          if (!p.id) continue;
          const pid = String(p.id);
          const existing = cur.playerMeta.get(pid);
          const resolvedSide = sideUpper ?? existing?.side ?? "BLUE";
          const resolvedTid =
            tid ||
            existing?.teamId ||
            (resolvedSide === "BLUE" ? cur.blueTeam.id : cur.redTeam.id);

          cur.playerMeta.set(pid, {
            playerId: pid,
            handle: (p.name ?? existing?.handle ?? pid).trim(),
            teamId: resolvedTid,
            side: resolvedSide,
            championName:
              p.character?.name ?? existing?.championName ?? "Orianna",
            kills: typeof p.kills === "number" ? p.kills : existing?.kills ?? 0,
            deaths:
              typeof p.deaths === "number" ? p.deaths : existing?.deaths ?? 0,
            assists:
              typeof p.killAssistsReceived === "number"
                ? p.killAssistsReceived
                : existing?.assists ?? 0,
            netWorth: p.netWorth ?? existing?.netWorth,
            experiencePoints: p.experiencePoints ?? existing?.experiencePoints,
            visionScore:
              typeof p.visionScore === "number"
                ? Math.round(p.visionScore)
                : existing?.visionScore,
          });

          if (p.position) {
            recordPoint(pid, currentClock, p.position, "ALIVE");
          }
        }
      }

      const { BLUE: latestBlue, RED: latestRed } = cur.latest;
      const lastStat = cur.stats[cur.stats.length - 1];
      if (latestBlue && latestRed && currentClock <= maxSeconds && (!lastStat || currentClock - lastStat[0] >= 10)) {
        cur.stats.push([currentClock, latestBlue.nw, latestRed.nw, latestBlue.xp, latestRed.xp]);
      }

      // Handle discrete tactical events up to maxSeconds
      if (currentClock <= maxSeconds) {
        // GRID nests an entity's world position under state.game.position
        const posOf = (st?: { position?: { x?: number; y?: number }; game?: { position?: { x?: number; y?: number } } }) =>
          st?.game?.position ?? st?.position;
        const actorPos = posOf(ev.actor?.state);
        const targetPos = posOf(ev.target?.state);
        const actorId = ev.actor?.id ? String(ev.actor.id) : "";
        const targetId = ev.target?.id ? String(ev.target.id) : "";
        const actorMeta = cur.playerMeta.get(actorId);
        const targetMeta = cur.playerMeta.get(targetId);

        if (evType === "player-killed-player" && actorMeta && targetMeta) {
          const isFb = !cur.firstBloodRecorded;
          cur.firstBloodRecorded = true;

          const killCoords = targetPos
            ? worldToPct(
                targetPos.x ?? 7500,
                targetPos.y ?? 7500,
                cur.bounds
              )
            : actorPos
            ? worldToPct(
                actorPos.x ?? 7500,
                actorPos.y ?? 7500,
                cur.bounds
              )
            : { x: 50, y: 50 };

          recordPoint(
            actorId,
            currentClock,
            actorPos,
            "COMBAT",
            false,
            isFb ? "First Blood!" : "Kill!"
          );
          recordPoint(
            targetId,
            currentClock,
            targetPos,
            "DEAD",
            false,
            "Eliminated"
          );

          const actorIsC9 =
            actorMeta.teamId === c9TeamId ||
            (!cur.blueTeam.id.includes(c9TeamId) &&
              !cur.redTeam.id.includes(c9TeamId) &&
              actorMeta.side === "BLUE");

          cur.events.push({
            id: ev.id ?? `kill-${currentClock}-${actorId}`,
            timeSec: currentClock,
            timeLabel: formatClock(currentClock),
            type: isFb ? "FIRST_BLOOD" : "KILL",
            favorSide: actorIsC9 ? "C9" : "OPPONENT",
            killerChampId: mapGridCharacterNameToId(actorMeta.championName),
            killerHandle: actorMeta.handle,
            victimChampId: mapGridCharacterNameToId(targetMeta.championName),
            victimHandle: targetMeta.handle,
            x: killCoords.x,
            y: killCoords.y,
            headline: `${isFb ? "FIRST BLOOD! " : ""}${actorMeta.handle} (${
              actorMeta.championName
            }) eliminated ${targetMeta.handle} (${targetMeta.championName})`,
          });
        } else if (evType === "game-respawned-player" && targetMeta) {
          const fountainPos =
            targetMeta.side === "BLUE"
              ? { x: cur.bounds.minX + 550, y: cur.bounds.minY + 650 }
              : { x: cur.bounds.maxX - 550, y: cur.bounds.maxY - 550 };
          recordPoint(
            targetId,
            currentClock,
            targetPos ?? fountainPos,
            "ALIVE",
            true,
            "Respawned at Base"
          );
        } else if (
          (evType === "player-completed-slayVoidGrub" ||
            (evType.startsWith("player-completed-slay") &&
              evType.endsWith("Dragon")) ||
            evType.includes("slayAtakhan") ||
            evType === "player-completed-slayRiftHerald" ||
            evType === "player-completed-slayBaron" ||
            evType.startsWith("player-completed-destroyTurretPlate") ||
            evType === "player-destroyed-tower" ||
            evType === "player-destroyed-fortifier" ||
            evType === "player-destroyed-base") &&
          actorMeta
        ) {
          const actorIsC9 =
            actorMeta.teamId === c9TeamId ||
            (cur.blueTeam.id !== c9TeamId &&
              cur.redTeam.id !== c9TeamId &&
              actorMeta.side === "BLUE");

          const isPlateOrTower =
            evType.includes("TurretPlate") ||
            evType.includes("tower") ||
            evType.includes("fortifier") ||
            evType.includes("base");
          const objLabel = evType.includes("VoidGrub")
            ? "Voidgrub"
            : evType.includes("ElderDragon")
            ? "Elder Dragon"
            : evType.includes("Dragon")
            ? "Dragon"
            : evType.includes("Atakhan")
            ? "Atakhan"
            : evType.includes("RiftHerald")
            ? "Rift Herald"
            : evType.includes("Baron")
            ? "Baron Nashor"
            : evType.includes("base")
            ? "Enemy Nexus"
            : evType.includes("fortifier")
            ? "Inhibitor"
            : evType.includes("tower")
            ? "Turret"
            : "Turret Plate";

          const defaultPos = evType.includes("Dragon")
            ? { x: 68, y: 70 }
            : evType.includes("VoidGrub") ||
              evType.includes("RiftHerald") ||
              evType.includes("Baron")
            ? { x: 33, y: 29 }
            : evType.includes("Top")
            ? { x: 20, y: 16 }
            : evType.includes("Bot")
            ? { x: 84, y: 80 }
            : { x: 52, y: 48 };

          const coords = actorPos
            ? worldToPct(
                actorPos.x ?? 7500,
                actorPos.y ?? 7500,
                cur.bounds
              )
            : defaultPos;

          recordPoint(
            actorId,
            currentClock,
            actorPos,
            isPlateOrTower ? "COMBAT" : "CLEARING_CAMP",
            false,
            objLabel
          );

          // Deduplicate rapid 3x Voidgrub single-second spam into clean feed items
          const prevEv = cur.events[cur.events.length - 1];
          if (
            !(
              prevEv &&
              prevEv.headline.includes(objLabel) &&
              Math.abs(prevEv.timeSec - currentClock) <= 8
            )
          ) {
            cur.events.push({
              id: ev.id ?? `obj-${currentClock}-${objLabel}`,
              timeSec: currentClock,
              timeLabel: formatClock(currentClock),
              type: isPlateOrTower ? "TOWER_PLATE" : "OBJECTIVE",
              favorSide: actorIsC9 ? "C9" : "OPPONENT",
              killerChampId: mapGridCharacterNameToId(actorMeta.championName),
              killerHandle: actorMeta.handle,
              objective: objLabel,
              x: coords.x,
              y: coords.y,
              headline: `${actorMeta.handle} (${actorMeta.championName}) secured ${objLabel}`,
            });
          }
        }
      }
    }
  }

  // Pick valid session that captured our target game
  const bestSession =
    sessions.find((s) => s.valid && s.targetGameId && s.playerMeta.size >= 10) ??
    sessions.find((s) => s.targetGameId && s.playerMeta.size > 0);

  if (!bestSession) return null;

  // Assign the 5 players of each side cleanly to TOP, JNG, MID, BOT, SUP
  const assignSideRoles = (side: DraftSide) => {
    const sidePlayers = Array.from(bestSession.playerMeta.values()).filter(
      (p) => p.side === side
    );
    const usedRoles = new Set<Role>();
    const assigned = new Map<string, Role>();

    // Pass 1: Known pro player handle lookup
    for (const p of sidePlayers) {
      const known = KNOWN_ROLE_BY_HANDLE[p.handle.toLowerCase()];
      if (known && !usedRoles.has(known)) {
        assigned.set(p.playerId, known);
        usedRoles.add(known);
      }
    }

    // Pass 2: Champion primary role lookup
    for (const p of sidePlayers) {
      if (assigned.has(p.playerId)) continue;
      const cid = mapGridCharacterNameToId(p.championName);
      const cMeta = CHAMPION_BY_ID[cid];
      if (cMeta && !usedRoles.has(cMeta.primaryRole)) {
        assigned.set(p.playerId, cMeta.primaryRole);
        usedRoles.add(cMeta.primaryRole);
      }
    }

    // Pass 3: Remaining unfilled roles
    const allRoles: Role[] = ["TOP", "JNG", "MID", "BOT", "SUP"];
    for (const p of sidePlayers) {
      if (assigned.has(p.playerId)) continue;
      const fallback = allRoles.find((r) => !usedRoles.has(r)) ?? "MID";
      assigned.set(p.playerId, fallback);
      usedRoles.add(fallback);
    }

    return sidePlayers.map((p) => ({
      ...p,
      role: assigned.get(p.playerId)!,
      championId: mapGridCharacterNameToId(p.championName),
    }));
  };

  const allAssignedPlayers = [
    ...assignSideRoles("BLUE"),
    ...assignSideRoles("RED"),
  ];

  const tracks: Record<string, RecapKeyframe[]> = {};
  for (const p of allAssignedPlayers) {
    const fountain: [number, number] =
      p.side === "BLUE" ? [8.5, 91.5] : [91.5, 8.5];
    const pts = bestSession.rawPoints.get(p.playerId) ?? [];
    if (pts.length === 0 || pts[0].t > 5) {
      pts.unshift({
        t: 0,
        x: fountain[0],
        y: fountain[1],
        state: "ALIVE",
        label: "Spawn",
      });
    }
    // Detect base-fountain snap jumps (recall completions!) when distance jumps > 38% toward fountain
    for (let i = 1; i < pts.length; i++) {
      const prev = pts[i - 1];
      const curr = pts[i];
      const distToFountain = Math.hypot(
        curr.x - fountain[0],
        curr.y - fountain[1]
      );
      const jumpDist = Math.hypot(curr.x - prev.x, curr.y - prev.y);
      if (distToFountain < 11 && jumpDist > 32 && prev.state !== "DEAD") {
        curr.snap = true;
        curr.label = "Recalled to Base";
      }
    }
    tracks[`${p.side}_${p.role}`] = pts;
  }

  // Some older series report a clock far past the real end of the game (7200 s for a 30 minute match),
  // so never run the timeline past the last position or event actually observed.
  const observedEnd = Math.max(
    0,
    ...Object.values(tracks).flatMap((pts) => pts.map((q) => q.t)),
    ...bestSession.events.map((e) => e.timeSec)
  );
  const effectiveDuration = Math.min(
    maxSeconds,
    Math.max(300, Math.min(bestSession.maxClockSec, Math.ceil(observedEnd) + 5))
  );

  return {
    source: "stl-grid-jsonl-zst",
    seriesId: safeId,
    gameNumber: targetSeq,
    durationSec: effectiveDuration,
    blueTeam: bestSession.blueTeam,
    redTeam: bestSession.redTeam,
    draftActions: bestSession.draftActions,
    players: allAssignedPlayers,
    stats: bestSession.stats,
    timeline: {
      durationSec: effectiveDuration,
      tracks,
      events: bestSession.events,
      campMarkers: [],
    },
  };
}

export interface ExtractedGameDraftRecord {
  seriesId: string;
  gameNumber: number;
  event?: string;
  teamsLabel?: string;
  blueTeam: { id: string; name: string; won?: boolean };
  redTeam: { id: string; name: string; won?: boolean };
  draftActions: Array<{
    sequenceNumber: number;
    type: "ban" | "pick";
    teamId: string;
    championName: string;
    championId: string;
  }>;
}

/**
 * Loads a 20-step historical draft record from gitignored `.local-grid/drafts/{seriesId}.json`
 * (built by `scripts/build-draft-records.mjs`), falling back to local `STL_DATA_DIR`
 * when present so draft records remain completely decoupled from spatial position replay.
 */
export async function loadRecordedGameDraft(params: {
  seriesId: string;
  gameNumber: number;
  draftsDirOverride?: string;
}): Promise<{
  source: "extracted-draft-json" | "local-stl-zst";
  record: ExtractedGameDraftRecord;
} | null> {
  const safeId = params.seriesId.replace(/[^0-9]/g, "");
  if (!safeId) return null;
  const targetGame = params.gameNumber || 1;

  const explicitDraftsDir =
    params.draftsDirOverride ?? process.env.LOCAL_GRID_DRAFTS_DIR?.trim();
  const draftsDir =
    explicitDraftsDir === "none"
      ? null
      : explicitDraftsDir || path.resolve(process.cwd(), ".local-grid", "drafts");

  if (draftsDir) {
    const filePath = path.join(draftsDir, `${safeId}.json`);
    if (fs.existsSync(filePath)) {
      const parsed = JSON.parse(fs.readFileSync(filePath, "utf8")) as {
        seriesId: string;
        event?: string;
        teamsLabel?: string;
        games?: Array<{
          gameNumber: number;
          blueTeam: { id: string; name: string; won?: boolean };
          redTeam: { id: string; name: string; won?: boolean };
          draftActions: Array<{
            sequenceNumber: number;
            type: "ban" | "pick";
            teamId: string;
            championName: string;
          }>;
        }>;
      };
      const found =
        parsed.games?.find((g) => g.gameNumber === targetGame) ??
        parsed.games?.[0];
      if (found) {
        return {
          source: "extracted-draft-json",
          record: {
            seriesId: safeId,
            gameNumber: found.gameNumber,
            event: parsed.event,
            teamsLabel: parsed.teamsLabel,
            blueTeam: found.blueTeam,
            redTeam: found.redTeam,
            draftActions: found.draftActions.map((da) => ({
              ...da,
              championId: mapGridCharacterNameToId(da.championName),
            })),
          },
        };
      }
    }
  }

  // Fallback to local STL_DATA_DIR fullState snapshot (draft actions only, no spatial coordinates)
  const rawState = await extractRealGridSeriesState(safeId);
  const seriesState = rawState?.data?.seriesState;
  if (!seriesState?.games || seriesState.games.length === 0) return null;

  const teamNameById = new Map(
    (seriesState.teams ?? []).map((t) => [String(t.id ?? ""), t.name ?? ""])
  );
  const game =
    seriesState.games.find((g) => g.sequenceNumber === targetGame) ??
    seriesState.games[0];
  if (!game || !game.draftActions || game.draftActions.length === 0) {
    return null;
  }

  const blue =
    (game.teams ?? []).find((t) => t.side?.toLowerCase() === "blue") ??
    game.teams?.[0];
  const red =
    (game.teams ?? []).find((t) => t.side?.toLowerCase() === "red") ??
    game.teams?.[1];

  const blueId = String(blue?.id ?? "");
  const redId = String(red?.id ?? "");

  return {
    source: "local-stl-zst",
    record: {
      seriesId: safeId,
      gameNumber: game.sequenceNumber ?? targetGame,
      blueTeam: {
        id: blueId,
        name: teamNameById.get(blueId) || "Blue Team",
        won: blue?.won,
      },
      redTeam: {
        id: redId,
        name: teamNameById.get(redId) || "Red Team",
        won: red?.won,
      },
      draftActions: game.draftActions
        .filter((da) => da.draftable?.name)
        .map((da, idx) => ({
          sequenceNumber: da.sequenceNumber ?? idx + 1,
          type: da.type?.toLowerCase() === "ban" ? "ban" : "pick",
          teamId: String(da.drafter?.id ?? ""),
          championName: da.draftable!.name!,
          championId: mapGridCharacterNameToId(da.draftable!.name!),
        })),
    },
  };
}

/**
 * Streams the final full `seriesState` snapshot from `lol/events_{seriesId}_grid.jsonl.zst`
 * so `/api/grid/sync` and the Developer Inspector normalize 100% real box-score telemetry.
 */
export async function extractRealGridSeriesState(
  seriesId: string
): Promise<RawGridSeriesPayload | null> {
  const dataDir = resolveStlDataDir();
  if (!dataDir) return null;

  const safeId = seriesId.replace(/[^0-9]/g, "");
  const zstPath = path.join(dataDir, "lol", `events_${safeId}_grid.jsonl.zst`);
  if (!fs.existsSync(zstPath)) return null;

  let latestValidFullState: NonNullable<
    NonNullable<RawGridSeriesPayload["data"]>["seriesState"]
  > | null = null;
  let currentSessionState: NonNullable<
    NonNullable<RawGridSeriesPayload["data"]>["seriesState"]
  > | null = null;

  const rl = readline.createInterface({
    input: fs.createReadStream(zstPath).pipe(zlib.createZstdDecompress()),
    crlfDelay: Infinity,
  });

  for await (const line of rl) {
    if (!line.trim()) continue;
    // Fast substring pre-check: only parse lines that carry `includesFullState` or session boundaries!
    if (
      !line.includes('"includesFullState":true') &&
      !line.includes("grid-started-feed")
    ) {
      continue;
    }
    const env = JSON.parse(line) as {
      events?: Array<{
        type?: string;
        includesFullState?: boolean;
        seriesState?: NonNullable<
          NonNullable<RawGridSeriesPayload["data"]>["seriesState"]
        > & { valid?: boolean };
      }>;
    };

    for (const ev of env.events ?? []) {
      if (ev.type === "grid-started-feed" && currentSessionState) {
        if (currentSessionState.games && currentSessionState.games.length > 0) {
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
    (currentSessionState as { valid?: boolean }).valid !== false &&
    (currentSessionState.games?.length ?? 0) > 0
      ? currentSessionState
      : latestValidFullState ?? currentSessionState;

  if (!chosen) return null;
  return { data: { seriesState: chosen } };
}
