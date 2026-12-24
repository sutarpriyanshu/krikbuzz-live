import { setTimeout as sleep } from 'node:timers/promises';
import { eq, like } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AiUnavailable, noAi, type Ai, type AiRequest } from '../src/ai/gemini.js';
import { isGrounded, namesIn, numbersIn } from '../src/ai/grounding.js';
import { matchFacts } from '../src/ask/facts.js';
import { AskService, withoutAi } from '../src/ask/service.js';
import { CommentaryLibrary } from '../src/commentary/library.js';
import { CommentaryService, type CommentaryMessage } from '../src/commentary/service.js';
import { SummaryService } from '../src/commentary/summary.js';
import { shortName } from '../src/cricket/describe.js';
import { momentsOf } from '../src/cricket/moments.js';
import { applyDelivery, currentInnings, startMatch, totalRuns } from '../src/cricket/scoring.js';
import { nextDelivery, type ForcedEvent } from '../src/cricket/simulator.js';
import { ALL_NAMES, fixtureFor } from '../src/cricket/teams.js';
import type { Delivery, MatchState } from '../src/cricket/types.js';
import { connect, runMigrations } from '../src/db/client.js';
import { balls, commentaryLines, inningsSummaries, matches, matchLoops, overResults } from '../src/db/schema.js';
import { MatchService, type BallMessage } from '../src/match/service.js';
import { recount } from './recount.js';

const fakeAi = (answer: (input: any, call: number) => unknown): Ai & { calls: AiRequest<unknown>[] } => {
  const calls: AiRequest<unknown>[] = [];
  return {
    calls,
    status: () => ({}),
    async ask<T>(request: AiRequest<T>) {
      calls.push(request);
      return request.output.parse(answer(request.input, calls.length));
    },
  };
};

describe('grounding', () => {
  it('reads numbers written as digits or words', () => {
    expect(numbersIn('41/2 off thirty, a rate of 8.20, and 1,000 more')).toEqual(new Set(['41', '2', '30', '8.2', '1000']));
    expect(numbersIn('a half-century, his second fifty, for a duck')).toEqual(new Set(['50', '0']));
    expect(numbersIn('One for the crowd, often heightened')).toEqual(new Set());
  });

  it('finds names by what fans call the players', () => {
    expect(namesIn('Kohli pulls Rohit Sharma, and the Hawks cheer', ALL_NAMES)).toEqual(new Set(['Kohli', 'Rohit', 'Hawks']));
  });

  it('accepts only what the facts contain', () => {
    const facts = 'Virat Kohli made 41 off 30 balls.';
    expect(isGrounded('Kohli hit 41 from thirty.', facts, ALL_NAMES)).toBe(true);
    expect(isGrounded('Kohli hit 42.', facts, ALL_NAMES)).toBe(false);
    expect(isGrounded('Dhoni hit 41.', facts, ALL_NAMES)).toBe(false);
    expect(isGrounded('Sharma hit 41.', facts, ALL_NAMES)).toBe(false);
  });
});

const play = (state: MatchState, ...events: ForcedEvent[]) =>
  events.reduce((s, event) => applyDelivery(s, nextDelivery(s, Math.random, event)), state);
const noHistory = { previous: null, results: [], recentBalls: [] };

describe('facts', () => {
  it('match a separate recount of the balls', () => {
    for (let loop = 1; loop <= 40; loop++) {
      let state = startMatch(fixtureFor(loop));
      const bowled: Delivery[] = [];
      const stopAt = 30 + loop * 5;
      while (!state.result && bowled.length < stopAt) {
        const delivery = nextDelivery(state, Math.random);
        bowled.push(delivery);
        state = applyDelivery(state, delivery);
      }
      const facts = matchFacts(state, noHistory).map((fact) => fact.text);
      for (const inn of state.innings) {
        const expected = recount(bowled.filter((b) => b.innings === inn.number).map((b) => ({ ...b, runs: totalRuns(b) })) as never);
        const lines = Object.entries(expected.batting) as [string, { runs: number; balls: number }][];
        if (lines.length === 0) continue;
        const best = Math.max(...lines.map(([, line]) => line.runs));
        const top = facts.find((text) => text.includes(`The top scorer for ${inn.battingTeam} is`));
        if (best > 0) {
          expect(top).toContain(`with ${best} run`);
          for (const [name, line] of lines) expect(top!.includes(name)).toBe(line.runs === best);
        }
        for (const [name, line] of lines) if (line.balls > 0) expect(facts.join()).toMatch(new RegExp(`${name} (made|has) ${line.runs} off ${line.balls} ball`));
      }
    }
  });
});

describe('moments', () => {
  it('spots milestones, wickets and the end of an over', () => {
    let state = startMatch(fixtureFor(1));
    const seen: string[] = [];
    for (let i = 0; i < 9; i++) {
      const delivery = nextDelivery(state, Math.random, 'six');
      const after = applyDelivery(state, delivery);
      seen.push(...momentsOf(state, after, delivery));
      state = after;
    }
    expect(seen).toEqual(['End of the over: 36 runs from it', 'Desert Dynamos reach 50', 'The partnership reaches 50']);
    const delivery = nextDelivery(state, Math.random, 'wicket');
    expect(momentsOf(state, applyDelivery(state, delivery), delivery)[0]).toMatch(/made \d+ off \d+/);
  });
});

describe('with stored matches', () => {
  const { pool, db } = connect(process.env.TEST_DATABASE_URL!);
  const id = `ai-${Date.now()}`;
  const service = new MatchService(db);

  beforeAll(async () => {
    await runMigrations(pool);
    await db.insert(matches).values({ id, title: 'AI match' });
    for (const event of ['four', 'six', 'single', 'wicket', 'dot', 'wide', 'four'] as const) await service.bowl(id, event);
  });
  afterAll(async () => {
    for (const table of [inningsSummaries, overResults, balls, matchLoops]) await db.delete(table).where(eq(table.matchId, id));
    await db.delete(matches).where(eq(matches.id, id));
    await pool.end();
  });

  describe('Ask the match', () => {
    const topFact = (input: any) => input.facts.find((f: { text: string }) => f.text.includes('The top scorer for'));
    const ask = (answer: (input: any) => unknown, question = 'Who is the top scorer?') => new AskService(service, fakeAi(answer)).ask(id, question);

    it('gives an answer whose numbers and names are in the facts it cites', async () => {
      const { innings } = (await service.get(id)).state;
      const top = innings[0]!.batting.reduce((best, b) => (b.runs > best.runs ? b : best));
      const result = await ask((input) => ({ answerable: true, factIds: [topFact(input).id], answer: `${top.name} leads with ${top.runs}.` }));
      expect(result).toMatchObject({ answered: true, answer: `${top.name} leads with ${top.runs}.` });
      expect(result.basedOn[0]).toContain(`${top.runs} run`);
    });

    it.each([
      ['an invented number', 'The top scorer has 999 runs.'],
      ['a number from a fact it did not cite', 'The top scorer leads, and the match is 20 overs a side.'],
      ['a player who is not in its facts', 'It is Bumrah.'],
    ])('replaces %s with the facts themselves', async (_, answer) => {
      const result = await ask((input) => ({ answerable: true, factIds: [topFact(input).id], answer }));
      expect(result.answered).toBe(true);
      expect(result.answer).toMatch(/^This match: The top scorer for .* runs?\.$/);
    });

    it('refuses when the facts have no answer, or none is cited', async () => {
      const refusal = { answered: false, answer: expect.stringContaining("can't answer that"), basedOn: [] };
      expect(await ask(() => ({ answerable: false, factIds: [], answer: 'Probably 200' }))).toMatchObject(refusal);
      expect(await ask(() => ({ answerable: true, factIds: [], answer: 'Yes!' }))).toMatchObject(refusal);
      expect(await ask(() => ({ answerable: true, factIds: [9999], answer: 'Yes!' }))).toMatchObject(refusal);
    });

    it.each([
      ['Who is the top scorer?', /The top scorer for/],
      ['What is the score?', /after \d+\.\d overs/],
      ['Who is batting?', /Batting now/],
      ['How many extras?', /gave \d+ extra/],
    ])('answers "%s" without AI', async (question, expected) => {
      expect(await new AskService(service, noAi).ask(id, question)).toMatchObject({ answered: true, answer: expect.stringMatching(expected) });
    });

    it('answers about one team without AI when the question is about one team', () => {
      let state = startMatch(fixtureFor(5));
      while (state.innings.length === 1) state = play(state, 'four');
      state = play(state, 'single');
      const [first, second] = state.innings as [MatchState['innings'][0], MatchState['innings'][0]];
      const answer = (question: string) => withoutAi(question, matchFacts(state, noHistory), '', second).answer;
      expect(answer('Who is the top scorer for the team batting now?')).toContain(`for ${second.battingTeam} is`);
      expect(answer(`Who is the top scorer for ${first.battingTeam}?`)).toContain(`for ${first.battingTeam} is`);
      expect(answer('Who is the top scorer?')).toContain('from both teams');
    });

    it('says so when the AI is needed but unavailable', async () => {
      expect(await new AskService(service, noAi).ask(id, 'Why is the sky blue?')).toMatchObject({ answered: false, answer: expect.stringContaining("can't be reached") });
    });
  });

  describe('commentary', () => {
    const start = (ai: Ai, isWatched = () => true) => {
      const sent: CommentaryMessage[] = [];
      const commentary = new CommentaryService(db, ai, { isWatched, publish: (message) => sent.push(message), onError: (error) => { throw error; } }, 50, 50);
      const bowler = new MatchService(db, { onBall: (ball, before, after) => commentary.add(ball, before, after) });
      return { commentary, bowler, sent, lines: () => sent.flatMap((message) => message.lines) };
    };
    const commentOnAll = (input: any) => ({ lines: input.balls.map((b: any) => ({ id: b.id, text: `${b.bowler.split(' ')[1]} bowls it: ${b.result}.` })) });

    it('comments on every ball after it was sent, and stores the line', async () => {
      const { commentary, bowler, lines } = start(fakeAi(commentOnAll));
      const bowled: number[] = [];
      for (let i = 0; i < 8; i++) {
        const ball = await bowler.bowl(id, 'single');
        expect(ball.commentary).toBeNull();
        bowled.push(ball.seq);
        await sleep(20);
      }
      await expect.poll(() => lines().map((line) => line.seq)).toEqual(bowled);
      const stored = (await service.ballsSince(id)).balls.filter((ball) => bowled.includes(ball.seq));
      expect(stored.map((ball) => ball.commentary)).toEqual(lines().map((line) => line.text));
      commentary.close();
    });

    it('drops an invented number or player', async () => {
      const ai = fakeAi((input) => ({ lines: input.balls.map((b: any) => ({ id: b.id, text: 'That is his 7th six, says Bumrah!' })) }));
      const { commentary, bowler, sent } = start(ai);
      await bowler.bowl(id, 'wicket');
      await expect.poll(() => commentary.counts.rejected).toBe(4);
      await sleep(120);
      expect(ai.calls).toHaveLength(4);
      expect(sent).toEqual([]);
      commentary.close();
    });

    it('uses the spare models once when its own are down, then saves them', async () => {
      const used: string[] = [];
      const ai: Ai = {
        status: () => ({}),
        async ask<T>({ use, output, input }: AiRequest<T>) {
          used.push(use);
          if (use === 'bulk') throw new AiUnavailable();
          return output.parse(commentOnAll(input));
        },
      };
      const { commentary, bowler } = start(ai);
      for (let i = 0; i < 2; i++) {
        await bowler.bowl(id, 'dot');
        await sleep(120);
      }
      expect(used.slice(0, 3)).toEqual(['bulk', 'spare', 'bulk']);
      expect(used.filter((use) => use === 'spare')).toHaveLength(1);
      expect(commentary.counts.written).toBe(1);
      commentary.close();
    });

    it("reuses an earlier line for the same kind of ball, with that ball's players", async () => {
      const library = new CommentaryLibrary(db);
      const detail = { length: `test ${id}`, shot: 'driven', area: 'cover' };
      const ball = { ...nextDelivery(startMatch(fixtureFor(1)), Math.random, 'single'), detail };
      const [bowler, batter] = [ball.bowler, ball.striker].map(shortName);
      await library.keep(ball, `${bowler} is driven by ${batter} again.`);
      expect(await library.find(ball)).toBeNull();
      await library.keep(ball, `${bowler} is driven to cover by ${ball.striker}.`);
      expect(await library.find({ ...ball, bowler: 'Anil Kumble', striker: 'Hardik Pandya' })).toBe('Kumble is driven to cover by Hardik.');
      expect(await library.find({ ...ball, batRuns: 2 })).toBeNull();
      await db.delete(commentaryLines).where(like(commentaryLines.kind, `%${id}%`));
    });

    it('tries a ball again when the models were down', async () => {
      let isDown = true;
      const ai: Ai = {
        status: () => ({}),
        async ask<T>({ output, input }: AiRequest<T>) {
          if (isDown) throw new AiUnavailable();
          return output.parse(commentOnAll(input));
        },
      };
      const { commentary, bowler, sent } = start(ai);
      await bowler.bowl(id, 'wicket');
      await sleep(70);
      expect(sent).toEqual([]);
      isDown = false;
      await expect.poll(() => sent.length).toBe(1);
      commentary.close();
    });

    it('reuses lines first while nobody watches, and never spends the small limits', async () => {
      const used: string[] = [];
      const ai: Ai = {
        status: () => ({}),
        async ask<T>({ use }: AiRequest<T>): Promise<T> {
          used.push(use);
          throw new AiUnavailable();
        },
      };
      const { commentary, bowler } = start(ai, () => false);
      await bowler.bowl(id, 'wicket');
      await expect.poll(() => used.length).toBeGreaterThan(1);
      expect(new Set(used)).toEqual(new Set(['bulk']));
      commentary.close();
    });

    it('takes a line from the library without asking the AI while nobody watches', async () => {
      const library = new CommentaryLibrary(db);
      const state = startMatch(fixtureFor(1));
      const detail = { length: `quiet ${id}`, shot: 'driven', area: 'cover' };
      const delivery = { ...nextDelivery(state, Math.random, 'single'), detail };
      await library.keep(delivery, `${delivery.bowler} is driven to cover by ${delivery.striker}.`);
      const ai = fakeAi(commentOnAll);
      const { commentary, sent } = start(ai, () => false);
      const ball = { type: 'ball', matchId: id, seq: 1, loop: 1, runs: 1, ...delivery } as BallMessage;
      commentary.add(ball, state, applyDelivery(state, delivery));
      await expect.poll(() => sent.length).toBe(1);
      expect(ai.calls).toHaveLength(0);
      expect(commentary.counts).toMatchObject({ reused: 1, written: 0 });
      await db.delete(commentaryLines).where(like(commentaryLines.kind, `%${id}%`));
      commentary.close();
    });
  });

  describe('innings summary', () => {
    let state = startMatch(fixtureFor(3));
    while (state.innings.length === 1) state = play(state, currentInnings(state).balls < 30 ? 'four' : 'wicket');
    const write = (ai: Ai, innings: 1 | 2, isWatched = true) =>
      new SummaryService(db, ai, { isWatched: () => isWatched, publish: () => {} }).write(id, innings, 1, state);

    it('has 3 plain highlights without AI', async () => {
      const summary = await write(noAi, 1);
      expect(summary).toMatchObject({ writtenBy: 'rules', highlights: [expect.stringContaining('top scorer'), expect.stringContaining('best bowling'), expect.stringContaining('one over')] });
      expect(summary.highlights.join()).not.toContain('This match:');
    });

    it('keeps grounded AI highlights and replaces the rest', async () => {
      const summary = await write(
        fakeAi((input) => {
          const fact = input.facts.find((f: { text: string }) => f.text.includes('The top scorer for'));
          const runs = /with (\d+) runs/.exec(fact.text)![1];
          return {
            headline: { text: 'A record 500 on the board!', factIds: [fact.id] },
            highlights: [
              { text: `A top score of ${runs} led the way.`, factIds: [fact.id] },
              { text: 'He hit 77 sixes.', factIds: [fact.id] },
            ],
          };
        }),
        2,
      );
      expect(summary.writtenBy).toBe('ai');
      expect(summary.highlights).toHaveLength(3);
      expect(summary.highlights[0]).toMatch(/^A top score of/);
      expect(summary.highlights.join()).not.toMatch(/500|77/);
      // The replacements don't say again what the first highlight says.
      expect(summary.highlights.join()).not.toContain('The top scorer');
    });
  });
});
