import { describe, expect, it } from "vitest";
import {
  ALL_PRO_TEAMS,
  CLOUD9_PROFILE,
  comfortIndex,
  OPPONENT_PRO_TEAMS,
} from "@/data/team-profiles";
import { CHAMPION_BY_ID } from "@/data/champions";
import { ALL_ROLES, resolveLineupRoles } from "@/engine/fearless-rules";
import { useWarRoomStore } from "@/store/warroom-store";
import { buildTeamAggregates, loadChampionCatalog } from "../scripts/build-team-profiles.mjs";

describe("GRID-backed team profiles", () => {
  it("builds every roster pool from recorded games with consistent numbers", () => {
    for (const team of Object.values(ALL_PRO_TEAMS)) {
      expect(team.gamesRecorded).toBeGreaterThan(20);
      expect(team.sideRecord.blue.games + team.sideRecord.red.games).toBe(team.gamesRecorded);
      expect(team.fingerprint.firstPhaseBanTargets.length).toBeGreaterThan(0);
      for (const role of ALL_ROLES) {
        const player = team.roster[role];
        expect(player.championPool.length).toBeGreaterThanOrEqual(5);
        for (const stat of player.championPool) {
          expect(CHAMPION_BY_ID[stat.championId]).toBeDefined();
          expect(stat.wins).toBeLessThanOrEqual(stat.games);
          expect(stat.games).toBeLessThanOrEqual(player.gamesRecorded);
          expect(stat.comfortScore).toBeGreaterThan(45);
          expect(stat.comfortScore).toBeLessThanOrEqual(100);
        }
      }
    }
  });

  it("comfort index rises with games played and with wins", () => {
    expect(comfortIndex(20, 14, 20)).toBeGreaterThan(comfortIndex(5, 4, 20));
    expect(comfortIndex(10, 8, 20)).toBeGreaterThan(comfortIndex(10, 3, 20));
    expect(comfortIndex(0, 0, 20)).toBe(0);
  });

  it("aggregates counts from metadata rows without leaking rows past the cutoff", () => {
    const catalog = loadChampionCatalog(
      'id: "Vi",\n name: "Vi",\n roles: ["JNG"],\n primaryRole: "JNG"\n' +
        'id: "Ahri",\n name: "Ahri",\n roles: ["MID"],\n primaryRole: "MID"\n'
    );
    const game = (id: string, startedAt: string, winner: string) => ({
      title: "lol", series_id: "s1", game_id: id, game_number: id, started_at: startedAt,
      finished: "True", session_valid: "True", session: "1", winner_team_id: winner,
      team1_id: "A", team1_side: "blue", team2_id: "B", team2_side: "red",
    });
    const row = (gameId: string, team: string, player: string, champion: string) => ({
      title: "lol", series_id: "s1", game_id: gameId, team_id: team, player_id: player,
      character_name: champion, participation_status: "active", session: "1",
    });
    const roster = Object.fromEntries(
      ALL_ROLES.map((role) => [role, { id: role === "JNG" ? "p1" : `x-${role}`, handle: role }])
    );
    const result = buildTeamAggregates({
      games: [
        game("1", "2026-01-01T10:00:00Z", "A"),
        game("2", "2026-01-01T11:00:00Z", "B"),
        game("3", "2026-01-01T13:00:00Z", "A"), // after the cutoff
      ],
      rosters: [row("1", "A", "p1", "Vi"), row("2", "A", "p1", "Vi"), row("3", "A", "p1", "Ahri")],
      config: { teams: [{ id: "A", roster }] },
      catalog,
      asOf: "2026-01-01T12:00:00Z",
      targetSeriesId: "s1",
    });
    expect(result.coverage.validGames).toBe(2);
    const teamA = (result.teams as Record<string, { blue: unknown; players: Record<string, { champions: unknown }> }>).A;
    expect(teamA.blue).toEqual({ games: 2, wins: 1 });
    expect(teamA.players.p1.champions).toEqual([{ championId: "Vi", games: 2, wins: 1 }]);
  });
});

describe("Recommendation quality on the Game 4 case study", () => {
  it("keeps every simulated pick in a sensible role and prefers recorded champions", () => {
    const store = useWarRoomStore;
    store.getState().resetFullSeries();
    store.getState().loadJudgeGame4DemoScenario();
    store.getState().autoCompleteFullGame();
    const state = store.getState();
    expect(state.completedActions).toHaveLength(20);

    const tl = OPPONENT_PRO_TEAMS[0];
    for (const [side, team] of [["RED", CLOUD9_PROFILE], ["BLUE", tl]] as const) {
      const picks = state.completedActions
        .filter((a) => a.action === "PICK" && a.side === side)
        .map((a) => a.championId);
      const lineup = resolveLineupRoles(picks, team);
      expect(new Set(Object.values(lineup.assignment)).size).toBe(5);
      // No pick is forced into a role its champion cannot play.
      expect(lineup.weakest).toBeGreaterThan(0);
      const recorded = picks.filter((id) =>
        team.roster[lineup.assignment[id]].championPool.some((c) => c.championId === id)
      );
      expect(recorded.length).toBeGreaterThanOrEqual(4);
    }
  });
});
