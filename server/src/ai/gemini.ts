import { z } from 'zod';

const API = 'https://generativelanguage.googleapis.com/v1beta/models';
/** How long to leave a model alone after it reports that the free limit is used up. */
const LIMIT_PAUSE_MS = 30_000;
const FAILURE_PAUSE_MS = 5_000;
/** A new key can't use every model, and that won't change while the server runs. */
const NOT_FOUND_PAUSE_MS = 3_600_000;
/** When to stop waiting for one model alone. Most answers take about 700 ms. */
const SLOW_MS = { quick: 900, bulk: 3000, spare: 3000 };
const DAILY_LIMIT_PAUSE_MS = 1_800_000;
const PAUSES: Record<number, number> = { 404: NOT_FOUND_PAUSE_MS, 429: LIMIT_PAUSE_MS };

export interface AiRequest<T> {
  /** Trusted instructions. Anything written by a fan belongs in `input`. */
  instructions: string;
  input: unknown;
  output: z.ZodType<T>;
  maxTokens: number;
  /** For the whole call, whichever models it takes. */
  timeoutMs: number;
  /**
   * `quick` models answer fans who are waiting, but have a small daily limit. `bulk` models are slower
   * with a far larger one, for work nobody waits for. `spare` is the quick models in reverse, for bulk
   * work when its own models are down: it uses up the model that waiting fans need least.
   */
  use: 'quick' | 'bulk' | 'spare';
}

export interface Ai {
  ask<T>(request: AiRequest<T>): Promise<T>;
  /** Safe to show publicly: contains no key and nothing a fan wrote. */
  status(): object;
}

/** No model could answer in time. Callers carry on without AI. */
export class AiUnavailable extends Error {}
/** The provider's own safety filter refused the input. */
export class AiRefused extends Error {}

const responseBody = z.object({
  promptFeedback: z.object({ blockReason: z.string().optional() }).optional(),
  candidates: z
    .array(
      z.object({
        finishReason: z.string().optional(),
        content: z
          .object({ parts: z.array(z.object({ text: z.string().optional(), thought: z.boolean().optional() })).optional() })
          .optional(),
      }),
    )
    .optional(),
});
const SAFETY_REASONS = ['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST'];

class Model {
  answered = 0;
  failed = 0;
  lastError: string | null = null;
  pausedUntil = 0;
  constructor(readonly id: string) {}

  fail(message: string) {
    this.failed += 1;
    this.lastError = message.slice(0, 120);
  }
}

/** Calls Gemini over REST, across several models. Every model has its own free limit. */
export class Gemini implements Ai {
  private models: Record<AiRequest<unknown>['use'], Model[]>;
  private times: number[] = [];
  private timedOut = 0;

  constructor(
    private key: string,
    modelIds: Record<'quick' | 'bulk', string[]>,
    private fetcher: typeof fetch = fetch,
  ) {
    const create = (ids: string[]) => ids.map((id) => new Model(id));
    const quick = create(modelIds.quick);
    this.models = { quick, bulk: create(modelIds.bulk), spare: quick.toReversed() };
  }

  /**
   * Asks the first model, and the next one as soon as the first fails or is slow. The first usable
   * answer wins. The free service often stalls on one model while another is quick.
   */
  ask<T>(request: AiRequest<T>): Promise<T> {
    const { promise, resolve, reject } = Promise.withResolvers<T>();
    const queue = this.models[request.use].filter((model) => model.pausedUntil <= Date.now());
    const stop = new AbortController();
    let settled = false;
    let running = 0;
    let hedge: NodeJS.Timeout | undefined;

    const finish = (settle: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(hedge);
      clearTimeout(deadline);
      settle();
      stop.abort();
    };
    const giveUp = () => finish(() => reject(new AiUnavailable('No AI model is available right now.')));
    const startNext = () => {
      clearTimeout(hedge);
      const model = queue.shift();
      if (settled) return;
      if (!model) return running === 0 ? giveUp() : undefined;
      running += 1;
      hedge = setTimeout(startNext, SLOW_MS[request.use]);
      const startedAt = performance.now();
      this.call(model, request, stop.signal).then(
        (answer) => {
          if (settled) return;
          model.answered += 1;
          if (request.use === 'quick') this.times = [...this.times.slice(-49), Math.round(performance.now() - startedAt)];
          finish(() => resolve(answer));
        },
        (error: Error) => {
          if (settled) return;
          if (error instanceof AiRefused) return finish(() => reject(error));
          running -= 1;
          model.fail(error.message);
          startNext();
        },
      );
    };
    const deadline = setTimeout(() => {
      this.timedOut += 1;
      giveUp();
    }, request.timeoutMs);
    startNext();
    return promise;
  }

  status() {
    const sorted = this.times.toSorted((a, b) => a - b);
    return {
      models: [...this.models.quick, ...this.models.bulk].map(({ id, answered, failed, lastError, pausedUntil }) => ({
        id,
        answered,
        failed,
        lastError,
        paused: pausedUntil > Date.now(),
      })),
      timedOut: this.timedOut,
      medianMs: sorted[Math.floor(sorted.length / 2)] ?? null,
    };
  }

  private async call<T>(model: Model, request: AiRequest<T>, signal: AbortSignal): Promise<T> {
    const { instructions, input, output, maxTokens } = request;
    const { $schema, ...responseJsonSchema } = z.toJSONSchema(output);
    const response = await this.fetcher(`${API}/${model.id}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': this.key },
      signal,
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: instructions }] },
        contents: [{ role: 'user', parts: [{ text: JSON.stringify(input) }] }],
        generationConfig: {
          temperature: 0,
          maxOutputTokens: maxTokens,
          responseMimeType: 'application/json',
          responseJsonSchema,
          thinkingConfig: { thinkingLevel: 'minimal' },
        },
      }),
    });
    if (!response.ok) {
      const problem = await response.text();
      // Google names the limit that was hit, such as GenerateRequestsPerDayPerProjectPerModel-FreeTier.
      const isDaily = response.status === 429 && problem.includes('PerDay');
      const limit = /"quotaValue":\s*"(\d+)"/.exec(problem)?.[1];
      model.pausedUntil = Date.now() + (isDaily ? DAILY_LIMIT_PAUSE_MS : (PAUSES[response.status] ?? FAILURE_PAUSE_MS));
      throw new Error(`HTTP ${response.status}${isDaily ? ', daily limit' : ''}${limit ? ` of ${limit}` : ''}`);
    }

    const { promptFeedback, candidates } = responseBody.parse(await response.json());
    const candidate = candidates?.[0];
    if (promptFeedback?.blockReason || SAFETY_REASONS.includes(candidate?.finishReason ?? '')) {
      throw new AiRefused('The safety filter refused this input.');
    }
    const text = candidate?.content?.parts?.map((part) => (part.thought ? '' : (part.text ?? ''))).join('') ?? '';
    try {
      // Some models wrap JSON in a code block, even when told not to.
      return output.parse(JSON.parse(text.replace(/^\s*```(?:json)?|```\s*$/g, '')));
    } catch {
      throw new Error(`Unusable answer (${candidate?.finishReason ?? 'empty'})`);
    }
  }
}

/** Used when no key is configured. */
export const noAi: Ai = {
  ask: () => Promise.reject(new AiUnavailable('No AI key is configured.')),
  status: () => ({ models: [], timedOut: 0, medianMs: null }),
};
