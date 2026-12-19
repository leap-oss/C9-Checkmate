import { describe, expect, it } from "vitest";
import { keyMoments, leadSeries, type StatRow } from "@/lib/replay-insights";

const rows: StatRow[] = [
  [0, 2500, 2500, 0, 0],
  [60, 3000, 3000, 0, 0],
  [120, 3200, 3100, 0, 0],
  [180, 5600, 3300, 0, 0], // blue gains 2.2k in a minute
  [240, 5800, 3500, 0, 0],
  [300, 5900, 7000, 0, 0], // red gains 3.3k
  [360, 6000, 7200, 0, 0],
];

describe("replay insights", () => {
  it("flips the lead when the first team is red", () => {
    expect(leadSeries(rows, "gold", true)[3][1]).toBe(2300);
    expect(leadSeries(rows, "gold", false)[3][1]).toBe(-2300);
  });

  it("finds the largest swings, spaced apart, in time order", () => {
    const moments = keyMoments(leadSeries(rows, "gold", true));
    expect(moments.map((m) => Math.round(m.swing))).toEqual([2200, -3400]);
    expect(moments[0].startSec).toBeLessThan(moments[1].startSec);
  });

  it("returns nothing when nothing swings", () => {
    const flat: StatRow[] = [[0, 1, 1, 0, 0], [60, 2, 2, 0, 0], [120, 3, 3, 0, 0]];
    expect(keyMoments(leadSeries(flat, "gold", true))).toEqual([]);
  });
});
