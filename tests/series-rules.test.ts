import { describe, expect, it } from "vitest";
import { lockedForTeam, teamLocksFromGames } from "@/engine/fearless-rules";
import { buildBo5DominoProjection } from "@/engine/domino-starvation";
import { CLOUD9_PROFILE, OPPONENT_PRO_TEAMS } from "@/data/team-profiles";
import { decodePlaybookToken, encodePlaybookToken } from "@/lib/playbook-codec";
import { sanitizePlaybook } from "@/lib/playbook-validation";
import { useWarRoomStore } from "@/store/warroom-store";
import type { SeriesGameRecord } from "@/types/esports";

const game = (n: number, c9Side: "BLUE" | "RED", blue: string[], red: string[]): SeriesGameRecord => ({
  gameNumber: n, c9Side, bluePicks: blue, redPicks: red, blueBans: [], redBans: [], keyTakeaway: "",
});
const games = [game(1, "BLUE", ["Ahri", "Jhin", "Rakan", "Renekton", "Vi"], ["Ryze", "Lucian", "Nami", "Jax", "Sejuani"])];

describe("Fearless lock rule", () => {
  it("BOTH locks every earlier pick for both teams", () => {
    const union = [...games[0].bluePicks, ...games[0].redPicks];
    const locks = teamLocksFromGames(games, union);
    expect(lockedForTeam("BOTH", union, locks, "opp", "PICK")).toHaveLength(10);
  });

  it("OWN locks each team out of its own picks only, and never blocks bans", () => {
    const union = [...games[0].bluePicks, ...games[0].redPicks];
    const locks = teamLocksFromGames(games, union);
    expect(locks.c9).toEqual(games[0].bluePicks); // C9 was Blue in game 1
    expect(locks.opp).toEqual(games[0].redPicks);
    expect(lockedForTeam("OWN", union, locks, "c9", "PICK")).not.toContain("Ryze");
    expect(lockedForTeam("OWN", union, locks, "c9", "BAN")).toEqual([]);
  });

  it("falls back to the union when there are no game records", () => {
    expect(teamLocksFromGames([], ["Ahri"])).toEqual({ c9: ["Ahri"], opp: ["Ahri"] });
  });
});

describe("Series length", () => {
  it("projects only up to the series length", () => {
    const nodes = buildBo5DominoProjection({
      opponentTeam: OPPONENT_PRO_TEAMS[0], c9Team: CLOUD9_PROFILE, currentGameNumber: 1,
      fearlessLockedChampions: [], completedActions: [], seriesLength: 3,
    });
    expect(nodes.map((n) => n.gameNumber)).toEqual([1, 2, 3]);
  });

  it("a Bo3 ends after game 3 and is rejected beyond that", () => {
    const store = useWarRoomStore.getState();
    store.setSeriesLength(3);
    for (let g = 1; g <= 3; g++) {
      useWarRoomStore.getState().autoCompleteFullGame();
      useWarRoomStore.getState().finalizeGameAndAdvanceBo5();
    }
    const end = useWarRoomStore.getState();
    expect(end.seriesFinished).toBe(true);
    expect(end.completedGames).toHaveLength(3);
    end.resetFullSeries();
    end.setSeriesLength(5);
  });

  it("keeps series length and rule through a share link, and defaults old links to Bo5", () => {
    const base = sanitizePlaybook({
      opponentTeamId: OPPONENT_PRO_TEAMS[0].id, c9Side: "BLUE", currentGameNumber: 1,
      completedGames: [], activeDraftActions: [], seriesLength: 3, fearlessRule: "OWN",
    })!;
    expect(base.seriesLength).toBe(3);
    const decoded = decodePlaybookToken(encodePlaybookToken(base))!;
    expect([decoded.seriesLength, decoded.fearlessRule]).toEqual([3, "OWN"]);
    const old = sanitizePlaybook({ opponentTeamId: OPPONENT_PRO_TEAMS[0].id, c9Side: "BLUE", currentGameNumber: 1, completedGames: [], activeDraftActions: [] })!;
    expect([old.seriesLength, old.fearlessRule]).toEqual([5, "BOTH"]);
    expect(sanitizePlaybook({ ...base, currentGameNumber: 4 })).toBeNull();
  });
});
