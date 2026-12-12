import { NextRequest, NextResponse } from "next/server";
import { CLOUD9_PROFILE } from "@/data/team-profiles";
import { isPublicGridDemoApproved } from "@/lib/grid-exposure";
import {
  resolveStlDataDir,
  streamRealGridGameReplay,
} from "@/lib/stl-grid-data";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  if (!isPublicGridDemoApproved()) {
    return NextResponse.json(
      {
        available: false,
        error:
          "Real position/kill/objective replay is disabled in public production deployments unless GRID_PUBLIC_DATA_DEMO_APPROVED=true. Cloud demo uses aggregated GRID statistics. Real replay runs locally.",
      },
      { status: 403 }
    );
  }

  const startedAt = Date.now();
  const { searchParams } = new URL(req.url);
  const seriesId = searchParams.get("seriesId")?.trim() || "3000374";
  const gameNumber = Math.max(1, Number(searchParams.get("gameNumber") || "1"));
  const maxSeconds = Math.min(
    7200,
    Math.max(300, Number(searchParams.get("maxSeconds") || "7200"))
  );

  if (!resolveStlDataDir()) {
    return NextResponse.json(
      {
        available: false,
        error:
          "Local STL_DATA_DIR (../stl-hackathon-2026-grid-starter) not found. Using projected simulation mode.",
      },
      { status: 404 }
    );
  }

  const payload = await streamRealGridGameReplay({
    seriesId,
    gameNumber,
    c9TeamId: CLOUD9_PROFILE.id,
    maxSeconds,
  });

  if (!payload) {
    return NextResponse.json(
      {
        available: false,
        error: `Series #${seriesId} Game ${gameNumber} could not be streamed from STL_DATA_DIR.`,
      },
      { status: 404 }
    );
  }

  return NextResponse.json({
    available: true,
    latencyMs: Date.now() - startedAt,
    replay: payload,
  });
}
