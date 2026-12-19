export type Role = "TOP" | "JNG" | "MID" | "BOT" | "SUP";

export type DraftSide = "BLUE" | "RED";

export type DamageType = "AD" | "AP" | "MIXED";

export type ChampionArchetype =
  | "ENGAGE"
  | "BRUISER"
  | "TANK"
  | "CONTROL_MAGE"
  | "BURST_ASSASSIN"
  | "HYPER_CARRY"
  | "UTILITY_MARKSMAN"
  | "ENCHANTER"
  | "SKIRMISHER";

export interface ChampionMeta {
  id: string; // Internal canonical ID
  ddragonId?: string; // Exact Riot Data Dragon filename key when different from id (e.g. MonkeyKing, Leblanc, Kaisa)
  name: string;
  roles: Role[];
  primaryRole: Role;
  damageType: DamageType;
  archetype: ChampionArchetype;
  earlyPrio: number; // 1-10 lane/jungle push & early tempo
  skirmishPower: number; // 1-10 2v2/3v3 river & objective fighting
  scaling: number; // 1-10 late game insurance
  engageScore: number; // 1-10 hard initiation capability
  laneSwapSafety: number; // 1-10 ability to survive 1v2 dive / lane swap
  synergyTags: string[];
  counterTags: string[]; // tags this champion punishes
}

export interface PlayerChampionStat {
  championId: string;
  games: number; // recorded GRID games on this champion before the cutoff
  wins: number;
  winRate: number; // 0-100, raw wins / games
  comfortScore: number; // 0-100 comfort index, see comfortIndex() in team-profiles.ts
  isSignature?: boolean;
}

export interface ProPlayerProfile {
  id: string;
  handle: string;
  role: Role;
  gamesRecorded: number;
  distinctChampions: number;
  championPool: PlayerChampionStat[];
}

export interface TeamDraftFingerprint {
  firstPhaseBanTargets: string[]; // Most frequently banned champions in Ban Phase 1
  firstPhaseBanCounts: Array<{ championId: string; count: number }>;
  b1PriorityPicks: string[]; // Favorite Blue-1 first picks
  signatureCombos: Array<[string, string]>; // High-frequency 2-champ pairings (e.g. ["Vi", "Ahri"])
  r5CounterRoleBias: Role; // Role most often saved for Red last pick
  blindPickRoles: Role[]; // Roles they comfortably blind in Phase 1
  panicFallbackStyle: "COMFORT_ENGAGE" | "SAFE_SCALING" | "FLEX_CHEESE";
}

export interface ProTeamProfile {
  id: string; // GRID Team ID
  name: string;
  acronym: string;
  region: "LCS" | "LTA North" | "LCK" | "LEC";
  accentColor: string;
  gridSeriesSampleIds: string[];
  gamesRecorded: number;
  draftGamesRecorded: number;
  sideRecord: Record<"blue" | "red", { games: number; wins: number }>;
  blueWinRate: number; // measured from GRID game results
  redWinRate: number; // measured from GRID game results
  // The six fields below are scenario assumptions for the illustrative
  // early-game view. They are not GRID measurements.
  earlyAggressionIndex: number; // 0-100
  laneSwapRate: number; // 0-1
  voidgrubRate: number; // 0-100
  firstDragonRate: number; // 0-100
  firstBloodRate: number; // 0-100
  avgGameDurationMin: number;
  scoutingSummary: string;
  fingerprint: TeamDraftFingerprint;
  roster: Record<Role, ProPlayerProfile>;
}

export type DraftActionType = "BAN" | "PICK";

export interface DraftStepSpec {
  stepIndex: number; // 0..19
  phase: "BAN_PHASE_1" | "PICK_PHASE_1" | "BAN_PHASE_2" | "PICK_PHASE_2";
  side: DraftSide;
  action: DraftActionType;
  slotLabel: string; // e.g., "BB1", "RB1", "B1", "R1", "R2"...
}

export interface CompletedDraftAction extends DraftStepSpec {
  championId: string;
  assignedRole?: Role;
  reasoning?: string;
}

export interface SeriesGameRecord {
  gameNumber: number; // 1..series length
  c9Side: DraftSide;
  bluePicks: string[];
  redPicks: string[];
  blueBans: string[];
  redBans: string[];
  projectedC9WinProb?: number;
  /** Present for observed games; absent for simulated draft-only records. */
  actualWinnerTeamId?: string;
  keyTakeaway: string;
}

export interface PlayerStarvationReport {
  playerHandle: string;
  role: Role;
  availablePool: PlayerChampionStat[];
  lockedOutChamps: string[];
  bestAvailable: PlayerChampionStat | null;
  secondAvailable: PlayerChampionStat | null;
  cliffDropDelta: number; // comfortScore drop between best and next fallback
  poolHealthPercent: number; // 0-100
  starvationSeverity: "CRITICAL" | "PINCHED" | "HEALTHY";
  recommendedBurnChampionId: string | null;
  tacticalExplanation: string;
}

export interface MacroWaypoint {
  x: number; // 0-100 normalized Summoner's Rift coordinate
  y: number; // 0-100 normalized Summoner's Rift coordinate (0,0 top-left = Top Alcove)
  timestampLabel: string;
  label: string;
}

export interface MacroChoreographyReport {
  c9JunglePath: MacroWaypoint[];
  oppJunglePath: MacroWaypoint[];
  c9PathTitle: string;
  oppPathTitle: string;
  voidgrubControlProb: number; // 0-100 for C9
  firstDragonControlProb: number; // 0-100 for C9
  level1InvadeRisk: number; // 0-100 risk from opponent
  laneSwapAlertProb: number; // 0-100 probability opponent initiates lane swap
  laneSwapRecommendation: string;
  wardCallouts: Array<{
    x: number;
    y: number;
    minute: string;
    reason: string;
    priority: "HIGH" | "MEDIUM";
  }>;
  winConditionHeadline: string;
  minuteByMinuteEvents: Array<{
    minute: number; // 0..14
    timeLabel: string;
    zone: "TOP" | "RIVER_TOP" | "MID" | "RIVER_BOT" | "BOT" | "INVADE";
    x: number;
    y: number;
    title: string;
    detail: string;
    advantage: "C9" | "OPPONENT" | "CONTESTED";
  }>;
}

export type SeriesLength = 1 | 3 | 5;
/** BOTH: a champion picked by either team in an earlier game is locked for both. OWN: a team is locked out of its own earlier picks only. */
export type FearlessRule = "BOTH" | "OWN";

export interface SavedFearlessPlaybook {
  slug: string;
  title: string;
  opponentTeamId: string;
  c9Side: DraftSide;
  currentGameNumber: number;
  /** Missing in links and rows saved before the option existed: read as 5. */
  seriesLength?: SeriesLength;
  /** Missing in links and rows saved before the option existed: read as BOTH. */
  fearlessRule?: FearlessRule;
  fearlessLockedChampions: string[];
  completedGames: SeriesGameRecord[];
  activeDraftActions: CompletedDraftAction[];
  coachNotes: string;
  createdAt: string;
}
