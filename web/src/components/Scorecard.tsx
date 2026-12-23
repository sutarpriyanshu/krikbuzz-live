import { formatOvers, runRate } from '@cricket/scoring';
import type { Innings, MatchState } from '@cricket/types';
import { dismissalText, plural } from '../feed/describe';
import { ScoreRow, ScoreTable } from './ScoreTable';

export function Scorecard({ state }: { state: MatchState }) {
  return (
    <div className="divide-y-8 divide-page">
      {state.innings.toReversed().map((inn) => (
        <InningsCard key={inn.number} inn={inn} />
      ))}
    </div>
  );
}

function InningsCard({ inn }: { inn: Innings }) {
  const batted = inn.batting.filter((b) => b.status !== 'yetToBat');
  const waiting = inn.batting.filter((b) => b.status === 'yetToBat');
  const { wide, noBall, bye, legBye } = inn.extras;
  return (
    <section aria-label={`${inn.battingTeam} innings`} className="pb-4">
      <h3 className="flex items-baseline justify-between gap-3 px-4 pb-2 pt-4">
        <span className="title">{inn.battingTeam}</span>
        <span className="shrink-0 font-display text-3xl tabular-nums">
          {inn.runs}/{inn.wickets} <span className="text-lg text-muted">({formatOvers(inn.balls)})</span>
        </span>
      </h3>

      <ScoreTable label={`${inn.battingTeam} batting`} columns={['Batter', 'Runs', 'Balls', '4s', '6s', 'Rate']}>
        {batted.map((b) => (
          <ScoreRow
            key={b.name}
            title={b.name}
            note={dismissalText(b)}
            cells={[b.runs, b.balls, b.fours, b.sixes, b.balls ? ((b.runs / b.balls) * 100).toFixed(0) : '0']}
          />
        ))}
      </ScoreTable>
      <div className="space-y-1 px-4 pt-2 text-sm text-muted">
        <p>
          Extras {wide + noBall + bye + legBye}: {plural(wide, 'wide')}, {plural(noBall, 'no-ball')}, {plural(bye, 'bye')},{' '}
          {plural(legBye, 'leg bye')}
        </p>
        {waiting.length > 0 && <p>{inn.closed ? 'Did not bat' : 'Yet to bat'}: {waiting.map((b) => b.name).join(', ')}</p>}
        {inn.fallOfWickets.length > 0 && (
          <p>
            Wickets fell at:{' '}
            {inn.fallOfWickets.map((w) => `${w.runs}/${w.wicket} (${w.player}, ${formatOvers(w.balls)})`).join(', ')}
          </p>
        )}
      </div>

      {inn.bowling.length > 0 && (
        <div className="pt-4">
          <ScoreTable label={`${inn.bowlingTeam} bowling`} columns={['Bowler', 'Overs', 'Mdns', 'Runs', 'Wkts', 'Econ']}>
            {inn.bowling.map((b) => (
              <ScoreRow
                key={b.name}
                title={b.name}
                cells={[formatOvers(b.balls), b.maidens, b.runs, b.wickets, runRate(b.runs, b.balls).toFixed(1)]}
              />
            ))}
          </ScoreTable>
        </div>
      )}
    </section>
  );
}
