"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  RotateCcw,
} from "lucide-react";
import { ChampionAvatar } from "@/components/common/ChampionAvatar";
import { CHAMPION_BY_ID } from "@/data/champions";
import { RIOT_TOURNAMENT_DRAFT_SEQUENCE } from "@/engine/fearless-rules";
import type {
  ExtractedGameDraftRecord,
  RealGridGameReplayPayload,
} from "@/lib/stl-grid-data";

interface RecordedDraftReplayProps {
  seriesId: string;
  gameNumber: number;
  replay?: RealGridGameReplayPayload | null;
}

/**
 * A read-only historical draft viewer decoupled from the spatial position replay.
 * Loads 20-step pick/ban records from `/api/grid/drafts` (backed by `.local-grid/drafts/`)
 * and shows an honest empty state when neither extracted drafts nor STL_DATA_DIR are present.
 */
export function RecordedDraftReplay({
  seriesId,
  gameNumber,
  replay,
}: RecordedDraftReplayProps) {
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [fetchedRecord, setFetchedRecord] =
    useState<ExtractedGameDraftRecord | null>(null);
  const [loading, setLoading] = useState(false);

  const targetSeriesId = replay?.seriesId || seriesId || "3000374";
  const targetGameNumber = replay?.gameNumber || gameNumber || 1;

  useEffect(() => {
    setStep(0);
    setPlaying(false);
  }, [targetSeriesId, targetGameNumber]);

  useEffect(() => {
    if (
      replay &&
      replay.seriesId === targetSeriesId &&
      replay.gameNumber === targetGameNumber &&
      replay.draftActions.length > 0
    ) {
      setFetchedRecord({
        seriesId: replay.seriesId,
        gameNumber: replay.gameNumber,
        blueTeam: replay.blueTeam,
        redTeam: replay.redTeam,
        draftActions: replay.draftActions,
      });
      return;
    }

    let cancelled = false;
    setLoading(true);
    (async () => {
      try {
        const res = await fetch(
          `/api/grid/drafts?seriesId=${encodeURIComponent(
            targetSeriesId
          )}&gameNumber=${targetGameNumber}`
        );
        const json = (await res.json()) as {
          available?: boolean;
          draft?: ExtractedGameDraftRecord | null;
        };
        if (cancelled) return;
        if (res.ok && json.available && json.draft) {
          setFetchedRecord(json.draft);
        } else {
          setFetchedRecord(null);
        }
      } catch {
        if (!cancelled) setFetchedRecord(null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [replay, targetSeriesId, targetGameNumber]);

  const activeRecord = fetchedRecord;
  const actions = useMemo(
    () =>
      activeRecord
        ? [...activeRecord.draftActions].sort(
            (a, b) => a.sequenceNumber - b.sequenceNumber
          )
        : [],
    [activeRecord]
  );

  useEffect(() => {
    if (!playing || step >= actions.length) return;
    const timer = setTimeout(() => setStep((current) => current + 1), 900);
    return () => clearTimeout(timer);
  }, [playing, step, actions.length]);

  if (loading && !activeRecord) {
    return (
      <section
        aria-label="Recorded draft replay"
        data-tour="draft-replay"
        className="border-b border-line p-4 text-xs text-muted"
      >
        Loading recorded draft…
      </section>
    );
  }

  if (!activeRecord || actions.length === 0) {
    return (
      <section
        aria-label="Recorded draft replay"
        data-tour="draft-replay"
        className="border-b border-line p-4 flex flex-wrap items-center justify-between gap-2"
      >
        <div>
          <h3 className="text-sm font-bold">Replay recorded draft</h3>
          <p className="text-xs text-muted">
            Recorded drafts are available when the GRID data folder is present.
          </p>
        </div>
      </section>
    );
  }

  const current = actions[step];
  const teamName = (teamId: string) =>
    teamId === activeRecord.blueTeam.id
      ? activeRecord.blueTeam.name
      : activeRecord.redTeam.name;

  return (
    <section
      aria-label="Recorded draft replay"
      data-tour="draft-replay"
      className="border-b border-line p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold">
            Replay recorded draft · #{activeRecord.seriesId} Game{" "}
            {activeRecord.gameNumber}
          </h3>
          <p className="text-xs text-muted">
            Historical decisions · {step} of {actions.length} revealed ·
            separate from your editable draft
          </p>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label="Restart recorded draft"
            onClick={() => {
              setPlaying(false);
              setStep(0);
            }}
            className="rounded border border-line p-2 cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label="Previous recorded draft action"
            disabled={step === 0}
            onClick={() => {
              setPlaying(false);
              setStep(step - 1);
            }}
            className="rounded border border-line p-2 disabled:opacity-40 cursor-pointer"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label={
              playing ? "Pause recorded draft" : "Play recorded draft"
            }
            disabled={step === actions.length}
            onClick={() => setPlaying(!playing)}
            className="rounded border border-line p-2 disabled:opacity-40 cursor-pointer"
          >
            {playing ? (
              <Pause className="h-4 w-4" />
            ) : (
              <Play className="h-4 w-4" />
            )}
          </button>
          <button
            type="button"
            aria-label="Next recorded draft action"
            disabled={step === actions.length}
            onClick={() => {
              setPlaying(false);
              setStep(step + 1);
            }}
            className="rounded border border-line p-2 disabled:opacity-40 cursor-pointer"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>
      <p aria-live="polite" className="mt-2 text-xs text-muted">
        {current
          ? `Next: ${teamName(current.teamId)} ${current.type}`
          : "Recorded draft complete. These are observed decisions, not recommendations."}
      </p>
      <ol className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-5">
        {actions.map((action, index) => {
          const revealed = index < step;
          return (
            <li
              key={`${action.sequenceNumber}-${index}`}
              className={`flex items-center gap-2 rounded border border-line p-2 ${
                revealed ? "bg-surface-2" : "opacity-50"
              }`}
            >
              {revealed ? (
                <ChampionAvatar championId={action.championId} size="xs" />
              ) : (
                <span className="h-7 w-7 shrink-0 rounded border border-dashed border-line" />
              )}
              <div className="min-w-0 text-xs">
                <div className="truncate font-semibold">
                  {revealed
                    ? CHAMPION_BY_ID[action.championId]?.name ??
                      action.championName
                    : `Step ${index + 1}`}
                </div>
                <div className="truncate text-muted">
                  {RIOT_TOURNAMENT_DRAFT_SEQUENCE[index]?.slotLabel ??
                    index + 1}{" "}
                  · {action.type}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
