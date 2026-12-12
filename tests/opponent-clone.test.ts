import { describe, expect, it } from "vitest";
import {
  computeOpponentCloneDecision,
  getC9TacticalRecommendations,
} from "@/engine/opponent-clone";
import { CLOUD9_PROFILE, OPPONENT_PRO_TEAMS } from "@/data/team-profiles";
import {
  isChampionSelectable,
  RIOT_TOURNAMENT_DRAFT_SEQUENCE,
} from "@/engine/fearless-rules";
import { CompletedDraftAction } from "@/types/esports";

describe("Simulated opponent and Cloud9 recommendations", () => {
  it("completes an entire 20-step Fearless Game 3 draft with zero duplicate or illegal selections", () => {
    const fly = OPPONENT_PRO_TEAMS[1]; // FlyQuest
    const fearlessLocked = [
      "Vi",
      "Ahri",
      "KSante",
      "Ziggs",
      "Rell",
      "LeeSin",
      "Yone",
      "Renekton",
      "Ashe",
      "Braum",
      "Ivern",
      "Orianna",
      "Ornn",
      "Kalista",
      "Renata",
      "Zyra",
      "Sylas",
      "Jax",
      "Varus",
      "Rakan",
    ]; // 20 prior fearless locks from Games 1 & 2

    const completed: CompletedDraftAction[] = [];

    for (let i = 0; i < RIOT_TOURNAMENT_DRAFT_SEQUENCE.length; i++) {
      const step = RIOT_TOURNAMENT_DRAFT_SEQUENCE[i];
      if (step.side === "BLUE") {
        // C9 on Blue
        const recs = getC9TacticalRecommendations({
          c9Team: CLOUD9_PROFILE,
          opponentTeam: fly,
          c9Side: "BLUE",
          currentGameNumber: 3,
          fearlessLockedChampions: fearlessLocked,
          completedActions: completed,
        });
        expect(recs.length).toBeGreaterThan(0);
        const chosen = recs[0].championId;
        expect(
          isChampionSelectable(chosen, fearlessLocked, completed).allowed
        ).toBe(true);
        completed.push({ ...step, championId: chosen });
      } else {
        // Simulated FlyQuest turn on Red
        const decision = computeOpponentCloneDecision({
          opponentTeam: fly,
          c9Team: CLOUD9_PROFILE,
          opponentSide: "RED",
          fearlessLockedChampions: fearlessLocked,
          completedActions: completed,
        });
        expect(
          isChampionSelectable(decision.championId, fearlessLocked, completed)
            .allowed
        ).toBe(true);
        completed.push({
          ...step,
          championId: decision.championId,
          assignedRole: decision.assignedRole,
        });
      }
    }

    expect(completed).toHaveLength(20);
    const allChosenIds = completed.map((c) => c.championId);
    expect(new Set(allChosenIds).size).toBe(20);
  });
});
