import { z } from 'zod';

const API = 'https://generativelanguage.googleapis.com/v1beta/models';
/** How long to leave a model alone after it reports that the free limit is used up. */
const LIMIT_PAUSE_MS = 30_000;
const FAILURE_PAUSE_MS = 5_000;

export interface AiRequest<T> {
  /** Trusted instructions. Anything written by a fan belongs in `input`. */
  instructions: string;
  input: unknown;
  output: z.ZodType<T>;
  maxTokens: number;
  /** For the whole call, including a second model if the first one fails. */
  timeoutMs: number;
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
        content: z.object({ parts: z.array(z.object({ text: z.string().optional() })).optional() }).optional(),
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
}

/** Calls Gemini over REST, trying each model in turn. Every model has its own free limit. */
export class Gemini implements Ai {
  private models: Model[];
  private times: number[] = [];

  constructor(
    private key: string,
    modelIds: string[],
    private fetcher: typeof fetch = fetch,
  ) {
    this.models = modelIds.map((id) => new Model(id));
  }

  async ask<T>(request: AiRequest<T>): Promise<T> {
    const signal = AbortSignal.timeout(request.timeoutMs);
    for (const model of this.models) {
      if (model.pausedUntil > Date.now()) continue;
      if (signal.aborted) break;
      const startedAt = performance.now();
      try {
        const answer = await this.call(model, request, signal);
        model.answered += 1;
        this.times = [...this.times.slice(-49), Math.round(performance.now() - startedAt)];
        return answer;
      } catch (error) {
        if (error instanceof AiRefused) throw error;
        model.failed += 1;
        model.lastError = signal.aborted ? 'timeout' : (error as Error).message.slice(0, 120);
      }
    }
    throw new AiUnavailable('No AI model is available right now.');
  }

  status() {
    const sorted = this.times.toSorted((a, b) => a - b);
    return {
      models: this.models.map(({ id, answered, failed, lastError, pausedUntil }) => ({
        id,
        answered,
        failed,
        lastError,
        paused: pausedUntil > Date.now(),
      })),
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
        },
      }),
    });
    if (!response.ok) {
      await response.body?.cancel();
      model.pausedUntil = Date.now() + (response.status === 429 ? LIMIT_PAUSE_MS : FAILURE_PAUSE_MS);
      throw new Error(`HTTP ${response.status}`);
    }

    const { promptFeedback, candidates } = responseBody.parse(await response.json());
    const candidate = candidates?.[0];
    if (promptFeedback?.blockReason || SAFETY_REASONS.includes(candidate?.finishReason ?? '')) {
      throw new AiRefused('The safety filter refused this input.');
    }
    const text = candidate?.content?.parts?.map((part) => part.text ?? '').join('') ?? '';
    try {
      return output.parse(JSON.parse(text));
    } catch {
      throw new Error(`Unusable answer (${candidate?.finishReason ?? 'empty'})`);
    }
  }
}

/** Used when no key is configured. */
export const noAi: Ai = {
  ask: () => Promise.reject(new AiUnavailable('No AI key is configured.')),
  status: () => ({ models: [], medianMs: null }),
};
