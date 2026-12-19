"use client";

import { ThemeSelector } from "@/components/common/ThemeSelector";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { useWarRoomStore } from "@/store/warroom-store";
import {
  CLOUD9_PROFILE,
  OPPONENT_PRO_TEAMS,
  PROFILE_DATA_AS_OF,
  PROFILE_DATA_COVERAGE,
} from "@/data/team-profiles";
import { CHAMPION_BY_ID, PRO_CHAMPIONS } from "@/data/champions";
import {
  ALL_ROLES,
  evaluateC9WinProbability,
  getCurrentDraftStep,
  getUnavailableChampionSet,
  lockedForTeam,
  resolveFilledRolesForSide,
  RIOT_TOURNAMENT_DRAFT_SEQUENCE,
  teamLocksFromGames,
} from "@/engine/fearless-rules";
import { getC9TacticalRecommendations } from "@/engine/opponent-clone";
import {
  analyzeOpponentPoolStarvation,
  buildBo5DominoProjection,
} from "@/engine/domino-starvation";
import { buildMacroChoreography } from "@/engine/macro-choreographer";
import { NormalizedGridTelemetrySummary } from "@/engine/grid-normalizer";
import { ChampionAvatar } from "@/components/common/ChampionAvatar";
import { TeamEmblem } from "@/components/common/TeamEmblem";
import { DraftGlossary } from "@/components/common/DraftGlossary";
import { GuideTour } from "@/components/common/GuideTour";
import { RiftMacroCanvas } from "@/components/rift/RiftMacroCanvas";
import { DominoStarvationPanel } from "@/components/domino/DominoStarvationPanel";
import { BacktestSummaryPanel } from "@/components/draft/BacktestSummaryPanel";
import { MacroScoutPanel } from "@/components/draft/MacroScoutPanel";
import { LiveGridInspectorModal } from "@/components/grid/LiveGridInspectorModal";
import {
  DraftStepSpec,
  ProTeamProfile,
  Role,
  SavedFearlessPlaybook,
} from "@/types/esports";
import {
  Menu as MenuIcon,
  MoreHorizontal,
  X as CloseIcon,
  Undo2,
  Redo2,
  AlertCircle,
  Check,
  CircleHelp,
  Clock,
  Lock,
  Search,
  Share2,
} from "lucide-react";

interface WarRoomDashboardProps {
  initialPlaybook?: SavedFearlessPlaybook | null;
}

const ROLE_LABEL: Record<Role, string> = {
  TOP: "Top",
  JNG: "Jungle",
  MID: "Mid",
  BOT: "Bot",
  SUP: "Support",
};

const ROLE_ICON_SRC: Record<Role, string> = {
  TOP: "/assets/lane-icons/top.png",
  JNG: "/assets/lane-icons/jungle.png",
  MID: "/assets/lane-icons/middle.png",
  BOT: "/assets/lane-icons/bottom.png",
  SUP: "/assets/lane-icons/support.png",
};

const PHASES = [
  { id: "BAN_PHASE_1", label: "Bans 1" },
  { id: "PICK_PHASE_1", label: "Picks 1" },
  { id: "BAN_PHASE_2", label: "Bans 2" },
  { id: "PICK_PHASE_2", label: "Picks 2" },
] as const;

const GRID_STATS_DATE_FORMATTER = new Intl.DateTimeFormat("en-US", {
  year: "numeric",
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

function plainSlot(step: DraftStepSpec): string {
  const side = step.side === "BLUE" ? "Blue" : "Red";
  const n = step.slotLabel.replace(/\D/g, "");
  if (step.action === "BAN") return `${side} ban ${n}`;
  if (step.slotLabel === "R5") return "Red final pick";
  return `${side} pick ${n}`;
}

export function WarRoomDashboard({ initialPlaybook }: WarRoomDashboardProps) {
  const {
    opponentTeamId,
    c9Side,
    currentGameNumber,
    seriesLength,
    fearlessRule,
    setSeriesLength,
    setFearlessRule,
    seriesFinished,
    fearlessLockedChampions,
    completedGames,
    completedActions,
    undoStack,
    redoStack,
    undo,
    redo,
    clockEnabled,
    clockSeconds,
    lastActionToast,
    getOpponentTeam,
    setOpponentTeam,
    setC9Side,
    toggleClock,
    tickClock,
    selectChampionForCurrentStep,
    executeOpponentStepIfNeeded,
    autoSimulateNextTurn,
    autoCompleteFullGame,
    finalizeGameAndAdvanceBo5,
    loadJudgeGame4DemoScenario,
    loadPlaybookState,
    resetCurrentGameDraft,
    resetFullSeries,
  } = useWarRoomStore();

  const [manualOpponent, setManualOpponent] = useState(false);
  const [vaultExpanded, setVaultExpanded] = useState(false);
  const [roleFilter, setRoleFilter] = useState<Role | "ALL">("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [gridOpen, setGridOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  // On phones the header controls live in a slide-in menu; from sm up they sit in the header row.
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const menuCloseRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!menuOpen) return;
    const opener = menuButtonRef.current;
    menuCloseRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      opener?.focus?.();
    };
  }, [menuOpen]);
  const [gridTelemetry, setGridTelemetry] =
    useState<NormalizedGridTelemetrySummary | null>(null);
  const [gridStatus, setGridStatus] = useState<
    "loading" | "ready" | "offline"
  >("loading");
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [summary, setSummary] = useState<string | null>(null);
  const [summarySource, setSummarySource] = useState("");
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [shareLoading, setShareLoading] = useState(false);
  const [sharedUrl, setSharedUrl] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const restoreDraft = async () => {
      try {
        await useWarRoomStore.persist.rehydrate();
      } catch {
        // Draft restore is optional when browser storage is unavailable.
      }
      if (!cancelled && initialPlaybook) loadPlaybookState(initialPlaybook);
    };
    void restoreDraft();
    return () => { cancelled = true; };
  }, [initialPlaybook, loadPlaybookState]);

  // Show the short guide once, on the first visit to a fresh workspace.
  useEffect(() => {
    if (initialPlaybook) return;
    try {
      if (!localStorage.getItem("c9-checkmate-tour-v1")) setGuideOpen(true);
    } catch {
      // Storage unavailable: skip the automatic guide.
    }
  }, [initialPlaybook]);

  const closeGuide = () => {
    setGuideOpen(false);
    setMenuOpen(false);
    try {
      localStorage.setItem("c9-checkmate-tour-v1", "seen");
    } catch {
      // Storage is optional.
    }
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const editing = target?.matches("input, textarea, select, [contenteditable='true']");
      if (editing || !(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "z") return;
      event.preventDefault();
      if (event.shiftKey) redo();
      else undo();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [redo, undo]);

  const opponentTeam = getOpponentTeam();

  useEffect(() => {
    let cancelled = false;
    setGridStatus("loading");
    (async () => {
      try {
        const res = await fetch("/api/grid/sync", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            teamId: opponentTeam.id,
            seriesId: opponentTeam.gridSeriesSampleIds[0],
          }),
        });
        const json = await res.json();
        if (cancelled) return;
        if (res.ok && json.normalized) {
          setGridTelemetry(json.normalized);
          setGridStatus("ready");
        } else {
          setGridStatus("offline");
        }
      } catch {
        if (!cancelled) setGridStatus("offline");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [opponentTeam.id, opponentTeam.gridSeriesSampleIds]);

  const currentStep = getCurrentDraftStep(completedActions);
  const isDraftComplete =
    completedActions.length >= RIOT_TOURNAMENT_DRAFT_SEQUENCE.length;
  const isOpponentTurn = Boolean(currentStep && currentStep.side !== c9Side);
  const isC9Turn = Boolean(currentStep && currentStep.side === c9Side);

  useEffect(() => {
    if (!isOpponentTurn || manualOpponent) return;
    const t = setTimeout(() => executeOpponentStepIfNeeded(), 520);
    return () => clearTimeout(t);
  }, [isOpponentTurn, manualOpponent, completedActions.length, executeOpponentStepIfNeeded]);

  useEffect(() => {
    if (!clockEnabled || isDraftComplete) return;
    const i = setInterval(() => tickClock(), 1000);
    return () => clearInterval(i);
  }, [clockEnabled, isDraftComplete, tickClock]);

  const blueTeam = c9Side === "BLUE" ? CLOUD9_PROFILE : opponentTeam;
  const redTeam = c9Side === "RED" ? CLOUD9_PROFILE : opponentTeam;

  // Locks that apply to the team acting now (the OWN rule locks each team out of its own earlier picks only).
  const teamLocks = useMemo(
    () => teamLocksFromGames(completedGames, fearlessLockedChampions),
    [completedGames, fearlessLockedChampions]
  );
  const actingLocks = useMemo(
    () => lockedForTeam(fearlessRule, fearlessLockedChampions, teamLocks, isOpponentTurn ? "opp" : "c9", currentStep?.action),
    [fearlessRule, fearlessLockedChampions, teamLocks, isOpponentTurn, currentStep?.action]
  );
  const c9Locks = useMemo(
    () => lockedForTeam(fearlessRule, fearlessLockedChampions, teamLocks, "c9", currentStep?.action),
    [fearlessRule, fearlessLockedChampions, teamLocks, currentStep?.action]
  );
  const oppLocks = useMemo(
    () => lockedForTeam(fearlessRule, fearlessLockedChampions, teamLocks, "opp", "PICK"),
    [fearlessRule, fearlessLockedChampions, teamLocks]
  );

  const unavailableSet = useMemo(
    () =>
      getUnavailableChampionSet(
        actingLocks,
        completedActions,
        currentStep?.action
      ),
    [actingLocks, completedActions, currentStep?.action]
  );

  const winEval = useMemo(
    () =>
      evaluateC9WinProbability({
        c9Team: CLOUD9_PROFILE,
        opponentTeam,
        c9Side,
        completedActions,
      }),
    [opponentTeam, c9Side, completedActions]
  );

  const recommendations = useMemo(
    () =>
      getC9TacticalRecommendations({
        c9Team: CLOUD9_PROFILE,
        opponentTeam,
        c9Side,
        currentGameNumber,
        fearlessLockedChampions: c9Locks,
        opponentLockedChampions: oppLocks,
        completedActions,
      }),
    [
      opponentTeam,
      c9Side,
      currentGameNumber,
      c9Locks,
      oppLocks,
      completedActions,
    ]
  );

  const starvationReports = useMemo(
    () =>
      analyzeOpponentPoolStarvation({
        opponentTeam,
        fearlessLockedChampions: oppLocks,
        completedActions,
      }),
    [opponentTeam, oppLocks, completedActions]
  );

  const dominoNodes = useMemo(
    () =>
      buildBo5DominoProjection({
        opponentTeam,
        c9Team: CLOUD9_PROFILE,
        currentGameNumber,
        fearlessLockedChampions: oppLocks,
        completedGames,
        completedActions,
        seriesLength,
        fearlessRule,
        c9Side,
      }),
    [
      opponentTeam,
      currentGameNumber,
      oppLocks,
      completedGames,
      completedActions,
      seriesLength,
      fearlessRule,
      c9Side,
    ]
  );

  const macroReport = useMemo(
    () =>
      buildMacroChoreography({
        c9Team: CLOUD9_PROFILE,
        opponentTeam,
        c9Side,
        completedActions,
      }),
    [opponentTeam, c9Side, completedActions]
  );

  const filteredChampions = useMemo(
    () =>
      PRO_CHAMPIONS.filter((c) => {
        const okRole = roleFilter === "ALL" || c.roles.includes(roleFilter);
        const q = searchQuery.trim().toLowerCase();
        return okRole && (!q || c.name.toLowerCase().includes(q));
      }),
    [roleFilter, searchQuery]
  );

  const bansOf = (side: "BLUE" | "RED") =>
    completedActions.filter((a) => a.side === side && a.action === "BAN");

  const roleMapOf = (side: "BLUE" | "RED") => {
    const picks = completedActions
      .filter((a) => a.side === side && a.action === "PICK")
      .map((a) => a.championId);
    const byChamp = resolveFilledRolesForSide(
      picks,
      side === c9Side ? CLOUD9_PROFILE : opponentTeam
    );
    const byRole: Partial<Record<Role, string>> = {};
    for (const [cid, role] of Object.entries(byChamp)) byRole[role] = cid;
    return byRole;
  };

  const blueRoles = useMemo(
    () => roleMapOf("BLUE"),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [completedActions, c9Side, opponentTeam]
  );
  const redRoles = useMemo(
    () => roleMapOf("RED"),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [completedActions, c9Side, opponentTeam]
  );

  const exposed = [...starvationReports].sort(
    (a, b) => b.cliffDropDelta - a.cliffDropDelta
  )[0];

  const hasProgress = completedActions.length > 0 || completedGames.length > 0;
  const topRec = recommendations[0];
  const otherRecs = recommendations.slice(1);

  // Why / Evidence / Consequence for the dominant recommendation
  const callDetail = useMemo(() => {
    if (!topRec || !currentStep) return null;
    const meta = CHAMPION_BY_ID[topRec.championId];
    const name = meta?.name ?? topRec.championId;
    const recordOf = (stat?: { games: number; wins: number; winRate: number }) =>
      stat
        ? `${stat.wins}-${stat.games - stat.wins} in ${stat.games} recorded ${stat.games === 1 ? "game" : "games"} (${stat.winRate}%)`
        : "No recorded games on this champion";
    if (currentStep.action === "BAN") {
      const rep = starvationReports.find((r) => r.role === topRec.role);
      const player = opponentTeam.roster[topRec.role];
      const stat = player.championPool.find(
        (p) => p.championId === topRec.championId
      );
      const rank = player.championPool
        .slice()
        .sort((x, y) => y.games - x.games)
        .findIndex((p) => p.championId === topRec.championId);
      return {
        verb: "Ban",
        name,
        why:
          rank === 0
            ? `${name} is ${player.handle}'s most-played champion.`
            : `${name} is one of ${player.handle}'s highest-comfort ${ROLE_LABEL[topRec.role].toLowerCase()} champions still available.`,
        evidence: recordOf(stat),
        consequence:
          rep?.bestAvailable?.championId === topRec.championId
            ? rep.secondAvailable
              ? `${player.handle}'s next best is ${
                  CHAMPION_BY_ID[rep.secondAvailable.championId]?.name
                } (${rep.cliffDropDelta} comfort points lower).`
              : `${player.handle} has no other recorded champion available.`
            : `Narrows ${player.handle}'s pool to ${Math.max(
                0,
                (rep?.availablePool.length ?? 1) - 1
              )} recorded champions.`,
      };
    }
    const player = CLOUD9_PROFILE.roster[topRec.role];
    const stat = player.championPool.find(
      (p) => p.championId === topRec.championId
    );
    return {
      verb: "Pick",
      name,
      why: topRec.rationale,
      evidence: recordOf(stat),
      consequence: `Fills ${ROLE_LABEL[topRec.role]} for ${player.handle}. ${macroReport.winConditionHeadline}`,
    };
  }, [topRec, currentStep, starvationReports, opponentTeam, macroReport]);

  const requestSummary = async () => {
    setSummaryLoading(true);
    setErrorBanner(null);
    try {
      const res = await fetch("/api/coach/brief", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          opponentTeamId,
          c9Side,
          currentGameNumber,
          seriesLength,
          fearlessRule,
          completedGames: seriesFinished
            ? completedGames.slice(0, currentGameNumber - 1)
            : completedGames,
          completedActions,
        }),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        setErrorBanner(data.error || "Could not write the summary.");
        return;
      }
      setSummary(data.briefing);
      setSummarySource(data.source);
    } catch (e) {
      setErrorBanner(e instanceof Error ? e.message : "Summary failed.");
    } finally {
      setSummaryLoading(false);
    }
  };

  const sharePlaybook = async () => {
    setShareLoading(true);
    setErrorBanner(null);
    try {
      const res = await fetch("/api/playbooks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: `C9 vs ${opponentTeam.acronym} · Game ${currentGameNumber}`,
          opponentTeamId,
          c9Side,
          currentGameNumber,
          seriesLength,
          fearlessRule,
          completedGames: seriesFinished
            ? completedGames.slice(0, currentGameNumber - 1)
            : completedGames,
          activeDraftActions: completedActions,
          coachNotes: "",
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setErrorBanner(data.error || "Could not create playbook link.");
        return;
      }
      const url = `${window.location.origin}${data.sharePath}`;
      setSharedUrl(url);
      navigator.clipboard?.writeText(url).catch(() => {});
    } catch (e) {
      setErrorBanner(e instanceof Error ? e.message : "Network error.");
    } finally {
      setShareLoading(false);
    }
  };

  const moreActions = (
    <>
      <button
        type="button"
        onClick={(event) => {
          event.currentTarget.closest("details")?.removeAttribute("open");
          setMenuOpen(false);
          loadJudgeGame4DemoScenario();
        }}
        className="w-full text-left px-3 py-2 text-sm font-semibold rounded hover:bg-line cursor-pointer sm:hidden"
      >
        Load case study: TL vs C9, Game 4
      </button>
      <label className="block px-3 py-2 text-sm">
        <span className="mb-1 block text-xs font-semibold text-muted">Fearless lock rule</span>
        <select
          value={fearlessRule}
          onChange={(e) => setFearlessRule(e.target.value as "BOTH" | "OWN")}
          className="w-full rounded-md border border-line bg-surface-2 px-2 py-1.5 text-sm font-semibold cursor-pointer"
        >
          <option value="BOTH">Both teams are locked</option>
          <option value="OWN">Each team: own picks only</option>
        </select>
      </label>
      <button
        type="button"
        onClick={() => {
          setMenuOpen(false);
          setGridOpen(true);
        }}
        className="w-full text-left px-3 py-2 text-sm rounded hover:bg-line cursor-pointer"
      >
        Data inspector (developer)
      </button>
    </>
  );

  const turnText = !currentStep
    ? `Game ${currentGameNumber} draft is complete.`
    : isOpponentTurn
    ? `${opponentTeam.name} is choosing (${currentStep.action.toLowerCase()}).`
    : currentStep.action === "BAN"
    ? `Your turn: ban a champion from ${opponentTeam.name}.`
    : "Your turn: pick a champion for Cloud9.";

  const sideColumn = (
    team: ProTeamProfile,
    side: "BLUE" | "RED",
    roles: Partial<Record<Role, string>>
  ) => {
    const isC9 = team.acronym === "C9";
    const active = currentStep?.side === side;
    const bans = bansOf(side);
    return (
      <div className="flex-1 min-w-0">
        <div
          className={`flex items-center gap-2 px-3 py-2 border-t-4 ${
            isC9 ? "border-c9" : "border-opponent"
          } bg-draft-2`}
        >
          <TeamEmblem team={team} size="sm" />
          <div className="min-w-0 flex-1">
            <div className="text-sm font-bold text-ink truncate">
              {team.name}
            </div>
            <div className="text-xs text-muted">
              {side === "BLUE" ? "Blue side" : "Red side"} ·{" "}
              {isC9 ? "You" : "Opponent"}
            </div>
          </div>
          {active && !isDraftComplete && (
            <span className="text-xs font-bold px-2 py-0.5 rounded bg-c9 text-draft">
              ACTIVE TURN
            </span>
          )}
        </div>

        <div className="px-3 py-1.5 border-b border-draft-line flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-muted">
            Bans ({bans.length}/5)
          </span>
          <div className="flex gap-1">
            {[0, 1, 2, 3, 4].map((i) =>
              bans[i] ? (
                <ChampionAvatar
                  key={i}
                  championId={bans[i].championId}
                  size="xs"
                  status="BANNED"
                />
              ) : (
                <div
                  key={i}
                  className="w-7 h-7 rounded-md border border-dashed border-draft-line text-xs text-muted flex items-center justify-center"
                >
                  {i + 1}
                </div>
              )
            )}
          </div>
        </div>

        <ul>
          {ALL_ROLES.map((role) => {
            const player = team.roster[role];
            const cid = roles[role];
            const meta = cid ? CHAMPION_BY_ID[cid] : null;
            const stat = cid
              ? player.championPool.find((p) => p.championId === cid)
              : null;
            return (
              <li
                key={role}
                className="flex items-center gap-2.5 px-3 py-1.5 border-b border-draft-line"
              >
                {cid ? (
                  <ChampionAvatar championId={cid} size="sm" />
                ) : (
                  <div className="w-10 h-10 shrink-0 rounded-md border border-dashed border-draft-line text-xs font-semibold text-muted flex items-center justify-center">
                    {ROLE_LABEL[role]}
                  </div>
                )}
                <div className="min-w-0 flex-1 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs text-muted truncate">
                      {ROLE_LABEL[role]} · {player.handle}
                    </div>
                    <div className="text-sm font-semibold text-ink truncate">
                      {meta?.name ?? "Open"}
                    </div>
                  </div>
                  {meta && (
                    <div className="text-xs text-muted font-mono shrink-0">
                      {stat
                        ? `${stat.wins}-${stat.games - stat.wins} · ${stat.games} ${stat.games === 1 ? "game" : "games"}`
                        : "No recorded games"}
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    );
  };

  return (
    <div className="workspace-shell min-h-screen bg-canvas text-ink">
      {/* Header: context bar with one primary action */}
      <header className="sticky top-0 z-40 bg-surface border-b border-line">
        <div className="max-w-[1500px] mx-auto px-4 py-2.5 flex flex-wrap items-center gap-x-3 gap-y-2">
          <div className="flex items-center gap-2.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.png" alt="" width={32} height={32} className="w-8 h-8" />
            <div>
              <h1 className="text-base font-extrabold leading-tight">
                C9 CHECKMATE
              </h1>
              <div className="sr-only">
                Hackathon prototype for Cloud9 × JetBrains
              </div>
            </div>
          </div>

          <button
            type="button"
            ref={menuButtonRef}
            onClick={() => setMenuOpen(true)}
            aria-expanded={menuOpen}
            aria-controls="header-menu"
            className="ml-auto inline-flex items-center gap-2 rounded-md border border-line bg-surface-2 px-3 text-sm font-semibold hover:bg-line cursor-pointer sm:hidden"
          >
            <MenuIcon aria-hidden="true" className="h-4 w-4" />
            Menu
          </button>
          <p className="w-full text-xs text-muted sm:hidden" aria-live="polite">
            vs {opponentTeam.acronym} · Game {currentGameNumber} of {seriesLength} · C9 {c9Side === "BLUE" ? "Blue" : "Red"}
          </p>

          {menuOpen && <div aria-hidden="true" onClick={() => setMenuOpen(false)} className="fixed inset-0 z-40 bg-black/40 sm:hidden" />}
          <div
            id="header-menu"
            role={menuOpen ? "dialog" : undefined}
            aria-modal={menuOpen ? true : undefined}
            aria-label={menuOpen ? "Menu" : undefined}
            className={`${
              menuOpen
                ? "max-sm:fixed max-sm:inset-y-0 max-sm:right-0 max-sm:z-50 max-sm:flex max-sm:w-[min(21rem,88vw)] max-sm:flex-col max-sm:gap-4 max-sm:overflow-y-auto max-sm:border-l max-sm:border-line max-sm:bg-surface max-sm:p-4 max-sm:shadow-xl"
                : "max-sm:hidden"
            } sm:contents`}
          >
          <div className="flex items-center justify-between sm:hidden">
            <span className="text-base font-bold">Menu</span>
            <button
              type="button"
              ref={menuCloseRef}
              onClick={() => setMenuOpen(false)}
              aria-label="Close menu"
              className="inline-flex items-center justify-center rounded-md border border-line bg-surface-2 hover:bg-line cursor-pointer"
            >
              <CloseIcon aria-hidden="true" className="h-4 w-4" />
            </button>
          </div>

          <label data-tour="opponent" className="flex w-full items-center gap-2 text-sm sm:w-auto">
            <span className="sr-only">Opponent</span>
            <span className="text-xs font-semibold text-opponent">VS</span>
            <select
              value={opponentTeamId}
              onChange={(e) => setOpponentTeam(e.target.value)}
              className="min-w-0 flex-1 border border-line bg-surface-2 rounded-md px-2 py-1.5 text-sm font-semibold sm:flex-none"
            >
              {OPPONENT_PRO_TEAMS.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.acronym} ({t.region})
                </option>
              ))}
            </select>
          </label>

          <div data-tour="series" className="flex w-full flex-wrap items-center gap-2 text-sm sm:w-auto">
            <span className="shrink-0 font-bold whitespace-nowrap">Game {currentGameNumber} of {seriesLength}</span>
            <select
              aria-label="Series length"
              value={seriesLength}
              onChange={(e) => setSeriesLength(Number(e.target.value) as 1 | 3 | 5)}
              className="rounded-md border border-line bg-surface-2 px-1.5 py-1 text-xs font-semibold cursor-pointer"
            >
              <option value={5}>Bo5</option>
              <option value={3}>Bo3</option>
              <option value={1}>Bo1</option>
            </select>
            <div
              role="group"
              aria-label="Cloud9 side"
              className="inline-flex border border-line rounded-md overflow-hidden"
            >
              {(["BLUE", "RED"] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setC9Side(s)}
                  aria-pressed={c9Side === s}
                  className={`px-2.5 py-1 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                    c9Side === s
                      ? "bg-c9 text-draft"
                      : "bg-surface-2 text-muted hover:text-ink"
                  }`}
                >
                  C9 {s === "BLUE" ? "Blue" : "Red"}
                </button>
              ))}
            </div>
            <button
              type="button"
              aria-pressed={manualOpponent}
              onClick={() => setManualOpponent(!manualOpponent)}
              className="ml-auto px-2.5 py-1 rounded-md border border-line bg-surface-2 text-xs font-semibold whitespace-nowrap text-ink hover:bg-line cursor-pointer sm:ml-0"
            >
              <span className="sm:hidden">{manualOpponent ? "Manual" : "Simulate"}</span>
              <span className="hidden sm:inline">{manualOpponent ? "Manual opponent" : "Simulate opponent"}</span>
            </button>
          </div>

          <div
            className="hidden 2xl:flex text-xs text-muted items-center gap-1.5"
            aria-live="polite"
          >
            {gridStatus === "ready" &&
            gridTelemetry?.sourceMode === "live-grid-graphql" ? (
              <>
                <span className="inline-block w-2 h-2 rounded-full bg-success" />
                <span>Live GRID series #{gridTelemetry.seriesId}</span>
              </>
            ) : gridStatus === "ready" &&
              gridTelemetry?.sourceMode === "stl-local-grid-dataset" ? (
              <>
                <span className="inline-block w-2 h-2 rounded-full bg-success" />
                <span>Local GRID data connected</span>
              </>
            ) : (
              <span>
                GRID aggregates as of{" "}
                {GRID_STATS_DATE_FORMATTER.format(new Date(PROFILE_DATA_AS_OF))}
              </span>
            )}
          </div>

          <div data-tour="header-actions" className="flex flex-wrap items-center gap-1.5 sm:ml-auto sm:flex-nowrap sm:gap-2">
            {hasProgress && (
              <button
                type="button"
                onClick={sharePlaybook}
                disabled={shareLoading}
                className="inline-flex items-center gap-1.5 p-2 sm:px-3 rounded-md border border-line bg-surface-2 text-sm font-semibold hover:bg-line cursor-pointer disabled:opacity-60"
              >
                {sharedUrl ? (
                  <Check className="w-4 h-4 text-success" />
                ) : (
                  <Share2 className="w-4 h-4" />
                )}
                <span>
                  {shareLoading
                    ? "Saving…"
                    : sharedUrl
                    ? "Link copied"
                    : "Share"}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={loadJudgeGame4DemoScenario}
              aria-label="Load case study: TL vs C9, Game 4"
              title="Load historical LCS series #3000374 at Game 4, with champions from Games 1–3 locked"
              className="hidden sm:block px-3 py-2 rounded-md border border-ink bg-ink text-canvas text-sm font-bold cursor-pointer hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              Load case study: TL vs C9, Game 4
            </button>
            <button
              type="button"
              onClick={() => setGuideOpen(true)}
              aria-label="How to use this app"
              title="How to use this app"
              className="inline-flex items-center gap-2 p-2 rounded-md border border-line bg-surface-2 hover:bg-line cursor-pointer"
            >
              <CircleHelp aria-hidden="true" className="h-4 w-4" />
              <span className="sm:hidden text-sm font-semibold">How to use</span>
            </button>
            <details className="relative max-sm:hidden">
              <summary aria-label="More actions" title="More actions" className="list-none cursor-pointer p-2 rounded-md border border-line bg-surface-2 text-sm font-semibold hover:bg-line [&::-webkit-details-marker]:hidden">
                <MoreHorizontal aria-hidden="true" className="h-4 w-4" />
              </summary>
              <div className="absolute right-0 mt-1 w-56 bg-surface border border-line rounded-md shadow-md z-20 p-1">
                {moreActions}
              </div>
            </details>
            <ThemeSelector />
          </div>
          <div className="flex flex-col gap-1 border-t border-line pt-3 sm:hidden">{moreActions}</div>
          </div>
        </div>
      </header>

      <main className="workspace-main max-w-[1500px] mx-auto px-4 py-3 space-y-5">
        {errorBanner && (
          <div
            role="alert"
            className="flex items-center justify-between gap-2 border border-opponent bg-surface-2 px-3 py-2 text-sm"
          >
            <span className="flex items-center gap-2 text-opponent">
              <AlertCircle className="w-4 h-4" /> {errorBanner}
            </span>
            <button
              type="button"
              onClick={() => setErrorBanner(null)}
              className="text-muted hover:text-ink cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}
        {sharedUrl && (
          <div className="border border-success bg-surface-2 px-3 py-2 text-sm flex flex-wrap items-center justify-between gap-2">
            <span>
              Playbook link:{" "}
              <a className="underline font-mono text-c9-ink" href={sharedUrl}>
                {sharedUrl.slice(0, 80)}
                {sharedUrl.length > 80 ? "…" : ""}
              </a>
            </span>
            <button
              type="button"
              onClick={() => setSharedUrl(null)}
              className="text-muted hover:text-ink cursor-pointer"
            >
              Close
            </button>
          </div>
        )}
        {seriesFinished && (
          <section aria-live="polite" aria-labelledby="series-finished-title" className="rounded-md border border-success bg-surface p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 id="series-finished-title" className="text-lg font-bold">Bo{seriesLength} draft complete</h2>
                <p className="mt-1 text-sm text-muted">All {seriesLength === 1 ? "one practice draft is" : `${seriesLength} practice drafts are`} saved in this browser. Draft estimates are uncalibrated heuristics, not match results.</p>
              </div>
              <span className="rounded-full border border-line px-2.5 py-1 text-xs font-semibold">{fearlessLockedChampions.length} Fearless locks</span>
            </div>
            <ol className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
              {completedGames.map((game) => (
                <li key={game.gameNumber} className="rounded border border-line bg-surface-2 p-2 text-sm">
                  <div className="font-semibold">Game {game.gameNumber}</div>
                  {game.actualWinnerTeamId ? (
                    <div className="text-muted">Recorded winner: {game.actualWinnerTeamId === CLOUD9_PROFILE.id ? "C9" : opponentTeam.acronym}</div>
                  ) : game.projectedC9WinProb !== undefined ? (
                    <div className="text-muted">Model estimate: {Math.round(game.projectedC9WinProb)}%</div>
                  ) : (
                    <div className="text-muted">Result unavailable</div>
                  )}
                  <div className="mt-1 text-xs text-muted">{game.bluePicks.length + game.redPicks.length} picks locked</div>
                </li>
              ))}
            </ol>
          </section>
        )}

        {/* Draft board and champion grid (9 columns) + sticky recommendation and opponent rail (3 columns) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Draft board + champion grid */}
          <section
            aria-label="Draft board"
            className="lg:col-span-9 bg-draft text-ink border border-line rounded-md overflow-hidden"
          >
            <div className="px-4 py-2.5 border-b border-draft-line">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs text-muted">
                    {currentStep
                      ? `Step ${currentStep.stepIndex + 1} of 20 · ${plainSlot(
                          currentStep
                        )}`
                      : "Draft complete · 20 of 20"}
                  </div>
                  <div className="text-base sm:text-lg font-bold leading-snug">
                    {manualOpponent && isOpponentTurn
                      ? `Manual mode: enter ${opponentTeam.name}'s ${currentStep?.action.toLowerCase()}.`
                      : turnText}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={toggleClock}
                  aria-pressed={clockEnabled}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-draft-line text-xs font-semibold text-ink hover:bg-draft-2 cursor-pointer"
                >
                  <Clock className="w-3.5 h-3.5" />
                  {clockEnabled ? `Timer ${clockSeconds}s` : "Timer off"}
                </button>
              </div>
              <ol className="flex flex-wrap items-center gap-1.5 mt-1.5">
                {PHASES.map((p) => (
                  <li
                    key={p.id}
                    className={`px-2 py-0.5 rounded text-xs font-semibold ${
                      currentStep?.phase === p.id
                        ? "bg-c9 text-draft"
                        : "border border-draft-line text-muted"
                    }`}
                  >
                    {p.label}
                  </li>
                ))}
                <li className="ml-auto text-xs text-muted font-mono">
                  Model estimate: C9 {Math.round(winEval.c9WinProb)} /{" "}
                  {opponentTeam.acronym} {Math.round(100 - winEval.c9WinProb)}
                </li>
              </ol>
            </div>

            <div className="flex flex-col sm:flex-row sm:divide-x divide-draft-line">
              {sideColumn(blueTeam, "BLUE", blueRoles)}
              {sideColumn(redTeam, "RED", redRoles)}
            </div>

            {fearlessLockedChampions.length > 0 && (
              <div className="px-4 py-2 border-t border-draft-line">
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <div className="text-xs font-semibold text-ink flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5" />
                    <span>
                      {fearlessRule === "OWN"
                        ? `Fearless vault: ${fearlessLockedChampions.length} used in earlier games (each team is locked out of its own picks)`
                        : `Fearless vault: ${fearlessLockedChampions.length} locked`}
                    </span>
                  </div>
                  {fearlessLockedChampions.length > 22 && (
                    <button
                      type="button"
                      onClick={() => setVaultExpanded((v) => !v)}
                      aria-expanded={vaultExpanded}
                      className="text-xs font-semibold px-2 py-0.5 rounded border border-draft-line bg-draft-2 text-ink hover:border-c9 cursor-pointer"
                    >
                      {vaultExpanded
                        ? "Collapse"
                        : `Show all (${fearlessLockedChampions.length})`}
                    </button>
                  )}
                </div>
                <div
                  className={`flex flex-wrap gap-1 ${
                    !vaultExpanded ? "max-h-[64px] overflow-hidden" : ""
                  }`}
                >
                  {fearlessLockedChampions.map((cid) => (
                    <ChampionAvatar
                      key={cid}
                      championId={cid}
                      size="xs"
                      status="FEARLESS_LOCKED"
                    />
                  ))}
                </div>
              </div>
            )}

            <div data-tour="grid" className="px-4 py-2.5 border-t border-draft-line">
              <div className="flex flex-wrap items-center justify-center gap-3 mb-1.5">
                <div className="flex flex-wrap justify-center gap-1" role="group" aria-label="Role filter">
                  {(["ALL", ...ALL_ROLES] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setRoleFilter(r)}
                      aria-pressed={roleFilter === r}
                      aria-label={r === "ALL" ? "All roles" : ROLE_LABEL[r]}
                      title={r === "ALL" ? "All roles" : ROLE_LABEL[r]}
                      className={`inline-flex h-9 min-w-9 items-center justify-center rounded cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${
                        roleFilter === r
                          ? "bg-c9 text-draft"
                          : "border border-draft-line text-ink hover:bg-draft-2"
                      }`}
                    >
                      {r === "ALL" ? (
                        <span className="px-2.5 text-xs font-semibold">All</span>
                      ) : (
                        <span className="flex items-center gap-1.5 px-2">
                          <span className="rounded-sm bg-white p-0.5">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={ROLE_ICON_SRC[r]}
                              alt=""
                              aria-hidden="true"
                              width={20}
                              height={20}
                              className="h-5 w-5 object-contain"
                            />
                          </span>
                          <span className="hidden text-xs font-semibold sm:inline">
                            {ROLE_LABEL[r]}
                          </span>
                        </span>
                      )}
                    </button>
                  ))}
                </div>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-muted absolute left-2.5 top-2" />
                  <input
                    type="text"
                    aria-label="Search champions"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search champion"
                    className="pl-8 pr-2 py-1 rounded bg-draft-2 border border-draft-line text-xs sm:text-sm text-ink placeholder:text-muted w-56 sm:w-64"
                  />
                </div>
              </div>
              {!isC9Turn && !manualOpponent && !isDraftComplete && (
                <p className="text-xs text-muted mb-1.5">
                  {opponentTeam.acronym} is choosing. Turn on Manual opponent in the header to enter their pick yourself.
                </p>
              )}
              <div className="champion-grid grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 lg:grid-cols-9 xl:grid-cols-11 gap-1.5 max-h-[290px] overflow-y-auto">
                {filteredChampions.map((c) => {
                  const fearless = actingLocks.includes(c.id);
                  const used = completedActions.find(
                    (a) => a.championId === c.id
                  );
                  const disabled =
                    unavailableSet.has(c.id) || isDraftComplete || (isOpponentTurn && !manualOpponent);
                  const status = fearless
                    ? "FEARLESS_LOCKED"
                    : used?.action === "BAN"
                    ? "BANNED"
                    : used?.action === "PICK"
                    ? "PICKED"
                    : "AVAILABLE";
                  return (
                    <button
                      key={c.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => selectChampionForCurrentStep(c.id)}
                      className={`champion-tile flex flex-col items-center gap-1 p-1.5 rounded-md border text-center ${
                        disabled
                          ? "border-draft-line opacity-40 cursor-not-allowed"
                          : "border-draft-line bg-draft-2 hover:border-c9 cursor-pointer"
                      }`}
                    >
                      <ChampionAvatar championId={c.id} size="sm" status={status} />
                      <span className="text-xs font-semibold text-ink truncate w-full">
                        {c.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div data-tour="actions" className="px-4 py-2 border-t border-draft-line flex flex-wrap items-center gap-2 text-xs">
              <span className="text-muted flex-1 min-w-[160px] truncate">
                {lastActionToast}
              </span>
              <button type="button" onClick={undo} disabled={undoStack.length === 0} aria-label="Undo last draft action" title="Undo · Ctrl/Cmd+Z" className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-draft-line text-ink hover:bg-draft-2 disabled:opacity-40 disabled:cursor-not-allowed">
                <Undo2 className="h-3.5 w-3.5" /> Undo
              </button>
              <button type="button" onClick={redo} disabled={redoStack.length === 0} aria-label="Redo draft action" title="Redo · Ctrl/Cmd+Shift+Z" className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-draft-line text-ink hover:bg-draft-2 disabled:opacity-40 disabled:cursor-not-allowed">
                <Redo2 className="h-3.5 w-3.5" /> Redo
              </button>
              {!isDraftComplete ? (
                <>
                  <button
                    type="button"
                    onClick={autoSimulateNextTurn}
                    className="px-2.5 py-1.5 rounded border border-draft-line text-ink hover:bg-draft-2 cursor-pointer"
                  >
                    Auto-simulate 1 turn
                  </button>
                  <button
                    type="button"
                    onClick={autoCompleteFullGame}
                    className="px-2.5 py-1.5 rounded border border-draft-line text-ink hover:bg-draft-2 cursor-pointer"
                  >
                    Auto-simulate game
                  </button>
                </>
              ) : (
                currentGameNumber < seriesLength ? (
                  <button
                    type="button"
                    onClick={finalizeGameAndAdvanceBo5}
                    className="px-3 py-1.5 rounded bg-c9 text-draft font-bold cursor-pointer"
                  >
                    Lock champions and start Game {currentGameNumber + 1}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={finalizeGameAndAdvanceBo5}
                    disabled={seriesFinished}
                    className="px-3 py-1.5 rounded bg-c9 text-draft font-bold cursor-pointer disabled:opacity-60 disabled:cursor-default"
                  >
                    {seriesFinished ? "Series complete" : `Finish Bo${seriesLength} series`}
                  </button>
                )
              )}
              <button
                type="button"
                onClick={() => {
                  const message = seriesFinished
                    ? "Reopen Game 5 draft? The Game 5 result will be removed."
                    : "Reset this game draft?";
                  if (window.confirm(message)) resetCurrentGameDraft();
                }}
                className="px-2.5 py-1.5 rounded border border-draft-line text-ink hover:bg-draft-2 cursor-pointer"
              >
                Reset game
              </button>
              <button
                type="button"
                onClick={() => {
                  if (
                    window.confirm(
                      "Reset the entire series? All draft actions, completed game results, and Fearless locks will be cleared."
                    )
                  ) {
                    resetFullSeries();
                  }
                }}
                className="px-2.5 py-1.5 rounded border border-opponent text-opponent hover:bg-draft-2 cursor-pointer"
              >
                Reset series
              </button>
            </div>
          </section>

          {/* RIGHT 3 COLUMNS: Sticky Rail with Coach's Call FIRST, then Compact Opponent Read, then Collapsible Summary & Glossary */}
          <div className="lg:col-span-3 lg:sticky lg:top-3 space-y-3">
            {/* 1. Coach's Call (Recommended Now) — Always above the fold at 1440x900 */}
            <aside
              aria-label="Coach recommendation"
              data-tour="recommendation"
              className="coach-call bg-surface border border-line border-t-4 border-t-warning rounded-md"
            >
              <div className="p-3 border-b border-line">
                <div className="text-xs font-bold tracking-wide text-warning">
                  RECOMMENDED NOW
                </div>
                {callDetail && isC9Turn ? (
                  <div className="flex items-center gap-2.5 mt-1.5">
                    <ChampionAvatar championId={topRec.championId} size="md" />
                    <div className="text-lg font-extrabold leading-tight">
                      {callDetail.verb} {callDetail.name}
                    </div>
                  </div>
                ) : (
                  <div className="text-sm font-bold mt-1">
                    {isDraftComplete
                      ? "Draft complete"
                      : `${opponentTeam.acronym} is choosing`}
                  </div>
                )}
              </div>

              {callDetail && isC9Turn ? (
                <div className="p-3 space-y-2 text-xs sm:text-sm">
                  <div>
                    <div className="text-xs font-semibold text-muted">Why</div>
                    <p className="leading-snug">{callDetail.why}</p>
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-muted">
                      Evidence
                    </div>
                    <p className="font-mono text-xs">{callDetail.evidence}</p>
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-muted">
                      Consequence
                    </div>
                    <p className="leading-snug">{callDetail.consequence}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => selectChampionForCurrentStep(topRec.championId)}
                    className="w-full px-3 py-2 rounded-md bg-warning text-draft font-bold cursor-pointer hover:brightness-105 text-sm"
                  >
                    {callDetail.verb} {callDetail.name}
                  </button>

                  {otherRecs.length > 0 && (
                    <details className="border-t border-line pt-2">
                      <summary className="text-xs font-semibold text-muted cursor-pointer hover:text-ink">
                        Other options ({otherRecs.length})
                      </summary>
                      <ul className="mt-1.5 divide-y divide-line border border-line rounded-md">
                        {otherRecs.map((r) => (
                          <li key={r.championId}>
                            <button
                              type="button"
                              onClick={() =>
                                selectChampionForCurrentStep(r.championId)
                              }
                              className="w-full flex items-center gap-2 px-2 py-1.5 text-left hover:bg-line cursor-pointer"
                            >
                              <ChampionAvatar
                                championId={r.championId}
                                size="xs"
                              />
                              <span className="text-xs font-semibold flex-1 truncate">
                                {r.headline}
                              </span>
                              <span className="text-xs text-muted font-mono">
                                {r.score}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                </div>
              ) : (
                <div className="p-3 text-xs sm:text-sm text-muted">
                  {isDraftComplete
                    ? currentGameNumber < seriesLength
                      ? "Check the Fearless pressure table below, then lock champions to start the next game."
                      : "Check the Fearless pressure table below, then finish the series."
                    : "A recommendation appears on Cloud9's turn."}
                </div>
              )}
            </aside>

            {/* 2. Compact Opponent Read — Fills the right rail naturally without leaving dead gaps */}
            <aside
              aria-label="Opponent read"
              data-tour="opponent-read"
              className="bg-surface border border-line rounded-md p-3 space-y-2.5"
            >
              <div className="flex items-center gap-2.5 pb-2 border-b border-line">
                <TeamEmblem team={opponentTeam} size="sm" />
                <div className="min-w-0">
                  <div className="text-xs text-muted">
                    Opponent read · {opponentTeam.region}
                  </div>
                  <div className="text-sm font-bold truncate">
                    {opponentTeam.name} ({opponentTeam.acronym})
                  </div>
                </div>
              </div>

              <p className="text-xs leading-relaxed text-muted">
                {opponentTeam.scoutingSummary}
              </p>

              <dl className="text-xs space-y-1.5">
                <div className="flex justify-between gap-3 border-b border-line pb-1.5">
                  <dt className="text-muted">Blue side</dt>
                  <dd className="font-semibold">
                    {opponentTeam.sideRecord.blue.wins}-
                    {opponentTeam.sideRecord.blue.games -
                      opponentTeam.sideRecord.blue.wins}{" "}
                    ({opponentTeam.blueWinRate}%)
                  </dd>
                </div>
                <div className="flex justify-between gap-3 border-b border-line pb-1.5">
                  <dt className="text-muted">Red side</dt>
                  <dd className="font-semibold">
                    {opponentTeam.sideRecord.red.wins}-
                    {opponentTeam.sideRecord.red.games -
                      opponentTeam.sideRecord.red.wins}{" "}
                    ({opponentTeam.redWinRate}%)
                  </dd>
                </div>
                <div className="border-b border-line pb-1.5">
                  <dt className="text-muted">Most common first-phase bans</dt>
                  <dd className="mt-1 flex flex-wrap gap-x-2 gap-y-0.5 font-semibold">
                    {opponentTeam.fingerprint.firstPhaseBanCounts
                      .slice(0, 4)
                      .map((ban) => (
                        <span key={ban.championId}>
                          {CHAMPION_BY_ID[ban.championId]?.name ?? ban.championId}{" "}
                          <span className="font-normal text-muted">
                            {ban.count}
                          </span>
                        </span>
                      ))}
                  </dd>
                </div>
                <div className="flex justify-between gap-3 border-b border-line pb-1.5">
                  <dt className="text-muted">Usual Blue first picks</dt>
                  <dd className="font-semibold text-right">
                    {opponentTeam.fingerprint.b1PriorityPicks
                      .slice(0, 3)
                      .map((id) => CHAMPION_BY_ID[id]?.name ?? id)
                      .join(", ")}
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Last pick usually goes to</dt>
                  <dd className="font-semibold">
                    {ROLE_LABEL[opponentTeam.fingerprint.r5CounterRoleBias]}
                  </dd>
                </div>
              </dl>
              <p className="text-xs text-muted">
                GRID data through{" "}
                {GRID_STATS_DATE_FORMATTER.format(new Date(PROFILE_DATA_AS_OF))}
                , {PROFILE_DATA_COVERAGE.validGames.toLocaleString("en-US")}{" "}
                pro games in total.
              </p>

              {exposed && exposed.cliffDropDelta >= 10 && (
                <div className="border-l-4 border-opponent bg-surface-2 px-2.5 py-1.5 text-xs">
                  <div className="font-semibold text-opponent">
                    Most exposed role
                  </div>
                  <div>
                    <strong>
                      {exposed.playerHandle} ({ROLE_LABEL[exposed.role]})
                    </strong>{" "}
                    loses {exposed.cliffDropDelta} comfort points if{" "}
                    {exposed.bestAvailable
                      ? CHAMPION_BY_ID[exposed.bestAvailable.championId]?.name
                      : "their best champion"}{" "}
                    is removed.
                  </div>
                </div>
              )}

              <div className="border-t border-line pt-2 space-y-2">
                <details className="text-xs">
                  <summary className="font-semibold text-ink cursor-pointer hover:underline">
                    Coach summary (on demand)
                  </summary>
                  <div className="mt-2 space-y-2">
                    <button
                      type="button"
                      onClick={requestSummary}
                      disabled={summaryLoading}
                      className="px-2.5 py-1.5 rounded border border-line bg-surface-2 text-xs font-semibold text-ink hover:bg-line cursor-pointer disabled:opacity-60"
                    >
                      {summaryLoading
                        ? "Writing summary…"
                        : "Write a coach summary"}
                    </button>
                    {summary && (
                      <div className="border-l-4 border-info bg-surface-2 px-2.5 py-2">
                        <div className="text-xs text-muted mb-1">
                          Source: {summarySource}
                        </div>
                        <p className="text-xs whitespace-pre-line leading-relaxed">
                          {summary}
                        </p>
                      </div>
                    )}
                  </div>
                </details>

                <DraftGlossary />
              </div>
            </aside>
          </div>
        </div>

        {/* Evidence: Fearless pressure across the series */}
        <section id="fearless-pressure" data-tour="pressure" className="scroll-mt-4">
          <DominoStarvationPanel
            opponentTeam={opponentTeam}
            currentGameNumber={currentGameNumber}
            starvationReports={starvationReports}
            dominoNodes={dominoNodes}
            canSelectBurnNow={isC9Turn}
            onSelectBurnChampion={(cid) => selectChampionForCurrentStep(cid)}
          />
        </section>

        <section id="backtest-summary" data-tour="backtest" className="scroll-mt-4">
          <BacktestSummaryPanel />
        </section>

        <MacroScoutPanel opponentTeam={opponentTeam} c9Team={CLOUD9_PROFILE} />

        {/* Macro consequence */}
        <section id="early-game" className="scroll-mt-4 pb-8">
          <RiftMacroCanvas
            macro={macroReport}
            c9Team={CLOUD9_PROFILE}
            opponentTeam={opponentTeam}
            c9Side={c9Side}
            c9RoleToChamp={c9Side === "BLUE" ? blueRoles : redRoles}
            oppRoleToChamp={c9Side === "BLUE" ? redRoles : blueRoles}
            unavailableSet={unavailableSet}
          />
        </section>
        <footer className="border-t border-line py-5 text-xs leading-relaxed text-muted">C9 CHECKMATE was created under Riot Games' Legal Jibber Jabber policy using assets owned by Riot Games. Riot Games does not endorse or sponsor this project.</footer>
      </main>

      <GuideTour
        open={guideOpen}
        onClose={closeGuide}
        onStepTarget={(target) =>
          setMenuOpen(window.innerWidth < 640 && ["opponent", "series", "header-actions"].includes(target))
        }
        onLoadCaseStudy={loadJudgeGame4DemoScenario}
      />

      <LiveGridInspectorModal
        isOpen={gridOpen}
        onClose={() => setGridOpen(false)}
        opponentTeam={opponentTeam}
        activeTelemetry={gridTelemetry}
        onTelemetryUpdated={(t) => setGridTelemetry(t)}
      />
    </div>
  );
}
