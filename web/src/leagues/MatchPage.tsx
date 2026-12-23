import type { CardInnings, LeagueMatch } from '@leagues/types';
import { leagueLink, playerLink, teamLink } from '../app/route';
import { leagueColours, usePageColours } from '../app/teams';
import { Crest } from '../components/Crest';
import { ScoreRow, ScoreTable } from '../components/ScoreTable';
import { plural } from '../feed/describe';
import { dateOf, economy, lengthOf, oversOf, strikeRate, totalOf } from './format';
import { PageBody, PageHead, TextLink, Waiting } from './parts';
import { useLoad } from './useLoad';

export function MatchPage({ id }: { id: string }) {
  const loaded = useLoad<{ match: LeagueMatch }>(`/api/league-matches/${encodeURIComponent(id)}`);
  usePageColours(leagueColours(loaded.data?.match.league, loaded.data?.match.format));
  if (!loaded.data) return <Waiting of="The scorecard" loaded={loaded} />;
  const { match } = loaded.data;
  const { card, teams } = match;
  const isSeries = match.league === 'series';
  const isLong = match.format === 'Test' || match.format === 'First-class';
  /** Which innings of their own it was, for matches with two each. */
  const turnOf = (inn: CardInnings) => (isLong ? card.innings.filter(({ team }) => team === inn.team).indexOf(inn) + 1 : 0);
  return (
    <>
      <PageHead back={{ href: leagueLink(match.league, { series: isSeries ? match.contest : null, season: match.season }), label: `${match.contest} ${match.season}` }} title={teams.map(({ team }) => team).join(' v ')}>
        <dl className="mt-4 max-w-2xl space-y-1 rounded-xl bg-team-deep p-4">
          {teams.map(({ team, score }) => (
            <div key={team} className="flex flex-wrap items-center justify-between gap-x-4">
              <dt className="min-w-0 font-score text-2xl font-semibold">
                <a href={teamLink(team, { women: match.isWomens })} className="flex items-center gap-3 hover:underline">
                  <Crest team={team} className="h-9 w-8" />
                  {team}
                </a>
              </dt>
              <dd className="shrink-0 font-display text-3xl tabular-nums">{score ?? 'Did not bat'}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-lg font-semibold">{match.result}</p>
        <p className="mt-1 text-muted">
          {[match.format, dateOf(match.playedOn), match.stage, match.venue].filter(Boolean).join(', ')}
        </p>
      </PageHead>
      <PageBody>
        {(card.toss || card.playerOfMatch.length > 0 || card.superOvers.length > 0) && (
          <div className="card space-y-1 p-4">
            {card.playerOfMatch.length > 0 && (
              <p>
                <span className="font-semibold">Player of the match:</span> {card.playerOfMatch.join(', ')}
              </p>
            )}
            {card.superOvers.length > 0 && (
              <p>
                <span className="font-semibold">Super over:</span> {card.superOvers.map(({ team, runs, wickets }) => `${team} ${runs}/${wickets}`).join(', ')}
              </p>
            )}
            {card.toss && <p className="text-muted">{card.toss}.</p>}
          </div>
        )}
        {card.innings.length === 0 && <p className="px-4 py-10 text-center text-muted">Not a ball was bowled.</p>}
        <div className="grid grid-cols-1 items-start gap-4 md:gap-6 lg:grid-cols-2">
          {card.innings.map((inn, i) => (
            <Innings key={i} inn={inn} turn={turnOf(inn)} against={teams.find(({ team }) => team !== inn.team)!.team} />
          ))}
        </div>
      </PageBody>
    </>
  );
}

const TURNS = ['', ', 1st innings', ', 2nd innings'];

function Innings({ inn, turn, against }: { inn: CardInnings; turn: number; against: string }) {
  const { perOver } = inn;
  const title = `${inn.team}${TURNS[turn] ?? ''}`;
  const { wides, noballs, byes, legbyes, penalty } = inn.extras;
  const extras = [
    wides && plural(wides, 'wide'),
    noballs && plural(noballs, 'no-ball'),
    byes && plural(byes, 'bye'),
    legbyes && plural(legbyes, 'leg bye'),
    penalty && plural(penalty, 'penalty run'),
  ].filter(Boolean);
  return (
    <section aria-label={turn ? title : `${inn.team} innings`} className="card pb-4">
      <h3 className="flex items-start justify-between gap-3 px-4 pt-4 pb-2">
        <span className="title">{title}</span>
        <span className="shrink-0 font-display text-3xl tabular-nums">
          {totalOf(inn)} <span className="text-lg text-muted">({lengthOf(inn.balls, perOver)})</span>
        </span>
      </h3>
      <ScoreTable label={`${title}, batting`} columns={['Batter', 'Runs', 'Balls', '4s', '6s', 'Rate']}>
        {inn.batting.map((b) => (
          <ScoreRow
            key={b.playerId}
            title={<TextLink href={playerLink(b.playerId)}>{b.name}</TextLink>}
            note={b.howOut}
            cells={[b.runs, b.balls, b.fours, b.sixes, strikeRate({ runs: b.runs, ballsFaced: b.balls }).replace(/\.\d$/, '')]}
          />
        ))}
      </ScoreTable>
      <div className="space-y-1 px-4 pt-2 text-sm text-muted">
        <p>
          Extras {wides + noballs + byes + legbyes + penalty}
          {extras.length > 0 && `: ${extras.join(', ')}`}
        </p>
        {inn.didNotBat.length > 0 && <p>Did not bat: {inn.didNotBat.join(', ')}</p>}
        {inn.fallOfWickets.length > 0 && (
          <p>Wickets fell at: {inn.fallOfWickets.map((w) => `${w.runs}/${w.wicket} (${w.name}, ${lengthOf(w.balls, perOver)})`).join(', ')}</p>
        )}
      </div>
      <div className="pt-4">
        <ScoreTable label={`${title}, bowling by ${against}`} columns={['Bowler', perOver ? 'Balls' : 'Overs', 'Mdns', 'Runs', 'Wkts', 'Econ']}>
          {inn.bowling.map((b) => (
            <ScoreRow
              key={b.playerId}
              title={<TextLink href={playerLink(b.playerId)}>{b.name}</TextLink>}
              cells={[perOver ? b.balls : oversOf(b.balls), b.maidens, b.runs, b.wickets, economy({ conceded: b.runs, ballsBowled: b.balls }).replace(/\d$/, '')]}
            />
          ))}
        </ScoreTable>
      </div>
    </section>
  );
}
