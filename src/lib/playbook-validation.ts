import { CHAMPION_BY_ID } from "@/data/champions";
import { ALL_PRO_TEAMS, CLOUD9_PROFILE } from "@/data/team-profiles";
import {
  resolveFilledRolesForSide,
  RIOT_TOURNAMENT_DRAFT_SEQUENCE,
  teamLocksFromGames,
} from "@/engine/fearless-rules";
import {
  CompletedDraftAction,
  DraftSide,
  FearlessRule,
  SavedFearlessPlaybook,
  SeriesGameRecord,
  SeriesLength,
} from "@/types/esports";

const MAX_TITLE = 120;
const MAX_NOTES = 600;

function isSide(value: unknown): value is DraftSide {
  return value === "BLUE" || value === "RED";
}

function championList(value: unknown, max: number): string[] | null {
  if (!Array.isArray(value) || value.length > max) return null;
  const ids = value.filter(
    (id): id is string => typeof id === "string" && Boolean(CHAMPION_BY_ID[id])
  );
  if (ids.length !== value.length || new Set(ids).size !== ids.length) return null;
  return ids;
}

/** Rebuilds the 20-step draft from an ordered champion list. */
export function rebuildDraftActions(
  championIds: string[],
  c9Side: DraftSide,
  opponentTeamId: string
): CompletedDraftAction[] {
  const opponent = ALL_PRO_TEAMS[opponentTeamId];
  const actions: CompletedDraftAction[] = championIds.map((championId, index) => ({
    ...RIOT_TOURNAMENT_DRAFT_SEQUENCE[index],
    championId,
  }));
  for (const side of ["BLUE", "RED"] as const) {
    const picks = actions
      .filter((a) => a.action === "PICK" && a.side === side)
      .map((a) => a.championId);
    const roles = resolveFilledRolesForSide(
      picks,
      side === c9Side ? CLOUD9_PROFILE : opponent
    );
    for (const action of actions) {
      if (action.action === "PICK" && action.side === side) {
        action.assignedRole = roles[action.championId];
      }
    }
  }
  return actions;
}

function sanitizeGame(value: unknown, gameNumber: number): SeriesGameRecord | null {
  if (!value || typeof value !== "object") return null;
  const game = value as Record<string, unknown>;
  if (!isSide(game.c9Side)) return null;
  const bluePicks = championList(game.bluePicks, 5);
  const redPicks = championList(game.redPicks, 5);
  const blueBans = championList(game.blueBans, 5);
  const redBans = championList(game.redBans, 5);
  if (!bluePicks || !redPicks || !blueBans || !redBans) return null;
  const winner =
    typeof game.actualWinnerTeamId === "string" && ALL_PRO_TEAMS[game.actualWinnerTeamId]
      ? game.actualWinnerTeamId
      : undefined;
  const estimate =
    typeof game.projectedC9WinProb === "number" && Number.isFinite(game.projectedC9WinProb)
      ? Math.max(0, Math.min(100, game.projectedC9WinProb))
      : undefined;
  return {
    gameNumber,
    c9Side: game.c9Side,
    bluePicks,
    redPicks,
    blueBans,
    redBans,
    actualWinnerTeamId: winner,
    projectedC9WinProb: estimate,
    keyTakeaway: winner
      ? `Recorded Game ${gameNumber}: ${ALL_PRO_TEAMS[winner].name} won.`
      : `Practice draft for Game ${gameNumber}.`,
  };
}

/**
 * Validates untrusted playbook input (API body, share-link token or database
 * row). Returns a normalized playbook, or null when anything is malformed.
 * Fearless locks are always re-derived from the completed games.
 */
export function sanitizePlaybook(input: unknown): SavedFearlessPlaybook | null {
  if (!input || typeof input !== "object") return null;
  const raw = input as Record<string, unknown>;

  const opponentTeamId = raw.opponentTeamId;
  if (
    typeof opponentTeamId !== "string" ||
    !ALL_PRO_TEAMS[opponentTeamId] ||
    opponentTeamId === CLOUD9_PROFILE.id
  ) {
    return null;
  }
  if (!isSide(raw.c9Side)) return null;
  const currentGameNumber = raw.currentGameNumber;
  if (
    typeof currentGameNumber !== "number" ||
    !Number.isInteger(currentGameNumber) ||
    currentGameNumber < 1
  ) {
    return null;
  }
  const seriesLength: SeriesLength =
    raw.seriesLength === 1 || raw.seriesLength === 3 ? raw.seriesLength : 5;
  const fearlessRule: FearlessRule = raw.fearlessRule === "OWN" ? "OWN" : "BOTH";
  if (currentGameNumber > seriesLength) return null;

  const rawGames = Array.isArray(raw.completedGames) ? raw.completedGames : [];
  if (rawGames.length !== currentGameNumber - 1) return null;
  const completedGames: SeriesGameRecord[] = [];
  for (let index = 0; index < rawGames.length; index += 1) {
    const game = sanitizeGame(rawGames[index], index + 1);
    if (!game) return null;
    completedGames.push(game);
  }
  const fearlessLockedChampions = Array.from(
    new Set(completedGames.flatMap((game) => [...game.bluePicks, ...game.redPicks]))
  );

  const rawActions = Array.isArray(raw.activeDraftActions) ? raw.activeDraftActions : [];
  const activeIds = championList(
    rawActions.map((action) =>
      typeof action === "string"
        ? action
        : (action as { championId?: unknown } | null)?.championId
    ),
    RIOT_TOURNAMENT_DRAFT_SEQUENCE.length
  );
  if (!activeIds) return null;
  if (fearlessRule === "BOTH") {
    if (activeIds.some((id) => fearlessLockedChampions.includes(id))) return null;
  } else {
    // Under OWN a champion locked for one team may still be picked by the other.
    const locks = teamLocksFromGames(completedGames, []);
    const draft = rebuildDraftActions(activeIds, raw.c9Side, opponentTeamId);
    const blocked = draft.some(
      (a) => a.action === "PICK" && (a.side === raw.c9Side ? locks.c9 : locks.opp).includes(a.championId)
    );
    if (blocked) return null;
  }

  const text = (value: unknown, max: number) =>
    typeof value === "string" ? value.trim().slice(0, max) : "";
  const slug = text(raw.slug, 40).replace(/[^a-zA-Z0-9_-]/g, "");
  const createdAt =
    typeof raw.createdAt === "string" && !Number.isNaN(Date.parse(raw.createdAt))
      ? raw.createdAt
      : new Date().toISOString();

  return {
    slug: slug || "shared",
    title:
      text(raw.title, MAX_TITLE) ||
      `C9 vs ${ALL_PRO_TEAMS[opponentTeamId].acronym} · Game ${currentGameNumber}`,
    opponentTeamId,
    c9Side: raw.c9Side,
    currentGameNumber,
    seriesLength,
    fearlessRule,
    fearlessLockedChampions,
    completedGames,
    activeDraftActions: rebuildDraftActions(activeIds, raw.c9Side, opponentTeamId),
    coachNotes: text(raw.coachNotes, MAX_NOTES),
    createdAt,
  };
}
