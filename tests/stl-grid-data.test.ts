import { describe, expect, it } from "vitest";
import {
  extractRealGridSeriesState,
  listRealGridSeries,
  mapGridCharacterNameToId,
  resolveStlDataDir,
  streamRealGridGameReplay,
} from "@/lib/stl-grid-data";

describe("Official STL 2026 GRID Zstandard (.jsonl.zst) Streaming Reader", () => {
  it("maps GRID character names (punctuation & spaces) cleanly to canonical Champion IDs", () => {
    expect(mapGridCharacterNameToId("K'Sante")).toBe("KSante");
    expect(mapGridCharacterNameToId("Kai'Sa")).toBe("KaiSa");
    expect(mapGridCharacterNameToId("Xin Zhao")).toBe("XinZhao");
    expect(mapGridCharacterNameToId("Jarvan IV")).toBe("JarvanIV");
    expect(mapGridCharacterNameToId("Renata Glasc")).toBe("Renata");
    expect(mapGridCharacterNameToId("Dr. Mundo")).toBe("DrMundo");
  });

  it("streams real Series #3000374 (Team Liquid Alienware vs Cloud9 Kia) when STL_DATA_DIR is mounted", async () => {
    const dataDir = resolveStlDataDir();
    if (!dataDir) {
      // Proprietary data repo is excluded from git; skip gracefully in stateless CI
      return;
    }

    const listing = listRealGridSeries({
      c9TeamId: "47351",
      opponentTeamId: "47363",
      limit: 10,
    });
    expect(listing.available).toBe(true);
    expect(listing.series.length).toBeGreaterThan(0);

    const h2h = listing.series.find((s) => s.seriesId === "3000374");
    expect(h2h).toBeDefined();
    expect(h2h?.isHeadToHead).toBe(true);
    expect(h2h?.games).toHaveLength(4);

    // Stream Game 1 of #3000374 directly from lol/events_3000374_grid.jsonl.zst
    const replay = await streamRealGridGameReplay({
      seriesId: "3000374",
      gameNumber: 1,
      c9TeamId: "47351",
      maxSeconds: 900,
    });
    expect(replay).not.toBeNull();
    expect(replay?.players).toHaveLength(10);
    expect(replay?.draftActions.length).toBeGreaterThanOrEqual(20);
    expect(Object.keys(replay?.timeline.tracks ?? {})).toHaveLength(10);
    expect(replay?.timeline.events.length).toBeGreaterThan(0);

    // Verify multi-session caveat handling on Series #2885343 per AGENTS.md
    const multiSessionState = await extractRealGridSeriesState("2885343");
    expect(multiSessionState?.data?.seriesState?.games?.length).toBeGreaterThanOrEqual(2);
  });
});
