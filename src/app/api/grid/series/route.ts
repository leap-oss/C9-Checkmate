import { NextRequest, NextResponse } from "next/server";
import { CLOUD9_PROFILE } from "@/data/team-profiles";
import { isPublicGridDemoApproved } from "@/lib/grid-exposure";
import { listRealGridSeries } from "@/lib/stl-grid-data";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  if (!isPublicGridDemoApproved()) {
    return NextResponse.json(
      { available: false, series: [], reason: "Recorded GRID replays run locally only." }
    );
  }

  const { searchParams } = new URL(req.url);
  const opponentTeamId = searchParams.get("opponentTeamId") || undefined;
  const limit = Math.min(
    50,
    Math.max(1, Number(searchParams.get("limit") || "20"))
  );

  const result = listRealGridSeries({
    c9TeamId: CLOUD9_PROFILE.id,
    opponentTeamId,
    limit,
  });

  return NextResponse.json({
    available: result.available,
    c9TeamId: CLOUD9_PROFILE.id,
    opponentTeamId: opponentTeamId ?? null,
    count: result.series.length,
    series: result.series,
  });
}
