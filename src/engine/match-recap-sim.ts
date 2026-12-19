import { CHAMPION_BY_ID } from "@/data/champions";
import {
  DraftSide,
  MacroChoreographyReport,
  ProTeamProfile,
  Role,
} from "@/types/esports";

export type HeroActivityState =
  | "ALIVE"
  | "COMBAT"
  | "CLEARING_CAMP"
  | "RECALLING"
  | "DEAD";

export interface RecapKeyframe {
  t: number; // in-game seconds (0..840)
  x: number; // 0..100 minimap X
  y: number; // 0..100 minimap Y
  state?: HeroActivityState;
  snap?: boolean; // true = instant teleport (recall finish or death-to-fountain respawn!)
  label?: string;
}

export interface RecapFeedEvent {
  id: string;
  timeSec: number;
  timeLabel: string;
  type: "FIRST_BLOOD" | "KILL" | "OBJECTIVE" | "TOWER_PLATE" | "RECALL_ROAM";
  favorSide: "C9" | "OPPONENT";
  killerChampId?: string;
  killerHandle?: string;
  victimChampId?: string;
  victimHandle?: string;
  /** Objective or structure taken ("Dragon", "Voidgrub", "Turret Plate", ...), when type is OBJECTIVE or TOWER_PLATE. */
  objective?: string;
  x: number;
  y: number;
  headline: string;
}

export interface HeroFrameSnapshot {
  key: string;
  isC9: boolean;
  side: DraftSide;
  role: Role;
  handle: string;
  championId: string;
  championName: string;
  isLockedInDraft: boolean;
  x: number;
  y: number;
  state: HeroActivityState;
  respawnRemainingSec: number;
  activityTag?: string;
}

export interface MatchRecapTimeline {
  durationSec: number; // 840s (14:00)
  tracks: Record<string, RecapKeyframe[]>; // key: `${side}_${role}`
  events: RecapFeedEvent[];
  campMarkers: Array<{
    id: string;
    name: string;
    x: number;
    y: number;
    clearedWindows: Array<[number, number]>; // [clearedAtSec, respawnAtSec]
  }>;
}

const FOUNTAIN: Record<DraftSide, [number, number]> = {
  BLUE: [8.5, 91.5],
  RED: [91.5, 8.5],
};

function fmtTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

/**
 * Generates a complete, continuous 00:00–14:00 (0..840s) accelerated early-game
 * simulation modeled on GRID Series Event telemetry (base spawn -> river guard ->
 * camp-by-camp jungle clear -> ganks/eliminations -> death timer & fountain respawn ->
 * recall shopping -> Voidgrubs & Dragon skirmishes -> Bot-to-Mid rotation).
 */
export function generateMatchRecapTimeline(params: {
  macro: MacroChoreographyReport;
  c9Team: ProTeamProfile;
  opponentTeam: ProTeamProfile;
  c9Side: DraftSide;
  c9RoleToChamp: Partial<Record<Role, string>>;
  oppRoleToChamp: Partial<Record<Role, string>>;
  unavailableSet?: Set<string>;
}): MatchRecapTimeline {
  const {
    macro,
    c9Team,
    opponentTeam,
    c9Side,
    c9RoleToChamp,
    oppRoleToChamp,
    unavailableSet,
  } = params;

  const oppSide: DraftSide = c9Side === "BLUE" ? "RED" : "BLUE";
  const blueIsC9 = c9Side === "BLUE";
  const c9GrubFavored = macro.voidgrubControlProb >= 50;
  const c9DrakeFavored = macro.firstDragonControlProb >= 50;
  const laneSwap = macro.laneSwapAlertProb >= 60;

  const resolveChamp = (
    team: ProTeamProfile,
    role: Role,
    map: Partial<Record<Role, string>>
  ) => {
    const locked = map[role];
    if (locked) return locked;
    return (
      team.roster[role].championPool.find(
        (p) => !unavailableSet || !unavailableSet.has(p.championId)
      )?.championId ??
      team.roster[role].championPool[0]?.championId ??
      "Orianna"
    );
  };

  const getTeamInfo = (side: DraftSide) => {
    const isC9 = side === c9Side;
    const team = isC9 ? c9Team : opponentTeam;
    const map = isC9 ? c9RoleToChamp : oppRoleToChamp;
    return { isC9, team, map };
  };

  const tracks: Record<string, RecapKeyframe[]> = {};

  // ==================== BLUE SIDE TRACKS (Base @ 8.5, 91.5) ====================
  const [bx, by] = FOUNTAIN.BLUE;
  tracks.BLUE_TOP = [
    { t: 0, x: bx, y: by, label: "Spawn" },
    { t: 15, x: 11, y: 78 },
    { t: 48, x: 16, y: 38, label: "Top river watch" },
    { t: 95, x: 13, y: 25, label: "Laning" },
    { t: 160, x: 15, y: 21, state: "COMBAT", label: "Trading" },
    // 04:15 Top gank/dive! If Red wins topside or lane swap happens, Blue Top takes pressure or gets ganked
    ...(c9GrubFavored === blueIsC9
      ? [
          { t: 250, x: 19, y: 17, state: "COMBAT" as const, label: "All-in!" },
          { t: 270, x: 16, y: 22, state: "RECALLING" as const, label: "Recall" },
          { t: 278, x: bx, y: by, snap: true, label: "Buy items" },
          { t: 315, x: 13, y: 52 },
        ]
      : [
          { t: 248, x: 14, y: 24, state: "COMBAT" as const },
          { t: 256, x: 14, y: 24, state: "DEAD" as const, label: "Eliminated" },
          { t: 274, x: bx, y: by, snap: true, label: "Respawned" },
          { t: 318, x: 13, y: 48 },
        ]),
    { t: 355, x: 24, y: 25, state: "COMBAT", label: "Voidgrubs fight" },
    { t: 395, x: 15, y: 22, label: "Top wave" },
    { t: 540, x: 18, y: 18, state: "COMBAT", label: "Plate push" },
    { t: 610, x: 14, y: 25, state: "RECALLING", label: "Recall" },
    { t: 618, x: bx, y: by, snap: true, label: "Base" },
    { t: 665, x: 16, y: 21 },
    { t: 780, x: 21, y: 16, state: "COMBAT", label: "Top T1 siege" },
    { t: 840, x: 23, y: 15 },
  ];

  // Blue Jungler: Full 6-camp clear -> 03:30 Scuttle First Blood fight -> Recall to Base -> 06:00 Voidgrubs -> Camps -> 08:15 Dragon Fight -> Herald/Plates!
  tracks.BLUE_JNG = [
    { t: 0, x: bx, y: by, label: "Spawn" },
    { t: 18, x: 18, y: 76 },
    { t: 50, x: 30, y: 48, label: "River guard" },
    { t: 90, x: 26, y: 44, state: "CLEARING_CAMP", label: "Blue Buff" },
    { t: 118, x: 19, y: 39, state: "CLEARING_CAMP", label: "Gromp" },
    { t: 142, x: 27, y: 53, state: "CLEARING_CAMP", label: "Wolves" },
    { t: 168, x: 46, y: 63, state: "CLEARING_CAMP", label: "Raptors" },
    { t: 192, x: 52, y: 73, state: "CLEARING_CAMP", label: "Red Buff" },
    { t: 210, x: 65, y: 69, state: "COMBAT", label: "Scuttle Clash!" },
    ...(c9DrakeFavored === blueIsC9
      ? [
          { t: 224, x: 74, y: 79, state: "COMBAT" as const, label: "Bot Gank!" },
          { t: 242, x: 64, y: 78, state: "RECALLING" as const, label: "Recall" },
          { t: 250, x: bx, y: by, snap: true, label: "Shop" },
        ]
      : [
          { t: 222, x: 66, y: 70, state: "DEAD" as const, label: "Eliminated" },
          { t: 240, x: bx, y: by, snap: true, label: "Respawned" },
        ]),
    { t: 285, x: 24, y: 42, state: "CLEARING_CAMP", label: "Gromp clear" },
    { t: 335, x: 30, y: 31, state: "CLEARING_CAMP", label: "Voidgrubs" },
    { t: 365, x: 33, y: 29, state: "COMBAT", label: "Grub Skirmish!" },
    { t: 405, x: 46, y: 62, state: "CLEARING_CAMP", label: "Raptors" },
    { t: 455, x: 51, y: 72, state: "CLEARING_CAMP", label: "Red Buff" },
    { t: 490, x: 66, y: 71, state: "COMBAT", label: "Dragon Contest!" },
    ...(c9DrakeFavored === blueIsC9
      ? [
          { t: 515, x: 68, y: 70, state: "CLEARING_CAMP" as const, label: "Securing Drake" },
          { t: 535, x: 58, y: 76, state: "RECALLING" as const, label: "Recall" },
          { t: 543, x: bx, y: by, snap: true, label: "Shop" },
        ]
      : [
          { t: 508, x: 65, y: 72, state: "DEAD" as const, label: "Eliminated" },
          { t: 530, x: bx, y: by, snap: true, label: "Respawned" },
        ]),
    { t: 590, x: 27, y: 45, state: "CLEARING_CAMP", label: "Blue Quadrant" },
    { t: 665, x: 44, y: 52, label: "Mid Hover" },
    { t: 740, x: 33, y: 29, state: "COMBAT", label: "2nd Grubs / River" },
    { t: 810, x: 48, y: 47, state: "COMBAT", label: "Mid Plate Push" },
    { t: 840, x: 52, y: 44 },
  ];

  tracks.BLUE_MID = [
    { t: 0, x: bx, y: by, label: "Spawn" },
    { t: 16, x: 22, y: 78 },
    { t: 48, x: 43, y: 56, label: "Mid brush guard" },
    { t: 95, x: 46, y: 54, label: "Mid laning" },
    { t: 212, x: 56, y: 63, state: "COMBAT", label: "Rotate Scuttle!" },
    { t: 245, x: 46, y: 54 },
    { t: 310, x: 42, y: 58, state: "RECALLING", label: "Tempo Recall" },
    { t: 318, x: bx, y: by, snap: true, label: "Lost Chapter buy" },
    { t: 352, x: 38, y: 39, state: "COMBAT", label: "Grub Collapse!" },
    { t: 395, x: 47, y: 53 },
    { t: 492, x: 61, y: 65, state: "COMBAT", label: "Dragon Fight!" },
    { t: 540, x: 47, y: 53 },
    { t: 650, x: 43, y: 57, state: "RECALLING", label: "Recall" },
    { t: 658, x: bx, y: by, snap: true },
    { t: 710, x: 76, y: 86, label: "Bot Side-Wave Swap" },
    { t: 800, x: 82, y: 82, state: "COMBAT", label: "Bot Push" },
    { t: 840, x: 84, y: 78 },
  ];

  tracks.BLUE_BOT = [
    { t: 0, x: bx, y: by, label: "Spawn" },
    { t: 18, x: 26, y: 86 },
    { t: 52, x: 58, y: 72, label: "Tri-brush guard" },
    { t: 95, x: 76, y: 87, label: "Bot laning" },
    { t: 222, x: 82, y: 83, state: "COMBAT", label: "2v3 Bot Skirmish!" },
    { t: 310, x: 73, y: 88, state: "RECALLING", label: "Recall" },
    { t: 318, x: bx, y: by, snap: true, label: "BF Sword / Spike" },
    { t: 365, x: 77, y: 87, label: "Bot wave push" },
    { t: 490, x: 70, y: 75, state: "COMBAT", label: "Dragon Teamfight!" },
    ...(c9DrakeFavored !== blueIsC9
      ? [
          { t: 512, x: 71, y: 76, state: "DEAD" as const, label: "Eliminated" },
          { t: 534, x: bx, y: by, snap: true, label: "Respawned" },
          { t: 580, x: 45, y: 55, label: "Rotate Mid" },
        ]
      : [
          { t: 535, x: 78, y: 86 },
          { t: 615, x: 72, y: 88, state: "RECALLING" as const, label: "Recall" },
          { t: 623, x: bx, y: by, snap: true },
          { t: 675, x: 46, y: 54, label: "Pro Bot-to-Mid Swap" },
        ]),
    { t: 780, x: 51, y: 49, state: "COMBAT", label: "Mid Plates" },
    { t: 840, x: 53, y: 47 },
  ];

  tracks.BLUE_SUP = [
    { t: 0, x: bx, y: by, label: "Spawn" },
    { t: 18, x: 28, y: 84 },
    { t: 52, x: 63, y: 75, label: "River pixel ward" },
    { t: 95, x: 80, y: 85, label: "Bot 2v2" },
    { t: 215, x: 71, y: 74, state: "COMBAT", label: "River Roam" },
    { t: 295, x: 74, y: 87, state: "RECALLING", label: "04:55 Grub Recall" },
    { t: 303, x: bx, y: by, snap: true, label: "Boots + Wards" },
    { t: 350, x: 34, y: 34, state: "COMBAT", label: "Support Grub Roam!" },
    ...(c9GrubFavored !== blueIsC9
      ? [
          { t: 372, x: 34, y: 33, state: "DEAD" as const, label: "Eliminated" },
          { t: 392, x: bx, y: by, snap: true, label: "Respawned" },
        ]
      : [{ t: 392, x: 52, y: 62, label: "Deep River Vision" }]),
    { t: 445, x: 78, y: 85 },
    { t: 490, x: 67, y: 73, state: "COMBAT", label: "Dragon Engage!" },
    { t: 560, x: 70, y: 86, state: "RECALLING", label: "Recall" },
    { t: 568, x: bx, y: by, snap: true },
    { t: 630, x: 43, y: 50, label: "Mid Vision Shadow" },
    { t: 745, x: 36, y: 33, state: "COMBAT", label: "Top River Contest" },
    { t: 840, x: 49, y: 46 },
  ];

  // ==================== RED SIDE TRACKS (Base @ 91.5, 8.5) ====================
  const [rx, ry] = FOUNTAIN.RED;
  tracks.RED_TOP = [
    { t: 0, x: rx, y: ry, label: "Spawn" },
    { t: 16, x: 75, y: 12 },
    { t: 48, x: 38, y: 16, label: "Top entrance" },
    ...(laneSwap
      ? [
          { t: 95, x: 87, y: 74, label: "Weakside Swap Bot" },
          { t: 224, x: 86, y: 79, state: "COMBAT" as const },
        ]
      : [
          { t: 95, x: 22, y: 14, label: "Top laning" },
          { t: 160, x: 17, y: 19, state: "COMBAT" as const },
        ]),
    ...(c9GrubFavored === blueIsC9
      ? [
          { t: 254, x: 20, y: 17, state: "DEAD" as const, label: "Eliminated!" },
          { t: 272, x: rx, y: ry, snap: true, label: "Respawned" },
          { t: 320, x: 45, y: 15 },
        ]
      : [
          { t: 252, x: 15, y: 22, state: "COMBAT" as const, label: "Dive Kill!" },
          { t: 275, x: 25, y: 14, state: "RECALLING" as const, label: "Recall" },
          { t: 283, x: rx, y: ry, snap: true },
          { t: 325, x: 42, y: 16 },
        ]),
    { t: 358, x: 35, y: 22, state: "COMBAT", label: "Voidgrubs Contest" },
    { t: 410, x: 23, y: 14 },
    { t: 590, x: 28, y: 14, state: "RECALLING", label: "Recall" },
    { t: 598, x: rx, y: ry, snap: true },
    { t: 655, x: 23, y: 15 },
    { t: 780, x: 24, y: 16, state: "COMBAT", label: "Defend Top T1" },
    { t: 840, x: 26, y: 15 },
  ];

  tracks.RED_JNG = [
    { t: 0, x: rx, y: ry, label: "Spawn" },
    { t: 18, x: 78, y: 24 },
    { t: 50, x: 56, y: 36, label: "Raptor guard" },
    { t: 90, x: 49, y: 27, state: "CLEARING_CAMP", label: "Red Buff" },
    { t: 118, x: 44, y: 18, state: "CLEARING_CAMP", label: "Krugs" },
    { t: 145, x: 55, y: 37, state: "CLEARING_CAMP", label: "Raptors" },
    { t: 172, x: 73, y: 47, state: "CLEARING_CAMP", label: "Wolves" },
    { t: 194, x: 74, y: 57, state: "CLEARING_CAMP", label: "Blue Buff" },
    { t: 210, x: 68, y: 67, state: "COMBAT", label: "Scuttle Clash!" },
    ...(c9DrakeFavored === blueIsC9
      ? [
          { t: 222, x: 67, y: 68, state: "DEAD" as const, label: "Eliminated!" },
          { t: 240, x: rx, y: ry, snap: true, label: "Respawned" },
        ]
      : [
          { t: 224, x: 65, y: 71, state: "COMBAT" as const, label: "Scuttle Kill!" },
          { t: 244, x: 75, y: 60, state: "RECALLING" as const, label: "Recall" },
          { t: 252, x: rx, y: ry, snap: true },
        ]),
    { t: 295, x: 50, y: 28, state: "CLEARING_CAMP", label: "Top Camps" },
    { t: 358, x: 37, y: 26, state: "COMBAT", label: "Voidgrubs Fight!" },
    ...(c9GrubFavored === blueIsC9
      ? [
          { t: 374, x: 37, y: 26, state: "DEAD" as const, label: "Eliminated!" },
          { t: 396, x: rx, y: ry, snap: true, label: "Respawned" },
        ]
      : [
          { t: 382, x: 33, y: 28, state: "CLEARING_CAMP" as const, label: "Taking Grubs" },
          { t: 410, x: 52, y: 28, state: "RECALLING" as const, label: "Recall" },
          { t: 418, x: rx, y: ry, snap: true },
        ]),
    { t: 455, x: 74, y: 56, state: "CLEARING_CAMP", label: "Blue Clear" },
    { t: 492, x: 71, y: 68, state: "COMBAT", label: "Dragon Contest!" },
    ...(c9DrakeFavored === blueIsC9
      ? [
          { t: 514, x: 71, y: 68, state: "DEAD" as const, label: "Eliminated!" },
          { t: 536, x: rx, y: ry, snap: true, label: "Respawned" },
        ]
      : [
          { t: 518, x: 68, y: 70, state: "CLEARING_CAMP" as const, label: "Dragon Secured" },
          { t: 545, x: 76, y: 58 },
        ]),
    { t: 620, x: 55, y: 37, state: "CLEARING_CAMP", label: "Raptors" },
    { t: 740, x: 40, y: 27, state: "COMBAT", label: "River Skirmish" },
    { t: 840, x: 57, y: 41 },
  ];

  tracks.RED_MID = [
    { t: 0, x: rx, y: ry, label: "Spawn" },
    { t: 16, x: 76, y: 24 },
    { t: 48, x: 56, y: 44, label: "Mid guard" },
    { t: 95, x: 54, y: 46, label: "Mid laning" },
    { t: 212, x: 62, y: 59, state: "COMBAT", label: "Scuttle Cover" },
    { t: 250, x: 54, y: 46 },
    { t: 312, x: 58, y: 42, state: "RECALLING", label: "Recall" },
    { t: 320, x: rx, y: ry, snap: true },
    { t: 356, x: 45, y: 34, state: "COMBAT", label: "Voidgrubs Skirmish" },
    { t: 405, x: 54, y: 46 },
    { t: 492, x: 66, y: 60, state: "COMBAT", label: "Dragon Skirmish" },
    { t: 550, x: 54, y: 46 },
    { t: 660, x: 59, y: 41, state: "RECALLING", label: "Recall" },
    { t: 668, x: rx, y: ry, snap: true },
    { t: 725, x: 87, y: 74, label: "Catch Bot Wave" },
    { t: 840, x: 86, y: 72 },
  ];

  tracks.RED_BOT = [
    { t: 0, x: rx, y: ry, label: "Spawn" },
    { t: 18, x: 87, y: 28 },
    { t: 52, x: 76, y: 60, label: "River guard" },
    ...(laneSwap
      ? [
          { t: 95, x: 24, y: 13, label: "Lane-Swap Top!" },
          { t: 250, x: 17, y: 19, state: "COMBAT" as const, label: "Top Plate Push" },
        ]
      : [
          { t: 95, x: 87, y: 75, label: "Bot laning" },
          { t: 224, x: 85, y: 79, state: "COMBAT" as const },
        ]),
    { t: 315, x: 88, y: 68, state: "RECALLING", label: "Recall" },
    { t: 323, x: rx, y: ry, snap: true },
    { t: 375, x: 87, y: 75 },
    { t: 492, x: 76, y: 69, state: "COMBAT", label: "Dragon Fight!" },
    ...(c9DrakeFavored === blueIsC9
      ? [
          { t: 516, x: 76, y: 69, state: "DEAD" as const, label: "Eliminated!" },
          { t: 538, x: rx, y: ry, snap: true, label: "Respawned" },
        ]
      : [{ t: 540, x: 86, y: 73 }]),
    { t: 640, x: 55, y: 45, label: "Mid Rotation" },
    { t: 785, x: 56, y: 44, state: "COMBAT", label: "Mid Defense" },
    { t: 840, x: 57, y: 43 },
  ];

  tracks.RED_SUP = [
    { t: 0, x: rx, y: ry, label: "Spawn" },
    { t: 18, x: 85, y: 29 },
    { t: 52, x: 81, y: 64, label: "Tri-brush watch" },
    ...(laneSwap
      ? [{ t: 95, x: 28, y: 15, label: "Swap Escort Top" }]
      : [{ t: 95, x: 86, y: 70, label: "Bot 2v2" }]),
    { t: 292, x: 86, y: 64, state: "RECALLING", label: "Recall for Grubs" },
    { t: 300, x: rx, y: ry, snap: true },
    { t: 355, x: 42, y: 29, state: "COMBAT", label: "Grubs Engage!" },
    ...(c9GrubFavored === blueIsC9
      ? [
          { t: 370, x: 41, y: 29, state: "DEAD" as const, label: "Eliminated!" },
          { t: 390, x: rx, y: ry, snap: true, label: "Respawned" },
        ]
      : [{ t: 395, x: 58, y: 48 }]),
    { t: 450, x: 83, y: 68 },
    { t: 492, x: 73, y: 66, state: "COMBAT", label: "Dragon Contest" },
    { t: 575, x: 82, y: 62, state: "RECALLING", label: "Recall" },
    { t: 583, x: rx, y: ry, snap: true },
    { t: 645, x: 53, y: 41, label: "Mid Shadow" },
    { t: 745, x: 43, y: 28, state: "COMBAT", label: "River Vision Fight" },
    { t: 840, x: 55, y: 40 },
  ];

  // ==================== BUILD LIVE KILL & OBJECTIVE RECAP FEED ====================
  const blueInfo = getTeamInfo("BLUE");
  const redInfo = getTeamInfo("RED");

  const heroOf = (side: DraftSide, role: Role) => {
    const info = side === "BLUE" ? blueInfo : redInfo;
    const cid = resolveChamp(info.team, role, info.map);
    return {
      cid,
      name: CHAMPION_BY_ID[cid]?.name ?? cid,
      handle: info.team.roster[role].handle,
      acronym: info.team.acronym,
      isC9: info.isC9,
    };
  };

  const events: RecapFeedEvent[] = [];

  // Event 1: 03:42 First Blood at Bot Scuttle Clash!
  const fbWinnerSide: DraftSide = c9DrakeFavored === blueIsC9 ? "BLUE" : "RED";
  const fbLoserSide: DraftSide = fbWinnerSide === "BLUE" ? "RED" : "BLUE";
  const fbKiller = heroOf(fbWinnerSide, "JNG");
  const fbVictim = heroOf(fbLoserSide, "JNG");
  events.push({
    id: "ev-fb",
    timeSec: 222,
    timeLabel: "03:42",
    type: "FIRST_BLOOD",
    favorSide: fbKiller.isC9 ? "C9" : "OPPONENT",
    killerChampId: fbKiller.cid,
    killerHandle: `${fbKiller.acronym} ${fbKiller.handle}`,
    victimChampId: fbVictim.cid,
    victimHandle: `${fbVictim.acronym} ${fbVictim.handle}`,
    x: 66,
    y: 70,
    headline: `FIRST BLOOD! ${fbKiller.acronym} ${fbKiller.handle} (${fbKiller.name}) eliminated ${fbVictim.handle} (${fbVictim.name}) in Bot Scuttle skirmish`,
  });

  // Event 2: 04:15 Top Dive / All-in Kill!
  const topWinnerSide: DraftSide = c9GrubFavored === blueIsC9 ? "BLUE" : "RED";
  const topLoserSide: DraftSide = topWinnerSide === "BLUE" ? "RED" : "BLUE";
  const topKiller = heroOf(topWinnerSide, "TOP");
  const topVictim = heroOf(topLoserSide, "TOP");
  events.push({
    id: "ev-top",
    timeSec: 255,
    timeLabel: "04:15",
    type: "KILL",
    favorSide: topKiller.isC9 ? "C9" : "OPPONENT",
    killerChampId: topKiller.cid,
    killerHandle: `${topKiller.acronym} ${topKiller.handle}`,
    victimChampId: topVictim.cid,
    victimHandle: `${topVictim.acronym} ${topVictim.handle}`,
    x: 17,
    y: 20,
    headline: `${topKiller.acronym} ${topKiller.handle} (${topKiller.name}) solo/dive eliminated ${topVictim.handle} (${topVictim.name}) in Top Lane`,
  });

  // Event 3: 05:00 Support Base Recall -> Topside Roam
  const c9Sup = heroOf(c9Side, "SUP");
  events.push({
    id: "ev-roam",
    timeSec: 302,
    timeLabel: "05:02",
    type: "RECALL_ROAM",
    favorSide: "C9",
    killerChampId: c9Sup.cid,
    killerHandle: `C9 ${c9Sup.handle}`,
    x: 34,
    y: 34,
    headline: `C9 ${c9Sup.handle} (${c9Sup.name}) completed recall to Base & sprinted straight to Voidgrubs pit`,
  });

  // Event 4: 06:12 Voidgrubs 4v4 Skirmish Double Action + Objective!
  const grubWinnerSide: DraftSide = c9GrubFavored ? c9Side : oppSide;
  const grubLoserSide: DraftSide = grubWinnerSide === "BLUE" ? "RED" : "BLUE";
  const grubKiller = heroOf(grubWinnerSide, "MID");
  const grubVictim = heroOf(grubLoserSide, "SUP");
  events.push({
    id: "ev-grub-kill",
    timeSec: 372,
    timeLabel: "06:12",
    type: "KILL",
    favorSide: grubKiller.isC9 ? "C9" : "OPPONENT",
    killerChampId: grubKiller.cid,
    killerHandle: `${grubKiller.acronym} ${grubKiller.handle}`,
    victimChampId: grubVictim.cid,
    victimHandle: `${grubVictim.acronym} ${grubVictim.handle}`,
    x: 35,
    y: 29,
    headline: `${grubKiller.acronym} ${grubKiller.handle} (${grubKiller.name}) caught ${grubVictim.handle} at Voidgrubs river entrance`,
  });

  const grubJng = heroOf(grubWinnerSide, "JNG");
  events.push({
    id: "ev-grub-obj",
    timeSec: 386,
    timeLabel: "06:26",
    type: "OBJECTIVE",
    favorSide: grubJng.isC9 ? "C9" : "OPPONENT",
    killerChampId: grubJng.cid,
    killerHandle: `${grubJng.acronym} ${grubJng.handle}`,
    x: 33,
    y: 29,
    headline: `${grubJng.acronym} secured 3× Voidgrubs (${macro.voidgrubControlProb}/100 prio index)`,
  });

  // Event 5: 08:32 First Dragon Teamfight Eliminations + Drake Claim!
  const drakeWinnerSide: DraftSide = c9DrakeFavored ? c9Side : oppSide;
  const drakeLoserSide: DraftSide = drakeWinnerSide === "BLUE" ? "RED" : "BLUE";
  const drakeKiller = heroOf(drakeWinnerSide, "BOT");
  const drakeVictimJng = heroOf(drakeLoserSide, "JNG");
  const drakeVictimBot = heroOf(drakeLoserSide, "BOT");

  events.push({
    id: "ev-drake-kill",
    timeSec: 512,
    timeLabel: "08:32",
    type: "KILL",
    favorSide: drakeKiller.isC9 ? "C9" : "OPPONENT",
    killerChampId: drakeKiller.cid,
    killerHandle: `${drakeKiller.acronym} ${drakeKiller.handle}`,
    victimChampId: drakeVictimJng.cid,
    victimHandle: `${drakeVictimJng.acronym} ${drakeVictimJng.handle}`,
    x: 68,
    y: 71,
    headline: `DOUBLE KILL SWING! ${drakeKiller.acronym} ${drakeKiller.handle} (${drakeKiller.name}) eliminated ${drakeVictimJng.handle} & ${drakeVictimBot.handle} at Dragon Pit`,
  });

  events.push({
    id: "ev-drake-obj",
    timeSec: 522,
    timeLabel: "08:42",
    type: "OBJECTIVE",
    favorSide: drakeKiller.isC9 ? "C9" : "OPPONENT",
    killerChampId: drakeKiller.cid,
    killerHandle: `${drakeKiller.acronym}`,
    x: 68,
    y: 70,
    headline: `${drakeKiller.acronym} claimed First Dragon after winning botside river fight`,
  });

  // Event 6: 11:15 Bot-to-Mid Swap & 13:05 Turret Plates Shred
  const c9Bot = heroOf(c9Side, "BOT");
  events.push({
    id: "ev-plates",
    timeSec: 785,
    timeLabel: "13:05",
    type: "TOWER_PLATE",
    favorSide: "C9",
    killerChampId: c9Bot.cid,
    killerHandle: `C9 ${c9Bot.handle}`,
    x: 51,
    y: 48,
    headline: `C9 rotated Bot duo to Mid & cracked 3× Turret Plates before 14:00 (${fmtTime(785)})`,
  });

  const campMarkers: MatchRecapTimeline["campMarkers"] = [
    { id: "b-blue", name: "Blue", x: 26, y: 44, clearedWindows: [[112, 270], [610, 790]] },
    { id: "b-gromp", name: "Gromp", x: 19, y: 39, clearedWindows: [[136, 280], [305, 450]] },
    { id: "b-wolves", name: "Wolves", x: 27, y: 53, clearedWindows: [[158, 300]] },
    { id: "b-raptors", name: "Raptors", x: 46, y: 63, clearedWindows: [[185, 320], [425, 570]] },
    { id: "b-red", name: "Red", x: 52, y: 73, clearedWindows: [[205, 380], [475, 660]] },
    { id: "r-red", name: "Red", x: 49, y: 27, clearedWindows: [[112, 285], [320, 500]] },
    { id: "r-raptors", name: "Raptors", x: 55, y: 37, clearedWindows: [[162, 310], [640, 800]] },
    { id: "r-blue", name: "Blue", x: 74, y: 57, clearedWindows: [[205, 380], [475, 660]] },
  ];

  return {
    durationSec: 840,
    tracks,
    events,
    campMarkers,
  };
}

/**
 * Samples every hero's exact interpolated (x, y) position, activity state
 * (ALIVE, COMBAT, CLEARING_CAMP, RECALLING, DEAD), and death respawn countdown
 * at any continuous second t (e.g. 224.6s).
 */
export function sampleRecapAtSecond(params: {
  timeline: MatchRecapTimeline;
  timeSec: number;
  c9Team: ProTeamProfile;
  opponentTeam: ProTeamProfile;
  c9Side: DraftSide;
  c9RoleToChamp: Partial<Record<Role, string>>;
  oppRoleToChamp: Partial<Record<Role, string>>;
  unavailableSet?: Set<string>;
  realPlayersOverride?: Array<{
    side: DraftSide;
    role: Role;
    handle: string;
    championId: string;
    championName: string;
    isC9: boolean;
  }>;
}): {
  heroes: HeroFrameSnapshot[];
  c9Kills: number;
  oppKills: number;
  c9GoldDiffK: string;
} {
  const {
    timeline,
    timeSec,
    c9Team,
    opponentTeam,
    c9Side,
    c9RoleToChamp,
    oppRoleToChamp,
    unavailableSet,
    realPlayersOverride,
  } = params;

  const oppSide: DraftSide = c9Side === "BLUE" ? "RED" : "BLUE";
  const roles: Role[] = ["TOP", "JNG", "MID", "BOT", "SUP"];
  const heroes: HeroFrameSnapshot[] = [];

  const sampleTrack = (frames: RecapKeyframe[], t: number) => {
    if (frames.length === 0) {
      return { x: 50, y: 50, state: "ALIVE" as HeroActivityState, respawnRemainingSec: 0, label: undefined };
    }
    if (t <= frames[0].t) {
      return {
        x: frames[0].x,
        y: frames[0].y,
        state: frames[0].state ?? "ALIVE",
        respawnRemainingSec: 0,
        label: frames[0].label,
      };
    }
    const last = frames[frames.length - 1];
    if (t >= last.t) {
      return {
        x: last.x,
        y: last.y,
        state: last.state ?? "ALIVE",
        respawnRemainingSec: 0,
        label: last.label,
      };
    }

    let idx = 0;
    for (let i = 0; i < frames.length - 1; i++) {
      if (t >= frames[i].t && t < frames[i + 1].t) {
        idx = i;
        break;
      }
    }

    const a = frames[idx];
    const b = frames[idx + 1];

    // If hero is DEAD at keyframe a and snaps back to fountain at keyframe b, hold at death location with countdown!
    if (a.state === "DEAD") {
      return {
        x: a.x,
        y: a.y,
        state: "DEAD" as HeroActivityState,
        respawnRemainingSec: Math.max(1, Math.ceil(b.t - t)),
        label: a.label,
      };
    }

    // If recalling right before snapping to fountain (either synthetic RECALLING or real GRID fountain snap!),
    // hold position in-place and show channeling recall indicator right before teleporting to base!
    if (b.snap) {
      const channelingRecall = a.state === "RECALLING" || t >= Math.max(a.t, b.t - 7);
      return {
        x: a.x,
        y: a.y,
        state: (channelingRecall ? "RECALLING" : a.state ?? "ALIVE") as HeroActivityState,
        respawnRemainingSec: 0,
        label: channelingRecall ? b.label ?? a.label ?? "Recalling" : a.label,
      };
    }

    const span = Math.max(0.001, b.t - a.t);
    const frac = Math.max(0, Math.min(1, (t - a.t) / span));
    return {
      x: Number((a.x + (b.x - a.x) * frac).toFixed(2)),
      y: Number((a.y + (b.y - a.y) * frac).toFixed(2)),
      state: a.state ?? "ALIVE",
      respawnRemainingSec: 0,
      label: a.label,
    };
  };

  if (realPlayersOverride && realPlayersOverride.length > 0) {
    for (const p of realPlayersOverride) {
      const track = timeline.tracks[`${p.side}_${p.role}`] ?? [];
      const sampled = sampleTrack(track, timeSec);
      heroes.push({
        key: `${p.side}_${p.role}`,
        isC9: p.isC9,
        side: p.side,
        role: p.role,
        handle: p.handle,
        championId: p.championId,
        championName:
          CHAMPION_BY_ID[p.championId]?.name ?? p.championName ?? p.championId,
        isLockedInDraft: true,
        x: sampled.x,
        y: sampled.y,
        state: sampled.state,
        respawnRemainingSec: sampled.respawnRemainingSec,
        activityTag: sampled.label,
      });
    }
  } else {
    for (const side of [oppSide, c9Side]) {
      const isC9 = side === c9Side;
      const team = isC9 ? c9Team : opponentTeam;
      const roleMap = isC9 ? c9RoleToChamp : oppRoleToChamp;

      for (const role of roles) {
        const player = team.roster[role];
        const locked = roleMap[role];
        const champId =
          locked ??
          player.championPool.find(
            (p) => !unavailableSet || !unavailableSet.has(p.championId)
          )?.championId ??
          player.championPool[0]?.championId ??
          "Orianna";

        const track = timeline.tracks[`${side}_${role}`] ?? [];
        const sampled = sampleTrack(track, timeSec);

        heroes.push({
          key: `${side}_${role}`,
          isC9,
          side,
          role,
          handle: player.handle,
          championId: champId,
          championName: CHAMPION_BY_ID[champId]?.name ?? champId,
          isLockedInDraft: Boolean(locked),
          x: sampled.x,
          y: sampled.y,
          state: sampled.state,
          respawnRemainingSec: sampled.respawnRemainingSec,
          activityTag: sampled.label,
        });
      }
    }
  }

  const pastEvents = timeline.events.filter((e) => e.timeSec <= timeSec);
  const c9Kills = pastEvents.filter(
    (e) =>
      (e.type === "FIRST_BLOOD" || e.type === "KILL") && e.favorSide === "C9"
  ).length;
  const oppKills = pastEvents.filter(
    (e) =>
      (e.type === "FIRST_BLOOD" || e.type === "KILL") &&
      e.favorSide === "OPPONENT"
  ).length;

  const objSwing =
    pastEvents.filter((e) => e.type !== "RECALL_ROAM" && e.favorSide === "C9")
      .length *
      0.42 -
    pastEvents.filter(
      (e) => e.type !== "RECALL_ROAM" && e.favorSide === "OPPONENT"
    ).length *
      0.38;
  const c9GoldDiffK = `${objSwing >= 0 ? "+" : ""}${objSwing.toFixed(1)}k`;

  return {
    heroes,
    c9Kills,
    oppKills,
    c9GoldDiffK,
  };
}

/**
 * Converts official Riot / GRID Series Events JSONL world coordinates
 * (Summoner's Rift bounds: X in [0..14870], Y in [0..14980], origin bottom-left)
 * directly into normalized [0..100] top-left minimap percentages!
 */
export function riotWorldToMinimapPct(
  riotX: number,
  riotY: number
): { x: number; y: number } {
  const MAX_X = 14870;
  const MAX_Y = 14980;
  const x = Math.max(2, Math.min(98, Number(((riotX / MAX_X) * 100).toFixed(2))));
  // Invert Y because Riot's (0,0) is bottom-left Blue Fountain while screen (0,0) is top-left
  const y = Math.max(
    2,
    Math.min(98, Number((100 - (riotY / MAX_Y) * 100).toFixed(2)))
  );
  return { x, y };
}
