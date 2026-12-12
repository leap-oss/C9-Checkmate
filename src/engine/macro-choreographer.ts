import { CHAMPION_BY_ID } from "@/data/champions";
import {
  CompletedDraftAction,
  DraftSide,
  MacroChoreographyReport,
  MacroWaypoint,
  ProTeamProfile,
  Role,
} from "@/types/esports";
import { resolveFilledRolesForSide } from "./fearless-rules";

/**
 * RiftChoreo — Translates live draft compositions + GRID team tendencies into
 * an interactive 00:00–14:00 Summoner's Rift early-game tactical forecast.
 *
 * Coordinate space: (0,0) = Top-Left (Top Lane Alcove), (100,100) = Bottom-Right (Bot Lane Alcove)
 * Blue Base = Bottom-Left (12, 88) | Red Base = Top-Right (88, 12)
 * Baron / Voidgrub Pit = (32, 27) | Dragon Pit = (68, 73) | Mid Center = (50, 50)
 */
export function buildMacroChoreography(params: {
  c9Team: ProTeamProfile;
  opponentTeam: ProTeamProfile;
  c9Side: DraftSide;
  completedActions: CompletedDraftAction[];
}): MacroChoreographyReport {
  const { c9Team, opponentTeam, c9Side, completedActions } = params;
  const oppSide: DraftSide = c9Side === "BLUE" ? "RED" : "BLUE";

  const c9Picks = completedActions
    .filter((a) => a.action === "PICK" && a.side === c9Side)
    .map((a) => a.championId);
  const oppPicks = completedActions
    .filter((a) => a.action === "PICK" && a.side === oppSide)
    .map((a) => a.championId);

  const c9Roles = resolveFilledRolesForSide(c9Picks, c9Team);
  const oppRoles = resolveFilledRolesForSide(oppPicks, opponentTeam);

  const getChampAt = (picks: string[], roleMap: Record<string, Role>, role: Role) => {
    const id = picks.find((cid) => roleMap[cid] === role);
    return id ? CHAMPION_BY_ID[id] : undefined;
  };

  const c9Top = getChampAt(c9Picks, c9Roles, "TOP");
  const c9Jng = getChampAt(c9Picks, c9Roles, "JNG");
  const c9Mid = getChampAt(c9Picks, c9Roles, "MID");
  const c9Bot = getChampAt(c9Picks, c9Roles, "BOT");
  const c9Sup = getChampAt(c9Picks, c9Roles, "SUP");

  const oppTop = getChampAt(oppPicks, oppRoles, "TOP");
  const oppJng = getChampAt(oppPicks, oppRoles, "JNG");
  const oppMid = getChampAt(oppPicks, oppRoles, "MID");
  const oppBot = getChampAt(oppPicks, oppRoles, "BOT");
  const oppSup = getChampAt(oppPicks, oppRoles, "SUP");

  // Lane Prio Deltas (-10..+10)
  const topPrioDelta = (c9Top?.earlyPrio ?? 7) - (oppTop?.earlyPrio ?? 7);
  const midPrioDelta = (c9Mid?.earlyPrio ?? 7) - (oppMid?.earlyPrio ?? 7);
  const botPrioDelta =
    (c9Bot?.earlyPrio ?? 7) +
    (c9Sup?.earlyPrio ?? 6) -
    ((oppBot?.earlyPrio ?? 7) + (oppSup?.earlyPrio ?? 6));
  const jngSkirmishDelta =
    (c9Jng?.skirmishPower ?? 8) - (oppJng?.skirmishPower ?? 7);

  // Voidgrubs (06:00) vs First Dragon (05:30) Control Probabilities
  const voidgrubControlProb = Math.max(
    18,
    Math.min(
      88,
      Math.round(
        50 +
          (c9Team.voidgrubRate - opponentTeam.voidgrubRate) * 0.4 +
          topPrioDelta * 3.1 +
          midPrioDelta * 2.2 +
          jngSkirmishDelta * 2.4
      )
    )
  );

  const firstDragonControlProb = Math.max(
    18,
    Math.min(
      88,
      Math.round(
        50 +
          (c9Team.firstDragonRate - opponentTeam.firstDragonRate) * 0.4 +
          botPrioDelta * 2.3 +
          midPrioDelta * 1.8 +
          jngSkirmishDelta * 1.9
      )
    )
  );

  // Lane-Swap Detection (triggers high when C9 bullies 2v2 Bot AND opponent has high GRID laneSwapRate)
  const rawSwap =
    opponentTeam.laneSwapRate * 100 +
    Math.max(0, botPrioDelta) * 5.2 -
    ((oppBot?.laneSwapSafety ?? 6) - 6) * 3;
  const laneSwapAlertProb = Math.max(12, Math.min(92, Math.round(rawSwap)));

  const laneSwapRecommendation =
    laneSwapAlertProb >= 55
      ? `HIGH LANE-SWAP ALERT (${laneSwapAlertProb}%): ${opponentTeam.acronym} will likely dodge C9's stronger 2v2 bot lane! Drop a 01:15 Raptor/Bot-lane pixel ward; keep ${c9Team.roster.TOP.handle} ready to catch wave 3 with ${c9Team.roster.JNG.handle} covering dive.`
      : `Standard 2v2 Lanes Expected (${laneSwapAlertProb}% swap risk): Press ${c9Team.roster.BOT.handle}+${c9Team.roster.SUP.handle} wave prio for 05:30 River vision control.`;

  // Level-1 / Early Invade Risk
  const oppHasInvadeTag = oppPicks.some((id) =>
    CHAMPION_BY_ID[id]?.synergyTags.includes("EARLY_INVADE")
  );
  const level1InvadeRisk = Math.max(
    15,
    Math.min(
      91,
      Math.round(
        opponentTeam.earlyAggressionIndex * 0.65 +
          (oppHasInvadeTag ? 22 : 0) +
          (oppSup?.engageScore && oppSup.engageScore >= 9 ? 8 : 0)
      )
    )
  );

  // Pathing Vectors for C9 & Opponent Junglers (Blue vs Red geometry)
  const c9PlaysForBot = botPrioDelta >= topPrioDelta;
  const c9PathTitle = c9PlaysForBot
    ? `${c9Team.roster.JNG.handle}: Top-to-Bot Full Clear → 03:30 Bot Scuttle/Dive`
    : `${c9Team.roster.JNG.handle}: Bot-to-Top Tempo Clear → 03:25 Top/Grub Setup`;

  const c9JunglePath: MacroWaypoint[] =
    c9Side === "BLUE"
      ? c9PlaysForBot
        ? [
            { x: 26, y: 42, timestampLabel: "01:30", label: "Blue Sentinel Start" },
            { x: 23, y: 34, timestampLabel: "02:05", label: "Gromp → Wolves" },
            { x: 46, y: 64, timestampLabel: "02:45", label: "Raptors → Red Brambleback" },
            { x: 54, y: 78, timestampLabel: "03:15", label: "Krugs Clear" },
            { x: 69, y: 71, timestampLabel: "03:32", label: "Bot Scuttle & River Pinch" },
          ]
        : [
            { x: 51, y: 72, timestampLabel: "01:30", label: "Red Brambleback Start" },
            { x: 45, y: 62, timestampLabel: "02:10", label: "Krugs → Raptors" },
            { x: 27, y: 44, timestampLabel: "02:55", label: "Wolves → Blue → Gromp" },
            { x: 30, y: 29, timestampLabel: "03:30", label: "Top Scuttle & Top Prio Lock" },
          ]
      : c9PlaysForBot
      ? [
          { x: 49, y: 28, timestampLabel: "01:30", label: "Red Topside Start" },
          { x: 55, y: 38, timestampLabel: "02:10", label: "Krugs → Raptors" },
          { x: 73, y: 56, timestampLabel: "02:55", label: "Wolves → Blue → Gromp" },
          { x: 71, y: 72, timestampLabel: "03:30", label: "Bot River / Tri-Brush Gank" },
        ]
      : [
          { x: 74, y: 58, timestampLabel: "01:30", label: "Blue Botside Start" },
          { x: 77, y: 65, timestampLabel: "02:05", label: "Gromp → Wolves" },
          { x: 55, y: 37, timestampLabel: "02:50", label: "Raptors → Red Buff" },
          { x: 31, y: 26, timestampLabel: "03:30", label: "Top Scuttle / Dive Threat" },
        ];

  const oppPlaysTop = opponentTeam.voidgrubRate >= opponentTeam.firstDragonRate;
  const oppPathTitle = `${opponentTeam.roster.JNG.handle}: ${
    oppPlaysTop ? "Pathing Topside for 03:30 River & 06:00 Grubs" : "Pathing Botside for Dragon & Bot Stack"
  }`;

  const oppJunglePath: MacroWaypoint[] =
    oppSide === "RED"
      ? oppPlaysTop
        ? [
            { x: 74, y: 58, timestampLabel: "01:30", label: "Enemy Blue Start" },
            { x: 56, y: 38, timestampLabel: "02:45", label: "Raptors → Red Transition" },
            { x: 35, y: 28, timestampLabel: "03:30", label: "Top River Contest" },
          ]
        : [
            { x: 49, y: 28, timestampLabel: "01:30", label: "Enemy Red Start" },
            { x: 73, y: 56, timestampLabel: "02:50", label: "Blue Quadrant Clear" },
            { x: 66, y: 74, timestampLabel: "03:32", label: "Bot River / Dragon Vision" },
          ]
      : oppPlaysTop
      ? [
          { x: 51, y: 72, timestampLabel: "01:30", label: "Enemy Red Start" },
          { x: 27, y: 44, timestampLabel: "02:50", label: "Blue Quadrant Clear" },
          { x: 33, y: 30, timestampLabel: "03:30", label: "Top River Contest" },
        ]
      : [
          { x: 26, y: 42, timestampLabel: "01:30", label: "Enemy Blue Start" },
          { x: 47, y: 65, timestampLabel: "02:50", label: "Red Quadrant Clear" },
          { x: 67, y: 72, timestampLabel: "03:32", label: "Bot River Contest" },
        ];

  const wardCallouts = [
    {
      x: oppSide === "RED" ? 55 : 45,
      y: oppSide === "RED" ? 37 : 63,
      minute: "01:15",
      reason: `Raptor camp spotter ward to confirm ${opponentTeam.roster.JNG.handle}'s clear direction`,
      priority: "HIGH" as const,
    },
    {
      x: laneSwapAlertProb >= 55 ? (c9Side === "BLUE" ? 82 : 18) : 64,
      y: laneSwapAlertProb >= 55 ? (c9Side === "BLUE" ? 84 : 16) : 68,
      minute: laneSwapAlertProb >= 55 ? "01:20" : "02:40",
      reason:
        laneSwapAlertProb >= 55
          ? `Anti-Lane-Swap lane brush detector against ${opponentTeam.acronym}`
          : "Deep Dragon-river pixel ward before first Scuttle crab",
      priority: "HIGH" as const,
    },
    {
      x: 34,
      y: 31,
      minute: "05:35",
      reason: `Voidgrub pit entrance sweep for ${c9Team.roster.SUP.handle} roam timer`,
      priority: "MEDIUM" as const,
    },
  ];

  const winConditionHeadline =
    voidgrubControlProb >= firstDragonControlProb
      ? `Play through Top/Mid Tempo (${voidgrubControlProb}% Grub Prio): Accelerate ${c9Team.roster.TOP.handle} & ${c9Team.roster.JNG.handle} at 06:00 Voidgrubs to crack outer plates before 14:00.`
      : `Bot-Side Dragon Stacking (${firstDragonControlProb}% Drake Prio): Leverage ${c9Team.roster.BOT.handle}'s push into early Dragon Soul pressure while absorbing topside weakside.`;

  const minuteByMinuteEvents: MacroChoreographyReport["minuteByMinuteEvents"] = [
    {
      minute: 0,
      timeLabel: "00:00",
      zone: "MID",
      x: c9Side === "BLUE" ? 16 : 84,
      y: c9Side === "BLUE" ? 84 : 16,
      title: "00:00 Fountain Spawn & 5-Point River Entrance Guard",
      detail: `Buy fast boots/wards out of fountain and fan out across river entrances to prevent ${opponentTeam.acronym} deep level-1 vision (${level1InvadeRisk}% invade index).`,
      advantage: "CONTESTED",
    },
    {
      minute: 1,
      timeLabel: "01:15",
      zone: "INVADE",
      x: wardCallouts[0].x,
      y: wardCallouts[0].y,
      title:
        level1InvadeRisk >= 68
          ? `High Level-1 Invade Alert (${level1InvadeRisk}%)`
          : "5-Point Entrance Guard & Raptor Ward",
      detail:
        level1InvadeRisk >= 68
          ? `${opponentTeam.acronym} frequently stacks river entrances—stack 4-man guard and drop 01:15 Raptor ward.`
          : `Clean entrance hold; track ${opponentTeam.roster.JNG.handle} starting quadrant.`,
      advantage: level1InvadeRisk >= 68 ? "OPPONENT" : "CONTESTED",
    },
    {
      minute: 3,
      timeLabel: "03:25",
      zone: c9PlaysForBot ? "RIVER_BOT" : "RIVER_TOP",
      x: c9PlaysForBot ? 68 : 32,
      y: c9PlaysForBot ? 70 : 30,
      title: "First Scuttle & Mid-Jungle Crab Pinch",
      detail: `${c9PathTitle}. Mid prio delta: ${midPrioDelta >= 0 ? `+${midPrioDelta} C9` : `${midPrioDelta} ${opponentTeam.acronym}`}.`,
      advantage: jngSkirmishDelta + midPrioDelta >= 0 ? "C9" : "OPPONENT",
    },
    {
      minute: 6,
      timeLabel: "06:00",
      zone: "RIVER_TOP",
      x: 32,
      y: 27,
      title: `First Voidgrubs Spawn (${voidgrubControlProb}% C9 Control)`,
      detail: `${c9Team.roster.SUP.handle} recall-to-topside roam window at 05:25. Secure 3 Grubs or cross-map trade First Dragon.`,
      advantage:
        voidgrubControlProb >= 55
          ? "C9"
          : voidgrubControlProb <= 45
          ? "OPPONENT"
          : "CONTESTED",
    },
    {
      minute: 8,
      timeLabel: "07:45",
      zone: "RIVER_BOT",
      x: 68,
      y: 73,
      title: `First Dragon Transition (${firstDragonControlProb}% C9 Control)`,
      detail: `Convert bot push & reset tempo into Dragon pit control before second Voidgrub camp spawns.`,
      advantage:
        firstDragonControlProb >= 55
          ? "C9"
          : firstDragonControlProb <= 45
          ? "OPPONENT"
          : "CONTESTED",
    },
    {
      minute: 11,
      timeLabel: "10:45",
      zone: "MID",
      x: 50,
      y: 50,
      title: "Bot-to-Mid Swap & Outer Plate Acceleration",
      detail: `Rotate ${c9Team.roster.BOT.handle}+${c9Team.roster.SUP.handle} to Mid lane to unlock deep river vision for Second Grub / Rift Herald setup.`,
      advantage: voidgrubControlProb + firstDragonControlProb >= 102 ? "C9" : "CONTESTED",
    },
    {
      minute: 14,
      timeLabel: "14:00",
      zone: "TOP",
      x: 33,
      y: 26,
      title: "Turret Plates Fall & Rift Herald Tempo Spike",
      detail: winConditionHeadline,
      advantage: "C9",
    },
  ];

  return {
    c9JunglePath,
    oppJunglePath,
    c9PathTitle,
    oppPathTitle,
    voidgrubControlProb,
    firstDragonControlProb,
    level1InvadeRisk,
    laneSwapAlertProb,
    laneSwapRecommendation,
    wardCallouts,
    winConditionHeadline,
    minuteByMinuteEvents,
  };
}
