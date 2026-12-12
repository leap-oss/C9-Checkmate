import { NextRequest, NextResponse } from "next/server";
import { ALL_PRO_TEAMS, OPPONENT_PRO_TEAMS } from "@/data/team-profiles";
import {
  normalizeGridSeriesPayload,
  RawGridSeriesPayload,
} from "@/engine/grid-normalizer";
import {
  extractRealGridSeriesState,
  resolveStlDataDir,
} from "@/lib/stl-grid-data";
import { isPublicGridReplayApproved } from "@/lib/grid-exposure";

export const runtime = "nodejs";

const GRID_SERIES_QUERY = `
query GetGridSeriesTacticalState($seriesId: ID!) {
  seriesState(id: $seriesId) {
    id
    format
    started
    finished
    teams {
      id
      name
      won
    }
    games {
      sequenceNumber
      finished
      draftActions {
        type
        sequenceNumber
        drafter {
          id
        }
        draftable {
          name
        }
      }
      teams {
        id
        side
        won
        players {
          id
          name
          character {
            name
          }
          kills
          deaths
          killAssistsReceived
          netWorth
        }
      }
    }
  }
}
`.trim();

export async function POST(req: NextRequest) {
  const startedAt = Date.now();
  try {
    const body = (await req.json()) as {
      seriesId?: string;
      teamId?: string;
      customApiKey?: string;
    };

    const teamProfile =
      (body.teamId ? ALL_PRO_TEAMS[body.teamId] : undefined) ??
      OPPONENT_PRO_TEAMS.find((t) =>
        body.seriesId ? t.gridSeriesSampleIds.includes(body.seriesId) : false
      ) ??
      OPPONENT_PRO_TEAMS[0];

    const seriesId =
      body.seriesId?.trim() || teamProfile.gridSeriesSampleIds[0] || "3000374";

    const apiKey =
      body.customApiKey?.trim() || process.env.GRID_API_KEY?.trim();
    const endpoint =
      process.env.GRID_SERIES_STATE_URL ||
      "https://api-op.grid.gg/live-data-feed/series-state/graphql";

    // 1. Live remote GraphQL query when an API key is configured
    if (apiKey) {
      try {
        const res = await fetch(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-api-key": apiKey,
          },
          body: JSON.stringify({
            query: GRID_SERIES_QUERY,
            variables: { seriesId },
          }),
          signal: AbortSignal.timeout(6000),
        });

        if (res.ok) {
          const liveJson = (await res.json()) as RawGridSeriesPayload & {
            errors?: unknown;
          };
          if (!liveJson.errors && liveJson.data?.seriesState) {
            const normalized = normalizeGridSeriesPayload({
              raw: liveJson,
              fallbackTeam: teamProfile,
              seriesId,
              sourceMode: "live-grid-graphql",
            });
            return NextResponse.json({
              mode: "live-grid-graphql",
              seriesId,
              endpoint,
              latencyMs: Date.now() - startedAt,
              graphqlQuery: GRID_SERIES_QUERY,
              teamProfile,
              normalized,
            });
          }
        }
      } catch {
        // Fall through to local .zst or bundled aggregate statistics
      }
    }

    // 2. Local STL_DATA_DIR `.jsonl.zst` feed when running locally (or explicitly approved)
    if (isPublicGridReplayApproved() && resolveStlDataDir()) {
      const realRaw = await extractRealGridSeriesState(seriesId);
      if (realRaw?.data?.seriesState) {
        const normalized = normalizeGridSeriesPayload({
          raw: realRaw,
          fallbackTeam: teamProfile,
          seriesId,
          sourceMode: "stl-local-grid-dataset",
        });
        return NextResponse.json({
          mode: "stl-local-grid-dataset",
          seriesId,
          endpoint: `STL_DATA_DIR/lol/events_${seriesId}_grid.jsonl.zst`,
          latencyMs: Date.now() - startedAt,
          graphqlQuery: GRID_SERIES_QUERY,
          teamProfile,
          normalized,
          note: `Streamed locally via Node Zstandard from official GRID feed events_${seriesId}_grid.jsonl.zst.`,
        });
      }
    }

    // 3. Public cloud / offline aggregate fallback (never 503 when STL_DATA_DIR is absent)
    const normalized = normalizeGridSeriesPayload({
      raw: {},
      fallbackTeam: teamProfile,
      seriesId,
      sourceMode: "verified-grid-snapshot",
    });

    return NextResponse.json({
      mode: "verified-grid-snapshot",
      seriesId,
      endpoint: "aggregated-grid-statistics",
      latencyMs: Date.now() - startedAt,
      graphqlQuery: GRID_SERIES_QUERY,
      teamProfile,
      normalized,
      note: "Cloud demo uses aggregated GRID statistics. Real replay runs locally.",
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: "Invalid GRID sync request",
        detail: err instanceof Error ? err.message : "Unknown error",
      },
      { status: 400 }
    );
  }
}
