import {
  pgTable,
  text,
  integer,
  real,
  jsonb,
  timestamp,
} from "drizzle-orm/pg-core";
import {
  CompletedDraftAction,
  DraftSide,
  PlayerChampionStat,
  Role,
  SeriesGameRecord,
} from "@/types/esports";

export const proTeams = pgTable("pro_teams", {
  id: text("id").primaryKey(), // GRID Team ID
  name: text("name").notNull(),
  acronym: text("acronym").notNull(),
  region: text("region").notNull(),
  blueWinRate: real("blue_win_rate").notNull(),
  redWinRate: real("red_win_rate").notNull(),
  earlyAggressionIndex: integer("early_aggression_index").notNull(),
  laneSwapRate: real("lane_swap_rate").notNull(),
  voidgrubRate: real("voidgrub_rate").notNull(),
  firstDragonRate: real("first_dragon_rate").notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const proPlayers = pgTable("pro_players", {
  id: text("id").primaryKey(),
  teamId: text("team_id")
    .notNull()
    .references(() => proTeams.id),
  handle: text("handle").notNull(),
  role: text("role").$type<Role>().notNull(),
  championPoolJson: jsonb("champion_pool_json")
    .$type<PlayerChampionStat[]>()
    .notNull(),
});

export const gridSeriesSnapshots = pgTable("grid_series_snapshots", {
  seriesId: text("series_id").primaryKey(),
  tournamentName: text("tournament_name").notNull(),
  teamBlueId: text("team_blue_id").notNull(),
  teamRedId: text("team_red_id").notNull(),
  format: text("format").notNull(),
  rawPayloadJson: jsonb("raw_payload_json").notNull(),
  fetchedAt: timestamp("fetched_at").defaultNow().notNull(),
});

export const fearlessPlaybooks = pgTable("fearless_playbooks", {
  slug: text("slug").primaryKey(),
  title: text("title").notNull(),
  opponentTeamId: text("opponent_team_id").notNull(),
  c9Side: text("c9_side").$type<DraftSide>().notNull(),
  currentGameNumber: integer("current_game_number").notNull(),
  fearlessLockedChampions: jsonb("fearless_locked_champions")
    .$type<string[]>()
    .notNull(),
  completedGames: jsonb("completed_games")
    .$type<SeriesGameRecord[]>()
    .notNull(),
  activeDraftActions: jsonb("active_draft_actions")
    .$type<CompletedDraftAction[]>()
    .notNull(),
  coachNotes: text("coach_notes").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
