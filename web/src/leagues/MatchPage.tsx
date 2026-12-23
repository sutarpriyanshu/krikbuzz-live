import type { CardInnings, LeagueMatch } from '@leagues/types';
import { leagueLink, playerLink } from '../app/route';
import { leagueColours, usePageColours } from '../app/teams';
import { ScoreRow, ScoreTable } from '../components/ScoreTable';
import { plural } from '../feed/describe';
import { dateOf, economy, oversOf, strikeRate } from './format';
import { PageBody, PageHead, Waiting } from './parts';
import { useLoad } from './useLoad';

export function MatchPage({ id }: { id: string }) {
  const loaded = useLoad<{ match: LeagueMatch }>(`/api/league-matches/${encodeURIComponent(id)}`);
  usePageColours(leagueColours(loaded.data?.match.league));
  if (!loaded.data) return <Waiting of="The scorecard" loaded={loaded} />;
  const { match } = loaded.data;
  const { card, teams } = match;
  return (
    <>
      <PageHead back={{ href: leagueLink(match.league, { season: match.season }), label: `${match.leagueName} ${match.season}` }} title={teams.map(({ team }) => team).join(' v ')}>
        <dl className="mt-4 max-w-2xl space-y-1">
          {teams.map(({ team, score }) => (
            <div key={team} className="flex items-baseline justify-between gap-4">
              <dt className="min-w-0 truncate font-score text-2xl font-semibold">{team}</dt>
              <dd className="shrink-0 font-display text-3xl tabular-nums">{score ?? 'Did not bat'}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-lg font-semibold">{match.result}</p>
        <p className="mt-1 text-muted">
          {[dateOf(match.playedOn), match.stage, match.venue].filter(Boolean).join(', ')}
        </p>
      </PageHead>
      <PageBody>
        {(card.toss || card.playerOfMatch.length > 0 || card.superOvers.length > 0) && (
          <div className="space-y-1 bg-surface p-4 md:rounded-xl">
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
        {card.innings.map((inn, i) => (
          <Innings key={i} inn={inn} against={teams.find(({ team }) => team !== inn.team)!.team} />
        ))}
      </PageBody>
    </>
  );
}

const PlayerLink = ({ id, name }: { id: string; name: string }) => (
  <a href={playerLink(id)} className="underline decoration-line underline-offset-4 hover:decoration-ink">
    {name}
  </a>
);

function Innings({ inn, against }: { inn: CardInnings; against: string }) {
  const { wides, noballs, byes, legbyes, penalty } = inn.extras;
  const extras = [
    wides && plural(wides, 'wide'),
    noballs && plural(noballs, 'no-ball'),
    byes && plural(byes, 'bye'),
    legbyes && plural(legbyes, 'leg bye'),
    penalty && plural(penalty, 'penalty run'),
  ].filter(Boolean);
  return (
    <section aria-label={`${inn.team} innings`} className="bg-surface pb-4 md:rounded-xl">
      <h3 className="flex items-baseline justify-between gap-3 px-4 pt-4 pb-2">
        <span className="title">{inn.team}</span>
        <span className="shrink-0 font-display text-3xl tabular-nums">
          {inn.runs}/{inn.wickets} <span className="text-lg text-muted">({oversOf(inn.balls)})</span>
        </span>
      </h3>
      <ScoreTable label={`${inn.team} batting`} columns={['Batter', 'Runs', 'Balls', '4s', '6s', 'Rate']}>
        {inn.batting.map((b) => (
          <ScoreRow
            key={b.playerId}
            title={<PlayerLink id={b.playerId} name={b.name} />}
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
          <p>Wickets fell at: {inn.fallOfWickets.map((w) => `${w.runs}/${w.wicket} (${w.name}, ${oversOf(w.balls)})`).join(', ')}</p>
        )}
      </div>
      <div className="pt-4">
        <ScoreTable label={`${against} bowling`} columns={['Bowler', 'Overs', 'Mdns', 'Runs', 'Wkts', 'Econ']}>
          {inn.bowling.map((b) => (
            <ScoreRow
              key={b.playerId}
              title={<PlayerLink id={b.playerId} name={b.name} />}
              cells={[oversOf(b.balls), b.maidens, b.runs, b.wickets, economy({ conceded: b.runs, ballsBowled: b.balls }).replace(/\d$/, '')]}
            />
          ))}
        </ScoreTable>
      </div>
    </section>
  );
}
