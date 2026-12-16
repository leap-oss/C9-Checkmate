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
console.log(`baked ${files} games, ${index.series.length} series, ${(bytes / 1e6).toFixed(1)} MB (step ${STEP}s)`);
