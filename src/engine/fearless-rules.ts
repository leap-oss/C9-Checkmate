import { CHAMPION_BY_ID } from "@/data/champions";
import {
  CompletedDraftAction,
  DraftSide,
  DraftStepSpec,
  FearlessRule,
  ProTeamProfile,
  Role,
  SeriesGameRecord,
} from "@/types/esports";

export const ALL_ROLES: Role[] = ["TOP", "JNG", "MID", "BOT", "SUP"];

/**
 * Official 20-step Riot Games Esports Tournament Draft Sequence.
 * Notice Phase 2 reversal: Red side bans first in Ban Phase 2 (RB4, BB4, RB5, BB5)
 * and Red side picks first in Pick Phase 2 (R4, B4, B5, R5).
 */
export const RIOT_TOURNAMENT_DRAFT_SEQUENCE: DraftStepSpec[] = [
  // Ban Phase 1 (6 bans)
  { stepIndex: 0, phase: "BAN_PHASE_1", side: "BLUE", action: "BAN", slotLabel: "BB1" },
  { stepIndex: 1, phase: "BAN_PHASE_1", side: "RED", action: "BAN", slotLabel: "RB1" },
  { stepIndex: 2, phase: "BAN_PHASE_1", side: "BLUE", action: "BAN", slotLabel: "BB2" },
  { stepIndex: 3, phase: "BAN_PHASE_1", side: "RED", action: "BAN", slotLabel: "RB2" },
  { stepIndex: 4, phase: "BAN_PHASE_1", side: "BLUE", action: "BAN", slotLabel: "BB3" },
  { stepIndex: 5, phase: "BAN_PHASE_1", side: "RED", action: "BAN", slotLabel: "RB3" },

  // Pick Phase 1 (6 picks: B1, R1, R2, B2, B3, R3)
  { stepIndex: 6, phase: "PICK_PHASE_1", side: "BLUE", action: "PICK", slotLabel: "B1" },
  { stepIndex: 7, phase: "PICK_PHASE_1", side: "RED", action: "PICK", slotLabel: "R1" },
  { stepIndex: 8, phase: "PICK_PHASE_1", side: "RED", action: "PICK", slotLabel: "R2" },
  { stepIndex: 9, phase: "PICK_PHASE_1", side: "BLUE", action: "PICK", slotLabel: "B2" },
  { stepIndex: 10, phase: "PICK_PHASE_1", side: "BLUE", action: "PICK", slotLabel: "B3" },
  { stepIndex: 11, phase: "PICK_PHASE_1", side: "RED", action: "PICK", slotLabel: "R3" },

  // Ban Phase 2 (4 bans: Red bans first!)
  { stepIndex: 12, phase: "BAN_PHASE_2", side: "RED", action: "BAN", slotLabel: "RB4" },
  { stepIndex: 13, phase: "BAN_PHASE_2", side: "BLUE", action: "BAN", slotLabel: "BB4" },
  { stepIndex: 14, phase: "BAN_PHASE_2", side: "RED", action: "BAN", slotLabel: "RB5" },
  { stepIndex: 15, phase: "BAN_PHASE_2", side: "BLUE", action: "BAN", slotLabel: "BB5" },

  // Pick Phase 2 (4 picks: R4, B4, B5, R5)
  { stepIndex: 16, phase: "PICK_PHASE_2", side: "RED", action: "PICK", slotLabel: "R4" },
  { stepIndex: 17, phase: "PICK_PHASE_2", side: "BLUE", action: "PICK", slotLabel: "B4" },
  { stepIndex: 18, phase: "PICK_PHASE_2", side: "BLUE", action: "PICK", slotLabel: "B5" },
  { stepIndex: 19, phase: "PICK_PHASE_2", side: "RED", action: "PICK", slotLabel: "R5" },
];

export function getCurrentDraftStep(
  completedActions: CompletedDraftAction[]
): DraftStepSpec | null {
  if (completedActions.length >= RIOT_TOURNAMENT_DRAFT_SEQUENCE.length) {
    return null;
  }
  return RIOT_TOURNAMENT_DRAFT_SEQUENCE[completedActions.length];
}

export function getUnavailableChampionSet(
  fearlessLockedChampions: string[],
  completedActions: CompletedDraftAction[],
  currentActionType?: "BAN" | "PICK"
): Set<string> {
  const set = new Set<string>();
  // In Fearless Draft, previously picked champions in earlier series games cannot be picked
  // (and banning a fearless-locked champion is redundant/disallowed in tournament clients).
  if (currentActionType !== undefined || fearlessLockedChampions.length > 0) {
    for (const champ of fearlessLockedChampions) {
      set.add(champ);
    }
  }
  for (const act of completedActions) {
    set.add(act.championId);
  }
  return set;
}

export interface TeamLocks {
  c9: string[];
  opp: string[];
}

/** Each team's own earlier picks. Without game records (old saved state) the union stands in for both. */
export function teamLocksFromGames(games: SeriesGameRecord[], union: string[]): TeamLocks {
  if (games.length === 0) return { c9: union, opp: union };
  const c9 = new Set<string>();
  const opp = new Set<string>();
  for (const game of games) {
    const c9Blue = game.c9Side === "BLUE";
    (c9Blue ? game.bluePicks : game.redPicks).forEach((id) => c9.add(id));
    (c9Blue ? game.redPicks : game.bluePicks).forEach((id) => opp.add(id));
  }
  return { c9: [...c9], opp: [...opp] };
}

/**
 * The lock list that applies to `team` for `action`. Under BOTH it is the shared list.
 * Under OWN a team is only blocked from picking its own earlier picks; bans are never blocked by locks.
 */
export function lockedForTeam(
  rule: FearlessRule,
  union: string[],
  locks: TeamLocks,
  team: "c9" | "opp",
  action?: "BAN" | "PICK"
): string[] {
  if (rule === "BOTH") return union;
  return action === "BAN" ? [] : locks[team];
}

export function isChampionSelectable(
  championId: string,
  fearlessLockedChampions: string[],
  completedActions: CompletedDraftAction[]
): { allowed: boolean; reason?: string } {
  if (!CHAMPION_BY_ID[championId]) {
    return { allowed: false, reason: `Unknown champion: ${championId}` };
  }
  if (fearlessLockedChampions.includes(championId)) {
    return {
      allowed: false,
      reason: `${CHAMPION_BY_ID[championId].name} is Fearless-Locked from a previous game in this series.`,
    };
  }
  const existing = completedActions.find((a) => a.championId === championId);
  if (existing) {
    return {
      allowed: false,
      reason: `${CHAMPION_BY_ID[championId].name} was already ${existing.action === "BAN" ? "banned" : "picked"} (${existing.slotLabel}).`,
    };
  }
  if (completedActions.length >= RIOT_TOURNAMENT_DRAFT_SEQUENCE.length) {
    return { allowed: false, reason: "Draft is already complete (20/20 steps)." };
  }
  return { allowed: true };
}

/**
 * How well a champion fits a role for a given team:
 * 100+ when that role's player has recorded games on it (higher with comfort),
 * 60 for the catalog primary role, 40 for a listed flex role, 0 otherwise.
 */
export function roleFit(
  championId: string,
  role: Role,
  team?: ProTeamProfile
): number {
  const stat = team?.roster[role].championPool.find(
    (p) => p.championId === championId
  );
  if (stat) return 100 + stat.comfortScore;
  const meta = CHAMPION_BY_ID[championId];
  if (!meta) return 0;
  if (meta.primaryRole === role) return 60;
  if (meta.roles.includes(role)) return 40;
  return 0;
}

/**
 * Assigns picked champions on one side to distinct roles by searching every
 * assignment (at most 5! = 120) for the best total role fit. Passing the team
 * lets recorded player pools decide flex picks, e.g. a top laner's Aurora.
 * `weakest` is the lowest single fit: 0 means some pick has no sensible role.
 */
export function resolveLineupRoles(
  pickedChampionIds: string[],
  team?: ProTeamProfile
): { assignment: Record<string, Role>; weakest: number } {
  const picks = pickedChampionIds.slice(0, ALL_ROLES.length);
  let best: { roles: Role[]; total: number; weakest: number } | null = null;

  const search = (index: number, used: Role[], total: number, weakest: number) => {
    if (index === picks.length) {
      if (
        !best ||
        (weakest > 0 && best.weakest === 0) ||
        ((weakest > 0) === (best.weakest > 0) && total > best.total)
      ) {
        best = { roles: [...used], total, weakest };
      }
      return;
    }
    for (const role of ALL_ROLES) {
      if (used.includes(role)) continue;
      const fit = roleFit(picks[index], role, team);
      used.push(role);
      search(index + 1, used, total + fit, Math.min(weakest, fit));
      used.pop();
    }
  };
  search(0, [], 0, Infinity);

  const assignment: Record<string, Role> = {};
  const resolved = best as { roles: Role[]; total: number; weakest: number } | null;
  if (resolved) {
    picks.forEach((championId, index) => {
      assignment[championId] = resolved.roles[index];
    });
  }
  return {
    assignment,
    weakest: resolved && picks.length > 0 ? resolved.weakest : Infinity,
  };
}

export function resolveFilledRolesForSide(
  pickedChampionIds: string[],
  team?: ProTeamProfile
): Record<string, Role> {
  return resolveLineupRoles(pickedChampionIds, team).assignment;
}

export function getUnfilledRolesForSide(
  pickedChampionIds: string[],
  team?: ProTeamProfile
): Role[] {
  const assigned = Object.values(
    resolveFilledRolesForSide(pickedChampionIds, team)
  );
  const used = new Set<Role>(assigned);
  return ALL_ROLES.filter((r) => !used.has(r));
}

/**
 * Evaluates live Cloud9 projected win probability (0-100) based on:
 * - Player comfort index from recorded GRID games
 * - Damage balance (AD/AP mix penalty if full AD)
 * - Hard engage & frontline threshold
 * - Synergy tag matches & counter-tag hits against enemy draft
 * - Side baseline winrate adjustment
 */
export function evaluateC9WinProbability(params: {
  c9Team: ProTeamProfile;
  opponentTeam: ProTeamProfile;
  c9Side: DraftSide;
  completedActions: CompletedDraftAction[];
}): {
  c9WinProb: number;
  breakdown: {
    comfortEdge: number;
    synergyEdge: number;
    counterEdge: number;
    compBalanceEdge: number;
  };
} {
  const { c9Team, opponentTeam, c9Side, completedActions } = params;
  const oppSide: DraftSide = c9Side === "BLUE" ? "RED" : "BLUE";

  const c9Picks = completedActions
    .filter((a) => a.action === "PICK" && a.side === c9Side)
    .map((a) => a.championId);
  const oppPicks = completedActions
    .filter((a) => a.action === "PICK" && a.side === oppSide)
    .map((a) => a.championId);

  if (c9Picks.length === 0 && oppPicks.length === 0) {
    const base = c9Side === "BLUE" ? 51.8 : 49.4;
    return {
      c9WinProb: base,
      breakdown: { comfortEdge: 0, synergyEdge: 0, counterEdge: 0, compBalanceEdge: 0 },
    };
  }

  const c9RoleMap = resolveFilledRolesForSide(c9Picks, c9Team);
  const oppRoleMap = resolveFilledRolesForSide(oppPicks, opponentTeam);

  const avgComfort = (team: ProTeamProfile, picks: string[], roleMap: Record<string, Role>) => {
    if (picks.length === 0) return 75;
    let total = 0;
    for (const cid of picks) {
      const role = roleMap[cid] ?? CHAMPION_BY_ID[cid]?.primaryRole ?? "MID";
      const stat = team.roster[role].championPool.find((p) => p.championId === cid);
      total += stat ? stat.comfortScore : 66;
    }
    return total / picks.length;
  };

  const c9Comfort = avgComfort(c9Team, c9Picks, c9RoleMap);
  const oppComfort = avgComfort(opponentTeam, oppPicks, oppRoleMap);
  const comfortEdge = Number(((c9Comfort - oppComfort) * 0.35).toFixed(1));

  const calcSynergy = (picks: string[]) => {
    const tagCounts: Record<string, number> = {};
    for (const cid of picks) {
      for (const tag of CHAMPION_BY_ID[cid]?.synergyTags ?? []) {
        tagCounts[tag] = (tagCounts[tag] ?? 0) + 1;
      }
    }
    return Object.values(tagCounts)
      .filter((n) => n >= 2)
      .reduce((acc, n) => acc + (n - 1) * 1.8, 0);
  };

  const synergyEdge = Number((calcSynergy(c9Picks) - calcSynergy(oppPicks)).toFixed(1));

  const calcCounterScore = (myPicks: string[], theirPicks: string[]) => {
    const theirTags = new Set<string>();
    for (const tid of theirPicks) {
      const m = CHAMPION_BY_ID[tid];
      if (!m) continue;
      m.synergyTags.forEach((t) => theirTags.add(t));
      theirTags.add(m.archetype);
    }
    let hits = 0;
    for (const mid of myPicks) {
      for (const ct of CHAMPION_BY_ID[mid]?.counterTags ?? []) {
        if (theirTags.has(ct)) hits += 1.7;
      }
    }
    return hits;
  };

  const counterEdge = Number(
    (calcCounterScore(c9Picks, oppPicks) - calcCounterScore(oppPicks, c9Picks)).toFixed(1)
  );

  const calcBalance = (picks: string[]) => {
    if (picks.length < 3) return 0;
    const metas = picks.map((id) => CHAMPION_BY_ID[id]).filter(Boolean);
    const hasAP = metas.some((m) => m.damageType === "AP" || m.damageType === "MIXED");
    const hasAD = metas.some((m) => m.damageType === "AD" || m.damageType === "MIXED");
    const maxEngage = Math.max(...metas.map((m) => m.engageScore), 0);
    let score = 0;
    if (hasAP && hasAD) score += 2.2;
    else score -= 3.5; // heavy armor/MR stack punishment
    if (maxEngage >= 8) score += 1.8;
    else if (picks.length === 5 && maxEngage < 6) score -= 2.5;
    return score;
  };

  const compBalanceEdge = Number(
    (calcBalance(c9Picks) - calcBalance(oppPicks)).toFixed(1)
  );

  const sideBonus = c9Side === "BLUE" ? 1.4 : -0.4;
  const raw = 50 + sideBonus + comfortEdge + synergyEdge + counterEdge + compBalanceEdge;
  const clamped = Math.max(18, Math.min(86, Number(raw.toFixed(1))));

  return {
    c9WinProb: clamped,
    breakdown: {
      comfortEdge,
      synergyEdge,
      counterEdge,
      compBalanceEdge,
    },
  };
}
