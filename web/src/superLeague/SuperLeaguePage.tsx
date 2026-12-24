import type { InningsLine, Standing, SuperFixture, SuperLeader, SuperLeagueView, SuperLive, SuperResult } from '@superLeague/types';
import { useState, type ReactNode } from 'react';
import { venueOf, VENUE_IDS } from '@cricket/venues';
import { groundLink, liveLink } from '../app/route';
import { useTheme } from '../app/theme';
import { pictureOf, placeOf } from '../app/venues';
import { CentreLink } from '../centre/CentreLink';
import { Crest } from '../components/Crest';
import { Tabs } from '../components/Tabs';
import { codeOfTeam } from '../app/teams';
import { plural } from '../feed/describe';
import { dayOf, matchCount, oversOf, timeOf } from '../leagues/format';
import { PageBody, PageHead, Panel, Waiting } from '../leagues/parts';
import { useLoad } from '../leagues/useLoad';

const REFRESH_MS = 5000;
/** How many of the next matches are shown at first. */
const FIRST = 8;
const NOTE =
  'The Super League is a simulation. The players have the names of real cricketers, but the teams, scores and results are made up. A new season starts a few minutes after each final. Scorecards stay for two seasons.';

export function SuperLeaguePage() {
  const loaded = useLoad<SuperLeagueView>('/api/super-league', REFRESH_MS);
  if (!loaded.data) return <Waiting of="The Super League" loaded={loaded} />;
  const { season, live, upcoming, results, standings, qualify, leaders, champions } = loaded.data;
  const total = live.length + upcoming.length + results.length;
  const next = upcoming[0];
  return (
    <>
      <PageHead title="Super League">
        <p className="mt-3 text-lg font-semibold">
          Season {season}: {results.length} of {matchCount(total)} played
        </p>
        {champions[0] && (
          <p className="mt-1 flex items-center gap-2">
            <Crest team={champions[0].team} className="size-6" />
            {champions[0].team} won season {champions[0].season}
          </p>
        )}
      </PageHead>
      <PageBody note={NOTE}>
        {live.length > 0 ? (
          <section aria-label="On now" className="grid grid-cols-1 gap-3 md:grid-cols-2 md:gap-4 lg:grid-cols-3">
            {live.map((match) => (
              <LiveCard key={match.id} match={match} />
            ))}
          </section>
        ) : (
          next && (
            <p className="bg-accent p-4 text-xl font-bold text-on-accent md:px-6">
              {results.length === 0 ? `Season ${season} starts` : 'The next match starts'} at {timeOf(next.startsAt)}
            </p>
          )
        )}
        <div className="grid grid-cols-1 items-start gap-4 md:gap-6 lg:grid-cols-2">
          <Panel title="Points table">
            <PointsTable standings={standings} qualify={qualify} />
          </Panel>
          <div className="card">
            <Tabs
              label="Matches and players"
              tabs={[
                { name: 'Next', content: <Upcoming fixtures={upcoming} /> },
                { name: 'Results', content: <Results results={results} /> },
                { name: 'Top players', content: <Leaders leaders={leaders} /> },
                { name: 'Winners', content: <Winners champions={champions} /> },
              ]}
            />
          </div>
        </div>
        <Grounds />
      </PageBody>
    </>
  );
}

/** Every ground in 3D: where the league is played, and where the demo match goes on its tour. */
function Grounds() {
  const theme = useTheme();
  return (
    <Panel title="The grounds in 3D">
      <ul className="grid grid-cols-2 gap-3 px-4 pb-4 sm:grid-cols-3 lg:grid-cols-4">
        {VENUE_IDS.map(venueOf).map(({ id, name, city, country }) => (
          <li key={id}>
            <a href={groundLink(id)} className="block h-full overflow-hidden rounded-(--radius-md) border border-line hover:bg-raised">
              <img src={pictureOf(id, theme)} alt="" loading="lazy" width={880} height={416} className="aspect-16/9 w-full object-cover" />
              <span className="block px-3 pt-2 leading-tight font-bold">{name}</span>
              <span className="block px-3 pt-0.5 pb-2.5 text-sm text-muted">
                {city}, {country}
              </span>
            </a>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

const nameOf = ({ stage, number }: SuperFixture) => (stage === 'League' ? `Match ${number}` : stage);
const scoreText = ({ runs, wickets, balls }: InningsLine) => `${runs}/${wickets} (${oversOf(balls)})`;

function LiveCard({ match }: { match: SuperLive }) {
  const { home, away, innings, target } = match;
  const batting = innings.at(-1)!;
  // The side that bats first comes first.
  const teams = innings[0]!.team === home ? [home, away] : [away, home];
  return (
    <div className="card flex flex-col">
      <a href={liveLink(match.id)} className="block flex-1 p-4 -outline-offset-3! hover:bg-raised">
        <p className="flex justify-between gap-3 text-sm text-muted">
          <span>{nameOf(match)}</span>
          <span className="pill">On now</span>
        </p>
        {teams.map((team) => {
          const line = innings.find((inn) => inn.team === team);
          return (
            <p key={team} className={`mt-2 flex items-center gap-2.5 ${line === batting ? '' : 'text-muted'}`}>
              <Crest team={team!} className="size-7" />
              <span className="min-w-0 flex-1 truncate text-lg font-bold">{team}</span>
              {line && (
                <span className="shrink-0 font-display text-2xl leading-none tabular-nums">
                  {line.runs}/{line.wickets} <span className="text-base font-medium">{oversOf(line.balls)}</span>
                </span>
              )}
            </p>
          );
        })}
        <p className="mt-2 text-sm font-semibold">{placeOf(match.venue)}</p>
        <p className="text-sm">{target === null ? `${batting.team} batting first` : `Need ${Math.max(0, target - batting.runs)} from ${plural(120 - batting.balls, 'ball')}`}</p>
      </a>
      <CentreLink matchId={match.id} of={nameOf(match)} className="mx-4 mb-4" />
    </div>
  );
}

const FORM = { W: ['bg-accent text-on-accent', 'Won'], L: ['bg-raised text-ink', 'Lost'], T: ['bg-muted text-page', 'Tied'] } as const;

function PointsTable({ standings, qualify }: { standings: Standing[]; qualify: number }) {
  const head = 'py-2 text-right font-medium';
  const cell = 'py-2.5 text-right tabular-nums';
  return (
    <>
      <table aria-label="Points table" className="w-full table-fixed">
        <thead className="border-y border-line bg-page text-sm text-muted">
          <tr>
            <th scope="col" className="py-2 pl-3 text-left font-medium md:pl-4">
              Team
            </th>
            {[['P', 'Played'], ['W', 'Won'], ['L', 'Lost'], ['T', 'Tied']].map(([short, name]) => (
              <th key={short} scope="col" className={`w-7 md:w-9 ${head}`}>
                <abbr title={name} className="no-underline">
                  {short}
                </abbr>
              </th>
            ))}
            <th scope="col" className={`w-16 md:w-18 ${head}`}>
              <abbr title="Net run rate" className="no-underline">
                NRR
              </abbr>
            </th>
            <th scope="col" className={`w-12 pr-3 md:w-15 md:pr-4 ${head}`}>
              <abbr title="Points" className="no-underline">
                Pts
              </abbr>
            </th>
          </tr>
        </thead>
        <tbody>
          {standings.map(({ team, played, won, lost, tied, netRunRate, points, form }, i) => (
            <tr key={team} className={i === qualify - 1 ? 'border-b-3 border-accent' : 'border-b border-line'}>
              <th scope="row" className="py-2.5 pl-3 text-left leading-tight font-bold md:pl-4">
                <span className="flex items-center gap-2.5">
                  <Crest team={team} className="size-7" />
                  <span className="min-w-0">
                    <span className="sm:hidden" aria-hidden="true">
                      {codeOfTeam(team)}
                    </span>
                    <span className="max-sm:sr-only">{team}</span>
                    {form.length > 0 && (
                      <span className="mt-1 flex gap-0.5 text-xs">
                        {form.map((letter, at) => (
                          <span key={at} className={`grid size-4 place-items-center font-bold ${FORM[letter][0]}`}>
                            <span aria-hidden="true">{letter}</span>
                            <span className="sr-only">{FORM[letter][1]} </span>
                          </span>
                        ))}
                      </span>
                    )}
                  </span>
                </span>
              </th>
              {[played, won, lost, tied].map((value, at) => (
                <td key={at} className={cell}>
                  {value}
                </td>
              ))}
              <td className={cell}>{`${netRunRate > 0 ? '+' : netRunRate < 0 ? '−' : ''}${Math.abs(netRunRate).toFixed(2)}`}</td>
              <td className={`pr-3 font-display text-2xl leading-none md:pr-4 ${cell}`}>{points}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="px-4 py-3 text-sm text-muted">
        Two points for a win, one for a tie. Teams level on points are split by net run rate. The top {qualify} reach the semi-finals.
      </p>
    </>
  );
}

const Empty = ({ children }: { children: ReactNode }) => <p className="px-4 py-10 text-center text-muted">{children}</p>;

/** Who will play a knockout match, before its teams are known. */
const PLACES: Partial<Record<SuperFixture['stage'], string>> = {
  'Semi-final 1': '1st in the table v 4th',
  'Semi-final 2': '2nd in the table v 3rd',
  Final: 'Winners of the semi-finals',
};

function Upcoming({ fixtures }: { fixtures: SuperFixture[] }) {
  const [isOpen, setIsOpen] = useState(false);
  if (fixtures.length === 0) return <Empty>Every match of this season has started. The next season is drawn after the final.</Empty>;
  const shown = isOpen ? fixtures : fixtures.slice(0, FIRST);
  return (
    <>
      <ol className="divide-y divide-line">
        {shown.map((fixture) => (
          <li key={fixture.id} className="flex items-center gap-4 px-4 py-3">
            <p className="w-18 shrink-0 leading-snug font-bold">
              <span className="block whitespace-nowrap">{timeOf(fixture.startsAt)}</span>
              <span className="block text-sm font-normal text-muted">{dayOf(fixture.startsAt)}</span>
            </p>
            <div className="min-w-0 flex-1 leading-snug font-semibold">
              {fixture.home && fixture.away ? (
                [fixture.home, fixture.away].map((team) => (
                  <p key={team} className="flex items-center gap-2">
                    <Crest team={team} className="size-5" />
                    {team}
                  </p>
                ))
              ) : (
                <p>{PLACES[fixture.stage]}</p>
              )}
              <p className="mt-0.5 text-sm font-normal text-muted">{placeOf(fixture.venue)}</p>
            </div>
            <p className="shrink-0 text-sm text-muted">{nameOf(fixture)}</p>
          </li>
        ))}
      </ol>
      {shown.length < fixtures.length && (
        <div className="p-4">
          <button onClick={() => setIsOpen(true)} className="button-quiet w-full">
            Show all {fixtures.length} matches
          </button>
        </div>
      )}
    </>
  );
}

function Results({ results }: { results: SuperResult[] }) {
  if (results.length === 0) return <Empty>No match of this season has finished yet.</Empty>;
  return (
    <ol className="divide-y divide-line">
      {results.map((match) => (
        <li key={match.id}>
          <a href={liveLink(match.id)} className="block px-4 py-3 -outline-offset-3! hover:bg-raised">
            <span className="block text-sm text-muted">
              {nameOf(match)}, {placeOf(match.venue)}
            </span>
            {match.innings.map((line) => (
              <span key={line.team} className={`flex items-center gap-2 text-lg leading-snug ${line.team === match.winner ? 'font-bold' : 'text-muted'}`}>
                <Crest team={line.team} className="size-5" />
                <span className="min-w-0 flex-1 truncate">{line.team}</span>
                <span className="shrink-0 tabular-nums">{scoreText(line)}</span>
              </span>
            ))}
            <span className="mt-0.5 block text-sm">{match.result}</span>
          </a>
        </li>
      ))}
    </ol>
  );
}

function Leaders({ leaders }: { leaders: SuperLeagueView['leaders'] }) {
  if (leaders.runs.length === 0) return <Empty>Figures appear after the first match.</Empty>;
  return (
    <>
      <Board title="Most runs" leaders={leaders.runs} />
      <Board title="Most wickets" leaders={leaders.wickets} />
    </>
  );
}

function Board({ title, leaders }: { title: string; leaders: SuperLeader[] }) {
  return (
    <section aria-label={title} className="pt-4 pb-2">
      <h3 className="title px-4 pb-1">{title}</h3>
      <ol className="divide-y divide-line">
        {leaders.map(({ name, team, value, matches }, i) => (
          <li key={name} className="flex items-center gap-3 px-4 py-2">
            <span className={`w-7 shrink-0 text-center font-display ${i === 0 ? 'text-3xl' : 'text-xl text-muted'}`}>{i + 1}</span>
            <Crest team={team} className="size-9" />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{name}</span>
              <span className="block truncate text-sm text-muted">
                {team}, {matchCount(matches)}
              </span>
            </span>
            <span className="shrink-0 font-display text-2xl tabular-nums">{value}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Winners({ champions }: Pick<SuperLeagueView, 'champions'>) {
  if (champions.length === 0) return <Empty>The first final hasn't been played yet.</Empty>;
  return (
    <ol className="divide-y divide-line">
      {champions.map(({ season, team, runnerUp }) => (
        <li key={season} className="flex items-center gap-3 px-4 py-3">
          <Crest team={team} className="size-9" />
          <p className="min-w-0 flex-1 leading-snug">
            <span className="block text-lg font-bold">{team}</span>
            <span className="block text-sm text-muted">Beat {runnerUp} in the final</span>
          </p>
          <p className="shrink-0 text-sm text-muted">Season {season}</p>
        </li>
      ))}
    </ol>
  );
}
