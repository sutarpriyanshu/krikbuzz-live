import type { InningsSummary } from '../feed/types';

/** The recap of the innings that ended last. Open while it is news, then folded away. */
export function SummaryCard({ summary, isNews }: { summary: InningsSummary; isNews: boolean }) {
  const { team, score, headline, highlights } = summary;
  return (
    <details open={isNews} className="border-b border-line px-4 py-3">
      <summary className="cursor-pointer text-sm font-semibold">
        Innings recap: {team} {score}
      </summary>
      <p className="mt-2 font-medium">{headline}</p>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
        {highlights.map((highlight) => (
          <li key={highlight}>{highlight}</li>
        ))}
      </ul>
    </details>
  );
}
