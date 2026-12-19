export type StatRow = [t: number, blueNw: number, redNw: number, blueXp: number, redXp: number];

export interface KeyMoment {
  startSec: number;
  endSec: number;
  /** Positive: the first team (C9 in the UI) gained this much on the other in the window. */
  swing: number;
}

/** Lead of the chosen team over the other (gold or XP) for each sample. */
export function leadSeries(stats: StatRow[], metric: "gold" | "xp", firstIsBlue: boolean): Array<[number, number]> {
  const [a, b] = metric === "gold" ? [1, 2] : [3, 4];
  const sign = firstIsBlue ? 1 : -1;
  return stats.map((r) => [r[0], sign * (r[a] - r[b])]);
}

/** The biggest swings in lead inside `windowSec`, at least `minGapSec` apart. Meant for gold. */
export function keyMoments(
  lead: Array<[number, number]>,
  { windowSec = 60, minGapSec = 120, minSwing = 1000, count = 3 } = {}
): KeyMoment[] {
  const swings: KeyMoment[] = [];
  let j = 0;
  for (let i = 0; i < lead.length; i++) {
    if (j < i) j = i;
    while (j < lead.length && lead[j][0] - lead[i][0] < windowSec) j++;
    if (j >= lead.length) break;
    swings.push({ startSec: lead[i][0], endSec: lead[j][0], swing: lead[j][1] - lead[i][1] });
  }
  const picked: KeyMoment[] = [];
  for (const s of swings.sort((x, y) => Math.abs(y.swing) - Math.abs(x.swing))) {
    if (Math.abs(s.swing) < minSwing || picked.length >= count) break;
    if (picked.every((p) => Math.abs(p.startSec - s.startSec) >= minGapSec)) picked.push(s);
  }
  return picked.sort((x, y) => x.startSec - y.startSec);
}

export function formatClock(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}
