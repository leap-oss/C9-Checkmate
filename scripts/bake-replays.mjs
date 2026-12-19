// Bakes full-length, downsampled replays into public/replays so the hosted demo can show them
// without the raw GRID files. Needs the app running locally with STL_DATA_DIR available:
//   npm run dev   (in another terminal), then: npm run replays:bake
// The output is derived data (a position sample every STEP seconds), not the original event files.
import fs from "node:fs";
import path from "node:path";

const BASE = process.env.BASE_URL || "http://localhost:3000";
const STEP = Number(process.env.STEP_SEC || 6);
const OUT = path.resolve(process.cwd(), "public/replays");

const r1 = (n) => Math.round(n * 10) / 10;

// ---- Cross-game macro aggregates (what the hosted demo reads; no raw events) ----
const aggregates = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), "src/data/grid-team-aggregates.json"), "utf8"));
const CUTOFF = aggregates.asOf;
const TARGET_SERIES = aggregates.targetSeriesId;
const HELD_OUT_FROM_GAME = 4; // the case study predicts Game 4 of the target series, so it stays out of the aggregates
const GRID_N = 12;
const WINDOWS = [[0, 300], [300, 600], [600, 900]];
const LEAD_AT = [600, 900, 1200];
const OBJECTIVES = ["Dragon", "Voidgrub", "Rift Herald", "Baron Nashor", "Turret Plate", "Turret"];
const ROLES = ["TOP", "JNG", "MID", "BOT", "SUP"];
const inScope = (series, game) =>
  series.scheduledStart < CUTOFF && !(series.seriesId === TARGET_SERIES && game.gameNumber >= HELD_OUT_FROM_GAME);

const median = (a) => { if (!a.length) return null; const b = [...a].sort((x, y) => x - y); const m = b.length >> 1; return Math.round(b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2); };
const mean = (a) => (a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null);

const teams = new Map();
const teamAcc = (id, name) => {
  if (!teams.has(id)) teams.set(id, { name, games: 0, wins: 0, fb: [], fbOf: 0, obj: {}, lead: {}, heat: {}, heatGames: { BLUE: 0, RED: 0 } });
  return teams.get(id);
};

function accumulate(replay, c9Id) {
  const sides = { BLUE: replay.blueTeam, RED: replay.redTeam };
  const c9Side = replay.blueTeam.id === c9Id ? "BLUE" : replay.redTeam.id === c9Id ? "RED" : null;
  const acc = {};
  for (const [side, t] of Object.entries(sides)) {
    if (!t.id) return;
    acc[side] = teamAcc(t.id, t.name);
    acc[side].games++; acc[side].fbOf++;
    if (t.won) acc[side].wins++;
  }
  const sideOfEvent = (e) => (!c9Side ? null : e.favorSide === "C9" ? c9Side : c9Side === "BLUE" ? "RED" : "BLUE");
  const firsts = {};
  for (const e of [...replay.timeline.events].sort((a, b) => a.timeSec - b.timeSec)) {
    const side = sideOfEvent(e);
    if (!side) continue;
    if (e.type === "FIRST_BLOOD") acc[side].fb.push(e.timeSec);
    if (!e.objective || !OBJECTIVES.includes(e.objective)) continue;
    const o = (acc[side].obj[e.objective] ??= { games: 0, firstSecs: [], counts: [], tookFirst: 0, _g: -1 });
    firsts[e.objective] ??= {};
    if (!(side in firsts[e.objective])) firsts[e.objective][side] = e.timeSec;
    if (o._g !== replay.gameNumber + ":" + replay.seriesId) { o._g = replay.gameNumber + ":" + replay.seriesId; o.games++; o.firstSecs.push(e.timeSec); o.counts.push(0); }
    o.counts[o.counts.length - 1]++;
  }
  for (const [kind, bySide] of Object.entries(firsts)) {
    const first = Object.entries(bySide).sort((a, b) => a[1] - b[1])[0][0];
    acc[first].obj[kind].tookFirst++;
  }
  const stats = replay.stats ?? [];
  for (const T of LEAD_AT) {
    const row = [...stats].reverse().find((r) => r[0] <= T);
    if (!row || replay.durationSec < T) continue;
    for (const [side, other, i, j] of [["BLUE", "RED", 1, 2], ["RED", "BLUE", 2, 1]]) {
      (acc[side].lead[T] ??= []).push(row[i] - row[j]);
    }
  }
  for (const [side] of Object.entries(sides)) {
    acc[side].heatGames[side]++;
    for (const role of ROLES) {
      const pts = [...(replay.timeline.tracks[`${side}_${role}`] ?? [])].sort((a, b) => a.t - b.t);
      WINDOWS.forEach(([from, to], wi) => {
        const grid = ((((acc[side].heat[role] ??= {})[side] ??= [])[wi]) ??= new Array(GRID_N * GRID_N).fill(0));
        pts.forEach((p, i) => {
          if (p.t < from || p.t >= to || p.state === "DEAD") return;
          const dt = Math.min(15, (pts[i + 1]?.t ?? p.t) - p.t);
          const cx = Math.min(GRID_N - 1, Math.max(0, Math.floor((p.x / 100) * GRID_N)));
          const cy = Math.min(GRID_N - 1, Math.max(0, Math.floor((p.y / 100) * GRID_N)));
          grid[cy * GRID_N + cx] += dt;
        });
      });
    }
  }
}

function finishTeam(t) {
  const objectives = {};
  for (const [k, o] of Object.entries(t.obj)) {
    objectives[k] = { games: o.games, medianFirstSec: median(o.firstSecs), tookFirst: o.tookFirst, avgCount: Math.round((o.counts.reduce((a, b) => a + b, 0) / t.games) * 10) / 10 };
  }
  const goldLead = Object.fromEntries(Object.entries(t.lead).map(([T, v]) => [T, { avg: mean(v), n: v.length }]));
  const heat = {};
  for (const [role, bySide] of Object.entries(t.heat)) {
    for (const [side, wins] of Object.entries(bySide)) {
      if (t.heatGames[side] < 2) continue; // one game is an anecdote, not a pattern
      ((heat[role] ??= {})[side] = wins.map((g) => { const m = Math.max(...g, 1); return g.map((v) => Math.round((v / m) * 99)); }));
    }
  }
  return { name: t.name, games: t.games, wins: t.wins, firstBlood: { taken: t.fb.length, of: t.fbOf, medianSec: median(t.fb) }, objectives, goldLead, heatGames: t.heatGames, heat };
}

function downsample(points, states) {
  const sorted = [...points].sort((a, b) => a.t - b.t);
  const kept = [];
  let last = null, prev = null;
  const push = (p) => {
    if (!states.includes(p.state)) states.push(p.state);
    kept.push([p.t, r1(p.x), r1(p.y), states.indexOf(p.state), p.snap ? 1 : 0]);
    last = p;
  };
  sorted.forEach((p, i) => {
    const isEdge = i === 0 || i === sorted.length - 1;
    const changed = prev && p.state !== prev.state;
    if (changed && last !== prev) push(prev); // keep the point just before a death or respawn
    if (isEdge || changed || p.snap || !last || p.t - last.t >= STEP) { if (last !== p) push(p); }
    prev = p;
  });
  return kept;
}

async function getJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.json();
}

fs.mkdirSync(OUT, { recursive: true });
const list = await getJson(`${BASE}/api/grid/series?limit=50`);
if (!list.available) throw new Error("Series API says unavailable. Is STL_DATA_DIR set and the app running locally?");

const index = { version: 1, stepSec: STEP, c9TeamId: list.c9TeamId, series: [] };
let files = 0, bytes = 0;
for (const s of list.series) {
  const games = [];
  for (const g of s.games) {
    try {
      const { replay } = await getJson(`${BASE}/api/grid/replay?seriesId=${s.seriesId}&gameNumber=${g.gameNumber}`);
      if (inScope(s, g)) accumulate(replay, list.c9TeamId);
      const states = [];
      const tracks = Object.fromEntries(Object.entries(replay.timeline.tracks).map(([k, v]) => [k, downsample(v, states)]));
      const out = { v: 1, stepSec: STEP, states, ...replay, timeline: { ...replay.timeline, tracks } };
      const body = JSON.stringify(out);
      fs.writeFileSync(path.join(OUT, `${s.seriesId}-g${g.gameNumber}.json`), body);
      files++; bytes += body.length;
      games.push(g);
    } catch (e) { console.warn("skip", s.seriesId, g.gameNumber, e.message); }
  }
  if (games.length) index.series.push({ ...s, games });
}
fs.writeFileSync(path.join(OUT, "index.json"), JSON.stringify(index));
const macro = {
  version: 1,
  asOf: CUTOFF,
  note: `Aggregated from recorded games before the cutoff; Game ${HELD_OUT_FROM_GAME} of series ${TARGET_SERIES} is held out. Heat grids are ${GRID_N}x${GRID_N}, scaled 0-99 per grid.`,
  gridSize: GRID_N,
  windows: WINDOWS,
  leadAt: LEAD_AT,
  teams: Object.fromEntries([...teams.entries()].map(([id, t]) => [id, finishTeam(t)])),
};
fs.writeFileSync(path.join(OUT, "macro.json"), JSON.stringify(macro));
console.log(`macro aggregates: ${teams.size} teams, ${(JSON.stringify(macro).length / 1e3).toFixed(0)} KB`);
console.log(`baked ${files} games, ${index.series.length} series, ${(bytes / 1e6).toFixed(1)} MB (step ${STEP}s)`);
