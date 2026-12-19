"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { RecordedDraftReplay } from "@/components/draft/RecordedDraftReplay";
import {
  getChampionIconUrl,
  getSummonersRiftMapUrl,
} from "@/data/champions";
import {
  DraftSide,
  MacroChoreographyReport,
  ProTeamProfile,
  Role,
} from "@/types/esports";
import {
  generateMatchRecapTimeline,
  MatchRecapTimeline,
  sampleRecapAtSecond,
} from "@/engine/match-recap-sim";
import { loadBakedReplay, loadBakedSeries } from "@/lib/baked-replay";
import { ReplaySelector } from "@/components/rift/ReplaySelector";
import { ReplayStats } from "@/components/rift/ReplayStats";
import type {
  RealGridGameReplayPayload,
  RealGridSeriesListItem,
} from "@/lib/stl-grid-data";
import {
  Clock,
  Circle,
  Undo2,
  Database,
  Eye,
  Pause,
  Play,
  RotateCcw,
  Skull,
  Sparkles,
  Swords,
} from "lucide-react";

interface RiftMacroCanvasProps {
  macro: MacroChoreographyReport;
  c9Team: ProTeamProfile;
  opponentTeam: ProTeamProfile;
  c9Side: DraftSide;
  c9RoleToChamp: Partial<Record<Role, string>>;
  oppRoleToChamp: Partial<Record<Role, string>>;
  unavailableSet?: Set<string>;
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

function shortTeamTag(name: string, fallback: string): string {
  if (!name) return fallback;
  if (name.toLowerCase().includes("cloud9")) return "C9";
  if (name.toLowerCase().includes("liquid")) return "TL";
  if (name.toLowerCase().includes("flyquest")) return "FLY";
  if (name.toLowerCase().includes("g2")) return "G2";
  if (name.toLowerCase() === "t1") return "T1";
  if (name.toLowerCase().includes("gen.g")) return "GEN";
  const words = name.trim().split(/\s+/);
  if (words.length === 1) return words[0].slice(0, 4).toUpperCase();
  return words
    .map((w) => w[0])
    .join("")
    .slice(0, 4)
    .toUpperCase();
}

const TURRET_LANDMARKS = [
  { id: "top-blue", x: 10, y: 62 },
  { id: "top-red", x: 62, y: 12 },
  { id: "mid-blue", x: 31, y: 69 },
  { id: "mid-red", x: 69, y: 31 },
  { id: "bot-blue", x: 38, y: 90 },
  { id: "bot-red", x: 90, y: 62 },
] as const;

function MiniChampImg({
  championId,
  alt,
  className,
}: {
  championId: string;
  alt: string;
  className: string;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [championId]);

  if (failed) {
    return (
      <span
        className={`inline-flex items-center justify-center bg-draft-2 text-xs font-extrabold text-stone-200 ${className}`}
      >
        {championId.slice(0, 2).toUpperCase()}
      </span>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={getChampionIconUrl(championId)}
      alt={alt}
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

export function RiftMacroCanvas({
  macro,
  c9Team,
  opponentTeam,
  c9Side,
  c9RoleToChamp,
  oppRoleToChamp,
  unavailableSet,
}: RiftMacroCanvasProps) {
  const [timeSec, setTimeSec] = useState<number>(0);
  const [playing, setPlaying] = useState<boolean>(false);
  const [speedMultiplier, setSpeedMultiplier] = useState<15 | 30 | 60>(30);
  const [showVectors, setShowVectors] = useState<boolean>(true);

  // Real GRID `.jsonl.zst` streaming state
  const [recapMode, setRecapMode] = useState<"REAL_GRID" | "DRAFT_SIM">(
    "REAL_GRID"
  );
  const [gridAvailable, setGridAvailable] = useState<boolean>(false);
  const [bakedStepSec, setBakedStepSec] = useState<number | null>(null); // set when the hosted, downsampled replays are in use
  const [seriesList, setSeriesList] = useState<RealGridSeriesListItem[]>([]);
  const [selectedSeriesId, setSelectedSeriesId] = useState<string>("");
  const [selectedGameNumber, setSelectedGameNumber] = useState<number>(1);
  const [realReplay, setRealReplay] =
    useState<RealGridGameReplayPayload | null>(null);
  const [replayLoading, setReplayLoading] = useState<boolean>(false);
  const [mapCdnFailed, setMapCdnFailed] = useState<boolean>(false);

  const mapImageRef = useRef<HTMLImageElement>(null);
  const eventFeedRef = useRef<HTMLUListElement>(null);
  const lastFrameRef = useRef<number | null>(null);

  useEffect(() => {
    const image = mapImageRef.current;
    if (image?.complete && image.naturalWidth === 0) setMapCdnFailed(true);
  }, []);

  // Load real GRID series list for the selected opponent team
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(
          `/api/grid/series?opponentTeamId=${encodeURIComponent(
            opponentTeam.id
          )}&limit=18`
        );
        const json = (await res.json()) as {
          available?: boolean;
          series?: RealGridSeriesListItem[];
        };
        if (cancelled) return;
        let series = res.ok && json.available ? json.series ?? [] : [];
        const local = series.length > 0;
        if (!local) series = await loadBakedSeries(opponentTeam.id, 18);
        if (cancelled) return;
        if (series.length > 0) {
          setGridAvailable(true);
          setBakedStepSec(local ? null : 6);
          setSeriesList(series);
          const preferred = series.find((s) => s.isHeadToHead) ?? series[0];
          setSelectedSeriesId(preferred.seriesId);
          setSelectedGameNumber(preferred.games[0]?.gameNumber ?? 1);
        } else {
          setGridAvailable(false);
          setSeriesList([]);
          setRecapMode("DRAFT_SIM");
        }
      } catch {
        if (!cancelled) {
          setGridAvailable(false);
          setRecapMode("DRAFT_SIM");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [opponentTeam.id]);

  // Stream the selected real `.jsonl.zst` full match whenever series/game changes in REAL_GRID mode
  useEffect(() => {
    if (recapMode !== "REAL_GRID" || !gridAvailable || !selectedSeriesId) {
      return;
    }
    let cancelled = false;
    setReplayLoading(true);
    setPlaying(false);
    setTimeSec(0);

    (async () => {
      try {
        if (bakedStepSec) {
          const baked = await loadBakedReplay(selectedSeriesId, selectedGameNumber);
          if (!cancelled) setRealReplay(baked);
          return;
        }
        const res = await fetch(
          `/api/grid/replay?seriesId=${encodeURIComponent(
            selectedSeriesId
          )}&gameNumber=${selectedGameNumber}`
        );
        const json = (await res.json()) as {
          available?: boolean;
          replay?: RealGridGameReplayPayload;
        };
        if (cancelled) return;
        if (res.ok && json.available && json.replay) {
          setRealReplay(json.replay);
        } else {
          setRealReplay(null);
        }
      } catch {
        if (!cancelled) setRealReplay(null);
      } finally {
        if (!cancelled) setReplayLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [recapMode, gridAvailable, selectedSeriesId, selectedGameNumber, bakedStepSec]);

  const activeSeriesMeta = useMemo(
    () => seriesList.find((s) => s.seriesId === selectedSeriesId) ?? null,
    [seriesList, selectedSeriesId]
  );

  const simTimeline = useMemo(
    () =>
      generateMatchRecapTimeline({
        macro,
        c9Team,
        opponentTeam,
        c9Side,
        c9RoleToChamp,
        oppRoleToChamp,
        unavailableSet,
      }),
    [
      macro,
      c9Team,
      opponentTeam,
      c9Side,
      c9RoleToChamp,
      oppRoleToChamp,
      unavailableSet,
    ]
  );

  const usingRealGrid =
    recapMode === "REAL_GRID" && gridAvailable && Boolean(realReplay);

  const timeline: MatchRecapTimeline =
    usingRealGrid && realReplay ? realReplay.timeline : simTimeline;

  const [eventFilter, setEventFilter] = useState<"ALL" | "KILLS" | "OBJECTIVES" | "PLATES">("ALL");
  const visibleEvents = useMemo(
    () =>
      timeline.events.filter((e) =>
        eventFilter === "ALL"
          ? true
          : eventFilter === "KILLS"
          ? e.type === "KILL" || e.type === "FIRST_BLOOD"
          : eventFilter === "OBJECTIVES"
          ? e.type === "OBJECTIVE"
          : e.type === "TOWER_PLATE"
      ),
    [timeline.events, eventFilter]
  );

  // Follow only when the active event changes, rather than every animation frame.
  const activeFeedIndex = visibleEvents.reduce(
    (latest, event, index) => event.timeSec <= timeSec ? index : latest, -1
  );
  useEffect(() => {
    if (!playing) return;
    const feed = eventFeedRef.current;
    const row = feed?.children[Math.max(0, activeFeedIndex)] as HTMLElement | undefined;
    if (!feed || !row) return;
    const feedBounds = feed.getBoundingClientRect();
    const rowBounds = row.getBoundingClientRect();
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Scroll this panel only; scrolling the document would move the replay map.
    feed.scrollTo({
      top: feed.scrollTop + rowBounds.top - feedBounds.top - (feed.clientHeight - rowBounds.height) / 2,
      behavior: reducedMotion ? "instant" : "smooth",
    });
  }, [activeFeedIndex, playing, timeline, visibleEvents]);

  // Smooth 60fps requestAnimationFrame continuous fast-forward game loop
  useEffect(() => {
    if (!playing) {
      lastFrameRef.current = null;
      return;
    }

    let rafId = 0;
    const tick = (now: number) => {
      if (lastFrameRef.current !== null) {
        const dtRealSec = (now - lastFrameRef.current) / 1000;
        setTimeSec((prev) => {
          const next = prev + dtRealSec * speedMultiplier;
          if (next >= timeline.durationSec) {
            setPlaying(false);
            return timeline.durationSec;
          }
          return next;
        });
      }
      lastFrameRef.current = now;
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [playing, speedMultiplier, timeline.durationSec]);

  const realHasC9 = useMemo(() => {
    if (!usingRealGrid || !realReplay) return true;
    return (
      realReplay.blueTeam.id === c9Team.id ||
      realReplay.redTeam.id === c9Team.id
    );
  }, [usingRealGrid, realReplay, c9Team.id]);

  const realPlayersOverride = useMemo(() => {
    if (!usingRealGrid || !realReplay) return undefined;
    return realReplay.players.map((p) => ({
      side: p.side,
      role: p.role,
      handle: p.handle,
      championId: p.championId,
      championName: p.championName,
      isC9: realHasC9 ? p.teamId === c9Team.id : p.side === "BLUE",
    }));
  }, [usingRealGrid, realReplay, realHasC9, c9Team.id]);

  const frame = useMemo(
    () =>
      sampleRecapAtSecond({
        timeline,
        timeSec,
        c9Team,
        opponentTeam,
        c9Side,
        c9RoleToChamp,
        oppRoleToChamp,
        unavailableSet,
        realPlayersOverride,
      }),
    [
      timeline,
      timeSec,
      c9Team,
      opponentTeam,
      c9Side,
      c9RoleToChamp,
      oppRoleToChamp,
      unavailableSet,
      realPlayersOverride,
    ]
  );

  const livePopupEvent = useMemo(() => {
    return [...timeline.events]
      .reverse()
      .find((ev) => timeSec >= ev.timeSec && timeSec <= ev.timeSec + 18);
  }, [timeline.events, timeSec]);

  const toPolyline = (pts: Array<{ x: number; y: number }>) =>
    pts.map((p) => `${p.x},${p.y}`).join(" ");

  const handleTogglePlay = () => {
    if (!playing && timeSec >= timeline.durationSec - 1) {
      setTimeSec(0);
    }
    setPlaying((p) => !p);
  };

  // Resolve scoreboard & fountain team labels cleanly for both Real GRID replays and Draft Projections
  const leftScoreTag =
    usingRealGrid && realReplay
      ? realHasC9
        ? "C9"
        : shortTeamTag(realReplay.blueTeam.name, "BLUE")
      : "C9";

  const rightScoreTag =
    usingRealGrid && realReplay
      ? realHasC9
        ? shortTeamTag(
            realReplay.blueTeam.id === c9Team.id
              ? realReplay.redTeam.name
              : realReplay.blueTeam.name,
            opponentTeam.acronym
          )
        : shortTeamTag(realReplay.redTeam.name, "RED")
      : opponentTeam.acronym;

  const blueBaseLabel =
    usingRealGrid && realReplay
      ? `${shortTeamTag(realReplay.blueTeam.name, "Blue")} Base (Blue)`
      : `${c9Side === "BLUE" ? "C9" : opponentTeam.acronym} Base`;

  const redBaseLabel =
    usingRealGrid && realReplay
      ? `${shortTeamTag(realReplay.redTeam.name, "Red")} Base (Red)`
      : `${c9Side === "RED" ? "C9" : opponentTeam.acronym} Base`;

  return (
    <div className="bg-surface border border-line rounded-md">
      <div data-tour="map-header" className="px-4 py-3 border-b border-line flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-xs font-semibold text-muted flex items-center gap-2">
            {usingRealGrid ? (
              <>
                <span>
                  RECORDED GRID MATCH
                  {!bakedStepSec && (
                    <>
                      {" "}·{" "}
                      <code className="text-c9-ink">
                        lol/events_{selectedSeriesId}_grid.jsonl.zst
                      </code>
                    </>
                  )}
                </span>
              </>
            ) : (
              <span>
                Illustrative draft scenario (00:00–14:00)
              </span>
            )}
          </div>
          <h2 className="text-lg font-bold">
            {usingRealGrid && realReplay
              ? `Real GRID Match Replay: ${realReplay.blueTeam.name} vs ${realReplay.redTeam.name} (Game ${realReplay.gameNumber})`
              : "Illustrative early-game scenario"}
          </h2>
          <p className="text-sm text-muted">
            {usingRealGrid
              ? `Recorded GRID Series #${selectedSeriesId} at ${speedMultiplier}× speed. Movement between samples is interpolated; recall detection and lane roles are inferred.`
              : `A heuristic illustration based on your draft at ${speedMultiplier}× speed. Event timing, kills and objectives are scripted examples, not match predictions.`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Source Mode Switcher: Real .jsonl.zst Feed vs Active Draft Projection */}
          {gridAvailable ? (
            <div
              role="group"
              aria-label="Minimap telemetry mode"
              className="inline-flex border border-line rounded-md overflow-hidden text-xs font-semibold"
            >
              <button
                type="button"
                onClick={() => {
                  setPlaying(false);
                  setTimeSec(0);
                  setRecapMode("REAL_GRID");
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 cursor-pointer ${
                  recapMode === "REAL_GRID"
                    ? "bg-c9 text-draft font-bold"
                    : "bg-surface-2 text-muted hover:text-ink"
                }`}
              >
                <Database className="w-3.5 h-3.5" />
                Recorded GRID
              </button>
              <button
                type="button"
                onClick={() => {
                  setPlaying(false);
                  setTimeSec(0);
                  setRecapMode("DRAFT_SIM");
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 cursor-pointer ${
                  recapMode === "DRAFT_SIM"
                    ? "bg-c9 text-draft font-bold"
                    : "bg-surface-2 text-muted hover:text-ink"
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                Illustrative scenario
              </button>
            </div>
          ) : (
            <span
              title="Cloud demo uses aggregated GRID statistics. Real replay runs locally."
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-line bg-surface-2 text-xs text-muted"
            >
              <Database className="w-3.5 h-3.5" />
              Real replay runs locally
            </span>
          )}

          <div
            role="group"
            aria-label="Playback speed"
            className="inline-flex border border-line rounded-md overflow-hidden text-xs font-semibold"
          >
            {([15, 30, 60] as const).map((spd) => (
              <button
                key={spd}
                type="button"
                onClick={() => setSpeedMultiplier(spd)}
                className={`px-2.5 py-1.5 cursor-pointer ${
                  speedMultiplier === spd
                    ? "bg-c9 text-draft font-bold"
                    : "bg-surface-2 text-muted hover:text-ink"
                }`}
              >
                {spd}×
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowVectors((s) => !s)}
            className="px-3 py-1.5 rounded-md border border-line bg-surface-2 text-xs font-semibold text-ink hover:bg-line cursor-pointer"
          >
            {showVectors ? "Hide overlays" : "Show overlays"}
          </button>
        </div>
      </div>

      <RecordedDraftReplay
        seriesId={selectedSeriesId || opponentTeam.gridSeriesSampleIds[0] || "3000374"}
        gameNumber={selectedGameNumber}
        replay={usingRealGrid ? realReplay : null}
      />

      {recapMode === "REAL_GRID" && gridAvailable && (
        <ReplaySelector
          seriesList={seriesList}
          selectedSeriesId={selectedSeriesId}
          selectedGameNumber={selectedGameNumber}
          activeSeriesMeta={activeSeriesMeta}
          onSelect={(id, game) => {
            setSelectedSeriesId(id);
            setSelectedGameNumber(game);
          }}
          loading={replayLoading}
          bakedStepSec={bakedStepSec}
          scoreLine={
            usingRealGrid && realReplay
              ? `Final score: ${shortTeamTag(realReplay.blueTeam.name, "BLUE")} ${realReplay.blueTeam.kills} – ${realReplay.redTeam.kills} ${shortTeamTag(realReplay.redTeam.name, "RED")} (${
                  realReplay.blueTeam.won
                    ? `${shortTeamTag(realReplay.blueTeam.name, "Blue")} W`
                    : realReplay.redTeam.won
                    ? `${shortTeamTag(realReplay.redTeam.name, "Red")} W`
                    : "Valid feed"
                })`
              : null
          }
        />
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 p-4">
        {/* LEFT: REALISTIC 3D MINIMAP + LIVE SCOREBOARD + 60FPS ANIMATED HEROES */}
        <div className="min-w-0 xl:col-span-6">
          <div className="bg-surface border border-line rounded-xl overflow-hidden">
            {/* Live Top Minimap Broadcast Scoreboard Bar */}
            <div className="flex min-w-0 items-center justify-between gap-1.5 border-b border-line bg-surface px-3 py-2.5 text-sm sm:gap-2 sm:px-4">
              <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:gap-2">
                <span className="min-w-0 truncate text-lg font-extrabold text-c9-ink sm:text-xl">{leftScoreTag}</span>
                <span className="shrink-0 text-xl font-black font-mono text-ink sm:text-2xl">
                  {frame.c9Kills}
                </span>
              </div>

              <div className="flex shrink-0 flex-col items-center gap-1">
                <span className="inline-flex items-center gap-2 px-3 py-1 rounded-md bg-surface-2 font-mono text-base sm:text-lg font-bold tracking-wider text-ink">
                  <Clock aria-hidden="true" className="h-4 w-4" /> {formatClock(timeSec)}
                </span>
                <span className="font-mono text-sm text-muted">
                  {usingRealGrid ? "Swing" : "Gold Δ"}: {frame.c9GoldDiffK}
                </span>
              </div>

              <div className="flex min-w-0 flex-1 items-center justify-end gap-1.5 sm:gap-2">
                <span className="shrink-0 text-xl font-black font-mono text-ink sm:text-2xl">
                  {frame.oppKills}
                </span>
                <span className="min-w-0 truncate text-lg font-extrabold text-opponent sm:text-xl">{rightScoreTag}</span>
              </div>
            </div>

            {/* Riot Data Dragon CDN map11.png with automatic onError fallback to original rift-schematic.svg */}
            <div className="relative aspect-square mx-auto w-full select-none overflow-hidden bg-[#101419]">
              {!mapCdnFailed ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  ref={mapImageRef}
                  src={getSummonersRiftMapUrl()}
                  alt="Summoner's Rift minimap from Riot Data Dragon with tactical SVG overlay"
                  onError={() => setMapCdnFailed(true)}
                  className="absolute inset-0 w-full h-full object-cover brightness-[0.66] saturate-[0.58] contrast-[1.08]"
                />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src="/assets/rift-schematic.svg"
                  alt="Original schematic strategy map fallback with lanes, jungle and bases"
                  className="absolute inset-0 w-full h-full object-cover"
                />
              )}
              <div className="absolute inset-0 bg-black/20 pointer-events-none" />

              {/* Live Kill / Objective Toast Banner inside Top of Minimap (neutral border, no gold) */}
              {livePopupEvent && (
                <div className="absolute top-2.5 left-1/2 -translate-x-1/2 z-30 w-[92%] px-3 py-1.5 rounded-md bg-[#101419]/92 border border-[#d8dde1]/50 shadow-lg flex items-center gap-2 text-xs text-[#eceff1]">
                  {livePopupEvent.type === "FIRST_BLOOD" ||
                  livePopupEvent.type === "KILL" ? (
                    <Skull className="w-4 h-4 text-[#ec6a62] shrink-0" />
                  ) : (
                    <Swords className="w-4 h-4 text-[#d8dde1] shrink-0" />
                  )}
                  <span className="font-mono text-[#d8dde1] font-bold shrink-0">
                    {livePopupEvent.timeLabel}
                  </span>
                  <span className="font-semibold truncate">
                    {livePopupEvent.headline}
                  </span>
                </div>
              )}

              {/* SVG Overlay: Crisp Lanes, Neutral Jungle Camp Dots, Outlined Objective Pits & Team Vectors */}
              <svg
                viewBox="0 0 100 100"
                className="absolute inset-0 w-full h-full pointer-events-none"
              >
                <defs>
                  <marker
                    id="arrowC9Recap"
                    viewBox="0 0 10 10"
                    refX="6"
                    refY="5"
                    markerWidth="3.5"
                    markerHeight="3.5"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1 L 10 5 L 0 9 z" fill="#1fb5f2" />
                  </marker>
                  <marker
                    id="arrowOppRecap"
                    viewBox="0 0 10 10"
                    refX="6"
                    refY="5"
                    markerWidth="3.5"
                    markerHeight="3.5"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1 L 10 5 L 0 9 z" fill="#ec6a62" />
                  </marker>
                </defs>

                {/* Crisp Subtle Lane Guides (Top, Mid, Bot) */}
                <g
                  fill="none"
                  stroke="#d8dde1"
                  strokeOpacity="0.22"
                  strokeWidth="0.7"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <polyline points="10,88 10,12 88,12" />
                  <line x1="12" y1="88" x2="88" y2="12" />
                  <polyline points="12,90 88,90 88,14" />
                </g>

                {/* Schematic turret landmarks; these do not show live structure status. */}
                {TURRET_LANDMARKS.map((turret) => (
                  <g key={turret.id}>
                    <rect
                      x={turret.x - 1.65}
                      y={turret.y - 1.65}
                      width="3.3"
                      height="3.3"
                      rx="0.45"
                      fill="#101419"
                      stroke="#d8dde1"
                      strokeWidth="0.55"
                      transform={`rotate(45 ${turret.x} ${turret.y})`}
                    />
                    <circle
                      cx={turret.x}
                      cy={turret.y}
                      r="0.45"
                      fill="#d8dde1"
                    />
                  </g>
                ))}

                {/* Jungle Camp Dots (neutral #d8dde1 per docs/design.md — never gold!) */}
                {timeline.campMarkers.map((camp) => {
                  const isCleared = camp.clearedWindows.some(
                    ([start, end]) => timeSec >= start && timeSec <= end
                  );
                  return (
                    <g key={camp.id}>
                      <circle
                        cx={camp.x}
                        cy={camp.y}
                        r={isCleared ? "1.15" : "1.55"}
                        fill={isCleared ? "none" : "#d8dde1"}
                        stroke={isCleared ? "#8f99a1" : "#101419"}
                        strokeWidth="0.45"
                      />
                    </g>
                  );
                })}

                {/* Outlined Objective Pits: Voidgrubs / Baron (33,29) & Dragon (68,70) in neutral map palette */}
                <g stroke="#d8dde1" fill="none">
                  <circle
                    cx="33"
                    cy="29"
                    r="4.8"
                    strokeOpacity="0.75"
                    strokeWidth="0.65"
                    strokeDasharray="1.5 1"
                  />
                  <polygon
                    points="33,27.1 34.9,29 33,30.9 31.1,29"
                    strokeOpacity="0.85"
                    strokeWidth="0.55"
                  />
                  <circle
                    cx="68"
                    cy="70"
                    r="4.8"
                    strokeOpacity="0.75"
                    strokeWidth="0.65"
                    strokeDasharray="1.5 1"
                  />
                  <polygon
                    points="68,68.1 69.9,70 68,71.9 66.1,70"
                    strokeOpacity="0.85"
                    strokeWidth="0.55"
                  />
                </g>

                {/* Optional Early Jungle Route Preview (Draft Projection mode) */}
                {!usingRealGrid && showVectors && timeSec <= 250 && (
                  <g opacity="0.55">
                    <polyline
                      points={toPolyline(macro.oppJunglePath)}
                      fill="none"
                      stroke="#ec6a62"
                      strokeWidth="1.1"
                      strokeDasharray="2 1.4"
                      markerEnd="url(#arrowOppRecap)"
                    />
                    <polyline
                      points={toPolyline(macro.c9JunglePath)}
                      fill="none"
                      stroke="#1fb5f2"
                      strokeWidth="1.25"
                      markerEnd="url(#arrowC9Recap)"
                    />
                  </g>
                )}

                {/* Real GRID Jungler Breadcrumb Trail (last 35s of movement!) */}
                {usingRealGrid &&
                  showVectors &&
                  (["BLUE_JNG", "RED_JNG"] as const).map((tKey) => {
                    const pts = (timeline.tracks[tKey] ?? []).filter(
                      (p) =>
                        p.t <= timeSec &&
                        p.t >= Math.max(0, timeSec - 45) &&
                        !p.snap
                    );
                    if (pts.length < 2) return null;
                    const isC9Track = realHasC9
                      ? (tKey === "BLUE_JNG" &&
                          realReplay?.blueTeam.id === c9Team.id) ||
                        (tKey === "RED_JNG" &&
                          realReplay?.redTeam.id === c9Team.id)
                      : tKey === "BLUE_JNG";
                    return (
                      <polyline
                        key={tKey}
                        points={toPolyline(pts)}
                        fill="none"
                        stroke={isC9Track ? "#1fb5f2" : "#ec6a62"}
                        strokeOpacity="0.7"
                        strokeWidth="1.15"
                        strokeDasharray="1.6 1"
                      />
                    );
                  })}

                {/* Active Elimination / Objective Impact Ring */}
                {livePopupEvent && (
                  <circle
                    cx={livePopupEvent.x}
                    cy={livePopupEvent.y}
                    r="7.5"
                    fill="rgba(236, 106, 98, 0.18)"
                    stroke="#ec6a62"
                    strokeWidth="0.85"
                  />
                )}
              </svg>

              <div
                aria-hidden="true"
                className="absolute left-[33%] top-[34%] z-10 -translate-x-1/2 rounded border border-[#d8dde1]/45 bg-[#101419]/90 px-1.5 py-0.5 text-xs font-bold tracking-wide text-[#eceff1]"
              >
                BARON / GRUBS
              </div>
              <div
                aria-hidden="true"
                className="absolute left-[68%] top-[75%] z-10 -translate-x-1/2 rounded border border-[#d8dde1]/45 bg-[#101419]/90 px-1.5 py-0.5 text-xs font-bold tracking-wide text-[#eceff1]"
              >
                DRAGON
              </div>

              {/* Base Fountain Labels (12px minimum per docs/design.md) */}
              <div className="absolute left-2 bottom-2 z-10 px-2 py-0.5 rounded bg-[#101419]/90 border border-[#d8dde1]/30 text-xs font-bold text-[#eceff1]">
                {blueBaseLabel}
              </div>
              <div className="absolute right-2 top-2 z-10 px-2 py-0.5 rounded bg-[#101419]/90 border border-[#d8dde1]/30 text-xs font-bold text-[#eceff1]">
                {redBaseLabel}
              </div>

              {/* Ward Timers (neutral white/slate map palette — never gold!) */}
              {!usingRealGrid &&
                showVectors &&
                macro.wardCallouts.map((w, i) => (
                  <div
                    key={i}
                    style={{ left: `${w.x}%`, top: `${w.y}%` }}
                    title={`Ward @ ${w.minute}: ${w.reason}`}
                    className="absolute -translate-x-1/2 -translate-y-1/2 z-10 flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#101419]/92 border border-[#d8dde1]/75 text-xs font-mono font-bold text-[#eceff1]"
                  >
                    <Eye className="w-3 h-3" />
                    {w.minute}
                  </div>
                ))}

              {/* 10 CONTINUOUSLY MOVING HERO AVATARS */}
              {frame.heroes.map((tok) => {
                const isDead = tok.state === "DEAD";
                const isRecalling = tok.state === "RECALLING";
                const isCombat = tok.state === "COMBAT";
                const isClearing = tok.state === "CLEARING_CAMP";

                return (
                  <div
                    key={tok.key}
                    style={{ left: `${tok.x}%`, top: `${tok.y}%` }}
                    title={`${tok.handle} (${tok.role}), ${tok.championName}${
                      tok.activityTag ? ` · ${tok.activityTag}` : ""
                    }`}
                    className={`absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center ${
                      isDead ? "z-10 opacity-80" : "z-20"
                    }`}
                  >
                    {isRecalling && (
                      <span className="absolute -inset-1.5 rounded-full border-2 border-[#d8dde1] animate-ping pointer-events-none" />
                    )}

                    {isCombat && (
                      <span className="absolute -inset-1 rounded-full border-2 border-[#eceff1]/90 animate-pulse pointer-events-none" />
                    )}

                    <div
                      className={`relative w-8 h-8 rounded-full overflow-hidden shadow-[0_0_0_2px_#101419,0_2px_8px_rgba(0,0,0,0.9)] bg-[#101419] ${
                        isDead
                          ? "ring-2 ring-[#8f99a1] grayscale"
                          : tok.isC9
                          ? "ring-2 ring-[#1fb5f2]"
                          : "ring-2 ring-[#ec6a62]"
                      }`}
                    >
                      <MiniChampImg
                        championId={tok.championId}
                        alt={tok.championName}
                        className="w-full h-full object-cover scale-110"
                      />

                      {isDead && (
                        <div className="absolute inset-0 bg-black/80 flex flex-col items-center justify-center text-xs font-mono font-black text-[#ec6a62]">
                          <span className="inline-flex items-center gap-0.5"><Skull aria-label="Eliminated" className="h-3 w-3" />{tok.respawnRemainingSec}</span>
                        </div>
                      )}
                    </div>

                    <span
                      style={{
                        textShadow:
                          "-1px -1px 0 #101419, 1px -1px 0 #101419, -1px 1px 0 #101419, 1px 1px 0 #101419, 0 2px 4px rgba(0,0,0,0.95)",
                      }}
                      className={`mt-1 px-1.5 py-0.5 rounded text-xs font-bold leading-none whitespace-nowrap ${
                        isDead
                          ? "bg-[#101419]/92 text-[#abb6b6] border border-[#677c7d]"
                          : tok.isC9
                          ? "bg-[#101419]/92 text-[#eceff1] border border-[#1fb5f2]"
                          : "bg-[#101419]/92 text-[#eceff1] border border-[#ec6a62]"
                      }`}
                    >
                      <span className="inline-flex items-center gap-1">
                        {tok.handle}
                        {isRecalling && <Undo2 aria-label="Recalling" className="h-3 w-3" />}
                        {isClearing && !isRecalling && <Swords aria-label="Clearing camp" className="h-3 w-3" />}
                      </span>
                    </span>
                  </div>
                );
              })}
            </div>

            <div
              role="note"
              aria-label="Map legend"
              className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 border-t border-line bg-surface-2 px-3 py-2 text-xs text-muted"
            >
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rotate-45 rounded-[2px] border border-[#d8dde1] bg-[#101419]" />
                Turret landmark
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#d8dde1]" />
                Jungle camp
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full border border-dashed border-[#d8dde1]" />
                Objective pit
              </span>
              <span className="basis-full text-center text-xs text-muted sm:basis-auto">
                Schematic landmarks; no live turret status
              </span>
            </div>

            {/* Playback Scrubber Bar */}
            <div className="p-4 border-t border-line bg-surface space-y-3">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleTogglePlay}
                  disabled={replayLoading}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-line bg-surface-2 text-ink text-sm font-bold cursor-pointer shrink-0 disabled:opacity-50"
                >
                  {playing ? (
                    <Pause className="w-4 h-4" />
                  ) : (
                    <Play className="w-4 h-4" />
                  )}
                  {playing ? "Pause" : "Play recap"}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setPlaying(false);
                    setTimeSec(0);
                  }}
                  aria-label="Restart replay"
                  title="Restart from 00:00 Fountain Spawn"
                  className="p-2 rounded-md border border-line bg-surface text-muted hover:text-ink cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>

                <div className="min-w-[180px] flex-1">
                  <div className="flex justify-between gap-2 text-xs text-muted font-mono mb-1">
                    <span className="text-ink font-semibold">Replay timeline</span>
                    <span className="text-ink font-bold">
                      {formatClock(timeSec)} /{" "}
                      {formatClock(timeline.durationSec)} ({speedMultiplier}×
                      speed)
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Replay position"
                    min={0}
                    max={timeline.durationSec}
                    step={1}
                    value={Math.floor(timeSec)}
                    onChange={(e) => {
                      setPlaying(false);
                      setTimeSec(Number(e.target.value));
                    }}
                    className="w-full h-5 accent-current text-ink cursor-pointer"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line pt-3 text-xs text-muted">
                <span className="inline-flex items-center gap-1.5 text-c9-ink font-semibold">
                  <Circle aria-hidden="true" className="h-2 w-2 fill-current" /> {leftScoreTag}
                </span>
                <span className="inline-flex items-center gap-1.5 text-opponent font-semibold">
                  <Circle aria-hidden="true" className="h-2 w-2 fill-current" /> {rightScoreTag}
                </span>
                <span className="inline-flex items-center gap-1.5"><Undo2 aria-hidden="true" className="h-3.5 w-3.5" /> Recalling to base</span>
                <span className="inline-flex items-center gap-1.5"><Skull aria-hidden="true" className="h-3.5 w-3.5" /> Eliminated (respawn timer)</span>
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT: CLICKABLE KILL & OBJECTIVE RECAP LOG + STRATEGIC PLAN */}
        <div className="xl:col-span-6 space-y-4">
          <div data-tour="event-feed" className="border border-line rounded-md overflow-hidden">
            <div className="px-3.5 py-2.5 bg-surface-2 border-b border-line flex items-center justify-between">
              <span className="text-sm font-bold">
                {usingRealGrid
                  ? `Recorded GRID event feed (${visibleEvents.length} of ${timeline.events.length} events)`
                  : "Illustrative event feed"}
              </span>
              <span className="text-xs text-muted">
                Click any timestamp to jump
              </span>
            </div>
            <div role="group" aria-label="Filter events" className="px-3.5 py-2 border-b border-line flex flex-wrap gap-1.5 text-xs">
              {(
                [
                  ["ALL", "All"],
                  ["KILLS", "Kills"],
                  ["OBJECTIVES", "Objectives"],
                  ["PLATES", "Turrets and plates"],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={eventFilter === value}
                  onClick={() => setEventFilter(value)}
                  className={`px-2.5 py-1 rounded border font-semibold cursor-pointer ${
                    eventFilter === value ? "bg-c9 text-draft border-c9" : "border-line bg-surface text-muted hover:text-ink"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <ul ref={eventFeedRef} className="divide-y divide-line max-h-[270px] overflow-y-auto">
              {visibleEvents.length === 0 ? (
                <li className="px-3.5 py-4 text-xs text-muted">
                  {timeline.events.length === 0
                    ? "No major kills or epic monster slays recorded within this time window."
                    : "No events of this kind in this game. Choose another filter."}
                </li>
              ) : (
                visibleEvents.map((ev) => {
                  const occurred = timeSec >= ev.timeSec;
                  const isCurrent =
                    timeSec >= ev.timeSec && timeSec < ev.timeSec + 22;

                  return (
                    <li key={ev.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setPlaying(false);
                          setTimeSec(Math.max(0, ev.timeSec - 4));
                        }}
                        className={`w-full text-left px-3.5 py-2.5 flex items-center gap-2.5 transition cursor-pointer ${
                          isCurrent
                            ? "bg-c9/15 border-l-4 border-l-c9"
                            : occurred
                            ? "hover:bg-surface-2"
                            : "opacity-55 hover:opacity-90 hover:bg-surface-2"
                        }`}
                      >
                        <span className="font-mono text-xs font-bold text-warning w-11 shrink-0">
                          {ev.timeLabel}
                        </span>

                        {ev.killerChampId && (
                          <MiniChampImg
                            championId={ev.killerChampId}
                            alt=""
                            className="w-6 h-6 rounded-full ring-1 ring-line shrink-0 object-cover"
                          />
                        )}

                        <span className="text-xs sm:text-sm text-ink flex-1 leading-snug">
                          {ev.headline}
                        </span>

                        <span
                          className={`text-xs font-semibold px-2 py-0.5 rounded border shrink-0 ${
                            ev.favorSide === "C9"
                              ? "border-c9 text-c9-ink"
                              : "border-opponent text-opponent"
                          }`}
                        >
                          {ev.favorSide === "C9" ? leftScoreTag : rightScoreTag}
                        </span>
                      </button>
                    </li>
                  );
                })
              )}
            </ul>
          </div>

          {usingRealGrid && realReplay && realReplay.stats && realReplay.stats.length > 1 && (
            <ReplayStats
              stats={realReplay.stats}
              players={realReplay.players}
              durationSec={timeline.durationSec}
              timeSec={timeSec}
              c9TeamId={c9Team.id}
              c9IsBlue={realReplay.redTeam.id === c9Team.id ? false : true}
              c9Tag={leftScoreTag}
              oppTag={rightScoreTag}
              onSeek={(sec) => {
                setPlaying(false);
                setTimeSec(Math.max(0, Math.min(timeline.durationSec, sec)));
              }}
            />
          )}

          {/* Objective Heuristic Bars */}
          <div className="border border-line rounded-md overflow-hidden">
            <div className="px-3.5 py-2.5 bg-surface-2 border-b border-line text-sm font-bold">
              Active draft objective control model (heuristic index, 0–100)
            </div>
            <div className="p-3.5 space-y-3 text-sm">
              {[
                {
                  label: "Voidgrubs, about 06:00",
                  v: macro.voidgrubControlProb,
                },
                {
                  label: "First Dragon, 05:30–08:00",
                  v: macro.firstDragonControlProb,
                },
              ].map((o) => (
                <div key={o.label}>
                  <div className="flex justify-between mb-1">
                    <span>{o.label}</span>
                    <span className="font-mono text-xs">
                      C9 {o.v} · {opponentTeam.acronym} {100 - o.v}
                    </span>
                  </div>
                  <div className="h-2.5 bg-opponent/30 rounded-sm overflow-hidden">
                    <div
                      className="h-full bg-c9 transition-all duration-300"
                      style={{ width: `${o.v}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Lane Swap + Official GRID Starter Feed Provenance */}
          <div
            className={`border rounded-md overflow-hidden ${
              macro.laneSwapAlertProb >= 55 ? "border-opponent" : "border-line"
            }`}
          >
            <div className="px-3.5 py-2.5 bg-surface-2 border-b border-line text-sm font-bold flex justify-between">
              <span>Lane swap &amp; tactical directive</span>
              <span className="font-mono text-xs font-normal text-warning">
                Invade index {macro.level1InvadeRisk}
              </span>
            </div>
            <div className="p-3.5 space-y-2 text-sm">
              <p>{macro.laneSwapRecommendation}</p>
              <p className="text-xs text-muted border-t border-line pt-2">
                <strong>Event source:</strong>{" "}
                {usingRealGrid ? (
                  bakedStepSec ? (
                    <>
                      Recorded player positions, kills, respawns and epic
                      monster slays from GRID series #{selectedSeriesId},
                      sampled every {bakedStepSec} s for the whole match.
                    </>
                  ) : (
                  <>
                    Recorded player positions{" "}
                    <code>{`{x, y}`}</code>,{" "}
                    <code>player-killed-player</code>,{" "}
                    <code>game-respawned-player</code>, and epic monster slays
                    from{" "}
                    <code>
                      STL_DATA_DIR/lol/events_{selectedSeriesId}_grid.jsonl.zst
                    </code>{" "}
                    via Node native Zstandard (<code>node:zlib</code>) with zero
                    disk decompression.
                  </>
                  )
                ) : (
                  <>
                    A scripted example driven by assumed scenario
                    values. Switch to{" "}
                    <strong>Recorded GRID</strong> above when{" "}
                    <code>STL_DATA_DIR</code> is mounted to replay recorded pro
                    matches.
                  </>
                )}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
