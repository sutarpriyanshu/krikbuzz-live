import { z } from 'zod';
import type { BattingLine, BowlingLine, Card, CardInnings } from './types.js';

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
    teams: z.tuple([z.string(), z.string()]),
    players: z.record(z.string(), z.array(z.string())),
    registry: z.object({ people: z.record(z.string(), z.string()) }),
    venue: z.string().default('Venue unknown'),
    city: z.string().optional(),
    event: z.object({ stage: z.string().optional() }).optional(),
    toss: z.object({ winner: z.string().optional(), decision: z.string().optional() }).optional(),
    player_of_match: z.array(z.string()).default([]),
    outcome: z.object({
      winner: z.string().optional(),
      by: z.object({ runs: count.optional(), wickets: count.optional() }).optional(),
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
      }),
    )
    .default([]),
});

type Info = z.infer<typeof file>['info'];
type SourceInnings = z.infer<typeof file>['innings'][number];
type SourceWicket = z.infer<typeof wicket>;

export interface Performance {
  playerId: string;
  name: string;
  team: string;
  batting: BattingLine | null;
  bowling: BowlingLine | null;
  catches: number;
}

export interface ReadMatch {
  season: string;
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
  const main = innings.filter((inn) => !inn.super_over);
  const cards = main.map((inn) => countInnings(inn, info.players[inn.team] ?? [], idOf));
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

  const performances = [a, b].flatMap((team) =>
    (info.players[team] ?? []).map((name): Performance => {
      const playerId = idOf(name);
      return {
        playerId,
        name,
        team,
        batting: cards.find((c) => c.team === team)?.batting.find((line) => line.playerId === playerId) ?? null,
        bowling: cards.find((c) => c.team !== team)?.bowling.find((line) => line.playerId === playerId) ?? null,
        catches: catches.get(name) ?? 0,
      };
    }),
  );

  return {
    season: info.season,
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

const ballsIn = (inn: SourceInnings) => inn.overs.flatMap(({ deliveries }) => deliveries);
const wicketsIn = (inn: SourceInnings) => ballsIn(inn).flatMap(({ wickets }) => wickets ?? []);
const penaltiesIn = ({ penalty_runs: p }: SourceInnings) => (p?.pre ?? 0) + (p?.post ?? 0);
const runsIn = (inn: SourceInnings) => ballsIn(inn).reduce((sum, { runs }) => sum + runs.total, penaltiesIn(inn));

function countInnings(inn: SourceInnings, squad: string[], idOf: (name: string) => string): CardInnings {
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
    if (legal === 6 && conceded === 0 && bowlers.size === 1) bowlerOf(deliveries[0]!.bowler).maidens += 1;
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
  if (!winner) return result === 'tie' ? 'Tied' : 'No result';
  const [margin, unit] = by?.runs ? [by.runs, 'run'] : by?.wickets ? [by.wickets, 'wicket'] : [];
  const how = margin ? ` by ${margin} ${unit}${margin === 1 ? '' : 's'}` : '';
  return `${winner} won${how}${method ? ` (${method === 'D/L' ? 'DLS' : method} method)` : ''}`;
}

/** Such as "172/5 (19.4)". A side that is all out has no slash part. */
export function scoreText({ runs, wickets, balls }: Pick<CardInnings, 'runs' | 'wickets' | 'balls'>): string {
  const overs = balls % 6 ? `${Math.floor(balls / 6)}.${balls % 6}` : `${balls / 6}`;
  return `${runs}${wickets === 10 ? '' : `/${wickets}`} (${overs})`;
}
