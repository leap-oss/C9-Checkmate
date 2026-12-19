"use client";

import React, { useEffect, useState } from "react";
import { ProTeamProfile } from "@/types/esports";
import { formatClock } from "@/lib/replay-insights";
import { loadMacroAggregates, type HeatSide, type MacroAggregates, type MacroTeam } from "@/lib/macro-aggregates";

const ROLES = [
  ["TOP", "Top"],
  ["JNG", "Jungle"],
  ["MID", "Mid"],
  ["BOT", "Bot"],
  ["SUP", "Support"],
] as const;
const WINDOW_LABELS = ["0 to 5 min", "5 to 10 min", "10 to 15 min"];
const OBJECTIVES: Array<[string, string]> = [
  ["Dragon", "Dragon"],
  ["Voidgrub", "Voidgrub"],
  ["Rift Herald", "Rift Herald"],
  ["Turret Plate", "Turret plate"],
  ["Baron Nashor", "Baron"],
];

const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "n/a");
const lead = (v: number | null | undefined) => (v == null ? "n/a" : `${v > 0 ? "+" : v < 0 ? "-" : ""}${(Math.abs(v) / 1000).toFixed(1)}k`);

function Column({ team }: { team: MacroTeam | undefined }) {
  return team ? (
    <>
      <td className="py-1.5 pr-3 font-mono">{team.games} games, {pct(team.wins, team.games)} won</td>
    </>
  ) : (
    <td className="py-1.5 pr-3 text-muted">no data</td>
  );
}

/** Share of time per map area from a 12x12 grid. Coordinates: x right, y down, Blue base bottom left, Red base top right. */
function zoneShares(grid: number[], side: HeatSide): Array<{ label: string; pct: number }> {
  const size = 12;
  const totals = new Map<string, number>();
  grid.forEach((v, i) => {
    const x = ((i % size) + 0.5) * (100 / size);
    const y = (Math.floor(i / size) + 0.5) * (100 / size);
    const blueBase = x < 22 && y > 78;
    const redBase = x > 78 && y < 22;
    const blueHalf = y > x; // below the river line
    const zone = blueBase ? (side === "BLUE" ? "Own base" : "Enemy base")
      : redBase ? (side === "RED" ? "Own base" : "Enemy base")
      : Math.abs(x + y - 100) <= 12 ? "Mid lane"
      : x < 18 || y < 18 ? "Top lane"
      : x > 82 || y > 82 ? "Bot lane"
      : Math.abs(x - y) <= 9 ? "River"
      : blueHalf === (side === "BLUE") ? "Own jungle" : "Enemy jungle";
    totals.set(zone, (totals.get(zone) ?? 0) + v);
  });
  const sum = [...totals.values()].reduce((a, b) => a + b, 0) || 1;
  return [...totals.entries()].map(([label, v]) => ({ label, pct: Math.round((v / sum) * 100) })).sort((a, b) => b.pct - a.pct);
}

function Heatmap({ team, color, label }: { team: MacroTeam; color: string; label: string }) {
  const [role, setRole] = useState<string>("JNG");
  const [side, setSide] = useState<HeatSide>("BLUE");
  const [win, setWin] = useState(0);
  const grid = team.heat[role]?.[side]?.[win];
  const zones = grid ? zoneShares(grid, side) : null;
  const n = team.heatGames[side];

  const group = (name: string, options: Array<[string, string]>, value: string, set: (v: string) => void) => (
    <div role="group" aria-label={name} className="inline-flex flex-wrap border border-line rounded overflow-hidden text-xs">
      {options.map(([v, l]) => (
        <button
          key={v}
          type="button"
          aria-pressed={value === v}
          onClick={() => set(v)}
          className={`px-2.5 py-1.5 font-semibold cursor-pointer ${value === v ? "bg-c9 text-draft font-bold" : "bg-surface text-muted hover:text-ink"}`}
        >
          {l}
        </button>
      ))}
    </div>
  );

  return (
    <div className="mt-5">
      <h3 className="text-sm font-bold">Where {label} spends its time</h3>
      <p className="mt-1 text-xs text-muted">
        Share of time spent in each area of the map, over {n} recorded games on this side. Areas are approximate: they are cut from a coarse 12 by 12 grid, so lane edges and river overlap a little.
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        {group("Role", ROLES.map(([v, l]) => [v, l]), role, setRole)}
        {group("Side", [["BLUE", "Blue side"], ["RED", "Red side"]], side, (v) => setSide(v as HeatSide))}
        {group("Time window", WINDOW_LABELS.map((l, i) => [String(i), l]), String(win), (v) => setWin(Number(v)))}
      </div>
      {zones ? (
        <ul className="mt-3 max-w-[460px] space-y-1.5" aria-label={`Share of time by map area for ${label}, ${ROLES.find(([v]) => v === role)?.[1]}, ${side.toLowerCase()} side, ${WINDOW_LABELS[win]}`}>
          {zones.map((z) => (
            <li key={z.label} className="grid grid-cols-[7.5rem_1fr_3rem] items-center gap-2 text-xs">
              <span className="font-semibold">{z.label}</span>
              <span className="h-3 rounded-sm bg-surface-2">
                <span className="block h-3 rounded-sm" style={{ width: `${z.pct}%`, background: color }} />
              </span>
              <span className="text-right font-mono">{z.pct}%</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-sm text-muted">
          Fewer than 2 recorded games on the {side.toLowerCase()} side, so no pattern is shown. One game is an anecdote.
        </p>
      )}
    </div>
  );
}

export function MacroScoutPanel({ opponentTeam, c9Team }: { opponentTeam: ProTeamProfile; c9Team: ProTeamProfile }) {
  const [data, setData] = useState<MacroAggregates | null | undefined>(undefined);
  const [heatOf, setHeatOf] = useState<"opp" | "c9">("opp");

  useEffect(() => {
    let cancelled = false;
    loadMacroAggregates().then((d) => !cancelled && setData(d));
    return () => { cancelled = true; };
  }, []);

  const opp = data?.teams[opponentTeam.id];
  const c9 = data?.teams[c9Team.id];

  return (
    <section id="macro-scout" data-tour="macro" className="scroll-mt-4 bg-surface border border-line rounded-md p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-bold">Macro scouting across recorded games</h2>
        <span className="inline-flex rounded border border-line px-1.5 py-0.5 font-mono text-xs font-bold tracking-wide text-ink">AGGREGATE</span>
      </div>
      <p className="mt-1 text-sm text-muted">
        How {opponentTeam.name} plays the early and mid game, summed over every recorded game against Cloud9 before the case-study cutoff. Cloud9 is shown for comparison across all its recorded games.
      </p>

      {data === undefined && <p role="status" className="mt-3 text-sm text-muted">Loading aggregates…</p>}
      {data === null && (
        <p className="mt-3 text-sm text-opponent">
          Could not load the macro aggregates. Run <code>npm run replays:bake</code> to build <code>public/replays/macro.json</code>.
        </p>
      )}
      {data && !opp && (
        <p className="mt-3 text-sm text-muted">
          No recorded games for {opponentTeam.name} before the cutoff, so there is nothing to aggregate for this team.
        </p>
      )}

      {data && opp && (
        <>
          <p className="mt-2 text-xs text-muted">{data.note}</p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[560px] border-collapse text-left text-xs">
              <caption className="sr-only">Objective timings and gold lead per team</caption>
              <thead>
                <tr className="border-b border-line text-muted">
                  <th className="py-1.5 pr-3 font-semibold">Measure</th>
                  <th className="py-1.5 pr-3 font-semibold">{opponentTeam.acronym}</th>
                  <th className="py-1.5 font-semibold">{c9Team.acronym}</th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-b border-line"><th scope="row" className="py-1.5 pr-3 font-semibold">Recorded games</th><Column team={opp} /><Column team={c9} /></tr>
                <tr className="border-b border-line">
                  <th scope="row" className="py-1.5 pr-3 font-semibold">First blood</th>
                  {[opp, c9].map((t, i) => (
                    <td key={i} className="py-1.5 pr-3 font-mono">
                      {t ? `${pct(t.firstBlood.taken, t.firstBlood.of)} of games, median ${t.firstBlood.medianSec != null ? formatClock(t.firstBlood.medianSec) : "n/a"}` : "no data"}
                    </td>
                  ))}
                </tr>
                {OBJECTIVES.map(([key, label]) => (
                  <tr key={key} className="border-b border-line">
                    <th scope="row" className="py-1.5 pr-3 font-semibold">First {label.toLowerCase()}</th>
                    {[opp, c9].map((t, i) => {
                      const o = t?.objectives[key];
                      return (
                        <td key={i} className="py-1.5 pr-3 font-mono">
                          {o ? `median ${o.medianFirstSec != null ? formatClock(o.medianFirstSec) : "n/a"}, first in ${o.tookFirst} of ${o.games}` : "no data"}
                        </td>
                      );
                    })}
                  </tr>
                ))}
                {[600, 900, 1200].map((T) => (
                  <tr key={T} className="border-b border-line">
                    <th scope="row" className="py-1.5 pr-3 font-semibold">Gold lead at {T / 60} min</th>
                    {[opp, c9].map((t, i) => (
                      <td key={i} className="py-1.5 pr-3 font-mono">
                        {t?.goldLead[String(T)] ? `${lead(t.goldLead[String(T)].avg)} (${t.goldLead[String(T)].n} games)` : "no data"}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-muted">
            Medians are over the games where the team took that objective. "First in" counts games where the team took it before the other team did. Voidgrub counts are grouped (a kill of three grubs shows once).
          </p>

          <div className="mt-4" role="group" aria-label="Team for the heat map">
            <div className="inline-flex border border-line rounded overflow-hidden text-xs">
              {([["opp", opponentTeam.acronym], ["c9", c9Team.acronym]] as const).map(([v, l]) => (
                <button key={v} type="button" aria-pressed={heatOf === v} onClick={() => setHeatOf(v)} className={`px-3 py-1.5 font-semibold cursor-pointer ${heatOf === v ? "bg-c9 text-draft font-bold" : "bg-surface text-muted hover:text-ink"}`}>
                  {l}
                </button>
              ))}
            </div>
          </div>
          {(heatOf === "opp" ? opp : c9) && (
            <Heatmap
              key={heatOf}
              team={(heatOf === "opp" ? opp : c9)!}
              color={heatOf === "opp" ? "var(--opponent)" : "var(--c9)"}
              label={heatOf === "opp" ? opponentTeam.name : c9Team.name}
            />
          )}
        </>
      )}
    </section>
  );
}
