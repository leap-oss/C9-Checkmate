export type HeatSide = "BLUE" | "RED";

export interface MacroObjective {
  games: number;
  medianFirstSec: number | null;
  tookFirst: number;
  avgCount: number;
}

export interface MacroTeam {
  name: string;
  games: number;
  wins: number;
  firstBlood: { taken: number; of: number; medianSec: number | null };
  objectives: Record<string, MacroObjective>;
  goldLead: Record<string, { avg: number | null; n: number }>;
  heatGames: Record<HeatSide, number>;
  /** role -> side -> one 12x12 grid (row-major, 0-99) per time window */
  heat: Record<string, Partial<Record<HeatSide, number[][]>>>;
}

export interface MacroAggregates {
  version: number;
  asOf: string;
  note: string;
  gridSize: number;
  windows: Array<[number, number]>;
  teams: Record<string, MacroTeam>;
}

let cached: Promise<MacroAggregates | null> | null = null;

/** Cross-game aggregates built by `npm run replays:bake`; derived numbers only, no raw events. */
export function loadMacroAggregates(): Promise<MacroAggregates | null> {
  cached ??= fetch("/replays/macro.json")
    .then((r) => (r.ok ? (r.json() as Promise<MacroAggregates>) : null))
    .catch(() => null);
  return cached;
}
