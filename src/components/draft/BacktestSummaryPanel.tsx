import backtestSummary from "@/data/backtest-summary.json";
import recBacktest from "@/data/recommendation-backtest.json";
import tuning from "@/data/recommendation-tuning.json";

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
        <span className="inline-flex rounded border border-line px-1.5 py-0.5 font-mono text-xs font-bold tracking-wide text-ink">
          AGGREGATE
        </span>
      </div>
      <p className="mt-1 text-sm text-muted">
        How well simple history baselines predict a player's next champion, and how this app's pick recommender compares on recorded drafts.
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

      <div className="mt-4 border-t border-line pt-3">
        <h3 className="text-sm font-bold">Pick recommender on recorded drafts</h3>
        <p className="mt-1 text-xs text-muted">
          Each recorded pick by T1, Gen.G, G2, FlyQuest and Team Liquid is replayed with a profile cut off just before its series. A hit means the real pick was in the recommender&apos;s top choices.{" "}
          {recBacktest.allDecisions.recommender.decisions.toLocaleString("en-US")} decisions in {recBacktest.cohort.teamGamesEvaluated} team-games. Cloud9 has no decisions here because its LCS 2026 series have no verified Fearless rule source.
        </p>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[520px] border-collapse text-left text-xs">
            <caption className="sr-only">Recommender versus baselines on recorded picks</caption>
            <thead>
              <tr className="border-b border-line text-muted">
                <th scope="col" className="py-2 pr-3 font-semibold">Method</th>
                <th scope="col" className="py-2 pr-3 font-semibold">Top-1</th>
                <th scope="col" className="py-2 font-semibold">Top-3</th>
              </tr>
            </thead>
            <tbody>
              {([
                ["CHECKMATE pick recommender", recBacktest.allDecisions.recommender],
                ["Most-played champion of an open role", recBacktest.allDecisions.mostPlayedBaseline],
              ] as const).map(([label, row]) => (
                <tr key={label} className="border-b border-line align-top">
                  <th scope="row" className="py-2 pr-3 font-semibold text-ink">{label}</th>
                  <td className="py-2 pr-3 tabular-nums">
                    {row.top1.hitRatePct}% ({row.top1.ci95Pct?.[0]}–{row.top1.ci95Pct?.[1]}%)
                  </td>
                  <td className="py-2 tabular-nums">
                    {row.top3.hitRatePct}% ({row.top3.ci95Pct?.[0]}–{row.top3.ci95Pct?.[1]}%)
                  </td>
                </tr>
              ))}
              <tr className="align-top">
                <th scope="row" className="py-2 pr-3 font-semibold text-ink">Random legal champion</th>
                <td className="py-2 pr-3 tabular-nums">{recBacktest.allDecisions.randomBaseline.top1ExpectedPct}% expected</td>
                <td className="py-2 tabular-nums">{recBacktest.allDecisions.randomBaseline.top3ExpectedPct}% expected</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-muted">
          The recommender finds the real pick about five times as often as chance, but not more often than simply suggesting each player&apos;s most-played champion. Its added value is role-safe lineups, Fearless denial and the evidence it shows, not a higher hit rate.
        </p>
        <p className="mt-2 text-xs text-muted">
          We also tried tuning the weights. A search on the oldest {tuning.split.trainSeries} series found weights that looked
          better there, but on the newest {tuning.split.testSeries} series (never seen by the search) they found the real pick in the top 3{" "}
          {(tuning.best.test.top3 * 100).toFixed(1)}% of the time against {(tuning.default.test.top3 * 100).toFixed(1)}% for the shipped weights, and
          the most-played baseline got {(tuning.mostPlayedBaseline.test.top3 * 100).toFixed(1)}%. The gains did not carry over, so the weights stay as set by hand.
        </p>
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