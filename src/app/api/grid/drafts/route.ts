import { NextRequest, NextResponse } from "next/server";
import { isAggregateGridAllowed } from "@/lib/grid-exposure";
import { loadRecordedGameDraft } from "@/lib/stl-grid-data";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  if (!isAggregateGridAllowed()) {
    return NextResponse.json(
      {
        available: false,
        draft: null,
        message: "Recorded drafts are disabled.",
      },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(req.url);
  const seriesId = searchParams.get("seriesId")?.trim() || "3000374";
  const gameNumber = Math.max(1, Number(searchParams.get("gameNumber") || "1"));

  try {
    const loaded = await loadRecordedGameDraft({ seriesId, gameNumber });
    if (!loaded) {
      return NextResponse.json({
        available: false,
        seriesId,
        gameNumber,
        draft: null,
        message:
          "Recorded drafts are available when the GRID data folder is present.",
      });
    }

    return NextResponse.json({
      available: true,
      source: loaded.source,
      seriesId: loaded.record.seriesId,
      gameNumber: loaded.record.gameNumber,
      draft: loaded.record,
    });
  } catch {
    return NextResponse.json({
      available: false,
      seriesId,
      gameNumber,
      draft: null,
      message:
        "Recorded drafts are available when the GRID data folder is present.",
    });
  }
}
