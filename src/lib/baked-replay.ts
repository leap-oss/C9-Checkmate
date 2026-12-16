import type { RealGridGameReplayPayload, RealGridSeriesListItem } from "@/lib/stl-grid-data";

// Derived replays written by `npm run replays:bake` (one position sample every few seconds, full game length).
interface BakedFile extends Omit<RealGridGameReplayPayload, "timeline"> {
  stepSec: number;
  states: string[];
  timeline: Omit<RealGridGameReplayPayload["timeline"], "tracks"> & { tracks: Record<string, number[][]> };
}

export async function loadBakedSeries(opponentTeamId: string, limit: number): Promise<RealGridSeriesListItem[]> {
  const res = await fetch("/replays/index.json");
  if (!res.ok) return [];
  const { series } = (await res.json()) as { series: RealGridSeriesListItem[] };
  const withFlag = series.map((s) => ({
    ...s,
    isHeadToHead: s.games.some((g) => g.team1Id === opponentTeamId || g.team2Id === opponentTeamId),
  }));
  // Same order as the local API: head-to-head first, then most recent (the index is already newest first).
  return [...withFlag.filter((s) => s.isHeadToHead), ...withFlag.filter((s) => !s.isHeadToHead)].slice(0, limit);
}

export async function loadBakedReplay(seriesId: string, gameNumber: number): Promise<(RealGridGameReplayPayload & { stepSec: number }) | null> {
  const res = await fetch(`/replays/${encodeURIComponent(seriesId)}-g${gameNumber}.json`);
  if (!res.ok) return null;
  const f = (await res.json()) as BakedFile;
  const tracks = Object.fromEntries(
    Object.entries(f.timeline.tracks).map(([k, pts]) => [
      k,
      pts.map(([t, x, y, s, snap]) => ({ t, x, y, state: f.states[s], snap: snap === 1 })),
    ])
  );
  return { ...f, timeline: { ...f.timeline, tracks } } as unknown as RealGridGameReplayPayload & { stepSec: number };
}
