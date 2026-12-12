import { describe, expect, it } from "vitest";
import {
  analyzeOpponentPoolStarvation,
  buildBo5DominoProjection,
} from "@/engine/domino-starvation";
import { CLOUD9_PROFILE, OPPONENT_PRO_TEAMS } from "@/data/team-profiles";
import { buildMacroChoreography } from "@/engine/macro-choreographer";

describe("Fearless Domino Pool-Starvation & 14m Macro Choreographer", () => {
  it("flags a role as CRITICAL when only one recorded champion is left", () => {
    const tl = OPPONENT_PRO_TEAMS[0]; // Team Liquid Alienware (47363)
    const pool = [...tl.roster.JNG.championPool].sort(
      (a, b) => b.comfortScore - a.comfortScore
    );
    const lastOne = pool[pool.length - 1];
    const reports = analyzeOpponentPoolStarvation({
      opponentTeam: tl,
      fearlessLockedChampions: pool.slice(0, -1).map((c) => c.championId),
      completedActions: [],
    });

    const jngReport = reports.find((r) => r.role === "JNG");
    expect(jngReport?.playerHandle).toBe("Josedeodo");
    expect(jngReport?.starvationSeverity).toBe("CRITICAL");
    expect(jngReport?.bestAvailable?.championId).toBe(lastOne.championId);
    expect(jngReport?.secondAvailable).toBeNull();
  });

  it("measures the comfort drop between the best and next available champion", () => {
    const tl = OPPONENT_PRO_TEAMS[0];
    const pool = [...tl.roster.JNG.championPool].sort(
      (a, b) => b.comfortScore - a.comfortScore
    );
    // Lock everything except the best and the worst champion to force a gap.
    const locked = pool.slice(1, -1).map((c) => c.championId);
    const reports = analyzeOpponentPoolStarvation({
      opponentTeam: tl,
      fearlessLockedChampions: locked,
      completedActions: [],
    });

    const jngReport = reports.find((r) => r.role === "JNG");
    const expectedDrop = pool[0].comfortScore - pool[pool.length - 1].comfortScore;
    expect(jngReport?.cliffDropDelta).toBe(expectedDrop);
    expect(expectedDrop).toBeGreaterThanOrEqual(10);
    expect(jngReport?.recommendedBurnChampionId).toBe(pool[0].championId);
  });

  it("projects progressive 5-game Bo5 Fearless lock accumulation across Games 1 to 5", () => {
    const tl = OPPONENT_PRO_TEAMS[0];
    const nodes = buildBo5DominoProjection({
      opponentTeam: tl,
      c9Team: CLOUD9_PROFILE,
      currentGameNumber: 1,
      fearlessLockedChampions: [],
      completedActions: [],
    });

    expect(nodes).toHaveLength(5);
    expect(nodes[4].totalLockedCount).toBeGreaterThan(nodes[0].totalLockedCount);
  });

  it("triggers elevated Lane-Swap Alert when C9 drafts dominant 2v2 bot lane into high-swap opponent", () => {
    const tl = OPPONENT_PRO_TEAMS[0]; // 54% base laneSwapRate
    const macro = buildMacroChoreography({
      c9Team: CLOUD9_PROFILE,
      opponentTeam: tl,
      c9Side: "BLUE",
      completedActions: [
        {
          stepIndex: 6,
          phase: "PICK_PHASE_1",
          side: "BLUE",
          action: "PICK",
          slotLabel: "B1",
          championId: "Kalista",
        },
        {
          stepIndex: 7,
          phase: "PICK_PHASE_1",
          side: "RED",
          action: "PICK",
          slotLabel: "R1",
          championId: "KaiSa",
        },
        {
          stepIndex: 9,
          phase: "PICK_PHASE_1",
          side: "BLUE",
          action: "PICK",
          slotLabel: "B2",
          championId: "Renata",
        },
      ],
    });

    expect(macro.laneSwapAlertProb).toBeGreaterThanOrEqual(60);
    expect(macro.c9JunglePath.length).toBeGreaterThanOrEqual(4);
    expect(macro.minuteByMinuteEvents).toHaveLength(7);
  });
});
