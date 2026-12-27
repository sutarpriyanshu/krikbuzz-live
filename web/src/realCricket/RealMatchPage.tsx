import { isWithoutScore, type RealCard, type RealDetail, type RealGroup, type RealInnings } from '@realCricket/types';
import { Crest } from '../components/Crest';
import { ScoreRow, ScoreTable } from '../components/ScoreTable';
import { dayOf, strikeRate, timeOf } from '../leagues/format';
import { PageBody, PageHead, Panel, Waiting } from '../leagues/parts';
import { useLoad } from '../leagues/useLoad';
import { inBattingOrder, momentOf, REFRESH_MS } from './scores';

const NOTE =
  'Scores come from Highlightly, and those of some smaller matches from CricketData. Our server fetches them on its own timer, 100 times a day at most from each, so they can be 5 to 45 minutes behind play. A scorecard is always from the same moment as the score.';

export function RealMatchPage({ id }: { id: string }) {
  const loaded = useLoad<RealDetail>(`/api/real-matches/${encodeURIComponent(id)}`, REFRESH_MS);
  if (!loaded.data) return <Waiting of="The match" loaded={loaded} />;
  const { match, updatedAt, card, table } = loaded.data;
  const { teams, contest, phase, status, report, startsAt, format, venue } = match;
  return (
    <>
      <PageHead back={{ href: '#/leagues', label: 'World Cricket' }} title={teams.map(({ name }) => name).join(' v ')}>
        <dl className="card mt-4 max-w-2xl space-y-1 p-4">
          {inBattingOrder(match).map(({ name, score, info }) => (
            <div key={name} className="flex items-center justify-between gap-4">
              <dt className="flex min-w-0 items-center gap-3 text-xl font-bold">
                <Crest team={name} className="size-8" />
                {name}
              </dt>
              <dd className="shrink-0 text-right">
                <span className={score ? 'font-display text-2xl tabular-nums md:text-3xl' : 'text-muted'}>{score ?? (phase === 'live' ? 'Yet to bat' : phase === 'finished' ? '–' : '')}</span>
                {info && <span className="block text-sm text-muted">{info}</span>}
              </dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-lg font-semibold">
          {phase === 'live' && <span className="mr-2 pill">{status}</span>}
          {phase === 'upcoming' ? `Starts ${dayOf(startsAt)}, ${timeOf(startsAt)}` : (report ?? (phase === 'finished' ? status : null))}
        </p>
        <p className="mt-1">{[contest, format, venue].filter(Boolean).join(', ')}</p>
        <p className="mt-1 text-sm">{card ? 'Score and scorecard' : 'Score'} updated {momentOf(updatedAt)}</p>
      </PageHead>
      <PageBody note={NOTE}>
        {card ? (
          <Scorecard card={card} />
        ) : (
          <p className="card px-4 py-8 text-center text-muted">{phase === 'upcoming' ? 'The scorecard appears once play has started.' : phase === 'live' ? 'The full scorecard of this match comes after it ends. During play, scorecards are for the biggest matches.' : isWithoutScore(match) ? 'Our score source lists this match but has no score for it.' : 'The final scorecard is on its way.'}</p>
        )}
        {table?.map((group, i) => (
          <Table key={group.name ?? i} group={group} playing={teams.map(({ name }) => name)} />
        ))}
      </PageBody>
    </>
  );
}

function Scorecard({ card: { innings, batters, bowlers, isFinal } }: { card: RealCard }) {
  return (
    <>
      {!isFinal && batters.length + bowlers.length > 0 && (
        <Panel title="In the middle">
          <ul className="grid grid-cols-1 gap-x-8 px-4 pb-4 md:grid-cols-2">
            {batters.map(({ name, runs, balls }) => (
              <Figure key={name} name={name} value={`${runs} (${balls})`} />
            ))}
            {bowlers.map(({ name, overs, runs, wickets }) => (
              <Figure key={name} name={name} value={`${wickets}/${runs} (${overs})`} />
            ))}
          </ul>
        </Panel>
      )}
      <div className="grid grid-cols-1 items-start gap-4 md:gap-6 lg:grid-cols-2">
        {innings.map((inn, i) => (
          <Innings key={i} inn={inn} isOver={isFinal || i < innings.length - 1} turn={innings.slice(0, i).filter(({ team }) => team === inn.team).length} />
        ))}
      </div>
    </>
  );
}

const Figure = ({ name, value }: { name: string; value: string }) => (
  <li className="flex justify-between gap-4 py-1 text-lg">
    <span className="min-w-0 truncate font-semibold">{name}</span>
    <span className="shrink-0 tabular-nums">{value}</span>
  </li>
);

function Innings({ inn, turn, isOver }: { inn: RealInnings; turn: number; isOver: boolean }) {
  const title = turn ? `${inn.team}, 2nd innings` : inn.team;
  return (
    <section aria-label={`${title}, scorecard`} className="card pb-4">
      <h3 className="flex items-start justify-between gap-3 px-4 pt-4 pb-2">
        <span className="title">{title}</span>
        <span className="shrink-0 font-display text-3xl tabular-nums">
          {inn.wickets === 10 ? inn.runs : `${inn.runs}/${inn.wickets}`} <span className="text-lg text-muted">({inn.overs})</span>
        </span>
      </h3>
      <ScoreTable label={`${title}, batting`} columns={['Batter', 'Runs', 'Balls', '4s', '6s', 'Rate']}>
        {inn.batting.map(({ name, howOut, runs, balls, fours, sixes }) => (
          <ScoreRow key={name} title={name} note={howOut} cells={[runs, balls, fours, sixes, strikeRate({ runs, ballsFaced: balls }).replace(/\.\d$/, '')]} />
        ))}
      </ScoreTable>
      <div className="space-y-1 px-4 pt-2 text-sm text-muted">
        <p>Extras {inn.extras}</p>
        {inn.notBatted.length > 0 && <p>{isOver ? 'Did not bat' : 'Yet to bat'}: {inn.notBatted.join(', ')}</p>}
        {inn.fallOfWickets.length > 0 && <p>Wickets fell at: {inn.fallOfWickets.map(({ runs, wicket, name, overs }) => `${runs}/${wicket} (${name}, ${overs})`).join(', ')}</p>}
      </div>
      {inn.bowling.length > 0 && (
        <div className="pt-4">
          <ScoreTable label={`${title}, bowling against them`} columns={['Bowler', 'Overs', 'Mdns', 'Runs', 'Wkts', 'Econ']}>
            {inn.bowling.map(({ name, overs, maidens, runs, wickets, economy }) => (
              <ScoreRow key={name} title={name} cells={[overs, maidens, runs, wickets, economy.toFixed(1)]} />
            ))}
          </ScoreTable>
        </div>
      )}
    </section>
  );
}

function Table({ group: { name, rows }, playing }: { group: RealGroup; playing: string[] }) {
  return (
    <Panel title={name ? `Points table, ${name}` : 'Points table'}>
      <ScoreTable label={name ? `Points table, ${name}` : 'Points table'} columns={['Team', 'P', 'W', 'L', 'T', 'Pts', 'NRR']}>
        {rows.map(({ team, played, won, lost, tied, points, netRunRate }) => (
          <ScoreRow
            key={team}
            title={<span className={playing.includes(team) ? 'font-bold text-accent-text' : ''}>{team}</span>}
            cells={[played, won, lost, tied, points, netRunRate === null ? '–' : `${netRunRate > 0 ? '+' : ''}${netRunRate.toFixed(2)}`]}
          />
        ))}
      </ScoreTable>
      <p className="px-4 py-3 text-sm text-muted">Tables are updated about an hour after the day's matches.</p>
    </Panel>
  );
}
