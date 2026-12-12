import backtestSummary from "@/data/backtest-summary.json";

const formatObservedRate = (
  metric: typeof backtestSummary.baselines.opponentMostFrequent.top1,
  n: number
) => {
  if (metric.hitRatePct === null || !metric.ci95Pct) return "Not available";
  return `${metric.hitRatePct.toFixed(2)}% (${metric.hits.toLocaleString("en-US")}/${n.toLocaleString("en-US")}; 95% Wilson ${metric.ci95Pct[0].toFixed(2)}–${metric.ci95Pct[1].toFixed(2)}%)`;
};

export function BacktestSummaryPanel() {
  const { cohort, baselines, limitations } = backtestSummary;

  return (
    <section className="bg-surface border border-line rounded-md p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-bold">
          How predictable are pro champion picks?
        </h2>
        <span className="inline-flex rounded border border-line px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-wide text-ink">
          AGGREGATE
        </span>
      </div>
      <p className="mt-1 text-sm text-muted">
        Simple baselines for guessing a player's next champion from their history. This is context for reading the pool data above, not a test of this app's recommendations.
      </p>
      <p className="mt-2 text-xs text-muted">
        Sample: {cohort.decisions.toLocaleString("en-US")} decisions across {cohort.series.toLocaleString("en-US")} verified Fearless series and {cohort.games.toLocaleString("en-US")} games.
      </p>

      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[640px] border-collapse text-left text-xs">
          <caption className="sr-only">Historical champion-pick baseline results</caption>
          <thead>
            <tr className="border-b border-line text-muted">
              <th scope="col" className="py-2 pr-3 font-semibold">Baseline</th>
              <th scope="col" className="py-2 pr-3 font-semibold">Top-1</th>
              <th scope="col" className="py-2 font-semibold">Top-3</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-b border-line align-top">
              <th scope="row" className="py-2 pr-3 font-semibold text-ink">
                Opponent&apos;s most-picked champion
              </th>
              <td className="py-2 pr-3 tabular-nums">{formatObservedRate(baselines.opponentMostFrequent.top1, cohort.decisions)}</td>
              <td className="py-2 tabular-nums">{formatObservedRate(baselines.opponentMostFrequent.top3, cohort.decisions)}</td>
            </tr>
            <tr className="border-b border-line align-top">
              <th scope="row" className="py-2 pr-3 font-semibold text-ink">
                Random from remaining observed pool
              </th>
              <td className="py-2 pr-3 tabular-nums">
                {baselines.randomFromRemainingPool.top1ExpectedHitRatePct.toFixed(2)}% expected; no Wilson interval
              </td>
              <td className="py-2 tabular-nums">
                {baselines.randomFromRemainingPool.top3ExpectedHitRatePct.toFixed(2)}% expected; no Wilson interval
              </td>
            </tr>
            <tr className="align-top">
              <th scope="row" className="py-2 pr-3 font-semibold text-ink">
                Highest smoothed historical win rate
              </th>
              <td className="py-2 pr-3 tabular-nums">{formatObservedRate(baselines.highestSmoothedWinRate.top1, cohort.decisions)}</td>
              <td className="py-2 tabular-nums">{formatObservedRate(baselines.highestSmoothedWinRate.top3, cohort.decisions)}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <details className="mt-3 border-t border-line pt-2 text-xs">
        <summary className="cursor-pointer font-semibold text-ink hover:underline">
          Verified event rules and limitations ({cohort.eventEvidence.length} events)
        </summary>
        <ul className="mt-2 space-y-1.5 text-muted">
          {cohort.eventEvidence.map((item) => (
            <li key={item.event}>
              {item.event}: {item.series} series, {item.games} games. {item.rule}{" "}
              <a
                href={item.sourceUrl}
                target="_blank"
                rel="noreferrer"
                className="text-ink underline underline-offset-2"
              >
                Riot source
              </a>
              {item.formatSourceUrl && (
                <>
                  {" "}
                  <a
                    href={item.formatSourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-ink underline underline-offset-2"
                  >
                    Event format
                  </a>
                </>
              )}
            </li>
          ))}
        </ul>
        <p className="mt-2 text-muted">
          Excluded {cohort.exclusions.singleGameSeries} single-game series, {cohort.exclusions.stageFilteredSeries} stage-filtered series, and {cohort.exclusions.repeatedPickSeries} series with a repeated pick. Event formats without verified rule sources: {cohort.exclusions.unverifiedEvents.join(", ")}.
        </p>
        <ul className="mt-2 list-disc space-y-1 pl-4 text-muted">
          {limitations.map((limitation) => <li key={limitation}>{limitation}</li>)}
        </ul>
      </details>
    </section>
  );
}