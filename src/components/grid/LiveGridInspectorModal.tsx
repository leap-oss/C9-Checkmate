"use client";

import React, { useEffect, useRef, useState } from "react";
import { ProTeamProfile } from "@/types/esports";
import { NormalizedGridTelemetrySummary } from "@/engine/grid-normalizer";
import {
  AlertCircle,
  Check,
  Copy,
  Database,
  KeyRound,
  RefreshCw,
  X,
} from "lucide-react";

interface LiveGridInspectorModalProps {
  isOpen: boolean;
  onClose: () => void;
  opponentTeam: ProTeamProfile;
  activeTelemetry: NormalizedGridTelemetrySummary | null;
  onTelemetryUpdated: (t: NormalizedGridTelemetrySummary) => void;
}

export function LiveGridInspectorModal({
  isOpen,
  onClose,
  opponentTeam,
  activeTelemetry,
  onTelemetryUpdated,
}: LiveGridInspectorModalProps) {
  const [seriesId, setSeriesId] = useState(
    opponentTeam.gridSeriesSampleIds[0] || "3000374"
  );

  useEffect(() => {
    setSeriesId(opponentTeam.gridSeriesSampleIds[0] || "3000374");
  }, [opponentTeam.id, opponentTeam.gridSeriesSampleIds]);
  const [customApiKey, setCustomApiKey] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [responseState, setResponseState] = useState<{
    mode: string;
    latencyMs: number;
    graphqlQuery: string;
    normalized: NormalizedGridTelemetrySummary;
    note?: string;
  } | null>(null);

  const closeRef = useRef<HTMLButtonElement>(null);
  const returnFocusTo = useRef<Element | null>(null);

  // Escape closes, focus moves into the dialog and returns to the trigger on close.
  useEffect(() => {
    if (!isOpen) return;
    returnFocusTo.current = document.activeElement;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      (returnFocusTo.current as HTMLElement | null)?.focus?.();
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const runGridQuery = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/grid/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          seriesId,
          teamId: opponentTeam.id,
          customApiKey: customApiKey || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok || json.error) {
        setErrorMsg(json.detail || json.error || "GRID sync request failed.");
        return;
      }
      setResponseState(json);
      if (json.normalized) {
        onTelemetryUpdated(json.normalized);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Network error contacting /api/grid/sync"
      );
    } finally {
      setLoading(false);
    }
  };

  const shownNormalized = responseState?.normalized ?? activeTelemetry;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="grid-inspector-title"
        className="w-full max-w-3xl rounded-md border border-line bg-surface text-ink shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-line">
          <div className="flex items-center gap-2.5">
            <Database className="w-5 h-5 text-c9-ink" />
            <div>
              <h2 id="grid-inspector-title" className="text-base font-bold">
                Developer Inspector: GRID Esports GraphQL Pipeline
              </h2>
              <p className="text-xs text-muted">
                Inspect how raw GRID Series State GraphQL payloads normalize into
                C9 CHECKMATE scouting metrics
              </p>
            </div>
          </div>
          <button
            type="button"
            ref={closeRef}
            onClick={onClose}
            aria-label="Close inspector"
            className="p-3 rounded-lg hover:bg-line text-muted hover:text-ink cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-950/50 border border-rose-500/50 text-xs text-rose-200 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-opponent shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-4">
              <label className="block text-xs font-semibold text-muted mb-1">
                GRID Series ID ({opponentTeam.acronym})
              </label>
              <input
                type="text"
                value={seriesId}
                onChange={(e) => setSeriesId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-surface-2 border border-line text-xs font-mono text-ink"
              />
            </div>

            <div className="md:col-span-5">
              <label className="block text-xs font-semibold text-muted mb-1">
                Optional Live GRID `x-api-key`
              </label>
              <div className="relative">
                <KeyRound className="w-3.5 h-3.5 text-muted absolute left-3 top-2.5" />
                <input
                  type="password"
                  value={customApiKey}
                  onChange={(e) => setCustomApiKey(e.target.value)}
                  className="w-full pl-8 pr-3 py-2 rounded-lg bg-surface-2 border border-line text-xs font-mono text-ink"
                  placeholder="Uses server GRID_API_KEY or local data"
                />
              </div>
            </div>

            <div className="md:col-span-3 flex items-end">
              <button
                type="button"
                onClick={runGridQuery}
                disabled={loading}
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-c9 hover:brightness-95 text-draft font-bold text-xs transition cursor-pointer disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`}
                />
                {loading ? "Syncing..." : "Run GraphQL Sync"}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 text-xs">
            <span className="text-muted">
              Sample {opponentTeam.acronym} Series IDs:
            </span>
            {opponentTeam.gridSeriesSampleIds.map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => setSeriesId(id)}
                className="px-2 py-0.5 rounded bg-surface-2 hover:bg-line font-mono text-c9-ink cursor-pointer"
              >
                #{id}
              </button>
            ))}
          </div>

          {shownNormalized && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-surface-2 border border-line text-xs">
                <div className="flex items-center gap-2">
                  <span
                    className={`px-2 py-0.5 rounded font-mono font-bold uppercase text-xs ${
                      shownNormalized.sourceMode === "live-grid-graphql" ||
                      shownNormalized.sourceMode === "stl-local-grid-dataset"
                        ? "border border-success text-success"
                        : "border border-info text-info"
                    }`}
                  >
                    {shownNormalized.sourceMode}
                  </span>
                  <span className="text-ink font-mono">
                    Sample: {shownNormalized.gamesAnalyzed} games
                  </span>
                  {responseState && (
                    <span className="text-muted font-mono">
                      • {responseState.latencyMs}ms
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(
                      JSON.stringify(shownNormalized, null, 2)
                    );
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1800);
                  }}
                  className="inline-flex items-center gap-1 text-c9-ink hover:underline cursor-pointer"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" /> Copy Normalized JSON
                    </>
                  )}
                </button>
              </div>

              {responseState?.note && (
                <p className="text-xs text-muted">{responseState.note}</p>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {responseState?.graphqlQuery && (
                  <div>
                    <span className="text-xs font-semibold text-muted block mb-1">
                      GraphQL Query
                    </span>
                    <pre className="p-3 rounded-lg bg-draft border border-line text-xs font-mono text-sky-300 overflow-x-auto max-h-60">
                      {responseState.graphqlQuery}
                    </pre>
                  </div>
                )}
                <div className={responseState?.graphqlQuery ? "" : "md:col-span-2"}>
                  <span className="text-xs font-semibold text-muted block mb-1">
                    Normalized Telemetry Output (`normalizeGridSeriesPayload`)
                  </span>
                  <pre className="p-3 rounded-lg bg-draft border border-line text-xs font-mono text-emerald-300 overflow-x-auto max-h-60">
                    {JSON.stringify(shownNormalized, null, 2)}
                  </pre>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
