import { SavedFearlessPlaybook } from "@/types/esports";
import { sanitizePlaybook } from "@/lib/playbook-validation";

/**
 * Compact URL-safe token so a playbook link works without a database.
 * Only champion IDs, sides and results are stored; draft steps, roles and
 * Fearless locks are rebuilt and validated on decode.
 */
interface CompactPlaybook {
  v: 2;
  t: string;
  o: string;
  c: "B" | "R";
  g: number;
  // [c9Side, bluePicks, redPicks, blueBans, redBans, winnerTeamId | 0, estimate | 0]
  cg: Array<["B" | "R", string, string, string, string, string | 0, number | 0]>;
  a: string;
  n: string;
  /** Series length, only written when it is not 5. */
  s?: 1 | 3;
  /** Fearless rule, only written for "OWN". */
  r?: "O";
}

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(token: string): string {
  const base64 = token.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64 + "=".repeat((4 - (base64.length % 4)) % 4));
  return new TextDecoder().decode(Uint8Array.from(binary, (char) => char.charCodeAt(0)));
}

export function encodePlaybookToken(playbook: SavedFearlessPlaybook): string {
  const compact: CompactPlaybook = {
    v: 2,
    t: playbook.title,
    o: playbook.opponentTeamId,
    c: playbook.c9Side === "BLUE" ? "B" : "R",
    g: playbook.currentGameNumber,
    cg: playbook.completedGames.map((game) => [
      game.c9Side === "BLUE" ? "B" : "R",
      game.bluePicks.join(","),
      game.redPicks.join(","),
      game.blueBans.join(","),
      game.redBans.join(","),
      game.actualWinnerTeamId ?? 0,
      game.projectedC9WinProb ?? 0,
    ]),
    a: playbook.activeDraftActions.map((action) => action.championId).join(","),
    n: playbook.coachNotes,
    ...(playbook.seriesLength === 1 || playbook.seriesLength === 3 ? { s: playbook.seriesLength } : {}),
    ...(playbook.fearlessRule === "OWN" ? { r: "O" as const } : {}),
  };
  return toBase64Url(JSON.stringify(compact));
}

export function decodePlaybookToken(token: string): SavedFearlessPlaybook | null {
  try {
    if (token.length > 8000) return null;
    const parsed = JSON.parse(fromBase64Url(token)) as Partial<CompactPlaybook>;
    if (parsed.v !== 2 || !Array.isArray(parsed.cg)) return null;
    const list = (value: unknown) =>
      typeof value === "string" && value.length > 0 ? value.split(",") : [];
    return sanitizePlaybook({
      slug: "shared",
      title: parsed.t,
      opponentTeamId: parsed.o,
      c9Side: parsed.c === "B" ? "BLUE" : parsed.c === "R" ? "RED" : undefined,
      currentGameNumber: parsed.g,
      seriesLength: parsed.s,
      fearlessRule: parsed.r === "O" ? "OWN" : "BOTH",
      completedGames: parsed.cg.map((game) =>
        Array.isArray(game)
          ? {
              c9Side: game[0] === "B" ? "BLUE" : game[0] === "R" ? "RED" : undefined,
              bluePicks: list(game[1]),
              redPicks: list(game[2]),
              blueBans: list(game[3]),
              redBans: list(game[4]),
              actualWinnerTeamId: game[5] || undefined,
              projectedC9WinProb: game[6] || undefined,
            }
          : null
      ),
      activeDraftActions: list(parsed.a),
      coachNotes: parsed.n,
    });
  } catch {
    return null;
  }
}
