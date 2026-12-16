"use client";

import React from "react";
import type { RealGridSeriesListItem } from "@/lib/stl-grid-data";

interface ReplaySelectorProps {
  seriesList: RealGridSeriesListItem[];
  selectedSeriesId: string;
  selectedGameNumber: number;
  activeSeriesMeta: RealGridSeriesListItem | null;
  onSelect: (seriesId: string, gameNumber: number) => void;
  loading: boolean;
  bakedStepSec: number | null;
  scoreLine: string | null;
}

/** Series and game picker above the recorded-match map. */
export function ReplaySelector({
  seriesList,
  selectedSeriesId,
  selectedGameNumber,
  activeSeriesMeta,
  onSelect,
  loading,
  bakedStepSec,
  scoreLine,
}: ReplaySelectorProps) {
  return (
    <div className="px-4 py-2.5 bg-surface-2 border-b border-line flex flex-wrap items-center gap-2.5 text-xs">
          <label className="flex w-full min-w-0 flex-wrap items-center gap-1.5 font-semibold sm:w-auto">
            <span className="text-muted">Official GRID Series:</span>
            <select
              value={selectedSeriesId}
              onChange={(e) => {
                const nextId = e.target.value;
                const found = seriesList.find((s) => s.seriesId === nextId);
                onSelect(nextId, found?.games[0]?.gameNumber ?? 1);
              }}
              className="border border-line bg-surface rounded px-2 py-1 text-xs font-semibold text-ink w-full min-w-0 sm:w-auto max-w-[360px]"
            >
              {seriesList.map((s) => (
                <option key={s.seriesId} value={s.seriesId}>
                  {s.isHeadToHead ? "★ H2H · " : ""}#{s.seriesId} ·{" "}
                  {s.teamsLabel} ({s.event} · {s.scheduledStart.slice(0, 10)})
                </option>
              ))}
            </select>
          </label>

          {activeSeriesMeta && (
            <div
              role="group"
              aria-label="Game number"
              className="inline-flex border border-line rounded overflow-hidden"
            >
              {activeSeriesMeta.games.map((g) => (
                <button
                  key={g.gameId}
                  type="button"
                  onClick={() => onSelect(selectedSeriesId, g.gameNumber)}
                  className={`px-2.5 py-1 font-semibold cursor-pointer ${
                    selectedGameNumber === g.gameNumber
                      ? "bg-c9 text-draft font-bold"
                      : "bg-surface text-muted hover:text-ink"
                  }`}
                >
                  Game {g.gameNumber}
                </button>
              ))}
            </div>
          )}

          {loading && (
            <span role="status" className="text-ink font-mono">
              Loading replay…
            </span>
          )}
          {bakedStepSec && !loading && (
            <span className="text-muted">
              Full match, one position sample every {bakedStepSec} s (derived from GRID data)
            </span>
          )}
          {!loading && scoreLine && (
            <span className="ml-auto text-muted font-mono">{scoreLine}</span>
          )}
    </div>
  );
}
