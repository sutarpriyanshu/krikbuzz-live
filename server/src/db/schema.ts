import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { BUCKETS, type Bucket } from '../cricket/predictions.js';
import type { Score } from '../cricket/scoring.js';
import type { BallDetail, Extra, Fixture, MatchState, Wicket } from '../cricket/types.js';
import type { InningsLine, Stage } from '../superLeague/types.js';
import type { NewsItem } from '../news/types.js';
import type { RealCard, RealGroup, RealMatch, SmallScore } from '../realCricket/types.js';
import type { Card, Format, Photo } from '../leagues/types.js';

export const userRole = pgEnum('user_role', ['fan', 'admin']);

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  // Always stored lower case, so the unique constraint ignores case.
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  passwordHash: text('password_hash').notNull(),
  role: userRole('role').notNull().default('fan'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export type User = typeof users.$inferSelect;

export const matches = pgTable('matches', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  /** The demo match is replayed forever. Each replay is a loop. */
  loop: integer('loop').notNull().default(0),
  /** Never resets, even when a new loop starts. */
  lastSeq: integer('last_seq').notNull().default(0),
  /** A league match is played once, unlike the demo match. */
  isOnce: boolean('is_once').notNull().default(false),
  /** Set with the last ball of a match that is played once. */
  endedAt: timestamp('ended_at', { withTimezone: true }),
});

export type Match = typeof matches.$inferSelect;

export const matchLoops = pgTable(
  'match_loops',
  {
    matchId: text('match_id')
      .notNull()
      .references(() => matches.id),
    loop: integer('loop').notNull(),
    fixture: jsonb('fixture').$type<Fixture>().notNull(),
    firstSeq: integer('first_seq').notNull(),
    /** The finished scorecard, kept after the balls themselves are deleted. */
    finalState: jsonb('final_state').$type<MatchState>(),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.matchId, t.loop] })],
);

export const balls = pgTable(
  'balls',
  {
    matchId: text('match_id')
      .notNull()
      .references(() => matches.id),
    seq: integer('seq').notNull(),
    loop: integer('loop').notNull(),
    innings: smallint('innings').$type<1 | 2>().notNull(),
    over: smallint('over').notNull(),
    ball: smallint('ball').notNull(),
    striker: text('striker').notNull(),
    nonStriker: text('non_striker').notNull(),
    bowler: text('bowler').notNull(),
    batRuns: smallint('bat_runs').notNull(),
    extra: jsonb('extra').$type<Extra>(),
    wicket: jsonb('wicket').$type<Wicket>(),
    freeHit: boolean('free_hit').notNull(),
    detail: jsonb('detail').$type<BallDetail>(),
    /** Written by the AI shortly after the ball. Null until then, and if the AI was unavailable. */
    commentary: text('commentary'),
    /** The innings score after this ball. */
    score: jsonb('score').$type<Score>().notNull(),
    bowledAt: timestamp('bowled_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.matchId, t.seq] })],
);

export type Ball = typeof balls.$inferSelect;

/** The Super League: every match of every season, from the day its schedule is drawn. */
export const superMatches = pgTable(
  'super_matches',
  {
    /** Also the id of its row in `matches`, which exists from the first ball until two seasons later. */
    id: text('id').primaryKey(),
    season: integer('season').notNull(),
    number: smallint('number').notNull(),
    stage: text('stage').$type<Stage>().notNull(),
    /** Null for a knockout match until its teams are known. */
    home: text('home'),
    away: text('away'),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    startedAt: timestamp('started_at', { withTimezone: true }),
    endedAt: timestamp('ended_at', { withTimezone: true }),
    /** Null for a tie. */
    winner: text('winner'),
    result: text('result'),
    innings: jsonb('innings').$type<InningsLine[]>(),
  },
  (t) => [index().on(t.season, t.number)],
);

export type SuperMatch = typeof superMatches.$inferSelect;

/** One row for each over that has ended, stored together with its last ball. */
export const overResults = pgTable(
  'over_results',
  {
    matchId: text('match_id')
      .notNull()
      .references(() => matches.id),
    loop: integer('loop').notNull(),
    innings: smallint('innings').$type<1 | 2>().notNull(),
    over: smallint('over').notNull(),
    runs: smallint('runs').notNull(),
    /** What each prediction earns. A fan's points are read from here, so they can't be awarded twice. */
    points: jsonb('points').$type<Record<Bucket, number>>().notNull(),
  },
  (t) => [primaryKey({ columns: [t.matchId, t.loop, t.innings, t.over] })],
);

export const predictionBucket = pgEnum('prediction_bucket', BUCKETS);

export const predictions = pgTable(
  'predictions',
  {
    matchId: text('match_id')
      .notNull()
      .references(() => matches.id),
    loop: integer('loop').notNull(),
    innings: smallint('innings').$type<1 | 2>().notNull(),
    over: smallint('over').notNull(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    bucket: predictionBucket('bucket').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  // The key allows one prediction per fan per over, even when two requests arrive together.
  (t) => [primaryKey({ columns: [t.matchId, t.loop, t.innings, t.over, t.userId] }), index().on(t.userId)],
);

export const chatMessages = pgTable(
  'chat_messages',
  {
    id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
    matchId: text('match_id')
      .notNull()
      .references(() => matches.id),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    text: text('text').notNull(),
    /** `rules` means the AI couldn't answer in time and the plain checks decided alone. */
    checkedBy: text('checked_by', { enum: ['ai', 'rules'] }).notNull(),
    sentAt: timestamp('sent_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index().on(t.matchId, t.id), index().on(t.userId)],
);

/** When each fan sent their recent messages, for the rate limit. */
export const chatLimits = pgTable('chat_limits', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  sentAt: timestamp('sent_at', { withTimezone: true }).array().notNull().default(sql`'{}'`),
});

export const inningsSummaries = pgTable(
  'innings_summaries',
  {
    matchId: text('match_id')
      .notNull()
      .references(() => matches.id),
    loop: integer('loop').notNull(),
    innings: smallint('innings').$type<1 | 2>().notNull(),
    team: text('team').notNull(),
    /** The final score, such as "140/7 in 20.0 overs". */
    score: text('score').notNull(),
    headline: text('headline').notNull(),
    highlights: text('highlights').array().notNull(),
    writtenBy: text('written_by', { enum: ['ai', 'rules'] }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.matchId, t.loop, t.innings] })],
);

/** Lines the AI wrote, with {bowler} and {batter} in place of names, to reuse when no AI is available. */
export const commentaryLines = pgTable(
  'commentary_lines',
  {
    /** The result, length, shot and area, which are all that a line may mention. */
    kind: text('kind').notNull(),
    template: text('template').notNull(),
  },
  (t) => [primaryKey({ columns: [t.kind, t.template] })],
);

/** Browsers that asked for wicket alerts. */
export const alertSubscriptions = pgTable(
  'alert_subscriptions',
  {
    /** The address at the browser's push service. */
    endpoint: text('endpoint').notNull(),
    matchId: text('match_id')
      .notNull()
      .references(() => matches.id),
    p256dh: text('p256dh').notNull(),
    auth: text('auth').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.endpoint, t.matchId] })],
);

/** The key pair that signs alerts. It holds one row, shared by all servers. */
export const alertKeys = pgTable('alert_keys', {
  id: boolean('id').primaryKey().default(true),
  publicKey: text('public_key').notNull(),
  privateKey: text('private_key').notNull(),
});

/**
 * Finished real matches, read from Cricsheet. This table and the four below are "unlogged": loading
 * them can't fill the small disk with Postgres's log. After a crash they are empty, and load again.
 */
export const leagueMatches = pgTable(
  'league_matches',
  {
    /** Cricsheet's own number for the match. */
    id: text('id').primaryKey(),
    /** The file it came from. */
    source: text('source').notNull(),
    league: text('league').notNull(),
    /** The series or tournament, in Cricsheet's words. */
    event: text('event').notNull(),
    season: text('season').notNull(),
    format: text('format').$type<Format>().notNull(),
    isWomens: boolean('is_womens').notNull(),
    playedOn: date('played_on').notNull(),
    stage: text('stage'),
    teams: text('teams').array().notNull(),
    venue: text('venue').notNull(),
    result: text('result').notNull(),
    card: jsonb('card').$type<Card>().notNull(),
    /** Changes when Cricsheet corrects the match. */
    checksum: bigint('checksum', { mode: 'number' }).notNull(),
  },
  (t) => [index().on(t.league, t.season, t.playedOn), index().on(t.format, t.isWomens, t.playedOn), index().on(t.event)],
);

/** What each player did, for adding up. A match with two innings a side can have two rows for a player. */
export const leaguePerformances = pgTable(
  'league_performances',
  {
    matchId: text('match_id')
      .notNull()
      .references(() => leagueMatches.id, { onDelete: 'cascade' }),
    playerId: text('player_id').notNull(),
    /** Everyone in the team has a row for turn 0, so counting those counts matches. */
    turn: smallint('turn').notNull(),
    /** Which of the match's two teams. */
    side: smallint('side').notNull(),
    runs: smallint('runs'),
    ballsFaced: smallint('balls_faced'),
    fours: smallint('fours'),
    sixes: smallint('sixes'),
    isOut: boolean('is_out'),
    ballsBowled: smallint('balls_bowled'),
    conceded: smallint('conceded'),
    wickets: smallint('wickets'),
    catches: smallint('catches').notNull(),
  },
  (t) => [primaryKey({ columns: [t.matchId, t.playerId, t.turn] }), index().on(t.playerId)],
);

/** How scorecards write each player's name. */
export const leaguePlayers = pgTable('league_players', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
});

/** Free photos of players, kept as links to Wikimedia Commons. */
export const playerPhotos = pgTable('player_photos', {
  playerId: text('player_id').primaryKey(),
  photo: jsonb('photo').$type<Photo>().notNull(),
});

/** Other ways to write a player's name, such as "Virat Kohli" for "V Kohli", for the search. */
export const playerNames = pgTable(
  'player_names',
  {
    playerId: text('player_id').notNull(),
    name: text('name').notNull(),
  },
  (t) => [primaryKey({ columns: [t.playerId, t.name] })],
);

/** When each file was last read, so that an unchanged file isn't downloaded again. */
export const leagueLoads = pgTable('league_loads', {
  /** The source's id, or `names` for the list of names. */
  source: text('source').primaryKey(),
  etag: text('etag'),
  lastModified: text('last_modified'),
  checkedAt: timestamp('checked_at', { withTimezone: true }).notNull(),
});

/** Requests made today to the service with live scores of real matches. It holds one row, shared by all servers. */
export const realUsage = pgTable('real_usage', {
  id: boolean('id').primaryKey().default(true),
  day: text('day').notNull(),
  asked: integer('asked').notNull(),
  askedFor: jsonb('asked_for').$type<{ scores: number; cards: number; tables: number }>().notNull(),
  /** When scores were last asked for, whether or not an answer came. */
  scoresAskedAt: timestamp('scores_asked_at', { withTimezone: true }),
  /** When scores last arrived. */
  scoresAt: timestamp('scores_at', { withTimezone: true }),
});

/** Real matches of the last few days, as the service last described them. */
export const realMatches = pgTable('real_matches', {
  id: text('id').primaryKey(),
  /** The date it was found under. */
  day: date('day').notNull(),
  match: jsonb('match').$type<RealMatch>().notNull(),
  seenAt: timestamp('seen_at', { withTimezone: true }).notNull(),
  card: jsonb('card').$type<RealCard>(),
  cardAskedAt: timestamp('card_asked_at', { withTimezone: true }),
  cardAt: timestamp('card_at', { withTimezone: true }),
  /** From the second service, for a match without a score in the first. */
  small: jsonb('small').$type<SmallScore>(),
});

/** Requests made today to the second service. It holds one row, shared by all servers. */
export const smallUsage = pgTable('small_usage', {
  id: boolean('id').primaryKey().default(true),
  day: text('day').notNull(),
  asked: integer('asked').notNull(),
  cards: integer('cards').notNull(),
  nextAt: timestamp('next_at', { withTimezone: true }).notNull(),
});

/** The latest headlines, and from which time on the lists of articles are still to be read. It holds one row, shared by all servers. */
export const news = pgTable('news', {
  id: boolean('id').primaryKey().default(true),
  items: jsonb('items').$type<NewsItem[]>().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }),
  nextAt: timestamp('next_at', { withTimezone: true }).notNull(),
});

/** Points tables of real leagues, by the service's own league id. */
export const realTables = pgTable(
  'real_tables',
  {
    leagueId: text('league_id').notNull(),
    season: integer('season').notNull(),
    groups: jsonb('groups').$type<RealGroup[]>().notNull(),
    askedAt: timestamp('asked_at', { withTimezone: true }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.leagueId, t.season] })],
);
