import { z } from 'zod';

const modelList = (ids: string) =>
  z
    .string()
    .default(ids)
    .transform((list) => list.split(',').map((id) => id.trim()));

const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    HOST: z.string().default('0.0.0.0'),
    PORT: z.coerce.number().int().default(3000),
    DATABASE_URL: z.string().min(1),
    /** Needed only when several servers share the fans. */
    REDIS_URL: z.string().min(1).optional(),
    /** Under 3 seconds, so network delay can't stretch the gap between balls past 3. */
    BALL_INTERVAL_MS: z.coerce.number().int().min(50).max(3000).default(2500),
    JWT_SECRET: z.string().min(32, 'must be at least 32 characters'),
    /** Header holding the real client IP. Set it only behind a proxy that overwrites it. */
    CLIENT_IP_HEADER: z.string().toLowerCase().optional(),
    /** Tells push services who sends the wicket alerts. Railway sets RAILWAY_PUBLIC_DOMAIN. */
    SITE_URL: z.url({ protocol: /^https$/ }).default('https://krikbuzz.example'),
    /** Without it, the chat is moderated by plain rules only and there is no commentary. */
    GEMINI_API_KEY: z.string().trim().min(1).optional(),
    /** Tried in order. Each model has its own free limit. */
    GEMINI_MODELS: modelList('gemini-3.5-flash-lite,gemini-3.1-flash-lite'),
    /** For commentary and summaries, which need far more requests than the models above allow. */
    GEMINI_BULK_MODELS: modelList('gemma-4-26b-a4b-it,gemma-4-31b-it'),
    /** For live scores of real matches, from highlightly.net. Without it, only the schedule is shown. */
    HIGHLIGHTLY_API_KEY: z.string().trim().min(1).optional(),
    /** For scores of small real matches that highlightly.net has none for, from cricketdata.org. */
    CRICKETDATA_API_KEY: z.string().trim().min(1).optional(),
    /** Where the results of real leagues come from. `off` loads none, which suits tests. */
    LEAGUE_DATA_URL: z.union([z.literal('off'), z.url({ protocol: /^https?$/ })]).default('https://cricsheet.org'),
    /** Where headlines about real cricket come from. `off` loads none, which suits tests. */
    NEWS_URL: z.union([z.literal('off'), z.url({ protocol: /^https?$/ })]).default('https://storage.googleapis.com/data.gdeltproject.org'),
    ADMIN_EMAIL: z.email().optional(),
    ADMIN_PASSWORD: z.string().min(12, 'must be at least 12 characters').optional(),
  })
  .refine((c) => Boolean(c.ADMIN_EMAIL) === Boolean(c.ADMIN_PASSWORD), {
    message: 'ADMIN_EMAIL and ADMIN_PASSWORD must be set together',
  });

export type Config = z.infer<typeof schema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  // An empty value in a .env file or hosting dashboard means "not set".
  const present = Object.fromEntries(Object.entries(env).filter(([, value]) => value !== ''));
  if (present.RAILWAY_PUBLIC_DOMAIN) present.SITE_URL ??= `https://${present.RAILWAY_PUBLIC_DOMAIN}`;
  const parsed = schema.safeParse(present);
  if (!parsed.success) throw new Error(`Invalid configuration:\n${z.prettifyError(parsed.error)}`);
  return parsed.data;
}
