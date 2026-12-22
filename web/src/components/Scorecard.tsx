import { formatOvers, runRate } from '@cricket/scoring';
import type { Innings, MatchState } from '@cricket/types';
import type { ReactNode } from 'react';
import { dismissalText, plural } from '../feed/describe';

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
        <span className="font-semibold">{inn.battingTeam}</span>
        <span className="font-score text-2xl font-semibold tabular-nums">
          {inn.runs}/{inn.wickets} <span className="text-lg font-medium text-muted">({formatOvers(inn.balls)})</span>
        </span>
      </h3>

      <Table label={`${inn.battingTeam} batting`} columns={['Batter', 'Runs', 'Balls', '4s', '6s', 'Rate']}>
        {batted.map((b) => (
          <Row
            key={b.name}
            title={b.name}
            note={dismissalText(b)}
            cells={[b.runs, b.balls, b.fours, b.sixes, b.balls ? ((b.runs / b.balls) * 100).toFixed(0) : '0']}
          />
        ))}
      </Table>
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
          <Table label={`${inn.bowlingTeam} bowling`} columns={['Bowler', 'Overs', 'Mdns', 'Runs', 'Wkts', 'Econ']}>
            {inn.bowling.map((b) => (
              <Row
                key={b.name}
                title={b.name}
                cells={[formatOvers(b.balls), b.maidens, b.runs, b.wickets, runRate(b.runs, b.balls).toFixed(1)]}
              />
            ))}
          </Table>
        </div>
      )}
    </section>
  );
}

function Table({ label, columns, children }: { label: string; columns: string[]; children: ReactNode }) {
  return (
    <table aria-label={label} className="w-full table-fixed text-sm">
      <thead className="border-y border-line bg-page text-muted">
        <tr>
          {columns.map((name, i) => (
            <th key={name} scope="col" className={i === 0 ? 'py-2 pl-4 text-left font-medium' : 'w-11 py-2 text-right font-medium last:w-13 last:pr-4'}>
              {name}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-line">{children}</tbody>
    </table>
  );
}

function Row({ title, note, cells }: { title: string; note?: string; cells: (string | number)[] }) {
  return (
    <tr>
      <th scope="row" className="py-2 pl-4 text-left font-medium">
        {title}
        {note && <span className="block font-normal text-muted">{note}</span>}
      </th>
      {cells.map((cell, i) => (
        <td key={i} className={`py-2 text-right align-top tabular-nums last:pr-4 ${i === 0 ? 'font-semibold' : ''}`}>
          {cell}
        </td>
      ))}
    </tr>
  );
}
