"use client";

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

interface TourStep {
  target: string;
  title: string;
  body: string;
}

const STEPS: TourStep[] = [
  {
    target: "opponent",
    title: "Choose the opponent",
    body: "Pick the team you are preparing for. Their recorded champion pools, bans and first picks from GRID match data drive every suggestion in the app.",
  },
  {
    target: "series",
    title: "Set up the series",
    body: "Choose Bo5, Bo3 or Bo1 (the ⋯ menu also sets whether a champion picked in an earlier game is locked for both teams or only for the team that picked it). Choose whether Cloud9 starts on Blue or Red. “Simulate opponent” lets the app make the opponent's picks and bans; switch to manual to enter them yourself.",
  },
  {
    target: "recommendation",
    title: "Follow the recommendation",
    body: "On Cloud9's turn this card suggests one ban or pick. It shows why, the recorded games behind it, and what it changes for the opponent. Press the button to take it, or open “Other options”.",
  },
  {
    target: "grid",
    title: "Or pick any champion",
    body: "Click a champion to ban or pick it. Filter by role or search by name. Champions that are banned, picked, or locked from an earlier game (Fearless) are dimmed and cannot be chosen.",
  },
  {
    target: "actions",
    title: "Control the draft",
    body: "Undo or redo a step, auto-simulate one turn or the whole game, or reset. After all 20 steps, “Lock champions and start Game 2” carries this game's picks into the next one.",
  },
  {
    target: "opponent-read",
    title: "Read the opponent",
    body: "Their side record, most common first-phase bans, usual Blue first picks and which role gets the last pick, all counted from recorded games. “Most exposed role” shows who loses the most if their best champion is removed.",
  },
  {
    target: "pressure",
    title: "Watch the pools shrink",
    body: "This table shows, for each opponent player, the best champion still available in every game of the series. When a role runs low on recorded champions, banning or taking their best one hurts the most.",
  },
  {
    target: "backtest",
    title: "How predictable are pro picks?",
    body: "Evidence for how far to trust the suggestions. It compares simple history baselines and this app's own pick recommender against thousands of recorded pro picks. The recommender beats chance by about five times but not the simple “most-played champion” baseline, and the panel says so.",
  },
  {
    target: "macro",
    title: "Scout across many games",
    body: "How this opponent plays across every recorded game against Cloud9 before the case-study cutoff: when they take first blood, dragon, grubs and turret plates, how big their gold lead is at 10, 15 and 20 minutes, and a heat map of where each role spends the first 15 minutes.",
  },
  {
    target: "draft-replay",
    title: "Replay a recorded draft",
    body: "Steps through the real pick and ban order of a recorded series, one action at a time, separate from your own draft.",
  },
  {
    target: "map-header",
    title: "Watch the early game",
    body: "“Recorded GRID” replays a whole real match with movement interpolated between samples; the hosted demo uses one sample every 6 seconds. Below the map are a gold and XP lead chart with the biggest swings, and a final scoreboard. “Illustrative scenario” is a scripted first 14 minutes built from your draft, not a prediction. Change the speed with 15x, 30x or 60x.",
  },
  {
    target: "event-feed",
    title: "Jump through the event feed",
    body: "Kills, objectives and turret plates in order, with filters. For a recorded match this is the GRID event feed with the real kill locations; for the illustrative scenario it is scripted. Click an entry to jump the replay to that moment.",
  },
  {
    target: "header-actions",
    title: "Share or try a real series",
    body: "Share copies a link to your series. The case study (in the ⋯ menu on small screens) loads a real playoff series, Team Liquid vs Cloud9, at Game 4 with Games 1 to 3 locked, so you can try a realistic draft straight away.",
  },
];

const PAD = 6;
const GAP = 12;

interface Layout {
  spot: { top: number; left: number; width: number; height: number } | null;
  tip: { top?: number; bottom?: number; left: number; width: number };
}

export function GuideTour({
  open,
  onClose,
  onLoadCaseStudy,
  onStepTarget,
}: {
  open: boolean;
  onClose: () => void;
  onLoadCaseStudy: () => void;
  /** Lets the page reveal a target first, for example a control inside the phone menu. */
  onStepTarget?: (target: string) => void;
}) {
  const [index, setIndex] = useState(0);
  const [layout, setLayout] = useState<Layout | null>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const stepCallback = useRef(onStepTarget);
  stepCallback.current = onStepTarget;
  const primary = useRef<HTMLButtonElement>(null);
  const step = STEPS[index];
  const last = index === STEPS.length - 1;

  const place = useCallback(() => {
    const el = document.querySelector<HTMLElement>(`[data-tour="${step.target}"]`);
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = Math.min(380, vw - 2 * GAP);
    const tipHeight = tipRef.current?.offsetHeight ?? 220;
    if (!el) {
      setLayout({ spot: null, tip: { bottom: GAP, left: (vw - width) / 2, width } });
      return;
    }
    const r = el.getBoundingClientRect();
    const spot = {
      top: r.top - PAD,
      left: r.left - PAD,
      width: r.width + 2 * PAD,
      height: r.height + 2 * PAD,
    };
    const left = Math.max(GAP, Math.min(r.left, vw - width - GAP));
    const below = vh - (r.bottom + PAD) - GAP;
    const above = r.top - PAD - GAP;
    if (below >= tipHeight) {
      setLayout({ spot, tip: { top: r.bottom + PAD + GAP, left, width } });
    } else if (above >= tipHeight) {
      setLayout({ spot, tip: { top: r.top - PAD - GAP - tipHeight, left, width } });
    } else {
      // Large or awkwardly placed target: dock the tip at the bottom of the screen.
      setLayout({ spot, tip: { bottom: GAP, left: (vw - width) / 2, width } });
    }
  }, [step.target]);

  // Scroll the target into view when the step changes.
  useEffect(() => {
    if (!open) return;
    stepCallback.current?.(step.target);
    const later = window.setTimeout(place, 150); // the target may only exist after the page reacts
    const el = document.querySelector<HTMLElement>(`[data-tour="${step.target}"]`);
    if (el) {
      const r = el.getBoundingClientRect();
      const tall = r.height > window.innerHeight * 0.55;
      el.scrollIntoView({ block: tall ? "start" : "center", behavior: "auto" });
    }
    const id = requestAnimationFrame(place);
    return () => {
      cancelAnimationFrame(id);
      window.clearTimeout(later);
    };
  }, [open, index, step.target, place]);

  // Re-measure after the tip renders, and when the page moves.
  useLayoutEffect(() => {
    if (open) place();
  }, [open, index, place]);

  useEffect(() => {
    if (!open) return;
    let frame = 0;
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(place);
    };
    window.addEventListener("resize", schedule);
    window.addEventListener("scroll", schedule, true);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", schedule, true);
    };
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    setIndex(0);
  }, [open]);

  useEffect(() => {
    if (open) primary.current?.focus({ preventScroll: true });
  }, [open, index]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      else if (event.key === "ArrowRight" && !last) setIndex((i) => i + 1);
      else if (event.key === "ArrowLeft") setIndex((i) => Math.max(0, i - 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose, last]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50" aria-live="polite">
      {/* Blocks clicks on the page while the tour runs. */}
      <div className="absolute inset-0" />
      {layout?.spot && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute rounded-lg ring-2 ring-warning transition-all duration-150"
          style={{
            top: layout.spot.top,
            left: layout.spot.left,
            width: layout.spot.width,
            height: layout.spot.height,
            boxShadow: "0 0 0 9999px rgba(0,0,0,0.62)",
          }}
        />
      )}
      {layout && !layout.spot && <div className="absolute inset-0 bg-black/60" />}
      <div
        ref={tipRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
        className="absolute rounded-md border border-line bg-surface p-4 text-ink shadow-lg"
        style={{
          top: layout?.tip.top,
          bottom: layout?.tip.bottom,
          left: layout?.tip.left ?? GAP,
          width: layout?.tip.width ?? 340,
          visibility: layout ? "visible" : "hidden",
        }}
      >
        <div className="flex items-center justify-between text-xs font-semibold text-muted">
          <span>
            Step {index + 1} of {STEPS.length}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="hover:text-ink cursor-pointer"
          >
            Skip tour
          </button>
        </div>
        <h2 id="tour-title" className="mt-1 text-base font-bold">
          {step.title}
        </h2>
        <p className="mt-1.5 text-sm leading-relaxed text-muted">{step.body}</p>
        <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
          {index > 0 && (
            <button
              type="button"
              onClick={() => setIndex(index - 1)}
              className="rounded-md border border-line bg-surface-2 px-3 py-1.5 text-sm font-semibold hover:bg-line cursor-pointer"
            >
              Back
            </button>
          )}
          {last ? (
            <>
              <button
                type="button"
                onClick={() => {
                  onLoadCaseStudy();
                  onClose();
                }}
                className="rounded-md border border-line bg-surface-2 px-3 py-1.5 text-sm font-semibold hover:bg-line cursor-pointer"
              >
                Load case study
              </button>
              <button
                ref={primary}
                type="button"
                onClick={onClose}
                className="rounded-md bg-warning px-3 py-1.5 text-sm font-bold text-draft cursor-pointer"
              >
                Start drafting
              </button>
            </>
          ) : (
            <button
              ref={primary}
              type="button"
              onClick={() => setIndex(index + 1)}
              className="rounded-md bg-warning px-3 py-1.5 text-sm font-bold text-draft cursor-pointer"
            >
              Next
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
