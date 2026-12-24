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
const WAITING = new Set(['Scheduled', 'Match delayed']);
/** Once such a match has started, no score will come. */
const WITHOUT_NEWS = new Set(['Unknown', 'No live coverage']);

function startOf(startDate: string, startTime: string | null | undefined): Date {
  const time = startTime?.match(/^\d{2}:\d{2}/)?.[0];
  const combined = new Date(`${startDate.slice(0, 10)}T${time ?? '00:00'}:00Z`);
  return startDate.length > 10 && !Number.isNaN(Date.parse(startDate)) ? new Date(startDate) : combined;
}

export function readMatches(data: unknown, now = new Date()): RealMatch[] {
  return listOf(matchBody)
    .parse(data)
    .flatMap((match): RealMatch[] => {
      const { league, state, venue } = match;
      const starts = startOf(match.startDate, match.startTime);
      if (Number.isNaN(starts.getTime())) return [];
      const status = state.description ?? 'Unknown';
      const sideOf = (team: z.infer<typeof side>, which: 'home' | 'away'): RealSide => ({
        name: team.name,
        short: team.abbreviation || team.name,
        score: state.teams?.[which]?.score || null,
        info: state.teams?.[which]?.info || null,
      });
      const hasNoNews = WITHOUT_NEWS.has(status);
      return [
        {
          id: match.id,
          contest: league.name,
          leagueId: league.id,
          season: league.season,
          isBilateral: league.seriesType === 'bilateral',
          isMultiDay: match.dayType === 'MULTI' || /test/i.test(match.format ?? ''),
          format: match.format === 'TEST' ? 'Test' : (match.format ?? ''),
          startsAt: starts.toISOString(),
          venue: [venue?.name, venue?.city].filter(Boolean).join(', ') || null,
          phase: OVER.has(status) || (hasNoNews && starts <= now) ? 'finished' : WAITING.has(status) || hasNoNews ? 'upcoming' : 'live',
          status,
          report: state.report || null,
          teams: [sideOf(match.homeTeam, 'home'), sideOf(match.awayTeam, 'away')],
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
        fallOfWickets: listOf(z.object({ runs: amount, order: amount, overs: amount, dismissalBatsman: person })),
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
        runs: team.runs,
        wickets: team.wickets,
        overs: team.overs,
        extras: team.extras,
        batting: team.inningBatsmen.map(({ player, dismissalStatus, dismissalBowler, dismissalFielders, runs, balls, fours, sixes }) => ({
          name: player.name,
          howOut: howOut(dismissalStatus, dismissalBowler?.name, dismissalFielders.map(({ name }) => name)),
          runs,
          balls,
          fours,
          sixes,
        })),
        bowling: team.inningBowlers.map(({ player, overs, maidens, concededRuns, wickets, economy }) => ({ name: player.name, overs, maidens, runs: concededRuns, wickets, economy })),
        fallOfWickets: team.fallOfWickets.map(({ runs, order, overs, dismissalBatsman }) => ({ runs, wicket: order, overs, name: dismissalBatsman.name })),
      })),
    batters: (inplayData?.batsmen ?? []).map(({ player: { name, statistics } }) => ({ name, runs: statistics.runs, balls: statistics.balls })),
    bowlers: (inplayData?.bowlers ?? []).map(({ player: { name, statistics } }) => ({ name, overs: statistics.overs, runs: statistics.runsConceded, wickets: statistics.wickets })),
  };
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
