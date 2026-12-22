import {
  boolean,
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
import type { Score } from '../cricket/scoring.js';
import type { Extra, Fixture, MatchState, Wicket } from '../cricket/types.js';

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
    /** The innings score after this ball. */
    score: jsonb('score').$type<Score>().notNull(),
    bowledAt: timestamp('bowled_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.matchId, t.seq] })],
);

export type Ball = typeof balls.$inferSelect;
