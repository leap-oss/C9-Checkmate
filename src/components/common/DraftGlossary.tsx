"use client";

import React from "react";

const TERMS: Array<{ term: string; text: string }> = [
  {
    term: "Ban / pick",
    text: "Each team removes 5 champions (ban) and then chooses 5 champions (pick), one per role: Top, Jungle, Mid, Bot, Support.",
  },
  {
    term: "Fearless",
    text: "In a best-of-5, a champion picked in any earlier game cannot be picked again for the rest of the series.",
  },
  {
    term: "Scenario score",
    text: "An uncalibrated score from the bundled practice profile and draft rules. It is not a measured player rating or match probability.",
  },
  {
    term: "Cliff-drop",
    text: "The difference between the top two scores in a practice profile after earlier picks are locked. It does not establish a real player's performance drop.",
  },
  {
    term: "Lane swap",
    text: "A team moves its duo lane to another lane to avoid a bad early matchup.",
  },
];

export function DraftGlossary() {
  return (
    <details className="group border border-line bg-surface-2 rounded-md">
      <summary className="cursor-pointer select-none px-3 py-2 text-sm font-semibold text-ink flex items-center justify-between">
        New to draft terms? Plain-English glossary
        <span className="text-xs text-muted group-open:hidden">Show</span>
        <span className="text-xs text-muted hidden group-open:inline">Hide</span>
      </summary>
      <dl className="px-3 pb-3 space-y-2">
        {TERMS.map((t) => (
          <div key={t.term}>
            <dt className="text-xs font-semibold text-ink">{t.term}</dt>
            <dd className="text-xs text-muted leading-relaxed">{t.text}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}
