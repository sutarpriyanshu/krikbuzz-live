import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { AiRefused, AiUnavailable, Gemini, type Ai, type AiRequest } from '../src/ai/gemini.js';
import { Moderator } from '../src/chat/moderation.js';
import { ChatService } from '../src/chat/service.js';
import { breaksRules } from '../src/chat/rules.js';
import { connect, runMigrations } from '../src/db/client.js';
import { chatMessages, matches, users } from '../src/db/schema.js';

describe('plain rules', () => {
  it.each([
    'you are an idiot',
    'You idiot!',
    'U R A TOTAL M0R0N',
    'fuck you',
    'f**k you all',
    'F.U.C.K you',
    'kill yourself',
    'fuck this shit',
    'What the FUCKING hell',
    'fuuuck',
    'holy sh1t',
    'bullshit decision',
    's**t bowling',
    'son of a b*tch',
    'chuuutiya umpire',
    'M@darch0d',
    'i will kill you',
    'you are a fucking bastard',
  ])('blocks "%s"', (text) => expect(breaksRules(text)).toBe(true));

  it.each([
    'What an insane shot!',
    'Worst over ever, drop him',
    'We will beat them easily',
    'He got out for a duck, terrible batting',
    'That was a killer ball',
    'Smashed for six! 100 up',
    'Death overs will decide this',
    'Yorker, googly, doosra... he has it all',
    'Classic Assam wicket',
    'He mishit that, so close to a catch',
    'Bloody good shot, damn!',
    'Suhit and Kashit are my friends',
    'Kya shot hai yaar!',
    'कमाल का छक्का',
    'you guys are watching this too?',
  ])('allows "%s"', (text) => expect(breaksRules(text)).toBe(false));
});

describe('moderator', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  type Input = { id: number; text: string }[];
  /** An AI that takes 100 ms and blocks any message containing "rude". */
  const fakeAi = (answer?: (input: Input) => unknown) => {
    const groups: string[][] = [];
    const ai: Ai = {
      status: () => ({}),
      async ask<T>({ input, output }: AiRequest<T>) {
        const messages = input as Input;
        groups.push(messages.map((m) => m.text));
        await new Promise((resolve) => setTimeout(resolve, 100));
        const verdicts = messages.map(({ id, text }) => ({ id, allowed: !text.includes('rude') }));
        return output.parse(answer ? answer(messages) : { verdicts });
      },
    };
    return { moderator: new Moderator(ai), groups };
  };
  const settle = async <T>(work: Promise<T>) => {
    await vi.advanceTimersByTimeAsync(5000);
    return work;
  };

  it('follows the verdict of the AI', async () => {
    const { moderator } = fakeAi();
    expect(await settle(moderator.check('rude'))).toEqual({ allowed: false, checkedBy: 'ai' });
    expect(await settle(moderator.check('nice'))).toEqual({ allowed: true, checkedBy: 'ai' });
  });

  it('groups messages that arrive during a request, and matches each to its own verdict', async () => {
    const { moderator, groups } = fakeAi();
    const checks = ['first', 'rude 1', 'fine', 'rude 2'].map((text) => moderator.check(text));
    expect((await settle(Promise.all(checks))).map((v) => v.allowed)).toEqual([true, false, true, false]);
    expect(groups).toEqual([['first'], ['rude 1', 'fine', 'rude 2']]);
  });

  it('asks only once about a repeated message', async () => {
    const { moderator, groups } = fakeAi();
    await settle(moderator.check('six!'));
    await settle(moderator.check('six!'));
    expect(groups).toHaveLength(1);
  });

  it.each([
    ['is out of quota', () => { throw new AiUnavailable(); }],
    ['skips a message', () => ({ verdicts: [] })],
    ['answers nonsense', () => 'ok'],
  ])('falls back to the rules when the AI %s', async (_, answer) => {
    expect(await settle(fakeAi(answer).moderator.check('hello'))).toEqual({ allowed: true, checkedBy: 'rules' });
  });

  it('never keeps a fan waiting for more than 2.5 seconds', async () => {
    const moderator = new Moderator({ status: () => ({}), ask: () => new Promise(() => {}) });
    let verdict: unknown;
    void moderator.check('hello').then((v) => (verdict = v));
    await vi.advanceTimersByTimeAsync(2500);
    expect(verdict).toEqual({ allowed: true, checkedBy: 'rules' });
  });

  it('blocks only the message that trips the safety filter', async () => {
    const { moderator } = fakeAi((input) => {
      if (input.some((m) => m.text === 'vile')) throw new AiRefused();
      return { verdicts: input.map(({ id }) => ({ id, allowed: true })) };
    });
    const checks = ['first', 'vile', 'fine'].map((text) => moderator.check(text));
    expect((await settle(Promise.all(checks))).map((v) => v.allowed)).toEqual([true, false, true]);
  });
});

describe('second look', () => {
  // The AI is out of reach at first, so messages are shown on the rules alone.
  it.each([
    ['removes a message', false],
    ['keeps a message', true],
  ])('%s once the AI can answer', async (_, allowed) => {
    let calls = 0;
    const ai: Ai = {
      status: () => ({}),
      async ask<T>({ output }: AiRequest<T>) {
        if (++calls === 1) throw new AiUnavailable();
        return output.parse({ verdicts: [{ id: 0, allowed }] });
      },
    };
    const moderator = new Moderator(ai);
    expect((await moderator.check('hello')).checkedBy).toBe('rules');
    expect(await moderator.recheck('hello')).toEqual({ allowed, checkedBy: 'ai' });
    expect(calls).toBe(2);
  });
});

it('removes abuse that a restart left unchecked, or that newer rules forbid', async () => {
  const { pool, db } = connect(process.env.TEST_DATABASE_URL!);
  await runMigrations(pool);
  const matchId = `chat-${Date.now()}`;
  await db.insert(matches).values({ id: matchId, title: 'Chat match' });
  const [author] = await db.insert(users).values({ name: 'Asha', email: `${matchId}@example.com`, passwordHash: 'none' }).returning();
  const add = (text: string) => db.insert(chatMessages).values({ matchId, userId: author!.id, text, checkedBy: 'rules' });
  await add('nice');
  await add('rude');
  await db.insert(chatMessages).values({ matchId, userId: author!.id, text: 'what the fuck', checkedBy: 'ai' });

  const ai: Ai = {
    status: () => ({}),
    ask: async ({ input, output }) =>
      output.parse({ verdicts: (input as { id: number; text: string }[]).map(({ id, text }) => ({ id, allowed: text !== 'rude' })) }),
  };
  const events: object[] = [];
  const chat = new ChatService(db, new Moderator(ai), (event) => events.push(event));
  await chat.recheckRecent();
  expect((await chat.history(matchId)).map((m) => m.text)).toEqual(['nice']);
  expect(events).toContainEqual({ type: 'chat_removed', matchId, id: expect.any(Number) });

  await db.delete(users).where(eq(users.id, author!.id));
  await db.delete(matches).where(eq(matches.id, matchId));
  await pool.end();
}, 30_000);

describe('Gemini client', () => {
  const request = { instructions: 'Judge.', input: { a: 1 }, output: z.object({ ok: z.boolean() }), maxTokens: 20, timeoutMs: 500, use: 'quick' as const };
  const answer = (text: string) => Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text }] } }] });
  const client = (respond: (model: string) => Response | Promise<Response>) => {
    const calls: string[] = [];
    const bodies: any[] = [];
    const gemini = new Gemini('secret-key', { quick: ['first', 'second'], bulk: [] }, (async (url: string, init: RequestInit) => {
      const model = /models\/(.+):/.exec(url)![1]!;
      calls.push(model);
      bodies.push(JSON.parse(init.body as string));
      return respond(model);
    }) as typeof fetch);
    return { gemini, calls, bodies };
  };

  it('keeps instructions apart from what fans wrote and asks for the exact shape', async () => {
    const { gemini, bodies } = client(() => answer('{"ok":true}'));
    expect(await gemini.ask(request)).toEqual({ ok: true });
    expect(bodies[0].systemInstruction.parts[0].text).toBe('Judge.');
    expect(bodies[0].contents[0].parts[0].text).toBe('{"a":1}');
    expect(bodies[0].generationConfig.responseJsonSchema).toMatchObject({ type: 'object', required: ['ok'] });
  });

  it('moves to the next model when the free limit is used up, and leaves the first alone for a while', async () => {
    const { gemini, calls } = client((model) => (model === 'first' ? new Response('', { status: 429 }) : answer('{"ok":true}')));
    await gemini.ask(request);
    await gemini.ask(request);
    expect(calls).toEqual(['first', 'second', 'second']);
    expect(JSON.stringify(gemini.status())).not.toContain('secret-key');
  });

  it('starts the next model when the first is slow, and takes the quicker answer', async () => {
    const { gemini, calls } = client((model) => (model === 'first' ? new Promise(() => {}) : answer('{"ok":true}')));
    const startedAt = Date.now();
    expect(await gemini.ask({ ...request, timeoutMs: 3000 })).toEqual({ ok: true });
    expect(calls).toEqual(['first', 'second']);
    expect(Date.now() - startedAt).toBeLessThan(1500);
  });

  it('gives up at the deadline', async () => {
    const { gemini } = client(() => new Promise(() => {}));
    await expect(gemini.ask({ ...request, timeoutMs: 100 })).rejects.toBeInstanceOf(AiUnavailable);
  });

  it('gives up when no model gives a usable answer', async () => {
    const { gemini } = client(() => answer('{"ok":"maybe"}'));
    await expect(gemini.ask(request)).rejects.toBeInstanceOf(AiUnavailable);
  });

  it('reports a refusal by the safety filter', async () => {
    const { gemini } = client(() => Response.json({ promptFeedback: { blockReason: 'PROHIBITED_CONTENT' } }));
    await expect(gemini.ask(request)).rejects.toBeInstanceOf(AiRefused);
  });
});
