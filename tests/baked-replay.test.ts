import { describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { loadBakedReplay } from "@/lib/baked-replay";

const dir = path.resolve(__dirname, "../public/replays");
const index = JSON.parse(fs.readFileSync(path.join(dir, "index.json"), "utf8")) as {
  stepSec: number;
  series: Array<{ seriesId: string; games: Array<{ gameNumber: number }> }>;
};

describe("baked replays", () => {
  it("has a file for every game in the index, covering the whole match", () => {
    expect(index.series.length).toBeGreaterThan(0);
    for (const s of index.series) {
      for (const g of s.games) {
        const f = JSON.parse(fs.readFileSync(path.join(dir, `${s.seriesId}-g${g.gameNumber}.json`), "utf8"));
        const times = (Object.values(f.timeline.tracks) as number[][][]).flatMap((pts) => pts.map((p) => p[0]));
        expect(Math.max(...times), `${s.seriesId} g${g.gameNumber}`).toBeGreaterThan(f.durationSec * 0.9);
      }
    }
  });

  it("expands compact tuples back into keyframes", async () => {
    const raw = fs.readFileSync(path.join(dir, "3000374-g1.json"), "utf8");
    vi.stubGlobal("fetch", async () => new Response(raw));
    const replay = await loadBakedReplay("3000374", 1);
    const first = Object.values(replay!.timeline.tracks)[0][0];
    expect(Object.keys(first).sort()).toEqual(["snap", "state", "t", "x", "y"]);
    expect(["ALIVE", "COMBAT", "DEAD", "CLEARING_CAMP"]).toContain(first.state);
    expect(replay!.durationSec).toBe(1893);
    vi.unstubAllGlobals();
  });
});
