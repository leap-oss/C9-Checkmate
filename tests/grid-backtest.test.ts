import { describe, expect, it } from "vitest";
import {
  buildVerifiedFearlessCohort,
  parseCsv,
  runChronologicalBacktest,
} from "../scripts/grid-backtest.mjs";
import { buildHistoricalSeed } from "../scripts/build-grid-seed.mjs";

describe("local chronological GRID backtest", () => {
  it("excludes target-time, future, invalid and potentially overlapping same-day games from historical seeds", () => {
    const games = [
      { game_id: "past", series_id: "other", started_at: "2026-01-01T01:00:00Z" },
      { game_id: "prior-series-game", series_id: "target", started_at: "2026-01-02T01:00:00Z" },
      { game_id: "overlap", series_id: "other", started_at: "2026-01-02T01:00:00Z" },
      { game_id: "target", series_id: "target", started_at: "2026-01-02T02:00:00Z" },
      { game_id: "future", series_id: "target", started_at: "2026-01-03T02:00:00Z" },
    ].map((game) => ({ ...game, title: "lol", finished: "true", session_valid: "true", winner_team_id: "team-a" }));
    const rosters = games.map((game) => ({ ...game, participation_status: "active", team_id: "team-a", player_id: "p", character_id: game.game_id }));
    const seed = buildHistoricalSeed({ games, rosters, asOf: "2026-01-02T02:00:00Z", targetSeriesId: "target" });
    expect(seed.coverage.validGames).toBe(2);
    expect(seed.players[0].champions.map((champion: { characterId: string }) => champion.characterId).sort()).toEqual(["past", "prior-series-game"]);
  });

  it("records cutoff provenance and excludes Game 4 and the invalid duplicate session", () => {
    const asOf = "2026-09-27T22:30:11.955Z";
    const game = (
      series_id: string,
      game_id: string,
      started_at: string,
      session = "1",
      session_valid = "true"
    ) => ({
      title: "lol",
      series_id,
      game_id,
      game_number: "1",
      started_at,
      finished: session_valid === "true" ? "true" : "false",
      session,
      session_valid,
      winner_team_id: "team-a",
    });
    const priorSeries = game("2885343", "session-1-game", "2026-02-01T23:44:59.844Z");
    const invalidDuplicate = game("2885343", "session-2-fragment", "", "2", "false");
    const gameThree = game("3000374", "game-3", "2026-09-27T21:49:30.986Z");
    const gameFour = game("3000374", "game-4", asOf);
    const sameDayOtherSeries = game("2999999", "other", "2026-09-27T20:00:00.000Z");
    const roster = (row: typeof priorSeries, character_id: string) => ({
      ...row,
      participation_status: "active",
      team_id: "team-a",
      player_id: "player-1",
      character_id,
    });

    const seed = buildHistoricalSeed({
      games: [priorSeries, priorSeries, invalidDuplicate, gameThree, gameFour, sameDayOtherSeries],
      rosters: [
        roster(priorSeries, "prior-session"),
        roster(invalidDuplicate, "invalid-session"),
        roster(gameThree, "before-game-4"),
        roster(gameFour, "game-4"),
      ],
      asOf,
      targetSeriesId: "3000374",
    });

    expect(seed.coverage).toEqual({ validGames: 2, validSeries: 2 });
    expect(seed.asOf).toBe(asOf);
    expect(seed.targetSeriesId).toBe("3000374");
    expect(seed.generatedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(seed.seriesIdRange).toEqual({ first: "2885343", last: "3000374" });
    expect(seed.dateWindow.lastStartedAt).toBe("2026-09-27T21:49:30.986Z");
    expect(seed.players[0].champions.map((champion: { characterId: string }) => champion.characterId).sort()).toEqual([
      "before-game-4",
      "prior-session",
    ]);
    expect(seed.filters).toContain(
      "exclude invalid duplicate session 2 for series 2885343 via session_valid=false"
    );
    expect(seed.filters).toContain(
      "exclude rolled-back game starts: final GRID meta/games.csv lists only games actually played"
    );
    expect(seed.sourceNotes[0]).toContain("rolled-back game starts are omitted");
  });

  it("parses escaped quotes and commas in metadata CSV fields", () => {
    expect(parseCsv('name,event\n"Team, Alpha","Playoffs ""A"""\n')).toEqual([
      { name: "Team, Alpha", event: 'Playoffs "A"' },
    ]);
  });

  it("does not use the target game or later games as player-pick evidence", () => {
    const game = (id: string, date: string) => ({
      title: "lol",
      series_id: `s-${id}`,
      game_id: id,
      game_number: "1",
      started_at: date,
      finished: "true",
      session_valid: "true",
      winner_team_id: "team-a",
    });
    const roster = (gameId: string, champion: string) => ({
      title: "lol",
      series_id: `s-${gameId}`,
      game_id: gameId,
      session: "1",
      participation_status: "active",
      team_id: "team-a",
      player_id: "player-1",
      character_id: champion,
    });

    const report = runChronologicalBacktest({
      games: [
        game("first", "2026-01-01T00:00:00Z"),
        game("same-time", "2026-01-01T00:00:00Z"),
        game("later", "2026-01-02T00:00:00Z"),
      ],
      rosters: [roster("first", "A"), roster("same-time", "B"), roster("later", "A")],
    });

    expect(report.backtest.playerPicksWithPriorHistory).toBe(1);
    expect(report.backtest.playerMostFrequent.top1.hits).toBe(1);
    expect(report.backtest.playerSmoothedWinRate.top1.hits).toBe(1);
  });

  it("includes only sourced Fearless events, allowed stages and multi-game series", () => {
    const game = (series_id: string, game_id: string) => ({
      title: "lol",
      series_id,
      game_id,
      session: "1",
      started_at: "2026-01-01T00:00:00Z",
      finished: "true",
      session_valid: "true",
    });
    const series = [
      { series_id: "valid", event: "verified", stage: "Groups" },
      { series_id: "unknown", event: "unverified", stage: "Groups" },
      { series_id: "wrong-stage", event: "stage-checked", stage: "Groups" },
      { series_id: "allowed-stage", event: "stage-checked", stage: "Playoffs" },
      { series_id: "single-game", event: "verified", stage: "Groups" },
      { series_id: "repeated", event: "verified", stage: "Groups" },
    ];
    const games = [
      game("valid", "v1"), game("valid", "v2"),
      game("unknown", "u1"), game("unknown", "u2"),
      game("wrong-stage", "w1"), game("wrong-stage", "w2"),
      game("allowed-stage", "a1"), game("allowed-stage", "a2"),
      game("single-game", "one"),
      game("repeated", "r1"), game("repeated", "r2"),
    ];
    const roster = (series_id: string, game_id: string, character_id: string) => ({
      title: "lol",
      series_id,
      game_id,
      session: "1",
      participation_status: "active",
      team_id: "team-a",
      player_id: "player-1",
      character_id,
    });
    const rosters = [
      roster("valid", "v1", "A"), roster("valid", "v2", "B"),
      roster("allowed-stage", "a1", "C"), roster("allowed-stage", "a2", "D"),
      roster("repeated", "r1", "R"), roster("repeated", "r2", "R"),
    ];
    const cohort = buildVerifiedFearlessCohort({
      games,
      rosters,
      series,
      eventRules: [
        { event: "verified", rule: "official", sourceUrl: "https://example.test/verified" },
        {
          event: "stage-checked",
          stageAllowlist: ["Playoffs"],
          rule: "official playoffs only",
          sourceUrl: "https://example.test/playoffs",
        },
      ],
    });

    expect(cohort.metadata).toMatchObject({
      gameCount: 4,
      seriesCount: 2,
      exclusions: {
        unverifiedEvents: ["unverified"],
        singleGameSeries: 1,
        stageFilteredSeries: 1,
        repeatedPickSeries: 1,
      },
    });
    expect(cohort.series.map((item: { series_id: string }) => item.series_id).sort()).toEqual([
      "allowed-stage",
      "valid",
    ]);
    expect(cohort.series.every((item: { fearlessVerified: boolean }) => item.fearlessVerified)).toBe(true);
  });

  it("removes Fearless-blocked champions from historical and random baselines", () => {
    const game = (game_id: string, series_id: string, date: string) => ({
      title: "lol",
      series_id,
      game_id,
      session: "1",
      game_number: "1",
      started_at: date,
      finished: "true",
      session_valid: "true",
      winner_team_id: "team-a",
    });
    const roster = (game_id: string, series_id: string, player_id: string, champion: string) => ({
      title: "lol",
      series_id,
      game_id,
      session: "1",
      participation_status: "active",
      team_id: player_id === "opponent" ? "team-b" : "team-a",
      player_id,
      character_id: champion,
    });
    const report = runChronologicalBacktest({
      games: [
        game("history-1", "history-1", "2025-01-01T00:00:00Z"),
        game("history-2", "history-2", "2025-01-02T00:00:00Z"),
        game("history-3", "history-3", "2025-01-03T00:00:00Z"),
        game("series-game-1", "fearless-series", "2025-01-04T00:00:00Z"),
        game("series-game-2", "fearless-series", "2025-01-05T00:00:00Z"),
      ],
      rosters: [
        roster("history-1", "history-1", "player", "A"),
        roster("history-2", "history-2", "player", "A"),
        roster("history-3", "history-3", "player", "B"),
        roster("series-game-1", "fearless-series", "player", "C"),
        roster("series-game-1", "fearless-series", "opponent", "A"),
        roster("series-game-2", "fearless-series", "player", "B"),
        roster("series-game-2", "fearless-series", "opponent", "D"),
      ],
    });

    expect(report.backtest.playerMostFrequent.top1.hits).toBe(2);
    expect(report.backtest.randomFromRemainingPoolExpected.top1ExpectedHitRatePct).toBeGreaterThan(0);
  });
});
