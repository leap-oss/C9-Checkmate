import { CHAMPION_BY_ID } from "@/data/champions";
import {
  CompletedDraftAction,
  DraftSide,
  FearlessRule,
  PlayerStarvationReport,
  ProTeamProfile,
  Role,
  SeriesGameRecord,
} from "@/types/esports";
import { ALL_ROLES, getUnavailableChampionSet } from "./fearless-rules";

export interface DominoSeriesProjectionNode {
  gameNumber: number;
  stateLabel: "COMPLETED" | "LIVE" | "PROJECTED";
  title: string;
  totalLockedCount: number;
  pinchedRoles: Array<{
    role: Role;
    handle: string;
    topRemainingChamp: string;
    comfortScore: number;
    status: "CRITICAL" | "PINCHED" | "HEALTHY";
  }>;
  strategicHeadline: string;
}

/**
 * For every opponent role, measures the comfort-index drop between the player's
 * best remaining recorded champion and the next one once Fearless locks, bans
 * and picks are removed.
 */
export function analyzeOpponentPoolStarvation(params: {
  opponentTeam: ProTeamProfile;
  fearlessLockedChampions: string[];
  completedActions: CompletedDraftAction[];
}): PlayerStarvationReport[] {
  const { opponentTeam, fearlessLockedChampions, completedActions } = params;
  const unavailable = getUnavailableChampionSet(
    fearlessLockedChampions,
    completedActions
  );

  return ALL_ROLES.map((role) => {
    const player = opponentTeam.roster[role];
    const sortedFullPool = [...player.championPool].sort(
      (a, b) => b.comfortScore - a.comfortScore
    );

    const availablePool = sortedFullPool.filter(
      (s) => !unavailable.has(s.championId)
    );
    const lockedOutChamps = sortedFullPool
      .filter((s) => unavailable.has(s.championId))
      .map((s) => s.championId);

    const bestAvailable = availablePool[0] ?? null;
    const secondAvailable = availablePool[1] ?? null;

    const bestScore = bestAvailable?.comfortScore ?? 42;
    const secondScore = secondAvailable?.comfortScore ?? 40;
    const cliffDropDelta = Math.max(0, bestScore - secondScore);

    const maxBaseline = sortedFullPool[0]?.comfortScore ?? 90;
    const poolHealthPercent = Math.max(
      12,
      Math.min(
        100,
        Math.round(
          (bestScore / maxBaseline) * 100 - lockedOutChamps.length * 9
        )
      )
    );

    let starvationSeverity: "CRITICAL" | "PINCHED" | "HEALTHY" = "HEALTHY";
    if (!bestAvailable || bestScore <= 64 || availablePool.length <= 1) {
      starvationSeverity = "CRITICAL";
    } else if (cliffDropDelta >= 14 || lockedOutChamps.length >= 2) {
      starvationSeverity = "PINCHED";
    }

    const bestName = bestAvailable
      ? CHAMPION_BY_ID[bestAvailable.championId]?.name ??
        bestAvailable.championId
      : "no recorded champion";
    const secondName = secondAvailable
      ? CHAMPION_BY_ID[secondAvailable.championId]?.name ??
        secondAvailable.championId
      : "no recorded alternative";

    const record = (stat: typeof bestAvailable) =>
      stat ? `${stat.wins}-${stat.games - stat.wins} in ${stat.games} games` : "";
    let tacticalExplanation =
      lockedOutChamps.length >= 2
        ? `${lockedOutChamps.length} of ${player.handle}'s ${sortedFullPool.length} recorded champions are unavailable. Best left: ${bestName} (${record(bestAvailable)}), with ${availablePool.length - 1} more behind it.`
        : `${player.handle} still has depth: ${bestName} (${record(bestAvailable)}) with ${availablePool.length - 1} more recorded champions behind it.`;
    if (!bestAvailable) {
      tacticalExplanation = `${player.handle} has no recorded champion left. Every one of their ${sortedFullPool.length} listed champions is locked, banned or picked.`;
    } else if (starvationSeverity === "CRITICAL") {
      tacticalExplanation = `${player.handle} is nearly out of recorded champions: ${bestName} (${record(bestAvailable)}) is the best one left.`;
    } else if (cliffDropDelta >= 14) {
      tacticalExplanation = `Removing ${bestName} (${record(bestAvailable)}) drops ${player.handle} ${cliffDropDelta} comfort points to ${secondName}${secondAvailable ? ` (${record(secondAvailable)})` : ""}.`;
    }

    return {
      playerHandle: player.handle,
      role,
      availablePool,
      lockedOutChamps,
      bestAvailable,
      secondAvailable,
      cliffDropDelta,
      poolHealthPercent,
      starvationSeverity,
      recommendedBurnChampionId:
        cliffDropDelta >= 10 && bestAvailable ? bestAvailable.championId : null,
      tacticalExplanation,
    };
  });
}

/**
 * Reconstructs true historical Game 1..(current-1) Fearless lock snapshots AND
 * projects future games up to the series length (5 by default) so the Domino Pipeline
 * shows progressive pool exhaustion. With `fearlessRule: "OWN"` only the opponent's own
 * picks lock its pool (pass its own lock list as `fearlessLockedChampions` and `c9Side`).
 */
export function buildBo5DominoProjection(params: {
  opponentTeam: ProTeamProfile;
  c9Team: ProTeamProfile;
  currentGameNumber: number;
  fearlessLockedChampions: string[];
  completedGames?: SeriesGameRecord[];
  completedActions: CompletedDraftAction[];
  seriesLength?: number;
  fearlessRule?: FearlessRule;
  c9Side?: DraftSide;
}): DominoSeriesProjectionNode[] {
  const {
    opponentTeam,
    currentGameNumber,
    fearlessLockedChampions,
    completedGames = [],
    completedActions,
    seriesLength = 5,
    fearlessRule = "BOTH",
    c9Side,
  } = params;
  const ownOnly = fearlessRule === "OWN" && c9Side !== undefined;
  const oppSide: DraftSide = c9Side === "BLUE" ? "RED" : "BLUE";

  const activePicked = completedActions
    .filter((a) => a.action === "PICK" && (!ownOnly || a.side === oppSide))
    .map((a) => a.championId);

  const evaluateAtLockSet = (lockSet: Set<string>) => {
    const pinchedRoles = ALL_ROLES.map((role) => {
      const player = opponentTeam.roster[role];
      const available = [...player.championPool]
        .sort((a, b) => b.comfortScore - a.comfortScore)
        .filter((s) => !lockSet.has(s.championId));

      const top = available[0];
      const score = top?.comfortScore ?? 42;
      const status: "CRITICAL" | "PINCHED" | "HEALTHY" =
        score <= 65 ? "CRITICAL" : score <= 86 ? "PINCHED" : "HEALTHY";

      return {
        role,
        handle: player.handle,
        topRemainingChamp: top
          ? CHAMPION_BY_ID[top.championId]?.name ?? top.championId
          : "None left",
        comfortScore: score,
        status,
      };
    });

    const criticalTargets = pinchedRoles.filter((r) => r.status === "CRITICAL");
    const pinchedTargets = pinchedRoles.filter((r) => r.status === "PINCHED");

    let strategicHeadline = `Every role still has a high-comfort champion (${lockSet.size} Fearless locks).`;
    if (criticalTargets.length > 0) {
      strategicHeadline = `Low on recorded champions: ${criticalTargets
        .map((c) => `${c.handle} (${c.role})`)
        .join(", ")}.`;
    } else if (pinchedTargets.length > 0) {
      strategicHeadline = `Pools thinning for ${pinchedTargets
        .map((p) => p.handle)
        .join(", ")}.`;
    }

    return { pinchedRoles, strategicHeadline };
  };

  const nodes: DominoSeriesProjectionNode[] = [];
  const cumulativeHistoryLocks = new Set<string>();
  const futureProjectionLocks = new Set<string>(fearlessLockedChampions);

  for (let g = 1; g <= seriesLength; g++) {
    if (g < currentGameNumber) {
      // Reconstruct exact cumulative locks after Completed Game g
      const rec = completedGames.find((cg) => cg.gameNumber === g);
      if (rec) {
        const oppPicks = rec.c9Side === "BLUE" ? rec.redPicks : rec.bluePicks;
        (ownOnly ? oppPicks : [...rec.bluePicks, ...rec.redPicks]).forEach((c) =>
          cumulativeHistoryLocks.add(c)
        );
      } else {
        // Fallback slice if completedGames record wasn't passed
        fearlessLockedChampions
          .slice(0, g * 10)
          .forEach((c) => cumulativeHistoryLocks.add(c));
      }

      const snap = evaluateAtLockSet(cumulativeHistoryLocks);
      nodes.push({
        gameNumber: g,
        stateLabel: "COMPLETED",
        title: `Game ${g} • Completed`,
        totalLockedCount: cumulativeHistoryLocks.size,
        pinchedRoles: snap.pinchedRoles,
        strategicHeadline:
          rec?.keyTakeaway ?? snap.strategicHeadline,
      });
    } else if (g === currentGameNumber) {
      activePicked.forEach((c) => futureProjectionLocks.add(c));
      // Bans only remove champions for the current game, not for later ones.
      const currentUnavailable = new Set(futureProjectionLocks);
      completedActions
        .filter((a) => a.action === "BAN")
        .forEach((a) => currentUnavailable.add(a.championId));
      const snap = evaluateAtLockSet(currentUnavailable);
      nodes.push({
        gameNumber: g,
        stateLabel: "LIVE",
        title: `Game ${g} • Current Arena`,
        totalLockedCount: futureProjectionLocks.size,
        pinchedRoles: snap.pinchedRoles,
        strategicHeadline: snap.strategicHeadline,
      });

      // Simulate burning top remaining picks at end of current game to forecast Games (g+1)..5
      for (const role of ALL_ROLES) {
        const topOpponent = [...opponentTeam.roster[role].championPool]
          .sort((a, b) => b.comfortScore - a.comfortScore)
          .find((s) => !futureProjectionLocks.has(s.championId));
        if (topOpponent) {
          futureProjectionLocks.add(topOpponent.championId);
        }
      }
    } else {
      const snap = evaluateAtLockSet(futureProjectionLocks);
      nodes.push({
        gameNumber: g,
        stateLabel: "PROJECTED",
        title: `Game ${g} • Projected`,
        totalLockedCount: futureProjectionLocks.size,
        pinchedRoles: snap.pinchedRoles,
        strategicHeadline: snap.strategicHeadline,
      });

      for (const role of ALL_ROLES) {
        const topOpponent = [...opponentTeam.roster[role].championPool]
          .sort((a, b) => b.comfortScore - a.comfortScore)
          .find((s) => !futureProjectionLocks.has(s.championId));
        if (topOpponent) {
          futureProjectionLocks.add(topOpponent.championId);
        }
      }
    }
  }

  return nodes;
}
