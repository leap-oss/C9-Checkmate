import { describe, expect, it } from "vitest";
import { buildGridRecordMetadata } from "../scripts/build-grid-records.mjs";

const asOf = "2026-09-27T22:30:11.955Z";

function game(overrides = {}) {
  return {
    title: "lol",
    series_id: "old-series",
    game_id: "game-1",
    started_at: "2026-09-26T20:00:00.000Z",
    finished: "true",
    session_valid: "true",
    winner_team_id: "team-a",
    team1_id: "team-a",
    team1_name: "Team A",
    team2_id: "team-b",
    team2_name: "Team B",
    session: "1",
    ...overrides,
  };
}

describe("GRID record metadata", () => {
  it("counts only completed valid games before the cutoff and deduplicates sessions", () => {
    const targetEarlier = game({
      series_id: "target",
      game_id: "g3",
      started_at: "2026-09-27T21:49:30.986Z",
      winner_team_id: "team-b",
    });
    const result = buildGridRecordMetadata({
      asOf,
      targetSeriesId: "target",
      games: [
        game(),
        game(),
        targetEarlier,
        game({ series_id: "other-same-day", started_at: "2026-09-27T20:00:00.000Z" }),
        game({ series_id: "target", game_id: "g4", started_at: asOf }),
        game({ session_valid: "false" }),
        game({ finished: "false" }),
      ],
    });

    expect(result.gamesAnalyzed).toBe(2);
    expect(result.seriesAnalyzed).toBe(2);
    expect(result.throughDate).toBe("2026-09-27");
    expect(result.teams["team-a"]).toMatchObject({ games: 2, wins: 1, losses: 1 });
    expect(result.teams["team-b"]).toMatchObject({ games: 2, wins: 1, losses: 1 });
  });

  it("requires a target series for the same-day inclusion exception", () => {
    expect(() =>
      buildGridRecordMetadata({ games: [], asOf, targetSeriesId: "" })
    ).toThrow("--series");
  });
});