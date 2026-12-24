import { z } from 'zod';
import type { RealCard, RealGroup, RealMatch, RealSide } from './types.js';

/** Reads what Highlightly sends. Anything it leaves out or changes becomes empty instead of failing the rest. */
const optional = <T extends z.ZodType>(type: T) => type.nullish().catch(null);
const text = optional(z.string());
const amount = z.coerce.number().catch(0);
const id = z.union([z.string(), z.number()]).transform(String);
const listOf = <T extends z.ZodType>(item: T) =>
  z
    .array(z.unknown())
    .catch([])
    .transform((items) => items.flatMap((value): z.output<T>[] => {
      const parsed = item.safeParse(value);
      return parsed.success ? [parsed.data] : [];
    }));

const side = z.object({ name: z.string(), abbreviation: text });
const shown = optional(z.object({ score: text, info: text }));
const matchBody = z.object({
  id,
  startDate: z.string(),
  startTime: text,
  format: text,
  dayType: text,
  homeTeam: side,
  awayTeam: side,
  league: z.object({ id, name: z.string(), season: z.coerce.number(), seriesType: text }),
  venue: optional(z.object({ name: text, city: text })),
  state: z.object({ description: text, report: text, teams: optional(z.object({ home: shown, away: shown })) }),
});

const OVER = new Set(['Finished', 'Abandoned', 'Cancelled', 'Postponed']);
/** Once such a match has started, no score will come. */
const WITHOUT_NEWS = new Set(['Unknown', 'No live coverage']);

/** The service calls domestic one-day matches ODIs too. */
function formatOf(format: string | null | undefined, seriesType: string | null | undefined): string {
  if (format === 'TEST') return seriesType === 'domestic' ? 'First-class' : 'Test';
  return format === 'ODI' && seriesType === 'domestic' ? 'One-day' : (format ?? '');
}

export function readMatches(data: unknown, now = new Date()): RealMatch[] {
  return listOf(matchBody)
    .parse(data)
    .flatMap((match): RealMatch[] => {
      const { league, state, venue } = match;
      // The date always comes with midnight as its time.
      const starts = new Date(match.startTime ?? match.startDate);
      if (Number.isNaN(starts.getTime())) return [];
      const status = state.description ?? 'Unknown';
      const sideOf = (team: z.infer<typeof side>, which: 'home' | 'away'): RealSide => ({
        name: team.name,
        short: team.abbreviation || team.name,
        score: state.teams?.[which]?.score || null,
        info: state.teams?.[which]?.info || null,
        isChasing: /\bT:\d/.test(state.teams?.[which]?.info ?? ''),
      });
      const hasNoNews = WITHOUT_NEWS.has(status);
      const teams: [RealSide, RealSide] = [sideOf(match.homeTeam, 'home'), sideOf(match.awayTeam, 'away')];
      // Rain in the middle of a match is a delay too.
      const isWaiting = status === 'Scheduled' || (status === 'Match delayed' && !teams.some(({ score }) => score));
      return [
        {
          id: match.id,
          contest: league.name,
          leagueId: league.id,
          season: league.season,
          isBilateral: league.seriesType === 'bilateral',
          isMultiDay: match.dayType === 'MULTI' || /test/i.test(match.format ?? ''),
          format: formatOf(match.format, league.seriesType),
          startsAt: starts.toISOString(),
          venue: [venue?.name, venue?.name?.includes(venue.city ?? '') ? null : venue?.city].filter(Boolean).join(', ') || null,
          phase: OVER.has(status) || (hasNoNews && starts <= now) ? 'finished' : isWaiting || hasNoNews ? 'upcoming' : 'live',
          status,
          report: state.report || null,
          teams,
        },
      ];
    });
}

const person = z.object({ name: z.string() });
const cardBody = z.object({
  statistics: listOf(
    z.object({
      inningNumber: amount,
      team: z.object({
        name: z.string(),
        runs: amount,
        wickets: amount,
        overs: amount,
        extras: amount,
        inningBatsmen: listOf(
          z.object({
            player: person,
            runs: amount,
            balls: amount,
            fours: amount,
            sixes: amount,
            dismissalStatus: text,
            dismissalBowler: optional(person),
            dismissalFielders: listOf(person),
          }),
        ),
        inningBowlers: listOf(z.object({ player: person, overs: amount, maidens: amount, concededRuns: amount, wickets: amount, economy: amount })),
        fallOfWickets: listOf(z.object({ runs: amount, overs: amount, dismissalBatsman: person })),
      }),
    }),
  ),
  inplayData: optional(
    z.object({
      batsmen: listOf(z.object({ player: person.extend({ statistics: z.object({ runs: amount, balls: amount }) }) })),
      bowlers: listOf(z.object({ player: person.extend({ statistics: z.object({ overs: amount, runsConceded: amount, wickets: amount }) }) })),
    }),
  ),
});

function howOut(status: string | null | undefined, bowler: string | undefined, fielders: string[]): string {
  const by = bowler ? ` b ${bowler}` : '';
  const kind = status?.toLowerCase().trim() ?? '';
  if (kind === 'caught') return fielders[0] && fielders[0] !== bowler ? `c ${fielders[0]}${by}` : `c &${by}`;
  if (kind === 'bowled') return by.trim();
  if (kind === 'lbw') return `lbw${by}`;
  if (kind === 'stumped') return `st ${fielders[0] ?? ''}${by}`;
  if (kind === 'run out' || kind === 'runout') return `run out${fielders.length ? ` (${fielders.join('/')})` : ''}`;
  return status || 'not out';
}

/** The whole team is listed in batting order, also those who haven't been in. Two are in, besides those who are out. */
function battedOf({ wickets, inningBatsmen }: { wickets: number; inningBatsmen: { runs: number; balls: number; dismissalStatus?: string | null }[] }): number {
  const last = inningBatsmen.findLastIndex(({ runs, balls, dismissalStatus }) => runs > 0 || balls > 0 || dismissalStatus);
  return Math.max(last + 1, wickets + 2);
}

/** The details of one match arrive as a list with one item. */
export function readCard(data: unknown, isFinal: boolean): RealCard | null {
  const parsed = cardBody.safeParse(Array.isArray(data) ? data[0] : data);
  if (!parsed.success) return null;
  const { statistics, inplayData } = parsed.data;
  return {
    isFinal,
    innings: statistics
      .sort((a, b) => a.inningNumber - b.inningNumber)
      .map(({ team }) => ({
        team: team.name,
        notBatted: team.inningBatsmen.filter((_, i) => i >= battedOf(team)).map(({ player }) => player.name),
        runs: team.runs,
        wickets: team.wickets,
        overs: team.overs,
        extras: team.extras,
        batting: team.inningBatsmen.slice(0, battedOf(team)).map(({ player, dismissalStatus, dismissalBowler, dismissalFielders, runs, balls, fours, sixes }) => ({
          name: player.name,
          howOut: howOut(dismissalStatus, dismissalBowler?.name, dismissalFielders.map(({ name }) => name)),
          runs,
          balls,
          fours,
          sixes,
        })),
        bowling: team.inningBowlers.map(({ player, overs, maidens, concededRuns, wickets, economy }) => ({ name: player.name, overs, maidens, runs: concededRuns, wickets, economy })),
        fallOfWickets: team.fallOfWickets.map(({ runs, overs, dismissalBatsman }, i) => ({ runs, wicket: i + 1, overs, name: dismissalBatsman.name })),
      })),
    batters: (inplayData?.batsmen ?? []).map(({ player: { name, statistics } }) => ({ name, runs: statistics.runs, balls: statistics.balls })),
    bowlers: (inplayData?.bowlers ?? []).map(({ player: { name, statistics } }) => ({ name, overs: statistics.overs, runs: statistics.runsConceded, wickets: statistics.wickets })),
  };
}

/** Such as "261" and "8/1" from "261 & 8/1". */
const partsOf = (side: RealSide) => side.score?.split(' & ') ?? [];

/** Where the scorecard's innings stands in the score of its team. Undefined if one of the two lacks it. */
function placeOf(match: RealMatch, { innings }: RealCard, index: number) {
  const { team } = innings[index]!;
  const at = innings.slice(0, index).filter((inn) => inn.team === team).length;
  const side = match.teams.find(({ name }) => name === team);
  return side && partsOf(side)[at] !== undefined ? { side, at } : undefined;
}

/** False while the service's scorecard still lacks the last balls of the score. */
export function isComplete(match: RealMatch, card: RealCard): boolean {
  return card.innings.every(({ runs }, i) => {
    const place = placeOf(match, card, i);
    return !place || Number.parseInt(partsOf(place.side)[place.at]!) === runs;
  });
}

/** In one answer, the service's score can be a few balls behind its scorecard. Here the score follows the scorecard. */
export function withScoreOf(match: RealMatch, card: RealCard): RealMatch {
  const last = card.innings.length - 1;
  const place = last < 0 ? undefined : placeOf(match, card, last);
  if (!place) return match;
  const { runs, wickets, overs } = card.innings[last]!;
  const { side, at } = place;
  const parts = partsOf(side);
  const isSame = parts[at] === String(runs) || parts[at]!.startsWith(`${runs}/${wickets}`);
  if (!isSame) parts[at] = wickets === 10 ? String(runs) : `${runs}/${wickets}`;
  const info = side.info?.replace(/^[\d.]+(?=\/)/, String(overs)) ?? null;
  const [, limit, target] = info?.match(/\/(\d+) ov, T:(\d+)/)?.map(Number) ?? [];
  let { report } = match;
  if (limit && target && target > runs) {
    const balls = Math.max(0, limit * 6 - Math.floor(overs) * 6 - Math.round((overs % 1) * 10));
    report = report?.replace(/need \d+ runs? (?:in|from) [\d.]+ (?:balls?|overs?)/, `need ${target - runs} run${target - runs === 1 ? '' : 's'} in ${balls} ball${balls === 1 ? '' : 's'}`) ?? null;
  }
  const changed = { ...side, score: parts.join(' & '), info };
  return { ...match, report, teams: match.teams.map((item) => (item === side ? changed : item)) as [RealSide, RealSide] };
}

const tableBody = z.object({
  groups: listOf(
    z.object({
      groupName: text,
      standings: listOf(
        z.object({
          position: amount,
          team: person,
          matchesPlayed: amount,
          wins: amount,
          loses: amount,
          ties: amount,
          points: amount,
          netRunRate: optional(z.coerce.number()),
        }),
      ),
    }),
  ),
});

export function readTable(data: unknown): RealGroup[] | null {
  const parsed = tableBody.safeParse(Array.isArray(data) ? data[0] : data);
  if (!parsed.success) return null;
  return parsed.data.groups
    .filter(({ standings }) => standings.length > 0)
    .map(({ groupName, standings }) => ({
      name: groupName ?? null,
      rows: standings
        .sort((a, b) => a.position - b.position)
        .map((row) => ({ team: row.team.name, played: row.matchesPlayed, won: row.wins, lost: row.loses, tied: row.ties, points: row.points, netRunRate: row.netRunRate ?? null })),
    }));
}
