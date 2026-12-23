import type { Feat, Outcome, Team, TeamTotal } from '@leagues/types';
import { matchLink, playerLink, queryOf, teamLink, teamsLink, type TeamOptions } from '../app/route';
import { coloursOf, usePageColours } from '../app/teams';
import { Crest } from '../components/Crest';
import { Figure } from '../components/Hero';
import { Tabs } from '../components/Tabs';
import { dateOf } from './format';
import { LeaderBoards } from './LeaderBoards';
import { Choice, FixtureRow, LiveFixture, MISSING_NOTE, PageBody, PageHead, ResultRow, TextLink, Waiting, WideTable } from './parts';
import { RECORD_COLUMNS, recordCells, shareWon, TeamName } from './TeamParts';
import { useLoad } from './useLoad';

const OUTCOMES: Record<Outcome, { letter: string; word: string; look: string }> = {
  won: { letter: 'W', word: 'Won', look: 'bg-white text-team-deep' },
  lost: { letter: 'L', word: 'Lost', look: 'bg-wicket text-white ring-2 ring-white' },
  tied: { letter: 'T', word: 'Tied', look: 'border-2 border-line' },
  drawn: { letter: 'D', word: 'Drawn', look: 'border-2 border-line' },
  noResult: { letter: 'N', word: 'No result', look: 'border-2 border-dashed border-line' },
};
const FORM = 10;

/** The tab last open for each team, for going back to it from a scorecard. */
const openTabs = new Map<string, string>();

/** A national or a league team: its record, its opponents, its players and its matches. */
export function TeamPage({ id, women, contest, year }: { id: string } & TeamOptions) {
  usePageColours(coloursOf(id));
  const loaded = useLoad<{ team: Team }>(`/api/teams/${encodeURIComponent(id)}${queryOf({ women: women ? '1' : '', contest, year })}`);
  const team = (loaded.data ?? (loaded.error ? null : loaded.previous))?.team;
  if (!team) return <Waiting of="The team" loaded={loaded} />;
  const { name, record, isNational, formerNames, rankings, fixtures, results } = team;
  const open = (options: Partial<TeamOptions>) => (location.hash = teamLink(name, { women, contest: team.contest, year: team.year, ...options }));
  const nameOf = (contestId: string) => team.contests.find((item) => item.id === contestId)?.name ?? '';
  const live = fixtures.filter(({ phase }) => phase === 'live');
  const kind = `${women ? "Women's" : "Men's"} ${isNational ? 'national team' : 'team'}`;

  const tabs = [
    { name: 'Record', content: <Record team={team} /> },
    { name: 'Opponents', content: <Opponents team={team} /> },
    {
      name: 'Players',
      content: (
        <>
          <LeaderBoards leaders={team.leaders} note={isNational && !women ? MISSING_NOTE : undefined} />
          <div className="grid grid-cols-1 md:grid-cols-2 md:gap-x-6 md:px-4">
            <Feats title="Highest scores" feats={team.bestScores} />
            <Feats title="Best bowling" feats={team.bestHauls} />
          </div>
        </>
      ),
    },
    { name: 'Matches', content: <Matches team={team} /> },
  ];

  return (
    <>
      <PageHead
        back={{ href: teamsLink({ women }), label: 'All teams' }}
        title={name}
        aside={
          <div className="hidden sm:block">
            <Crest team={name} className="h-36 w-33 md:h-52 md:w-48" />
          </div>
        }
      >
        <p className="text-muted">
          {kind}
          {formerNames.length > 0 && `, formerly ${formerNames.join(' and ')}`}
        </p>
        {rankings.length > 0 && (
          <ul aria-label="ICC rankings" className="mt-3 flex flex-wrap gap-2">
            {rankings.map(({ rank, format }) => (
              <li key={format} className="rounded-md bg-six px-2.5 py-1 font-score text-lg font-semibold text-on-six">
                No. {rank} in {format}s
              </li>
            ))}
          </ul>
        )}
        <div className="mt-4 flex flex-wrap gap-3">
          {team.hasBoth && <Choice label="Cricket" value={women ? 'Women' : 'Men'} options={['Men', 'Women']} onChoose={(value) => open({ women: value === 'Women', contest: '', year: '' })} />}
          {team.contests.length > 1 && (
            <Choice
              label={isNational ? 'Format or tournament' : 'Competition'}
              value={nameOf(team.contest)}
              options={team.contests.map((item) => item.name)}
              all={['', 'All']}
              onChoose={(value) => open({ contest: team.contests.find((item) => item.name === value)?.id ?? '' })}
            />
          )}
          {team.years.length > 1 && <Choice label="Year" value={team.year} options={team.years} all={['', 'All']} onChoose={(value) => open({ year: value })} />}
        </div>
        {record.matches > 0 && (
          <div className="mt-4 max-w-2xl rounded-xl bg-team-deep p-4">
            <dl className="grid grid-cols-4 gap-4">
              <Figure name="Matches" isSmall>
                {record.matches}
              </Figure>
              <Figure name="Won" isSmall>
                {record.won}
              </Figure>
              <Figure name="Lost" isSmall>
                {record.lost}
              </Figure>
              <Figure name="Won %" isSmall>
                {shareWon(record)}
              </Figure>
            </dl>
            <Form results={results.slice(0, FORM)} />
          </div>
        )}
      </PageHead>
      <PageBody>
        {live.map((fixture) => (
          <LiveFixture key={fixture.id} fixture={fixture} contest={fixture.series} />
        ))}
        <div className="card">
          <Tabs key={`${name} ${women}`} label={name} tabs={tabs} startAt={openTabs.get(name)} onOpen={(tab) => openTabs.set(name, tab)} />
        </div>
      </PageBody>
    </>
  );
}

/** The latest results as chips, the way the live match shows an over. */
function Form({ results }: { results: Team['results'] }) {
  return (
    <div className="mt-4 flex flex-col gap-1 md:flex-row md:items-center md:gap-3">
      <span id="form-label" className="shrink-0 text-sm text-muted">
        Latest first
      </span>
      <ul aria-labelledby="form-label" className="flex flex-wrap gap-1">
        {results.map(({ id, outcome, teams, playedOn }) => {
          const { letter, word, look } = OUTCOMES[outcome];
          return (
            <li key={id}>
              <a
                href={matchLink(id)}
                aria-label={`${word}, ${teams.map(({ team }) => team).join(' v ')}, ${dateOf(playedOn)}`}
                className={`m-0.5 grid size-9 place-items-center rounded-full font-score text-xl font-semibold ${look}`}
              >
                {letter}
              </a>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Record({ team: { byContest, titles, contest, isNational } }: { team: Team }) {
  const shown = byContest.filter(({ id }) => !contest || id === contest);
  const groups = [
    { title: 'By format', rows: shown.filter(({ isLeague }) => !isLeague) },
    { title: isNational ? 'ICC and Asia Cup tournaments' : 'By competition', rows: shown.filter(({ isLeague }) => isLeague) },
  ].filter(({ rows }) => rows.length > 0);
  if (groups.length === 0) return <Empty>No scorecards here yet. They arrive a day or two after a match.</Empty>;
  return (
    <>
      {titles.length > 0 && (
        <section aria-label="Finals won" className="p-4 pb-2">
          <h3 className="title">Finals won</h3>
          <ul className="mt-3 flex flex-wrap gap-3">
            {titles.map(({ id, name, years }) => (
              <li key={id} className="flex items-center gap-3 rounded-xl bg-page px-4 py-3">
                <span className="font-display text-4xl leading-none">{years.length}</span>
                <span>
                  <span className="block font-semibold">{name}</span>
                  <span className="block text-sm text-muted">{years.join(', ')}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <h3 className="title px-4 pt-4 pb-2">Wins and losses</h3>
      <WideTable
        label="Wins and losses"
        columns={[isNational ? 'Format' : 'Competition', ...RECORD_COLUMNS, 'Highest', 'Lowest']}
        groups={groups.map(({ title, rows }) => ({
          title,
          rows: rows.map((row) => ({ key: row.id, title: row.name, cells: [...recordCells(row), <Total total={row.highest} />, <Total total={row.lowest} />] })),
        }))}
      />
      <p className="px-4 pb-4 text-sm text-muted">
        A super over counts as a win or a loss. The lowest total is one where the whole side was out.
        {isNational && ' Tournament matches also count in their format.'}
        {isNational && titles.length > 0 && ' Older finals without a scorecard here are missing.'}
      </p>
    </>
  );
}

function Total({ total }: { total: TeamTotal | null }) {
  if (!total) return '–';
  return (
    <TextLink href={matchLink(total.matchId)}>
      {total.runs}
      {total.wickets < 10 && `/${total.wickets}`}
    </TextLink>
  );
}

function Opponents({ team: { opponents, isWomens } }: { team: Team }) {
  if (opponents.length === 0) return <Empty>No scorecards here yet.</Empty>;
  return (
    <div className="pt-4">
      <WideTable
        label="Record against each opponent"
        columns={['Against', ...RECORD_COLUMNS]}
        groups={[{ rows: opponents.map(({ team, ...record }) => ({ key: team, title: <TeamName team={team} isWomens={isWomens} />, cells: recordCells(record) })) }]}
      />
    </div>
  );
}

function Feats({ title, feats }: { title: string; feats: Feat[] }) {
  if (feats.length === 0) return null;
  return (
    <section aria-label={title} className="pt-4 pb-3">
      <h3 className="title px-4 pb-1 md:px-0">{title}</h3>
      <ol className="divide-y divide-line">
        {feats.map(({ matchId, playerId, name, figures, opponent, playedOn }) => (
          <li key={`${matchId} ${playerId} ${figures}`} className="flex items-center justify-between gap-3 px-4 py-2.5 md:px-1">
            <span className="min-w-0">
              <a href={playerLink(playerId)} className="block font-semibold underline decoration-line underline-offset-4 hover:decoration-ink">
                {name}
              </a>
              <span className="block text-sm text-muted">
                v <TextLink href={matchLink(matchId)}>{`${opponent}, ${dateOf(playedOn)}`}</TextLink>
              </span>
            </span>
            <span className="shrink-0 font-display text-2xl tabular-nums">{figures}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Matches({ team: { fixtures, results, record } }: { team: Team }) {
  const upcoming = fixtures.filter(({ phase }) => phase === 'upcoming');
  return (
    <>
      {upcoming.length > 0 && (
        <section aria-label="Coming up">
          <h3 className="title px-4 pt-4 pb-1">Coming up</h3>
          <ul className="grid grid-cols-1 lg:grid-cols-2 lg:gap-x-6 [&>li]:border-b [&>li]:border-line">
            {upcoming.map((fixture) => (
              <FixtureRow key={fixture.id} fixture={fixture} withContest />
            ))}
          </ul>
        </section>
      )}
      <section aria-label="Results">
        <h3 className="title px-4 pt-4 pb-1">Results</h3>
        {results.length === 0 && <Empty>No scorecards here yet.</Empty>}
        {record.matches > results.length && (
          <p className="px-4 pb-2 text-sm text-muted">
            The latest {results.length} of {record.matches.toLocaleString()} matches. Choose a year above to see others.
          </p>
        )}
        <ul className="grid grid-cols-1 lg:grid-cols-2 lg:gap-x-6 [&>li]:border-b [&>li]:border-line">
          {results.map((match) => (
            <ResultRow key={match.id} match={match} withContest />
          ))}
        </ul>
      </section>
    </>
  );
}

const Empty = ({ children }: { children: string }) => <p className="px-4 py-10 text-center text-muted">{children}</p>;
