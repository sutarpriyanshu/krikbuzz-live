import { z } from 'zod';
import type { BattingLine, BowlingLine, Card, CardInnings, Format } from './types.js';

/**
 * Turns a Cricsheet file, which lists every ball of a match, into a scorecard.
 * The format is described at https://cricsheet.org/format/json/.
 */
const count = z.number().int().min(0);
const wicket = z.object({
  kind: z.string(),
  player_out: z.string(),
  fielders: z.array(z.object({ name: z.string().optional() })).optional(),
});
const delivery = z.object({
  batter: z.string(),
  bowler: z.string(),
  non_striker: z.string(),
  runs: z.object({ batter: count, total: z.number().int(), non_boundary: z.boolean().optional() }),
  extras: z
    .object({ wides: count.optional(), noballs: count.optional(), byes: count.optional(), legbyes: count.optional(), penalty: count.optional() })
    .optional(),
  wickets: z.array(wicket).optional(),
});
const file = z.object({
  info: z.object({
    dates: z.array(z.iso.date()).min(1),
    season: z.coerce.string(),
    match_type: z.string(),
    team_type: z.string().default('club'),
    gender: z.enum(['male', 'female']),
    balls_per_over: count.default(6),
    teams: z.tuple([z.string(), z.string()]),
    players: z.record(z.string(), z.array(z.string())),
    registry: z.object({ people: z.record(z.string(), z.string()) }),
    venue: z.string().default('Venue unknown'),
    city: z.string().optional(),
    event: z.object({ name: z.string().optional(), stage: z.string().optional() }).optional(),
    toss: z.object({ winner: z.string().optional(), decision: z.string().optional() }).optional(),
    player_of_match: z.array(z.string()).default([]),
    outcome: z.object({
      winner: z.string().optional(),
      by: z.object({ runs: count.optional(), wickets: count.optional(), innings: count.optional() }).optional(),
      result: z.string().optional(),
      method: z.string().optional(),
      eliminator: z.string().optional(),
      bowl_out: z.string().optional(),
    }),
  }),
  innings: z
    .array(
      z.object({
        team: z.string(),
        overs: z.array(z.object({ over: count, deliveries: z.array(delivery) })).default([]),
        penalty_runs: z.object({ pre: count.optional(), post: count.optional() }).optional(),
        super_over: z.boolean().optional(),
        declared: z.boolean().optional(),
        forfeited: z.boolean().optional(),
      }),
    )
    .default([]),
});

type Info = z.infer<typeof file>['info'];
type SourceInnings = z.infer<typeof file>['innings'][number];
type SourceWicket = z.infer<typeof wicket>;

/** What a player did in one innings of their team and one of the other. In a Test, there are two of these. */
export interface Performance {
  playerId: string;
  name: string;
  side: 0 | 1;
  turn: number;
  batting: BattingLine | null;
  bowling: BowlingLine | null;
  catches: number;
}

export interface ReadMatch {
  season: string;
  /** The series or tournament. */
  event: string;
  format: Format;
  isWomens: boolean;
  playedOn: string;
  stage: string | null;
  teams: [string, string];
  venue: string;
  result: string;
  card: Card;
  performances: Performance[];
}

/** The player leaves, but no wicket falls. */
const NOT_OUT = new Set(['retired hurt', 'retired not out']);
const NOT_THE_BOWLERS = new Set([...NOT_OUT, 'run out', 'retired out', 'obstructing the field', 'timed out', 'handled the ball', 'hit the ball twice']);
const CATCHES = new Set(['caught', 'caught and bowled']);

export function readMatch(source: unknown): ReadMatch {
  const { info, innings } = file.parse(source);
  const [a, b] = info.teams;
  const idOf = (name: string) => {
    const id = info.registry.people[name];
    if (!id) throw new Error(`${name} has no id`);
    return id;
  };
  const main = innings.filter((inn) => !inn.super_over && !inn.forfeited);
  const cards = main.map((inn) => countInnings(inn, info.players[inn.team] ?? [], idOf, info.balls_per_over));
  const catches = new Map<string, number>();
  for (const { kind, fielders } of main.flatMap(wicketsIn)) {
    const name = CATCHES.has(kind) && fielders?.[0]?.name;
    if (name) catches.set(name, (catches.get(name) ?? 0) + 1);
  }
  for (const { bowler, wickets } of main.flatMap(ballsIn)) {
    for (const { kind, fielders } of wickets ?? []) {
      if (kind === 'caught and bowled' && !fielders?.length) catches.set(bowler, (catches.get(bowler) ?? 0) + 1);
    }
  }

  const performances = ([0, 1] as const).flatMap((side) => {
    const team = info.teams[side];
    const batted = cards.filter((card) => card.team === team);
    const bowled = cards.filter((card) => card.team !== team);
    return (info.players[team] ?? []).flatMap((name) => {
      const playerId = idOf(name);
      const turns = Array.from({ length: Math.max(1, batted.length, bowled.length) }, (_, turn): Performance => ({
        playerId,
        name,
        side,
        turn,
        batting: batted[turn]?.batting.find((line) => line.playerId === playerId) ?? null,
        bowling: bowled[turn]?.bowling.find((line) => line.playerId === playerId) ?? null,
        catches: turn === 0 ? (catches.get(name) ?? 0) : 0,
      }));
      // The first one is always kept, because it says that the player was in the team.
      return turns.filter(({ turn, batting, bowling }) => turn === 0 || batting || bowling);
    });
  });

  return {
    season: info.season,
    event: info.event?.name ?? `${[a, b].sort().join(' v ')}${info.gender === 'female' ? ' (women)' : ''}`,
    format: formatOf(info),
    isWomens: info.gender === 'female',
    playedOn: info.dates[0]!,
    stage: info.event?.stage ?? null,
    teams: [a, b],
    venue: info.city && !info.venue.includes(info.city) ? `${info.venue}, ${info.city}` : info.venue,
    result: resultText(info),
    card: {
      innings: cards,
      superOvers: innings
        .filter((inn) => inn.super_over)
        .map((inn) => ({ team: inn.team, runs: runsIn(inn), wickets: wicketsIn(inn).filter(({ kind }) => !NOT_OUT.has(kind)).length })),
      toss: info.toss?.winner && info.toss.decision ? `${info.toss.winner} won the toss and chose to ${info.toss.decision}` : '',
      playerOfMatch: info.player_of_match,
    },
    performances,
  };
}

function formatOf({ match_type: type, team_type: teams, balls_per_over: perOver }: Info): Format {
  if (perOver === 5) return 'The Hundred';
  switch (type) {
    case 'Test':
    case 'ODI':
      return type;
    case 'T20':
      return teams === 'international' ? 'T20I' : 'T20';
    case 'MDM':
      return 'First-class';
    case 'ODM':
      return 'One-day';
    default:
      return 'T20';
  }
}

const ballsIn = (inn: SourceInnings) => inn.overs.flatMap(({ deliveries }) => deliveries);
const wicketsIn = (inn: SourceInnings) => ballsIn(inn).flatMap(({ wickets }) => wickets ?? []);
const penaltiesIn = ({ penalty_runs: p }: SourceInnings) => (p?.pre ?? 0) + (p?.post ?? 0);
const runsIn = (inn: SourceInnings) => ballsIn(inn).reduce((sum, { runs }) => sum + runs.total, penaltiesIn(inn));

function countInnings(inn: SourceInnings, squad: string[], idOf: (name: string) => string, perOver: number): CardInnings {
  const batting = new Map<string, BattingLine>();
  const bowling = new Map<string, BowlingLine>();
  const extras = { wides: 0, noballs: 0, byes: 0, legbyes: 0, penalty: penaltiesIn(inn) };
  const fallOfWickets: CardInnings['fallOfWickets'] = [];
  // Runs given before the innings began are on the board from the first ball.
  let runs = inn.penalty_runs?.pre ?? 0;
  let balls = 0;

  const batter = (name: string) => {
    let line = batting.get(name);
    if (!line) batting.set(name, (line = { playerId: idOf(name), name, runs: 0, balls: 0, fours: 0, sixes: 0, isOut: false, howOut: 'not out' }));
    return line;
  };
  const bowlerOf = (name: string) => {
    let line = bowling.get(name);
    if (!line) bowling.set(name, (line = { playerId: idOf(name), name, balls: 0, maidens: 0, runs: 0, wickets: 0 }));
    return line;
  };

  for (const { deliveries } of inn.overs) {
    let conceded = 0;
    let legal = 0;
    for (const ball of deliveries) {
      const { wides = 0, noballs = 0, byes = 0, legbyes = 0, penalty = 0 } = ball.extras ?? {};
      const striker = batter(ball.batter);
      batter(ball.non_striker);
      const bowler = bowlerOf(ball.bowler);
      const isLegal = !wides && !noballs;

      runs += ball.runs.total;
      balls += Number(isLegal);
      legal += Number(isLegal);
      extras.wides += wides;
      extras.noballs += noballs;
      extras.byes += byes;
      extras.legbyes += legbyes;
      extras.penalty += penalty;

      // A no-ball counts as a ball faced. A wide doesn't.
      striker.balls += Number(!wides);
      striker.runs += ball.runs.batter;
      // Someone who retired hurt can come back.
      if (!striker.isOut) striker.howOut = 'not out';
      if (!ball.runs.non_boundary) {
        striker.fours += Number(ball.runs.batter === 4);
        striker.sixes += Number(ball.runs.batter === 6);
      }
      bowler.balls += Number(isLegal);
      bowler.runs += ball.runs.batter + wides + noballs;
      conceded += ball.runs.batter + wides + noballs;

      for (const fallen of ball.wickets ?? []) {
        const out = batter(fallen.player_out);
        out.howOut = howOut(fallen, ball.bowler);
        if (NOT_OUT.has(fallen.kind)) continue;
        out.isOut = true;
        bowler.wickets += Number(!NOT_THE_BOWLERS.has(fallen.kind));
        fallOfWickets.push({ name: out.name, wicket: fallOfWickets.length + 1, runs, balls });
      }
    }
    const bowlers = new Set(deliveries.map(({ bowler }) => bowler));
    if (legal === perOver && conceded === 0 && bowlers.size === 1) bowlerOf(deliveries[0]!.bowler).maidens += 1;
  }

  return {
    team: inn.team,
    runs: runs + (inn.penalty_runs?.post ?? 0),
    wickets: fallOfWickets.length,
    balls,
    extras,
    batting: [...batting.values()],
    didNotBat: squad.filter((name) => !batting.has(name)),
    bowling: [...bowling.values()],
    fallOfWickets,
    ...(inn.declared && { declared: true }),
    ...(perOver !== 6 && { perOver }),
  };
}

function howOut({ kind, fielders = [] }: SourceWicket, bowler: string): string {
  const names = fielders.map(({ name }) => name ?? 'substitute');
  switch (kind) {
    case 'bowled':
      return `b ${bowler}`;
    case 'lbw':
      return `lbw b ${bowler}`;
    case 'caught':
      return `c ${names[0] ?? 'fielder'} b ${bowler}`;
    case 'caught and bowled':
      return `c & b ${bowler}`;
    case 'stumped':
      return `st ${names[0] ?? 'keeper'} b ${bowler}`;
    case 'hit wicket':
      return `hit wicket b ${bowler}`;
    case 'run out':
      return names.length ? `run out (${names.join(', ')})` : 'run out';
    default:
      return kind;
  }
}

function resultText({ outcome }: Info): string {
  const { winner, by, result, method, eliminator, bowl_out: bowlOut } = outcome;
  if (eliminator) return `Tied. ${eliminator} won the super over`;
  if (bowlOut) return `Tied. ${bowlOut} won the bowl-out`;
  if (!winner) return result === 'tie' ? 'Tied' : result === 'draw' ? 'Drawn' : 'No result';
  const [margin, unit] = by?.runs ? [by.runs, 'run'] : by?.wickets ? [by.wickets, 'wicket'] : [];
  const how = margin ? ` by ${margin} ${unit}${margin === 1 ? '' : 's'}` : '';
  if (by?.innings) return `${winner} won by an innings${margin ? ` and ${margin} ${unit}${margin === 1 ? '' : 's'}` : ''}`;
  return `${winner} won${how}${method ? ` (${method === 'D/L' ? 'DLS' : method} method)` : ''}`;
}

export type InningsTotal = Pick<CardInnings, 'runs' | 'wickets' | 'balls' | 'declared' | 'perOver'>;

/** Such as "172/5 (19.4)", or "327 & 156/3 dec" when there is more than one innings each. */
export function scoreText(innings: InningsTotal[], isLong: boolean): string {
  return innings
    .map(({ runs, wickets, balls, declared, perOver = 6 }) => {
      const score = `${runs}${wickets === 10 ? '' : `/${wickets}`}${declared ? ' dec' : ''}`;
      if (isLong) return score;
      if (perOver !== 6) return `${score} (${balls} balls)`;
      return `${score} (${Math.floor(balls / 6)}${balls % 6 ? `.${balls % 6}` : ''})`;
    })
    .join(' & ');
}
