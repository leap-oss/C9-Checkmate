"use client";

import React from "react";
import { DominoSeriesProjectionNode } from "@/engine/domino-starvation";
import { PlayerStarvationReport, ProTeamProfile } from "@/types/esports";
import { ChampionAvatar } from "@/components/common/ChampionAvatar";
import { CHAMPION_BY_ID } from "@/data/champions";
import recordMetadata from "@/data/grid-records-metadata.json";
import { ALL_ROLES } from "@/engine/fearless-rules";

interface DominoStarvationPanelProps {
  opponentTeam: ProTeamProfile;
  currentGameNumber: number;
  starvationReports: PlayerStarvationReport[];
  dominoNodes: DominoSeriesProjectionNode[];
  canSelectBurnNow: boolean;
  onSelectBurnChampion: (championId: string) => void;
}

const ROLE_LABEL = {
  TOP: "Top",
  JNG: "Jungle",
  MID: "Mid",
  BOT: "Bot",
  SUP: "Support",
} as const;

const STATUS_TEXT = {
  HEALTHY: "Healthy",
  PINCHED: "Pinched",
  CRITICAL: "Few options left",
} as const;

const STATUS_CLASS = {
  HEALTHY: "text-success border-success",
  PINCHED: "text-warning border-warning",
  CRITICAL: "text-opponent border-opponent",
} as const;

export function DominoStarvationPanel({
  opponentTeam,
  currentGameNumber,
  starvationReports,
  dominoNodes,
  canSelectBurnNow,
  onSelectBurnChampion,
}: DominoStarvationPanelProps) {
  const record =
    recordMetadata.teams[opponentTeam.id as keyof typeof recordMetadata.teams];
  const throughDate = new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(recordMetadata.throughDate));

  return (
    <div className="bg-surface border border-line rounded-md">
      <div className="px-4 py-3 border-b border-line">
        <div className="text-xs font-semibold text-muted">Opponent champion pools</div>
        <h2 className="text-lg font-bold">
          Fearless pressure across the series
        </h2>
        <div className="mt-1 space-y-1 text-xs text-muted">
          <p className="flex flex-wrap items-center gap-1.5">
            {record
              ? `Records: ${record.wins}–${record.losses} from GRID through ${throughDate} (n=${record.games} games).`
              : `No GRID match record is available for ${opponentTeam.name} in this snapshot.`}
            {record && (
              <span className="inline-flex rounded border border-line px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-wide text-ink">
                AGGREGATE
              </span>
            )}
          </p>
          <p>
            Each cell shows the player&apos;s best champion still available and its
            comfort index (0-100), built from recorded games played and win rate.
            Future games assume each player&apos;s best remaining champion gets used
            or taken every game.
          </p>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm min-w-[640px]">
          <thead>
            <tr className="bg-surface-2 text-left">
              <th className="px-4 py-2 text-xs font-semibold text-muted">
                Player
              </th>
              {dominoNodes.map((n) => (
                <th
                  key={n.gameNumber}
                  className={`px-3 py-2 text-xs font-semibold ${
                    n.gameNumber === currentGameNumber
                      ? "text-c9-ink border-b-2 border-c9"
                      : "text-muted"
                  }`}
                >
                  Game {n.gameNumber}
                  <div className="font-normal">
                    {n.stateLabel === "COMPLETED"
                      ? "Completed"
                      : n.stateLabel === "LIVE"
                      ? "Current"
                      : "Projection"}{" "}
                    · {n.totalLockedCount} used
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ALL_ROLES.map((role) => (
              <tr key={role} className="border-t border-line">
                <td className="px-4 py-2 font-semibold">
                  {opponentTeam.roster[role].handle}
                  <div className="text-xs font-normal text-muted">
                    {ROLE_LABEL[role]}
                  </div>
                </td>
                {dominoNodes.map((n) => {
                  const cell = n.pinchedRoles.find((r) => r.role === role);
                  if (!cell) return <td key={n.gameNumber} />;
                  return (
                    <td
                      key={n.gameNumber}
                      className={`px-3 py-2 ${
                        n.gameNumber === currentGameNumber ? "bg-surface-2" : ""
                      }`}
                    >
                      <div className="font-semibold">{cell.topRemainingChamp}</div>
                      <div
                        className={`inline-flex items-center gap-1.5 mt-0.5 px-1.5 border rounded text-xs font-mono ${
                          STATUS_CLASS[cell.status]
                        }`}
                      >
                        {cell.topRemainingChamp === "None left"
                          ? "no recorded champion"
                          : `comfort ${cell.comfortScore}`}
                      </div>
                      <div className="text-xs text-muted">{STATUS_TEXT[cell.status]}</div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="px-4 py-3 border-t border-line">
        <h3 className="text-sm font-bold mb-2">
          Right now (Game {currentGameNumber})
        </h3>
        <ul className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-2">
          {starvationReports.map((rep) => {
            const burn = rep.recommendedBurnChampionId
              ? CHAMPION_BY_ID[rep.recommendedBurnChampionId]
              : null;
            const games = rep.availablePool.reduce((s, c) => s + c.games, 0);
            return (
              <li
                key={rep.role}
                className="flex items-start gap-3 py-2 border-b border-line"
              >
                <div className="w-24 shrink-0">
                  <div className="text-sm font-semibold">{rep.playerHandle}</div>
                  <div className="text-xs text-muted">
                    {ROLE_LABEL[rep.role]}
                  </div>
                  <div
                    className={`inline-block mt-1 px-1.5 border rounded text-xs ${
                      STATUS_CLASS[rep.starvationSeverity]
                    }`}
                  >
                    {STATUS_TEXT[rep.starvationSeverity]}
                  </div>
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap gap-1 mb-1">
                    {rep.availablePool.map((s) => (
                      <ChampionAvatar
                        key={s.championId}
                        championId={s.championId}
                        size="xs"
                      />
                    ))}
                    {rep.lockedOutChamps.map((c) => (
                      <ChampionAvatar
                        key={c}
                        championId={c}
                        size="xs"
                        status="FEARLESS_LOCKED"
                      />
                    ))}
                  </div>
                  <p className="text-xs text-muted leading-relaxed">
                    {rep.tacticalExplanation} Sample: {games} games.
                  </p>
                  {burn && canSelectBurnNow && (
                    <button
                      type="button"
                      onClick={() => onSelectBurnChampion(burn.id)}
                      className="mt-1.5 px-2.5 py-1 rounded border border-warning text-warning text-xs font-semibold hover:bg-line cursor-pointer"
                    >
                      Take {burn.name} now
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
