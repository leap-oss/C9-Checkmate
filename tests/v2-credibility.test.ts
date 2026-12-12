import { describe, expect, it } from "vitest";
import { normalizeGridSeriesPayload } from "@/engine/grid-normalizer";
import { CLOUD9_PROFILE, OPPONENT_PRO_TEAMS } from "@/data/team-profiles";
import { buildBo5DominoProjection } from "@/engine/domino-starvation";
import { buildMacroChoreography } from "@/engine/macro-choreographer";
import {
  decodePlaybookToken,
  encodePlaybookToken,
} from "@/lib/playbook-codec";
import { sanitizePlaybook } from "@/lib/playbook-validation";
import { RIOT_TOURNAMENT_DRAFT_SEQUENCE } from "@/engine/fearless-rules";
import { getChampionIconUrl, getSummonersRiftMapUrl } from "@/data/champions";

describe("V2 Credibility, Normalizer, Stateless Codec & Domino History Fixes", () => {
  it("normalizes raw GRID Series State GraphQL payloads into scouting telemetry", () => {
    const tl = OPPONENT_PRO_TEAMS[0];
    const normalized = normalizeGridSeriesPayload({
      raw: {
        data: {
          seriesState: {
            id: "2695011",
            games: [
              {
                sequenceNumber: 1,
                finished: true,
                draftActions: [
                  { type: "ban", draftable: { name: "Lee Sin" } },
                  { type: "pick", draftable: { name: "Ziggs" } },
                ],
                teams: [
                  {
                    id: "c9",
                    side: "blue",
                    won: true,
                    players: [
                      {
                        name: "Blaber",
                        character: { name: "Vi" },
                        kills: 6,
                        deaths: 1,
                        killAssistsReceived: 9,
                        netWorth: 14200,
                      },
                    ],
                  },
                ],
              },
            ],
          },
        },
      },
      fallbackTeam: tl,
      seriesId: "2695011",
      sourceMode: "live-grid-graphql",
    });

    expect(normalized.gamesAnalyzed).toBe(1);
    expect(normalized.blueSideWinRate).toBe(100);
    expect(normalized.extractedBans).toContain("Lee Sin");
    expect(normalized.topPerformers[0].playerName).toBe("Blaber");
  });

  it("reconstructs progressive 10 -> 20 -> 30 lock history across real Series #3000374 Games 1 to 4", () => {
    const tl = OPPONENT_PRO_TEAMS[0];
    const g1Blue = ["Rumble", "Qiyana", "Viktor", "Jhin", "Alistar"];
    const g1Red = ["KSante", "Wukong", "Syndra", "Lucian", "Rakan"];
    const g2Blue = ["Camille", "LeeSin", "Galio", "Ziggs", "Nautilus"];
    const g2Red = ["Jax", "XinZhao", "Orianna", "Yunara", "Lulu"];
    const g3Blue = ["Varus", "Naafiri", "Ryze", "Ezreal", "Neeko"];
    const g3Red = ["Renekton", "Vi", "Ahri", "Sivir", "Karma"];

    const nodes = buildBo5DominoProjection({
      opponentTeam: tl,
      c9Team: CLOUD9_PROFILE,
      currentGameNumber: 4,
      fearlessLockedChampions: [
        ...g1Blue,
        ...g1Red,
        ...g2Blue,
        ...g2Red,
        ...g3Blue,
        ...g3Red,
      ],
      completedGames: [
        {
          gameNumber: 1,
          c9Side: "RED",
          bluePicks: g1Blue,
          redPicks: g1Red,
          blueBans: [],
          redBans: [],
          projectedC9WinProb: 47,
          keyTakeaway: "G1",
        },
        {
          gameNumber: 2,
          c9Side: "RED",
          bluePicks: g2Blue,
          redPicks: g2Red,
          blueBans: [],
          redBans: [],
          projectedC9WinProb: 45,
          keyTakeaway: "G2",
        },
        {
          gameNumber: 3,
          c9Side: "BLUE",
          bluePicks: g3Blue,
          redPicks: g3Red,
          blueBans: [],
          redBans: [],
          projectedC9WinProb: 63,
          keyTakeaway: "G3",
        },
      ],
      completedActions: [],
    });

    expect(nodes[0].totalLockedCount).toBe(10);
    expect(nodes[1].totalLockedCount).toBe(20);
    expect(nodes[2].totalLockedCount).toBe(30);
    const g1Jose = nodes[0].pinchedRoles.find((r) => r.handle === "Josedeodo");
    const g4Jose = nodes[3].pinchedRoles.find((r) => r.handle === "Josedeodo");
    expect(g1Jose?.comfortScore).toBeGreaterThan(g4Jose?.comfortScore ?? 0);
  });

  it("includes exact 00:00 spawn event in RiftChoreo and maps Wukong/LeBlanc/KaiSa to valid Riot CDN filenames", () => {
    const tl = OPPONENT_PRO_TEAMS[0];
    const macro = buildMacroChoreography({
      c9Team: CLOUD9_PROFILE,
      opponentTeam: tl,
      c9Side: "BLUE",
      completedActions: [],
    });
    expect(macro.minuteByMinuteEvents[0].minute).toBe(0);
    expect(macro.minuteByMinuteEvents[0].timeLabel).toBe("00:00");

    expect(getChampionIconUrl("Wukong")).toContain("/MonkeyKing.png");
    expect(getChampionIconUrl("LeBlanc")).toContain("/Leblanc.png");
    expect(getChampionIconUrl("KaiSa")).toContain("/Kaisa.png");
    expect(getSummonersRiftMapUrl()).toBe(
      "https://ddragon.leagueoflegends.com/cdn/16.24.1/img/map/map11.png"
    );
  });

  it("round-trips a compact share token and re-derives Fearless locks", () => {
    const game1 = {
      gameNumber: 1,
      c9Side: "RED" as const,
      bluePicks: ["Rumble", "Qiyana", "Jhin", "Alistar", "Viktor"],
      redPicks: ["Syndra", "KSante", "Wukong", "Lucian", "Rakan"],
      blueBans: ["Vi", "Cassiopeia", "Locke", "Lulu", "Kalista"],
      redBans: ["Nocturne", "Ezreal", "LeeSin", "Ryze", "Nautilus"],
      actualWinnerTeamId: "47363",
      keyTakeaway: "",
    };
    const token = encodePlaybookToken({
      slug: "demo123",
      title: "C9 vs TL Game 2",
      opponentTeamId: "47363",
      c9Side: "RED",
      currentGameNumber: 2,
      fearlessLockedChampions: [],
      completedGames: [game1],
      activeDraftActions: [
        { ...RIOT_TOURNAMENT_DRAFT_SEQUENCE[0], championId: "Yone" },
        { ...RIOT_TOURNAMENT_DRAFT_SEQUENCE[1], championId: "Varus" },
      ],
      coachNotes: "Watch the jungle pool",
      createdAt: "2026-12-08T00:00:00.000Z",
    });
    expect(token.length).toBeLessThan(700);

    const decoded = decodePlaybookToken(token);
    expect(decoded?.opponentTeamId).toBe("47363");
    expect(decoded?.currentGameNumber).toBe(2);
    expect(decoded?.fearlessLockedChampions).toEqual([
      ...game1.bluePicks,
      ...game1.redPicks,
    ]);
    expect(decoded?.activeDraftActions.map((a) => a.slotLabel)).toEqual(["BB1", "RB1"]);
    expect(decoded?.completedGames[0].actualWinnerTeamId).toBe("47363");
  });

  it("rejects malformed or tampered playbook input instead of crashing", () => {
    expect(decodePlaybookToken("not-a-token")).toBeNull();
    expect(decodePlaybookToken("")).toBeNull();
    const base = {
      opponentTeamId: "47363",
      c9Side: "BLUE",
      currentGameNumber: 1,
      completedGames: [],
      activeDraftActions: [],
    };
    expect(sanitizePlaybook(base)).not.toBeNull();
    expect(sanitizePlaybook({ ...base, opponentTeamId: "nope" })).toBeNull();
    expect(sanitizePlaybook({ ...base, currentGameNumber: 9 })).toBeNull();
    expect(sanitizePlaybook({ ...base, activeDraftActions: ["NotAChampion"] })).toBeNull();
    expect(sanitizePlaybook({ ...base, activeDraftActions: ["Vi", "Vi"] })).toBeNull();
    expect(sanitizePlaybook({ ...base, currentGameNumber: 3 })).toBeNull();
    expect(sanitizePlaybook(null)).toBeNull();
  });
});

import {
  generateMatchRecapTimeline,
  riotWorldToMinimapPct,
  sampleRecapAtSecond,
} from "@/engine/match-recap-sim";

describe("Continuous Fast-Forward Match Recap & GRID JSONL Coordinate Mapper", () => {
  it("spawns all 10 heroes in Base Fountains at 00:00 and tracks eliminations, death timers, and respawns", () => {
    const tl = OPPONENT_PRO_TEAMS[0];
    const macro = buildMacroChoreography({
      c9Team: CLOUD9_PROFILE,
      opponentTeam: tl,
      c9Side: "BLUE",
      completedActions: [],
    });

    const timeline = generateMatchRecapTimeline({
      macro,
      c9Team: CLOUD9_PROFILE,
      opponentTeam: tl,
      c9Side: "BLUE",
      c9RoleToChamp: {},
      oppRoleToChamp: {},
    });

    // At t = 0 (00:00), all Blue heroes are at Blue Fountain (~8.5, 91.5) & Red at (~91.5, 8.5)
    const spawnFrame = sampleRecapAtSecond({
      timeline,
      timeSec: 0,
      c9Team: CLOUD9_PROFILE,
      opponentTeam: tl,
      c9Side: "BLUE",
      c9RoleToChamp: {},
      oppRoleToChamp: {},
    });
    expect(spawnFrame.heroes).toHaveLength(10);
    const blueJngSpawn = spawnFrame.heroes.find((h) => h.key === "BLUE_JNG");
    expect(blueJngSpawn?.x).toBeLessThan(12);
    expect(blueJngSpawn?.y).toBeGreaterThan(88);

    // At t = 226s (right after 03:42 First Blood at Bot Scuttle), one jungler is DEAD with a respawn timer!
    const fbFrame = sampleRecapAtSecond({
      timeline,
      timeSec: 226,
      c9Team: CLOUD9_PROFILE,
      opponentTeam: tl,
      c9Side: "BLUE",
      c9RoleToChamp: {},
      oppRoleToChamp: {},
    });
    const deadHeroes = fbFrame.heroes.filter((h) => h.state === "DEAD");
    expect(deadHeroes.length).toBeGreaterThanOrEqual(1);
    expect(deadHeroes[0].respawnRemainingSec).toBeGreaterThan(0);
    expect(fbFrame.c9Kills + fbFrame.oppKills).toBeGreaterThanOrEqual(1);

    // Verify Riot / GRID Series Events JSONL world space [0..14870, 0..14980] converter
    const blueNexusPct = riotWorldToMinimapPct(400, 400);
    const redNexusPct = riotWorldToMinimapPct(14300, 14300);
    expect(blueNexusPct.x).toBeLessThan(10);
    expect(blueNexusPct.y).toBeGreaterThan(90);
    expect(redNexusPct.x).toBeGreaterThan(90);
    expect(redNexusPct.y).toBeLessThan(10);
  });
});
