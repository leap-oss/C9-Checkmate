import { ProTeamProfile } from "@/types/esports";

export interface RawGridSeriesPayload {
  data?: {
    seriesState?: {
      id?: string;
      format?: string;
      started?: boolean;
      finished?: boolean;
      teams?: Array<{
        id?: string;
        name?: string;
        won?: boolean;
      }>;
      games?: Array<{
        sequenceNumber?: number;
        finished?: boolean;
        draftActions?: Array<{
          type?: string;
          sequenceNumber?: number;
          drafter?: { id?: string };
          draftable?: { name?: string };
        }>;
        teams?: Array<{
          id?: string;
          side?: string;
          won?: boolean;
          players?: Array<{
            id?: string;
            name?: string;
            character?: { name?: string };
            kills?: number;
            deaths?: number;
            killAssistsReceived?: number;
            netWorth?: number;
          }>;
        }>;
      }>;
    };
  };
}

export interface NormalizedGridTelemetrySummary {
  seriesId: string;
  sourceMode:
    | "live-grid-graphql"
    | "stl-local-grid-dataset"
    | "verified-grid-snapshot";
  gamesAnalyzed: number;
  blueSideWinRate: number | null;
  redSideWinRate: number | null;
  extractedBans: string[];
  extractedPicks: string[];
  topPerformers: Array<{
    playerName: string;
    championName: string;
    kdaRatio: number;
    netWorth: number;
  }>;
  scoutingMetrics: {
    earlyAggressionIndex: number | null;
    laneSwapRatePct: number | null;
    voidgrubControlPct: number | null;
    firstDragonControlPct: number | null;
    r5CounterRoleBias: string;
  };
}

/**
 * Real GraphQL payload normalizer that converts raw GRID Series State telemetry
 * into a series-specific NormalizedGridTelemetrySummary
 * consumed directly by the War-Room dashboard and Developer Inspector.
 */
export function normalizeGridSeriesPayload(params: {
  raw: RawGridSeriesPayload;
  fallbackTeam: ProTeamProfile;
  seriesId: string;
  sourceMode:
    | "live-grid-graphql"
    | "stl-local-grid-dataset"
    | "verified-grid-snapshot";
}): NormalizedGridTelemetrySummary {
  const { raw, fallbackTeam, seriesId, sourceMode } = params;
  const series = raw?.data?.seriesState;
  const games = series?.games ?? [];

  if (games.length > 0) {
    let blueWins = 0;
    let redWins = 0;
    let finishedGames = 0;
    const extractedBans: string[] = [];
    const extractedPicks: string[] = [];
    const topPerformers: NormalizedGridTelemetrySummary["topPerformers"] = [];

    for (const game of games) {
      for (const act of game.draftActions ?? []) {
        const champName = act.draftable?.name;
        if (!champName) continue;
        if (act.type?.toLowerCase() === "ban") {
          extractedBans.push(champName);
        } else if (act.type?.toLowerCase() === "pick") {
          extractedPicks.push(champName);
        }
      }

      for (const t of game.teams ?? []) {
        const side = t.side?.toUpperCase();
        if (t.won) {
          finishedGames++;
          if (side === "BLUE") blueWins++;
          if (side === "RED") redWins++;
        }
        for (const p of t.players ?? []) {
          const kills = p.kills ?? 0;
          const assists = p.killAssistsReceived ?? 0;
          const deaths = Math.max(1, p.deaths ?? 0);
          topPerformers.push({
            playerName: p.name ?? "Unknown",
            championName: p.character?.name ?? "Unknown",
            kdaRatio: Number(((kills + assists) / deaths).toFixed(2)),
            netWorth: p.netWorth ?? 0,
          });
        }
      }
    }

    topPerformers.sort((a, b) => b.kdaRatio - a.kdaRatio);

    return {
      seriesId: series?.id ?? seriesId,
      sourceMode,
      gamesAnalyzed: games.length,
      blueSideWinRate:
        finishedGames > 0
          ? Number(((blueWins / finishedGames) * 100).toFixed(1))
          : null,
      redSideWinRate:
        finishedGames > 0
          ? Number(((redWins / finishedGames) * 100).toFixed(1))
          : null,
      extractedBans: Array.from(new Set(extractedBans)).slice(0, 10),
      extractedPicks: Array.from(new Set(extractedPicks)).slice(0, 10),
      topPerformers: topPerformers.slice(0, 5),
      scoutingMetrics: {
        earlyAggressionIndex: null,
        laneSwapRatePct: null,
        voidgrubControlPct: null,
        firstDragonControlPct: null,
        r5CounterRoleBias: "Not available from this series query",
      },
    };
  }

  if (sourceMode === "verified-grid-snapshot") {
    const sampleGames = fallbackTeam.gamesRecorded;
    return {
      seriesId,
      sourceMode,
      gamesAnalyzed: sampleGames,
      blueSideWinRate: fallbackTeam.blueWinRate,
      redSideWinRate: fallbackTeam.redWinRate,
      extractedBans: fallbackTeam.fingerprint.firstPhaseBanTargets,
      extractedPicks: fallbackTeam.fingerprint.b1PriorityPicks,
      topPerformers: [],
      scoutingMetrics: {
        // Not measured in the aggregate profile.
        earlyAggressionIndex: null,
        laneSwapRatePct: null,
        voidgrubControlPct: null,
        firstDragonControlPct: null,
        r5CounterRoleBias: fallbackTeam.fingerprint.r5CounterRoleBias,
      },
    };
  }

  return {
    seriesId,
    sourceMode,
    gamesAnalyzed: 0,
    blueSideWinRate: null,
    redSideWinRate: null,
    extractedBans: [],
    extractedPicks: [],
    topPerformers: [],
    scoutingMetrics: {
      earlyAggressionIndex: null,
      laneSwapRatePct: null,
      voidgrubControlPct: null,
      firstDragonControlPct: null,
      r5CounterRoleBias: "Not available from this series query",
    },
  };
}
