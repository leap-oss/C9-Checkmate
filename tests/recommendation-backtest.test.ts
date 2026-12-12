import { describe, expect, it } from "vitest";
import summary from "@/data/recommendation-backtest.json";

describe("published recommendation backtest", () => {
  it("is internally consistent", () => {
    const { recommender, mostPlayedBaseline } = summary.allDecisions;
    for (const row of [recommender, mostPlayedBaseline]) {
      expect(row.decisions).toBeGreaterThan(500);
      expect(row.top1.hits).toBeLessThanOrEqual(row.top3.hits);
      expect(row.top3.hits).toBeLessThanOrEqual(row.decisions);
      expect(row.top1.ci95Pct![0]).toBeLessThanOrEqual(row.top1.hitRatePct!);
      expect(row.top1.ci95Pct![1]).toBeGreaterThanOrEqual(row.top1.hitRatePct!);
    }
    expect(recommender.decisions).toBe(mostPlayedBaseline.decisions);
    // Sanity floor: the recommender must stay well above chance.
    expect(recommender.top3.hitRatePct!).toBeGreaterThan(3 * summary.allDecisions.randomBaseline.top3ExpectedPct!);
  });

  it("per-team decisions add up", () => {
    const total = Object.values(summary.perTeam).reduce((n, t) => n + t.recommender.decisions, 0);
    expect(total).toBe(summary.allDecisions.recommender.decisions);
  });
});
