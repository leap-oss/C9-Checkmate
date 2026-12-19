import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import {
  ALL_PRO_TEAMS,
  CLOUD9_PROFILE,
  OPPONENT_PRO_TEAMS,
} from "@/data/team-profiles";
import { CHAMPION_BY_ID, PRO_CHAMPIONS } from "@/data/champions";
import {
  CompletedDraftAction,
  DraftSide,
  FearlessRule,
  ProTeamProfile,
  SavedFearlessPlaybook,
  SeriesGameRecord,
  SeriesLength,
} from "@/types/esports";
import {
  evaluateC9WinProbability,
  getCurrentDraftStep,
  isChampionSelectable,
  lockedForTeam,
  resolveFilledRolesForSide,
  RIOT_TOURNAMENT_DRAFT_SEQUENCE,
  teamLocksFromGames,
} from "@/engine/fearless-rules";
import {
  computeOpponentCloneDecision,
  getC9TacticalRecommendations,
} from "@/engine/opponent-clone";

interface DraftSnapshot {
  opponentTeamId: string;
  c9Side: DraftSide;
  currentGameNumber: number;
  seriesLength: SeriesLength;
  fearlessRule: FearlessRule;
  seriesFinished: boolean;
  fearlessLockedChampions: string[];
  completedGames: SeriesGameRecord[];
  completedActions: CompletedDraftAction[];
}

interface WarRoomState extends DraftSnapshot {
  undoStack: DraftSnapshot[];
  redoStack: DraftSnapshot[];
  undo: () => void;
  redo: () => void;
  opponentTeamId: string;
  c9Side: DraftSide;
  currentGameNumber: number; // 1..seriesLength
  seriesFinished: boolean;
  fearlessLockedChampions: string[];
  completedGames: SeriesGameRecord[];
  completedActions: CompletedDraftAction[];
  clockEnabled: boolean;
  clockSeconds: number;
  lastActionToast: string | null;

  getOpponentTeam: () => ProTeamProfile;
  setOpponentTeam: (teamId: string) => void;
  setC9Side: (side: DraftSide) => void;
  /** Starts a new series of the chosen length (the draft so far can be undone). */
  setSeriesLength: (length: SeriesLength) => void;
  setFearlessRule: (rule: FearlessRule) => void;
  toggleClock: () => void;
  tickClock: () => void;
  selectChampionForCurrentStep: (championId: string) => void;
  executeOpponentStepIfNeeded: () => boolean;
  autoSimulateNextTurn: () => void;
  autoCompleteFullGame: () => void;
  finalizeGameAndAdvanceBo5: () => void;
  loadJudgeGame4DemoScenario: () => void;
  loadPlaybookState: (pb: SavedFearlessPlaybook) => void;
  resetCurrentGameDraft: () => void;
  resetFullSeries: () => void;
}

function snapshotOf(state: DraftSnapshot): DraftSnapshot {
  return {
    opponentTeamId: state.opponentTeamId,
    c9Side: state.c9Side,
    currentGameNumber: state.currentGameNumber,
    seriesLength: state.seriesLength,
    fearlessRule: state.fearlessRule,
    seriesFinished: state.seriesFinished,
    fearlessLockedChampions: [...state.fearlessLockedChampions],
    completedGames: state.completedGames.map((game) => ({
      ...game,
      bluePicks: [...game.bluePicks], redPicks: [...game.redPicks],
      blueBans: [...game.blueBans], redBans: [...game.redBans],
    })),
    completedActions: state.completedActions.map((action) => ({ ...action })),
  };
}

const HISTORY_LIMIT = 100;

/** The Fearless lock list that applies to a team's next action under the chosen rule. */
function locksFor(state: DraftSnapshot, team: "c9" | "opp", action?: "BAN" | "PICK"): string[] {
  return lockedForTeam(
    state.fearlessRule,
    state.fearlessLockedChampions,
    teamLocksFromGames(state.completedGames, state.fearlessLockedChampions),
    team,
    action
  );
}
const resilientStorage = {
  getItem: (key: string) => { try { return localStorage.getItem(key); } catch { return null; } },
  setItem: (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* Storage is optional. */ } },
  removeItem: (key: string) => { try { localStorage.removeItem(key); } catch { /* Storage is optional. */ } },
};

export const useWarRoomStore = create<WarRoomState>()(persist((set, get) => ({
  undoStack: [],
  redoStack: [],
  undo: () => {
    const state = get();
    if (state.undoStack.length === 0) return;
    const previous = state.undoStack[state.undoStack.length - 1];
    set({ ...previous, undoStack: state.undoStack.slice(0, -1), redoStack: [...state.redoStack, snapshotOf(state)].slice(-HISTORY_LIMIT), lastActionToast: "Undid the last draft action." });
  },
  redo: () => {
    const state = get();
    if (state.redoStack.length === 0) return;
    const next = state.redoStack[state.redoStack.length - 1];
    set({ ...next, redoStack: state.redoStack.slice(0, -1), undoStack: [...state.undoStack, snapshotOf(state)].slice(-HISTORY_LIMIT), lastActionToast: "Redid the draft action." });
  },
  opponentTeamId: OPPONENT_PRO_TEAMS[0].id, // Team Liquid default
  c9Side: "BLUE",
  currentGameNumber: 1,
  seriesLength: 5,
  fearlessRule: "BOTH",
  seriesFinished: false,
  fearlessLockedChampions: [],
  completedGames: [],
  completedActions: [],
  clockEnabled: false,
  clockSeconds: 28,
  lastActionToast:
    "Start by banning a champion, or load the TL vs C9 Game 4 case study from the header.",

  getOpponentTeam: () =>
    ALL_PRO_TEAMS[get().opponentTeamId] ?? OPPONENT_PRO_TEAMS[0],

  setOpponentTeam: (teamId) => {
    const team = ALL_PRO_TEAMS[teamId];
    if (!team) return;
    const state = get();
    set({
      ...snapshotOf(state),
      undoStack: [...state.undoStack, snapshotOf(state)].slice(-HISTORY_LIMIT), redoStack: [],
      opponentTeamId: teamId,
      currentGameNumber: 1,
      seriesFinished: false,
      fearlessLockedChampions: [],
      completedGames: [],
      completedActions: [],
      clockSeconds: 28,
      lastActionToast: `Opponent set to ${team.name}. Series reset to Game 1.`,
    });
  },

  setC9Side: (side) => {
    const state = get();
    if (state.seriesFinished) return;
    set({
      ...snapshotOf(state),
      undoStack: [...state.undoStack, snapshotOf(state)].slice(-HISTORY_LIMIT), redoStack: [],
      c9Side: side,
      completedActions: [],
      clockSeconds: 28,
      lastActionToast: `Cloud9 is now on ${side === "BLUE" ? "Blue" : "Red"} side for Game ${get().currentGameNumber}. Draft restarted.`,
    });
  },

  setSeriesLength: (length) => {
    const state = get();
    if (state.seriesLength === length) return;
    set({
      ...snapshotOf(state),
      undoStack: [...state.undoStack, snapshotOf(state)].slice(-HISTORY_LIMIT), redoStack: [],
      seriesLength: length,
      currentGameNumber: 1,
      seriesFinished: false,
      fearlessLockedChampions: [],
      completedGames: [],
      completedActions: [],
      clockSeconds: 28,
      lastActionToast: `Series set to Bo${length}. Back to Game 1.`,
    });
  },

  setFearlessRule: (rule) => {
    const state = get();
    if (state.fearlessRule === rule) return;
    set({
      ...snapshotOf(state),
      undoStack: [...state.undoStack, snapshotOf(state)].slice(-HISTORY_LIMIT), redoStack: [],
      fearlessRule: rule,
      lastActionToast:
        rule === "OWN"
          ? "Fearless rule: each team is locked out of its own earlier picks only."
          : "Fearless rule: a champion picked by either team is locked for both.",
    });
  },

  toggleClock: () =>
    set((s) => ({ clockEnabled: !s.clockEnabled, clockSeconds: 28 })),

  tickClock: () => {
    const state = get();
    if (!state.clockEnabled) return;
    const step = getCurrentDraftStep(state.completedActions);
    if (!step) return;

    if (state.clockSeconds > 1) {
      set({ clockSeconds: state.clockSeconds - 1 });
    } else {
      // When the timer runs out, the top recommendation is taken automatically.
      state.autoSimulateNextTurn();
    }
  },

  selectChampionForCurrentStep: (championId) => {
    const state = get();
    const step = getCurrentDraftStep(state.completedActions);
    if (!step) return;

    const check = isChampionSelectable(
      championId,
      locksFor(state, step.side === state.c9Side ? "c9" : "opp", step.action),
      state.completedActions
    );
    if (!check.allowed) {
      set({ lastActionToast: check.reason ?? "Champion unavailable." });
      return;
    }

    const actor = step.side === state.c9Side ? "Cloud9" : state.getOpponentTeam().acronym;
    const verb = step.action === "BAN" ? "banned" : "picked";
    const championName = CHAMPION_BY_ID[championId]?.name ?? championId;
    const nextActions: CompletedDraftAction[] = [
      ...state.completedActions,
      {
        ...step,
        championId,
        reasoning: `${actor} ${verb} ${championName} (${step.slotLabel}).`,
      },
    ];

    // Recompute role assignments for this side's picks
    const sidePicks = nextActions
      .filter((a) => a.action === "PICK" && a.side === step.side)
      .map((a) => a.championId);
    const roleMap = resolveFilledRolesForSide(
      sidePicks,
      step.side === state.c9Side ? CLOUD9_PROFILE : state.getOpponentTeam()
    );
    for (const act of nextActions) {
      if (act.action === "PICK" && act.side === step.side) {
        act.assignedRole = roleMap[act.championId];
      }
    }

    set({
      ...snapshotOf(state),
      undoStack: [...state.undoStack, snapshotOf(state)].slice(-HISTORY_LIMIT), redoStack: [],
      completedActions: nextActions,
      clockSeconds: 28,
      lastActionToast: `${actor} ${verb} ${championName} (${step.slotLabel}).`,
    });
  },

  executeOpponentStepIfNeeded: () => {
    const state = get();
    const step = getCurrentDraftStep(state.completedActions);
    if (!step || step.side === state.c9Side) return false;

    const opponentTeam = state.getOpponentTeam();
    const decision = computeOpponentCloneDecision({
      opponentTeam,
      c9Team: CLOUD9_PROFILE,
      opponentSide: step.side,
      fearlessLockedChampions: locksFor(state, "opp", step.action),
      completedActions: state.completedActions,
    });

    const nextActions: CompletedDraftAction[] = [
      ...state.completedActions,
      {
        ...step,
        championId: decision.championId,
        assignedRole: decision.assignedRole,
        reasoning: decision.reasoning,
      },
    ];

    const sidePicks = nextActions
      .filter((a) => a.action === "PICK" && a.side === step.side)
      .map((a) => a.championId);
    const roleMap = resolveFilledRolesForSide(sidePicks, opponentTeam);
    for (const act of nextActions) {
      if (act.action === "PICK" && act.side === step.side) {
        act.assignedRole = roleMap[act.championId];
      }
    }

    set({
      ...snapshotOf(state),
      undoStack: [...state.undoStack, snapshotOf(state)].slice(-HISTORY_LIMIT), redoStack: [],
      completedActions: nextActions,
      clockSeconds: 28,
      lastActionToast: decision.reasoning,
    });
    return true;
  },

  autoSimulateNextTurn: () => {
    const state = get();
    const step = getCurrentDraftStep(state.completedActions);
    if (!step) return;

    if (step.side !== state.c9Side) {
      state.executeOpponentStepIfNeeded();
      return;
    }

    const recs = getC9TacticalRecommendations({
      c9Team: CLOUD9_PROFILE,
      opponentTeam: state.getOpponentTeam(),
      c9Side: state.c9Side,
      currentGameNumber: state.currentGameNumber,
      fearlessLockedChampions: locksFor(state, "c9", step.action),
      opponentLockedChampions: locksFor(state, "opp", "PICK"),
      completedActions: state.completedActions,
    });

    if (recs.length > 0) {
      state.selectChampionForCurrentStep(recs[0].championId);
      return;
    }

    // Keep every slot actionable even when the heuristic has no role left for
    // a late Phase-2 ban or its profile pool is exhausted in Game 5.
    const fallback = PRO_CHAMPIONS.find((champion) =>
      isChampionSelectable(
        champion.id,
        locksFor(state, "c9", step.action),
        state.completedActions
      ).allowed
    );
    if (fallback) state.selectChampionForCurrentStep(fallback.id);
  },

  autoCompleteFullGame: () => {
    let safety = 0;
    while (
      get().completedActions.length < RIOT_TOURNAMENT_DRAFT_SEQUENCE.length &&
      safety < 25
    ) {
      get().autoSimulateNextTurn();
      safety++;
    }
  },

  finalizeGameAndAdvanceBo5: () => {
    const state = get();
    if (state.seriesFinished) return;
    if (state.completedActions.length < RIOT_TOURNAMENT_DRAFT_SEQUENCE.length) {
      return;
    }

    const bluePicks = state.completedActions
      .filter((a) => a.action === "PICK" && a.side === "BLUE")
      .map((a) => a.championId);
    const redPicks = state.completedActions
      .filter((a) => a.action === "PICK" && a.side === "RED")
      .map((a) => a.championId);
    const blueBans = state.completedActions
      .filter((a) => a.action === "BAN" && a.side === "BLUE")
      .map((a) => a.championId);
    const redBans = state.completedActions
      .filter((a) => a.action === "BAN" && a.side === "RED")
      .map((a) => a.championId);

    const evalResult = evaluateC9WinProbability({
      c9Team: CLOUD9_PROFILE,
      opponentTeam: state.getOpponentTeam(),
      c9Side: state.c9Side,
      completedActions: state.completedActions,
    });

    const newRecord: SeriesGameRecord = {
      gameNumber: state.currentGameNumber,
      c9Side: state.c9Side,
      bluePicks,
      redPicks,
      blueBans,
      redBans,
      projectedC9WinProb: evalResult.c9WinProb,
      keyTakeaway: `Practice draft: 10 champions added to the Fearless vault (model estimate ${Math.round(evalResult.c9WinProb)}% for C9).`,
    };

    const updatedFearless = Array.from(
      new Set([...state.fearlessLockedChampions, ...bluePicks, ...redPicks])
    );

    const nextSide: DraftSide = state.c9Side === "BLUE" ? "RED" : "BLUE";

    const isFinalGame = state.currentGameNumber >= state.seriesLength;
    set({
      ...snapshotOf(state),
      undoStack: [...state.undoStack, snapshotOf(state)].slice(-HISTORY_LIMIT), redoStack: [],
      completedGames: [...state.completedGames, newRecord],
      fearlessLockedChampions: updatedFearless,
      currentGameNumber: isFinalGame ? state.currentGameNumber : state.currentGameNumber + 1,
      seriesFinished: isFinalGame,
      c9Side: isFinalGame ? state.c9Side : nextSide,
      completedActions: isFinalGame ? state.completedActions : [],
      clockSeconds: 28,
      lastActionToast: isFinalGame
        ? `Bo${state.seriesLength} complete. ${updatedFearless.length} champions are in the Fearless vault.`
        : `Game ${state.currentGameNumber + 1} started. ${updatedFearless.length} champions are now locked for the rest of the series.`,
    });
  },

  loadJudgeGame4DemoScenario: () => {
    // Picks, bans, sides and winners of Games 1-3 are the recorded draft of
    // GRID series #3000374 (LCS Split 3 2026 Playoffs, 2026-09-27). The team
    // profiles use the same pre-Game-4 cutoff, so nothing here looks ahead.
    const tlId = "47363";
    const c9Id = "47351";
    const history: SeriesGameRecord[] = [
      {
        gameNumber: 1,
        c9Side: "RED",
        bluePicks: ["Rumble", "Qiyana", "Jhin", "Alistar", "Viktor"],
        redPicks: ["Syndra", "KSante", "Wukong", "Lucian", "Rakan"],
        blueBans: ["Vi", "Cassiopeia", "Locke", "Lulu", "Kalista"],
        redBans: ["Nocturne", "Ezreal", "LeeSin", "Ryze", "Nautilus"],
        actualWinnerTeamId: tlId,
        keyTakeaway: "Recorded Game 1: Team Liquid won on Blue side.",
      },
      {
        gameNumber: 2,
        c9Side: "RED",
        bluePicks: ["LeeSin", "Ziggs", "Nautilus", "Camille", "Galio"],
        redPicks: ["Yunara", "Lulu", "Orianna", "XinZhao", "Jax"],
        blueBans: ["Cassiopeia", "Vi", "Olaf", "Naafiri", "Renekton"],
        redBans: ["Nocturne", "Ezreal", "Ryze", "Locke", "Akali"],
        actualWinnerTeamId: tlId,
        keyTakeaway: "Recorded Game 2: Team Liquid won on Blue side.",
      },
      {
        gameNumber: 3,
        c9Side: "BLUE",
        bluePicks: ["Ezreal", "Ryze", "Naafiri", "Neeko", "Varus"],
        redPicks: ["Vi", "Karma", "Sivir", "Renekton", "Ahri"],
        blueBans: ["Olaf", "Kalista", "Jayce", "Taliyah", "Gnar"],
        redBans: ["Cassiopeia", "Nocturne", "Bard", "Seraphine", "Leona"],
        actualWinnerTeamId: c9Id,
        keyTakeaway: "Recorded Game 3: Cloud9 won on Blue side.",
      },
    ];
    const locked30 = history.flatMap((game) => [...game.bluePicks, ...game.redPicks]);

    const state = get();
    set({
      ...snapshotOf(state),
      undoStack: [...state.undoStack, snapshotOf(state)].slice(-HISTORY_LIMIT), redoStack: [],
      opponentTeamId: tlId,
      currentGameNumber: 4,
      seriesLength: 5,
      fearlessRule: "BOTH",
      seriesFinished: false,
      c9Side: "RED",
      fearlessLockedChampions: locked30,
      completedGames: history,
      completedActions: [],
      clockSeconds: 28,
      lastActionToast:
        "Case study loaded: Games 1-3 are the recorded drafts. You draft Game 4 as Cloud9 on Red side.",
    });
  },

  loadPlaybookState: (pb) => {
    const state = get();
    set({
      ...snapshotOf(state),
      undoStack: [...state.undoStack, snapshotOf(state)].slice(-HISTORY_LIMIT), redoStack: [],
      opponentTeamId: pb.opponentTeamId,
      c9Side: pb.c9Side,
      currentGameNumber: pb.currentGameNumber,
      seriesLength: pb.seriesLength ?? 5,
      fearlessRule: pb.fearlessRule ?? "BOTH",
      seriesFinished: false,
      fearlessLockedChampions: pb.fearlessLockedChampions,
      completedGames: pb.completedGames,
      completedActions: pb.activeDraftActions,
      clockSeconds: 28,
      lastActionToast: `Loaded shared playbook: ${pb.title}`,
    });
  },

  resetCurrentGameDraft: () => {
    const state = get();
    const completedGames = state.seriesFinished
      ? state.completedGames.filter(
          (game) => game.gameNumber !== state.currentGameNumber
        )
      : state.completedGames;
    const fearlessLockedChampions = state.seriesFinished
      ? Array.from(
          new Set(
            completedGames.flatMap((game) => [
              ...game.bluePicks,
              ...game.redPicks,
            ])
          )
        )
      : state.fearlessLockedChampions;
    set({
      ...snapshotOf(state),
      undoStack: [...state.undoStack, snapshotOf(state)].slice(-HISTORY_LIMIT), redoStack: [],
      seriesFinished: false,
      completedGames,
      fearlessLockedChampions,
      completedActions: [],
      clockSeconds: 28,
      lastActionToast: `Game ${state.currentGameNumber} draft cleared.`,
    });
  },

  resetFullSeries: () => {
    const state = get();
    set({
      ...snapshotOf(state),
      undoStack: [...state.undoStack, snapshotOf(state)].slice(-HISTORY_LIMIT), redoStack: [],
      currentGameNumber: 1,
      seriesFinished: false,
      fearlessLockedChampions: [],
      completedGames: [],
      completedActions: [],
      clockSeconds: 28,
      lastActionToast: "Series reset to Game 1.",
    });
  },
}), {
  name: "c9-checkmate-draft-v1",
  version: 1,
  storage: createJSONStorage(() => resilientStorage),
  skipHydration: true,
  partialize: (state) => ({
    opponentTeamId: state.opponentTeamId,
    c9Side: state.c9Side,
    currentGameNumber: state.currentGameNumber,
    seriesLength: state.seriesLength,
    fearlessRule: state.fearlessRule,
    seriesFinished: state.seriesFinished,
    fearlessLockedChampions: state.fearlessLockedChampions,
    completedGames: state.completedGames,
    completedActions: state.completedActions,
    undoStack: state.undoStack,
    redoStack: state.redoStack,
  }),
}));
