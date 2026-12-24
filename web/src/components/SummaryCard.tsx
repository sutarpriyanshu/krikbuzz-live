import type { InningsSummary } from '../feed/types';

/** The recap of the innings that ended last. Open while it is news, then folded away. */
export function SummaryCard({ summary, isNews }: { summary: InningsSummary; isNews: boolean }) {
  const { team, score, headline, highlights } = summary;
  return (
    <details open={isNews} className="border-b border-line bg-raised/50 px-4 py-3 md:px-6">
      <summary className="cursor-pointer text-sm font-semibold">
        Innings recap: {team} {score}
      </summary>
      <p className="mt-3 font-display text-2xl leading-tight">{headline}</p>
      <ul className="mt-3 list-disc space-y-1.5 pl-5">
        {highlights.map((highlight) => (
          <li key={highlight}>{highlight}</li>
        ))}
      </ul>
    </details>
  );
}
