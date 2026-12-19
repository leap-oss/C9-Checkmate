"use client";

import React, { useId, useMemo, useState } from "react";
import { formatClock, keyMoments, leadSeries, type StatRow } from "@/lib/replay-insights";
import type { RealGridGameReplayPayload } from "@/lib/stl-grid-data";

interface ReplayStatsProps {
  stats: StatRow[];
  players: RealGridGameReplayPayload["players"];
  durationSec: number;
  timeSec: number;
  c9TeamId: string;
  c9IsBlue: boolean;
  c9Tag: string;
  oppTag: string;
  onSeek: (sec: number) => void;
}

const W = 600;
const H = 140;

const k = (n: number) => `${n > 0 ? "+" : n < 0 ? "-" : ""}${(Math.abs(n) / 1000).toFixed(1)}k`;

/** Gold and XP lead over time, key moments, and the final scoreboard of a recorded game. */
export function ReplayStats({ stats, players, durationSec, timeSec, c9TeamId, c9IsBlue, c9Tag, oppTag, onSeek }: ReplayStatsProps) {
  const [metric, setMetric] = useState<"gold" | "xp">("gold");
  const clipId = useId().replace(/:/g, "");

  const gold = useMemo(() => leadSeries(stats, "gold", c9IsBlue), [stats, c9IsBlue]);
  const xp = useMemo(() => leadSeries(stats, "xp", c9IsBlue), [stats, c9IsBlue]);
  const series = metric === "gold" ? gold : xp;
  const moments = useMemo(() => keyMoments(gold), [gold]);

  const span = Math.max(1, durationSec);
  const maxAbs = Math.max(metric === "gold" ? 2000 : 3000, ...series.map(([, v]) => Math.abs(v)));
  const x = (t: number) => (Math.min(t, span) / span) * W;
  const y = (v: number) => H / 2 - (v / maxAbs) * (H / 2 - 6);
  const line = series.map(([t, v]) => `${x(t).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const area = `M0,${H / 2} L${line.replace(/ /g, " L")} L${x(series[series.length - 1]?.[0] ?? 0).toFixed(1)},${H / 2} Z`;

  const now = [...series].reverse().find(([t]) => t <= timeSec) ?? series[0];
  const peak = series.reduce((best, p) => (Math.abs(p[1]) > Math.abs(best[1]) ? p : best), series[0] ?? [0, 0]);
  const unit = metric === "gold" ? "gold" : "XP";
  const who = (v: number) => (v >= 0 ? c9Tag : oppTag);
  const summary = `${unit} lead over time. Biggest gap ${who(peak[1])} ${k(Math.abs(peak[1]))} at ${formatClock(peak[0])}.`;

  const teams = [
    { id: "c9", tag: c9Tag, rows: players.filter((p) => (p.teamId === c9TeamId)) },
    { id: "opp", tag: oppTag, rows: players.filter((p) => p.teamId !== c9TeamId) },
  ];
  const roleOrder = ["TOP", "JNG", "MID", "BOT", "SUP"];

  return (
    <div className="border border-line rounded-md overflow-hidden">
      <div className="px-3.5 py-2.5 bg-surface-2 border-b border-line flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-bold">Gold and XP lead</span>
        <div role="group" aria-label="Metric" className="inline-flex border border-line rounded overflow-hidden text-xs">
          {(["gold", "xp"] as const).map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={metric === m}
              onClick={() => setMetric(m)}
              className={`px-3 py-1 font-semibold cursor-pointer ${metric === m ? "bg-c9 text-draft font-bold" : "bg-surface text-muted hover:text-ink"}`}
            >
              {m === "gold" ? "Gold" : "XP"}
            </button>
          ))}
        </div>
      </div>

      <div className="p-3.5 space-y-3">
        <div className="flex justify-between text-xs font-semibold">
          <span className="text-c9-ink">{c9Tag} ahead (above the line)</span>
          <span className="text-opponent">{oppTag} ahead (below)</span>
        </div>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          role="img"
          aria-label={summary}
          className="w-full h-32 cursor-pointer rounded bg-surface-2"
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            onSeek(Math.round(((e.clientX - r.left) / r.width) * span));
          }}
        >
          <defs>
            <clipPath id={`${clipId}-up`}><rect x="0" y="0" width={W} height={H / 2} /></clipPath>
            <clipPath id={`${clipId}-down`}><rect x="0" y={H / 2} width={W} height={H / 2} /></clipPath>
          </defs>
          {moments.map((m) => (
            <rect key={m.startSec} x={x(m.startSec)} y="0" width={Math.max(2, x(m.endSec) - x(m.startSec))} height={H} fill="currentColor" opacity="0.08" />
          ))}
          <path d={area} fill="var(--c9)" opacity="0.4" clipPath={`url(#${clipId}-up)`} />
          <path d={area} fill="var(--opponent)" opacity="0.4" clipPath={`url(#${clipId}-down)`} />
          <line x1="0" y1={H / 2} x2={W} y2={H / 2} stroke="var(--control-line)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          <polyline points={line} fill="none" stroke="currentColor" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
          <line x1={x(timeSec)} y1="0" x2={x(timeSec)} y2={H} stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        </svg>
        <p className="text-xs text-muted">
          At <span className="font-mono font-semibold text-ink">{formatClock(timeSec)}</span>:{" "}
          <span className="font-semibold text-ink">
            {Math.abs(now?.[1] ?? 0) < 1 ? "even" : `${who(now[1])} ${k(Math.abs(now[1]))} ${unit}`}
          </span>
          . Team totals sampled about every 10 s. Click the chart or use the replay slider to jump.
        </p>

        <div>
          <h3 className="text-xs font-bold mb-1.5">Key moments (biggest gold swings in one minute)</h3>
          {moments.length === 0 ? (
            <p className="text-xs text-muted">No swing larger than 1k gold in a minute in this game.</p>
          ) : (
            <ol className="flex flex-wrap gap-2">
              {moments.map((m) => (
                <li key={m.startSec}>
                  <button
                    type="button"
                    onClick={() => onSeek(m.startSec)}
                    className="text-xs border border-line rounded px-2.5 py-1.5 bg-surface hover:bg-surface-2 cursor-pointer text-left"
                  >
                    <span className="font-mono font-bold">{formatClock(m.startSec)}</span>{" "}
                    {m.swing >= 0 ? c9Tag : oppTag} gains {(Math.abs(m.swing) / 1000).toFixed(1)}k gold in {Math.round(m.endSec - m.startSec)} s
                  </button>
                </li>
              ))}
            </ol>
          )}
        </div>

        <details>
          <summary className="text-xs font-bold cursor-pointer">Final scoreboard</summary>
          <div className="overflow-x-auto mt-2">
            <table className="w-full min-w-[460px] text-xs">
              <caption className="sr-only">Final values at the end of the game</caption>
              <thead>
                <tr className="text-left text-muted">
                  <th className="py-1 pr-2 font-semibold">Player</th>
                  <th className="py-1 pr-2 font-semibold">Role</th>
                  <th className="py-1 pr-2 font-semibold">Champion</th>
                  <th className="py-1 pr-2 font-semibold">K/D/A</th>
                  <th className="py-1 pr-2 font-semibold">Gold</th>
                  <th className="py-1 pr-2 font-semibold">XP</th>
                  <th className="py-1 font-semibold">Vision</th>
                </tr>
              </thead>
              <tbody>
                {teams.map((t) => (
                  <React.Fragment key={t.id}>
                    <tr><th colSpan={7} scope="colgroup" className={`pt-2 text-left font-bold ${t.id === "c9" ? "text-c9-ink" : "text-opponent"}`}>{t.tag}</th></tr>
                    {[...t.rows].sort((a, b) => roleOrder.indexOf(a.role) - roleOrder.indexOf(b.role)).map((p) => (
                      <tr key={p.playerId} className="border-t border-line">
                        <td className="py-1 pr-2 font-semibold">{p.handle}</td>
                        <td className="py-1 pr-2">{p.role}</td>
                        <td className="py-1 pr-2">{p.championName}</td>
                        <td className="py-1 pr-2 font-mono">{p.kills}/{p.deaths}/{p.assists}</td>
                        <td className="py-1 pr-2 font-mono">{p.netWorth != null ? `${(p.netWorth / 1000).toFixed(1)}k` : "n/a"}</td>
                        <td className="py-1 pr-2 font-mono">{p.experiencePoints != null ? `${(p.experiencePoints / 1000).toFixed(1)}k` : "n/a"}</td>
                        <td className="py-1 font-mono">{p.visionScore ?? "n/a"}</td>
                      </tr>
                    ))}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted mt-2">Damage and item purchases are in the raw feed but are not shown: their meaning has not been verified here.</p>
        </details>
      </div>
    </div>
  );
}
