import { CHAMPION_BY_ID, PRO_CHAMPIONS } from "@/data/champions";
import {
  CompletedDraftAction,
  DraftSide,
  DraftStepSpec,
  ProTeamProfile,
  Role,
} from "@/types/esports";
import {
  getCurrentDraftStep,
  getUnavailableChampionSet,
  getUnfilledRolesForSide,
  resolveLineupRoles,
} from "./fearless-rules";
import { analyzeOpponentPoolStarvation } from "./domino-starvation";

export interface DraftRecommendation {
  championId: string;
  role: Role;
  score: number;
  headline: string;
  rationale: string;
  tags: string[];
}

/**
 * Simulated opponent turn. A rule-based heuristic that uses the team's recorded
 * GRID tendencies (Phase-1 ban targets, Blue first picks, champion pairs,
 * last-pick role) and player pools. It is not a trained or validated model.
 */
export function computeOpponentCloneDecision(params: {
  opponentTeam: ProTeamProfile;
  c9Team: ProTeamProfile;
  opponentSide: DraftSide;
  fearlessLockedChampions: string[];
  completedActions: CompletedDraftAction[];
}): { championId: string; assignedRole?: Role; reasoning: string } {
  const {
    opponentTeam,
    c9Team,
    opponentSide,
    fearlessLockedChampions,
    completedActions,
  } = params;

  const step = getCurrentDraftStep(completedActions);
  if (!step) {
    throw new Error("Draft already finished — Opponent Clone cannot act.");
  }

  const c9Side: DraftSide = opponentSide === "BLUE" ? "RED" : "BLUE";
  const unavailable = getUnavailableChampionSet(
    fearlessLockedChampions,
    completedActions,
    step.action
  );

  const oppPicked = completedActions
    .filter((a) => a.action === "PICK" && a.side === opponentSide)
    .map((a) => a.championId);
  const c9Picked = completedActions
    .filter((a) => a.action === "PICK" && a.side === c9Side)
    .map((a) => a.championId);

  // ==================== BAN DECISION ====================
  if (step.action === "BAN") {
    const c9UnfilledRoles = getUnfilledRolesForSide(c9Picked, c9Team);

    let bestBanId = "";
    let bestBanScore = -Infinity;
    let bestReason = "";

    for (const champ of PRO_CHAMPIONS) {
      if (unavailable.has(champ.id)) continue;

      let score = 0;
      const reasons: string[] = [];

      // Most frequent recorded Phase-1 bans
      if (step.phase === "BAN_PHASE_1") {
        const idx = opponentTeam.fingerprint.firstPhaseBanTargets.indexOf(champ.id);
        if (idx !== -1) {
          score += 48 - idx * 6;
          const count = opponentTeam.fingerprint.firstPhaseBanCounts[idx]?.count;
          reasons.push(
            `Frequent ${opponentTeam.acronym} Phase-1 ban (${count} of ${opponentTeam.draftGamesRecorded} recorded drafts)`
          );
        }
      }

      // Target Cloud9 unfilled roles & high-comfort signature picks!
      for (const role of c9UnfilledRoles) {
        const c9Player = c9Team.roster[role];
        const stat = c9Player.championPool.find((p) => p.championId === champ.id);
        if (stat) {
          const threat = stat.comfortScore * 0.55 + (stat.isSignature ? 16 : 0);
          if (threat > 40) {
            score += threat;
            reasons.push(
              `Denies ${c9Player.handle}'s ${champ.name} (${stat.wins}-${stat.games - stat.wins} in ${stat.games} games)`
            );
          }
        }
      }

      // Avoid banning opponent's own top B1 priority if opponent is Blue side in Phase 1
      if (
        step.phase === "BAN_PHASE_1" &&
        opponentSide === "BLUE" &&
        opponentTeam.fingerprint.b1PriorityPicks[0] === champ.id
      ) {
        score -= 40;
      }

      if (score > bestBanScore) {
        bestBanScore = score;
        bestBanId = champ.id;
        bestReason =
          reasons[0] ??
          `${opponentTeam.acronym} removes ${champ.name} (catalog fallback, no recorded tendency)`;
      }
    }

    return {
      championId: bestBanId,
      reasoning: `${opponentTeam.acronym} banned ${CHAMPION_BY_ID[bestBanId]?.name ?? bestBanId} (${step.slotLabel}): ${bestReason}.`,
    };
  }

  // ==================== PICK DECISION ====================
  const oppUnfilledRoles = getUnfilledRolesForSide(oppPicked, opponentTeam);

  // Respect R5 Counter-Pick Reservation until the final pick (step 19 or opponent's last pick)
  const isOpponentFinalPick = oppPicked.length === 4;
  const candidateRoles =
    !isOpponentFinalPick &&
    oppUnfilledRoles.length > 1 &&
    oppUnfilledRoles.includes(opponentTeam.fingerprint.r5CounterRoleBias)
      ? oppUnfilledRoles.filter(
          (r) => r !== opponentTeam.fingerprint.r5CounterRoleBias
        )
      : oppUnfilledRoles;

  let bestPickId = "";
  let bestRole: Role = candidateRoles[0] ?? "MID";
  let bestPickScore = -Infinity;
  let bestPickReason = "";

  for (const role of candidateRoles) {
    const player = opponentTeam.roster[role];

    // The player's recorded pool first, plus catalog champions for that role
    const roleMetaChamps = PRO_CHAMPIONS.filter(
      (c) =>
        c.roles.includes(role) ||
        player.championPool.some((p) => p.championId === c.id)
    );

    for (const champ of roleMetaChamps) {
      if (unavailable.has(champ.id)) continue;

      const stat = player.championPool.find((p) => p.championId === champ.id);
      let score = stat ? stat.comfortScore : 42; // 42 = off-comfort emergency fallback!
      const reasons: string[] = [];

      if (stat) {
        reasons.push(
          `${player.handle} ${stat.wins}-${stat.games - stat.wins} in ${stat.games} recorded ${stat.games === 1 ? "game" : "games"}`
        );
      } else {
        reasons.push(
          `no recorded games for ${player.handle}; pool is exhausted`
        );
      }

      // Blue B1 Priority Boost
      if (
        step.slotLabel === "B1" &&
        opponentTeam.fingerprint.b1PriorityPicks.includes(champ.id)
      ) {
        score += 24;
        reasons.unshift(`frequent ${opponentTeam.acronym} Blue first pick`);
      }

      // Phase 1 blind-pick role preference
      if (
        step.phase === "PICK_PHASE_1" &&
        opponentTeam.fingerprint.blindPickRoles.includes(role)
      ) {
        score += 9;
      }

      // Signature duo combo check with already-picked teammate
      for (const [cA, cB] of opponentTeam.fingerprint.signatureCombos) {
        if (
          (champ.id === cA && oppPicked.includes(cB)) ||
          (champ.id === cB && oppPicked.includes(cA))
        ) {
          score += 22;
          reasons.unshift(
            `completes the recorded ${CHAMPION_BY_ID[cA]?.name} + ${CHAMPION_BY_ID[cB]?.name} pairing`
          );
        }
      }

      // Damage balance awareness in Phase 2
      if (oppPicked.length >= 3) {
        const existingMetas = oppPicked.map((id) => CHAMPION_BY_ID[id]).filter(Boolean);
        const apCount = existingMetas.filter((m) => m.damageType === "AP").length;
        const adCount = existingMetas.filter((m) => m.damageType === "AD").length;
        if (apCount === 0 && champ.damageType === "AP") score += 14;
        if (adCount === 0 && champ.damageType === "AD") score += 14;
      }

      if (score > bestPickScore) {
        bestPickScore = score;
        bestPickId = champ.id;
        bestRole = role;
        bestPickReason = reasons.slice(0, 2).join(" • ");
      }
    }
  }

  return {
    championId: bestPickId,
    assignedRole: bestRole,
    reasoning: `${opponentTeam.acronym} picked ${CHAMPION_BY_ID[bestPickId]?.name ?? bestPickId} for ${opponentTeam.roster[bestRole].handle} (${step.slotLabel}): ${bestPickReason}.`,
  };
}

/**
 * Ranks up to four ban or pick options for Cloud9's turn from recorded player
 * pools, catalog synergy/counter tags and Fearless pool pressure. Heuristic
 * scores, not validated win-rate lift.
 */
/** Points added to a recommendation score. Defaults are the hand-set values the app shipped with. */
export interface PickWeights {
  signature: number; // the player's most played champions
  popularity: number; // scales with games played relative to the player's most played champion
  denialBase: number;
  denialDrop: number; // per point of comfort drop the opponent suffers
  synergyPer: number; // per synergy hit, at most two count
  counterPer: number; // per counter hit, at most two count
}

export const DEFAULT_PICK_WEIGHTS: PickWeights = {
  signature: 6,
  popularity: 0,
  denialBase: 10,
  denialDrop: 0.4,
  synergyPer: 4,
  counterPer: 4,
};

export function getC9TacticalRecommendations(params: {
  c9Team: ProTeamProfile;
  opponentTeam: ProTeamProfile;
  c9Side: DraftSide;
  currentGameNumber: number;
  fearlessLockedChampions: string[];
  /** Locks that apply to the opponent's pool when they differ from Cloud9's (the OWN rule). */
  opponentLockedChampions?: string[];
  completedActions: CompletedDraftAction[];
  weights?: Partial<PickWeights>;
}): DraftRecommendation[] {
  const w: PickWeights = { ...DEFAULT_PICK_WEIGHTS, ...params.weights };
  const {
    c9Team,
    opponentTeam,
    c9Side,
    fearlessLockedChampions,
    opponentLockedChampions = fearlessLockedChampions,
    completedActions,
  } = params;

  const step: DraftStepSpec | null = getCurrentDraftStep(completedActions);
  if (!step || step.side !== c9Side) return [];

  const oppSide: DraftSide = c9Side === "BLUE" ? "RED" : "BLUE";
  const unavailable = getUnavailableChampionSet(
    fearlessLockedChampions,
    completedActions,
    step.action
  );

  const c9Picked = completedActions
    .filter((a) => a.action === "PICK" && a.side === c9Side)
    .map((a) => a.championId);
  const oppPicked = completedActions
    .filter((a) => a.action === "PICK" && a.side === oppSide)
    .map((a) => a.championId);

  const starvationReports = analyzeOpponentPoolStarvation({
    opponentTeam,
    fearlessLockedChampions: opponentLockedChampions,
    completedActions,
  });

  const burnTargets = new Map<string, { handle: string; drop: number }>();
  for (const rep of starvationReports) {
    if (rep.recommendedBurnChampionId && rep.cliffDropDelta >= 10) {
      burnTargets.set(rep.recommendedBurnChampionId, {
        handle: rep.playerHandle,
        drop: rep.cliffDropDelta,
      });
    }
  }

  // Recommend Bans for C9
  if (step.action === "BAN") {
    const oppUnfilled = getUnfilledRolesForSide(oppPicked, opponentTeam);
    const recs: DraftRecommendation[] = [];

    for (const role of oppUnfilled) {
      const oppPlayer = opponentTeam.roster[role];
      for (const stat of oppPlayer.championPool) {
        if (unavailable.has(stat.championId)) continue;
        const meta = CHAMPION_BY_ID[stat.championId];
        if (!meta) continue;

        let score = stat.comfortScore * 0.85 + (stat.isSignature ? 12 : 0);
        const tags: string[] = [`Target ${oppPlayer.handle}`];

        const rep = starvationReports.find((r) => r.role === role);
        if (rep && rep.bestAvailable?.championId === stat.championId && rep.cliffDropDelta >= 14) {
          score += rep.cliffDropDelta * 0.75;
          tags.push(`-${rep.cliffDropDelta} comfort drop`);
        }

        recs.push({
          championId: stat.championId,
          role,
          score: Math.round(score),
          headline: `Ban ${oppPlayer.handle}'s ${meta.name}`,
          rationale: `${oppPlayer.handle} is ${stat.wins}-${stat.games - stat.wins} on ${meta.name} in ${stat.games} recorded ${stat.games === 1 ? "game" : "games"}.`,
          tags,
        });
      }
    }

    // A late-series draft may exhaust every recorded comfort pick. Continue
    // with legal catalog candidates rather than leaving the draft stuck.
    if (recs.length === 0) {
      for (const champion of PRO_CHAMPIONS) {
        if (unavailable.has(champion.id)) continue;
        const role = champion.roles.find((candidate) => oppUnfilled.includes(candidate));
        if (!role) continue;
        recs.push({
          championId: champion.id,
          role,
          score: champion.earlyPrio + champion.skirmishPower,
          headline: `Deny ${champion.name}`,
          rationale: "Catalog fallback: the opponent has no recorded champions left for their open roles.",
          tags: ["No recorded games"],
        });
      }
    }
    return recs.sort((a, b) => b.score - a.score).slice(0, 4);
  }

  // Recommend Picks for C9
  const recs: DraftRecommendation[] = [];

  for (const meta of PRO_CHAMPIONS) {
    if (unavailable.has(meta.id)) continue;

    // Only suggest champions that leave every Cloud9 pick with a sensible role.
    const lineup = resolveLineupRoles([...c9Picked, meta.id], c9Team);
    if (lineup.weakest <= 0) continue;
    const role = lineup.assignment[meta.id];
    const c9Player = c9Team.roster[role];
    const stat = c9Player.championPool.find((p) => p.championId === meta.id);

    // A champion the player has never been recorded on starts well below any
    // pool champion, so it only surfaces once the recorded pool runs dry.
    let score = stat ? stat.comfortScore : 45;
    const tags: string[] = [c9Player.handle];
    const notes: string[] = [];

    if (stat) {
      notes.push(
        `${c9Player.handle} is ${stat.wins}-${stat.games - stat.wins} on ${meta.name} in ${stat.games} recorded ${stat.games === 1 ? "game" : "games"}`
      );
      if (stat.isSignature) {
        score += w.signature;
        tags.push("Most played");
      }
      if (w.popularity > 0) {
        const maxGames = Math.max(1, ...c9Player.championPool.map((p) => p.games));
        score += w.popularity * (stat.games / maxGames);
      }
    } else {
      notes.push(`${c9Player.handle} has no recorded games on ${meta.name}`);
      tags.push("No recorded games");
    }

    // Fearless denial: taking a champion the opponent leans on. It only counts
    // in full when the Cloud9 player actually plays the champion.
    const burn = burnTargets.get(meta.id);
    if (burn) {
      score += stat ? w.denialBase + burn.drop * w.denialDrop : 4;
      tags.push(`Denies ${burn.handle}`);
      notes.push(
        `also removes ${burn.handle}'s best remaining pick (-${burn.drop} comfort)`
      );
    }

    // Synergy with existing C9 picks (capped)
    let synHits = 0;
    for (const pickedId of c9Picked) {
      const pMeta = CHAMPION_BY_ID[pickedId];
      if (!pMeta) continue;
      synHits += meta.synergyTags.filter((t) => pMeta.synergyTags.includes(t)).length;
    }
    if (synHits > 0) {
      score += Math.min(synHits, 2) * w.synergyPer;
      tags.push("Synergy");
    }

    // Counter value vs locked enemy picks (capped)
    let counterHits = 0;
    for (const enemyId of oppPicked) {
      const eMeta = CHAMPION_BY_ID[enemyId];
      if (!eMeta) continue;
      if (
        meta.counterTags.some(
          (ct) => eMeta.synergyTags.includes(ct) || eMeta.archetype === ct
        )
      ) {
        counterHits++;
      }
    }
    if (counterHits > 0) {
      score += Math.min(counterHits, 2) * w.counterPer;
      tags.push("Counter");
    }

    recs.push({
      championId: meta.id,
      role,
      score: Math.round(score),
      headline: `${meta.name} for ${c9Player.handle}`,
      rationale: `${notes.join("; ")}.`,
      tags: tags.slice(0, 3),
    });
  }

  // Deduplicate flex picks keeping highest-scoring role assignment
  const unique = new Map<string, DraftRecommendation>();
  for (const r of recs.sort((a, b) => b.score - a.score)) {
    if (!unique.has(r.championId)) {
      unique.set(r.championId, r);
    }
  }
  return Array.from(unique.values()).slice(0, 4);
}
