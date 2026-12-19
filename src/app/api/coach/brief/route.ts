import { NextRequest, NextResponse } from "next/server";
import { CLOUD9_PROFILE } from "@/data/team-profiles";
import { CHAMPION_BY_ID } from "@/data/champions";
import { analyzeOpponentPoolStarvation } from "@/engine/domino-starvation";
import { evaluateC9WinProbability, lockedForTeam, teamLocksFromGames } from "@/engine/fearless-rules";
import { sanitizePlaybook } from "@/lib/playbook-validation";
import { ALL_PRO_TEAMS } from "@/data/team-profiles";

const ROLE_NAME = { TOP: "top", JNG: "jungle", MID: "mid", BOT: "bot", SUP: "support" } as const;

/**
 * Deterministic coach summary. Everything is computed on this server from the
 * bundled aggregates; nothing is sent to a third-party model.
 */
export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Request body must be JSON." }, { status: 400 });
  }

  const state = sanitizePlaybook({
    ...body,
    activeDraftActions: body?.completedActions,
  });
  if (!state) {
    return NextResponse.json({ error: "Draft state is incomplete or invalid." }, { status: 400 });
  }

  const opponent = ALL_PRO_TEAMS[state.opponentTeamId];
  const reports = analyzeOpponentPoolStarvation({
    opponentTeam: opponent,
    fearlessLockedChampions: lockedForTeam(
      state.fearlessRule ?? "BOTH",
      state.fearlessLockedChampions,
      teamLocksFromGames(state.completedGames, state.fearlessLockedChampions),
      "opp",
      "PICK"
    ),
    completedActions: state.activeDraftActions,
  });
  const estimate = evaluateC9WinProbability({
    c9Team: CLOUD9_PROFILE,
    opponentTeam: opponent,
    c9Side: state.c9Side,
    completedActions: state.activeDraftActions,
  });

  const name = (id: string) => CHAMPION_BY_ID[id]?.name ?? id;
  const lines: string[] = [];

  lines.push(
    `Game ${state.currentGameNumber}, Cloud9 on ${state.c9Side === "BLUE" ? "Blue" : "Red"} side vs ${opponent.name}. ` +
      `${state.fearlessLockedChampions.length} champions are Fearless-locked.`
  );

  const thin = [...reports]
    .filter((r) => r.starvationSeverity !== "HEALTHY")
    .sort((a, b) => a.availablePool.length - b.availablePool.length);
  if (thin.length > 0) {
    lines.push(
      "Thinnest opponent pools: " +
        thin
          .slice(0, 3)
          .map((r) =>
            r.bestAvailable
              ? `${r.playerHandle} (${ROLE_NAME[r.role]}) has ${r.availablePool.length} recorded champion${r.availablePool.length === 1 ? "" : "s"} left, best ${name(r.bestAvailable.championId)} ${r.bestAvailable.wins}-${r.bestAvailable.games - r.bestAvailable.wins}`
              : `${r.playerHandle} (${ROLE_NAME[r.role]}) has none left`
          )
          .join("; ") +
        "."
    );
  } else {
    lines.push("Every opponent role still has several recorded champions available.");
  }

  const target = [...reports]
    .filter((r) => r.recommendedBurnChampionId)
    .sort((a, b) => b.cliffDropDelta - a.cliffDropDelta)[0];
  if (target?.bestAvailable) {
    lines.push(
      `Biggest single removal: ${name(target.bestAvailable.championId)} from ${target.playerHandle} ` +
        `(${target.cliffDropDelta} comfort points down to ${target.secondAvailable ? name(target.secondAvailable.championId) : "nothing recorded"}).`
    );
  }

  lines.push(
    `${opponent.acronym} tendencies over ${opponent.draftGamesRecorded} recorded drafts: most common Phase-1 bans ` +
      `${opponent.fingerprint.firstPhaseBanCounts.slice(0, 3).map((b) => `${name(b.championId)} (${b.count})`).join(", ")}; ` +
      `last pick most often goes to ${ROLE_NAME[opponent.fingerprint.r5CounterRoleBias]}.`
  );

  lines.push(
    `Draft estimate: ${Math.round(estimate.c9WinProb)}% for Cloud9. This is an uncalibrated heuristic, not a win probability.`
  );

  return NextResponse.json({
    source: "Computed locally from GRID aggregates",
    briefing: lines.join("\n\n"),
  });
}
