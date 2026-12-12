import { describe, expect, it } from "vitest";
import {
  evaluateC9WinProbability,
  getCurrentDraftStep,
  isChampionSelectable,
  resolveFilledRolesForSide,
  RIOT_TOURNAMENT_DRAFT_SEQUENCE,
} from "@/engine/fearless-rules";
import { CLOUD9_PROFILE, OPPONENT_PRO_TEAMS } from "@/data/team-profiles";
import { CompletedDraftAction } from "@/types/esports";

describe("Fearless Bo5 & Riot 20-Step Tournament Draft Engine", () => {
  it("enforces exact 20-step Riot tournament sequence including Phase 2 Red-first reversal", () => {
    expect(RIOT_TOURNAMENT_DRAFT_SEQUENCE).toHaveLength(20);
    // Phase 1 opening ban = Blue, first pick = B1
    expect(RIOT_TOURNAMENT_DRAFT_SEQUENCE[0]).toMatchObject({
      side: "BLUE",
      action: "BAN",
      slotLabel: "BB1",
    });
    expect(RIOT_TOURNAMENT_DRAFT_SEQUENCE[6]).toMatchObject({
      side: "BLUE",
      action: "PICK",
      slotLabel: "B1",
    });
    // Phase 2 reversal: Red bans first at step 12 (RB4) and Red picks first at step 16 (R4)!
    expect(RIOT_TOURNAMENT_DRAFT_SEQUENCE[12]).toMatchObject({
      side: "RED",
      action: "BAN",
      slotLabel: "RB4",
    });
    expect(RIOT_TOURNAMENT_DRAFT_SEQUENCE[16]).toMatchObject({
      side: "RED",
      action: "PICK",
      slotLabel: "R4",
    });
    expect(RIOT_TOURNAMENT_DRAFT_SEQUENCE[19]).toMatchObject({
      side: "RED",
      action: "PICK",
      slotLabel: "R5",
    });
  });

  it("blocks champions locked in earlier Fearless Bo5 games as well as active game picks/bans", () => {
    const fearlessVault = ["Ziggs", "KSante", "Vi", "Ahri"];
    const activeActions: CompletedDraftAction[] = [
      {
        ...RIOT_TOURNAMENT_DRAFT_SEQUENCE[0],
        championId: "Kalista",
      },
    ];

    const fearlessAttempt = isChampionSelectable(
      "Ziggs",
      fearlessVault,
      activeActions
    );
    expect(fearlessAttempt.allowed).toBe(false);
    expect(fearlessAttempt.reason).toContain("Fearless-Locked");

    const bannedAttempt = isChampionSelectable(
      "Kalista",
      fearlessVault,
      activeActions
    );
    expect(bannedAttempt.allowed).toBe(false);

    const legalAttempt = isChampionSelectable(
      "LeeSin",
      fearlessVault,
      activeActions
    );
    expect(legalAttempt.allowed).toBe(true);
  });

  it("assigns flex champions cleanly across 5 distinct roles without collision", () => {
    // Aurora (TOP/MID), Yone (MID/TOP), Poppy (SUP/JNG/TOP), Ashe (BOT), Vi (JNG)
    const mapping = resolveFilledRolesForSide([
      "Aurora",
      "Yone",
      "Poppy",
      "Ashe",
      "Vi",
    ]);
    const assignedRoles = new Set(Object.values(mapping));
    expect(assignedRoles.size).toBe(5);
    expect(mapping.Ashe).toBe("BOT");
    expect(mapping.Vi).toBe("JNG");
  });

  it("gives Cloud9 a comfort edge when it drafts recorded picks into off-pool opponent picks", () => {
    const tl = OPPONENT_PRO_TEAMS[0];
    const c9Jungle = CLOUD9_PROFILE.roster.JNG.championPool[0].championId;
    const c9Mid = CLOUD9_PROFILE.roster.MID.championPool.find(
      (c) => c.championId !== c9Jungle
    )!.championId;
    // Champions nobody on Team Liquid has a recorded game on.
    const tlPoolIds = new Set(
      Object.values(tl.roster).flatMap((p) => p.championPool.map((c) => c.championId))
    );
    const offPool = ["Teemo", "Kled", "Ivern", "Shen", "DrMundo", "Olaf"].filter(
      (id) => !tlPoolIds.has(id) && id !== c9Jungle && id !== c9Mid
    );
    expect(offPool.length).toBeGreaterThanOrEqual(2);

    const actions: CompletedDraftAction[] = [
      { ...RIOT_TOURNAMENT_DRAFT_SEQUENCE[6], championId: c9Jungle },
      { ...RIOT_TOURNAMENT_DRAFT_SEQUENCE[7], championId: offPool[0] },
      { ...RIOT_TOURNAMENT_DRAFT_SEQUENCE[8], championId: offPool[1] },
      { ...RIOT_TOURNAMENT_DRAFT_SEQUENCE[9], championId: c9Mid },
    ];

    const result = evaluateC9WinProbability({
      c9Team: CLOUD9_PROFILE,
      opponentTeam: tl,
      c9Side: "BLUE",
      completedActions: actions,
    });

    expect(result.breakdown.comfortEdge).toBeGreaterThan(0);
    expect(getCurrentDraftStep(actions)).not.toBeNull();
  });

  it("uses recorded player pools to place flex picks in the right role", () => {
    // Aurora is listed TOP/MID. Cloud9's mid laner takes Orianna, so Aurora goes top.
    const mapping = resolveFilledRolesForSide(["Aurora", "Orianna"], CLOUD9_PROFILE);
    expect(mapping.Orianna).toBe("MID");
    expect(mapping.Aurora).toBe("TOP");
  });
});
