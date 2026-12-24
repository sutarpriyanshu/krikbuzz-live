import type { RealMatch } from './types.js';

/** The free plan allows 100 requests a day. They are planned here, so they last until the day ends. */
export const PER_DAY = 100;
/** Kept back for retries, and in case the service counts its day from another hour. */
const SPARE = 5;
export const LIMITS = { cards: 20, tables: 5 };

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const SHORTEST_GAP = 5 * MINUTE;
const LONGEST_GAP = 30 * MINUTE;
/** With nothing on, the list is still read now and then, for matches that were added or moved. */
const QUIET_GAP = 3 * HOUR;
const LIVE_CARD_GAP = 30 * MINUTE;
const TABLE_GAP = 6 * HOUR;

export interface Usage {
  day: string;
  asked: number;
  askedFor: { scores: number; cards: number; tables: number };
  scoresAskedAt: Date | null;
}

export const dayOf = (date: Date) => date.toISOString().slice(0, 10);

/** The counts of today. Yesterday's don't matter any more. */
export function usageToday(usage: Usage | undefined, now: Date): Usage {
  const day = dayOf(now);
  if (usage?.day === day) return usage;
  return { day, asked: 0, askedFor: { scores: 0, cards: 0, tables: 0 }, scoresAskedAt: usage?.scoresAskedAt ?? null };
}

/** The hours of play that are on now or come next. */
function playOf({ isMultiDay, format, startsAt, phase, status }: RealMatch, now: Date): { from: number; to: number } {
  const starts = Date.parse(startsAt);
  const length = (/t20|t10|hundred/i.test(format) ? 4 : 9) * HOUR;
  if (!isMultiDay || starts > now.getTime()) {
    return { from: starts, to: phase === 'live' ? Math.max(starts + length, now.getTime() + HOUR) : starts + length };
  }
  // Each day starts at about the same time.
  const days = Math.floor((now.getTime() - starts) / DAY);
  const today = starts + days * DAY;
  const from = status === 'Stumps' || now.getTime() > today + length ? today + DAY : today;
  return { from, to: from + length };
}

/** When scores should be asked for next. */
export function scoresDueAt(usage: Usage, matches: RealMatch[], now: Date): Date {
  const last = usage.scoresAskedAt?.getTime() ?? 0;
  const midnight = Math.floor(now.getTime() / DAY) * DAY + DAY;
  // What is left once scorecards and tables have had their share.
  const reserved = LIMITS.cards - usage.askedFor.cards + LIMITS.tables - usage.askedFor.tables + SPARE;
  const left = PER_DAY - usage.asked - Math.max(0, reserved);
  if (left <= 0) return new Date(midnight);
  if (dayOf(new Date(last)) !== usage.day) return now;

  const play = matches
    .filter(({ phase }) => phase !== 'finished')
    .map((match) => playOf(match, now))
    .filter(({ to }) => to > now.getTime());
  if (!play.some(({ from }) => from <= now.getTime())) {
    const next = Math.min(...play.map(({ from }) => from));
    return new Date(Math.min(last + QUIET_GAP, Math.max(next, last + SHORTEST_GAP)));
  }
  // Spread over the hours that are left until the last match today ends, with some over for its result.
  const ends = Math.min(midnight, Math.max(...play.map(({ to }) => to)) + HOUR);
  return new Date(last + Math.min(LONGEST_GAP, Math.max(SHORTEST_GAP, (ends - now.getTime()) / left)));
}

/** Scorecards are asked for only when a fan opens the match, and there can be news. */
export function needsCard(usage: Usage, match: RealMatch, last: { askedAt: Date | null; isFinal: boolean }, now: Date): boolean {
  if (match.phase === 'upcoming' || last.isFinal || usage.askedFor.cards >= LIMITS.cards || usage.asked >= PER_DAY - SPARE) return false;
  if (!last.askedAt) return true;
  return now.getTime() - last.askedAt.getTime() >= (match.phase === 'live' ? LIVE_CARD_GAP : SHORTEST_GAP);
}

export function needsTable(usage: Usage, match: RealMatch, askedAt: Date | null, now: Date): boolean {
  if (match.isBilateral || usage.askedFor.tables >= LIMITS.tables || usage.asked >= PER_DAY - SPARE) return false;
  return !askedAt || now.getTime() - askedAt.getTime() > TABLE_GAP;
}
