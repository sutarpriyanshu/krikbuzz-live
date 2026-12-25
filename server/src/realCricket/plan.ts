import type { RealMatch } from './types.js';

/** The free plan allows 100 requests a day. They are planned here, so they last until the day ends. */
export const PER_DAY = 100;
/** Kept back in case the service counts its day from another hour. */
const SPARE = 5;
const TABLES = 5;
/** At most this many are held back for the final scorecards of matches that aren't followed. */
const MAX_HELD = 25;

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const SHORTEST_GAP = 5 * MINUTE;
const LONGEST_GAP = 45 * MINUTE;
/** With nothing on, the list is still read now and then, for matches that were added or moved. */
const QUIET_GAP = 3 * HOUR;
/** A smaller match is followed too if scores still come this often. */
const GOOD_GAP = 15 * MINUTE;
const MAX_FOLLOWED = 3;
/** A final scorecard that wasn't complete is asked for again after this long. */
const INCOMPLETE_GAP = 20 * MINUTE;
/** A match without any scorecard is tried again after this long. */
const RETRY_GAP = 2 * HOUR;
/** Tables follow a match by up to an hour. */
const TABLE_LAG = HOUR;

/** Matches that most fans here look for come first. */
const FAVOURITES = /\b(indian premier league|women's premier league|big bash|sa20|world cup|asia cup|champions trophy|test championship)\b/i;
const isIndia = ({ teams }: RealMatch) => teams.some(({ name }) => /^india( women)?$/i.test(name));
const TEST_NATION = /^(afghanistan|australia|bangladesh|england|india|ireland|new zealand|pakistan|south africa|sri lanka|west indies|zimbabwe)( women)?$/i;
const isInternational = ({ teams }: RealMatch) => teams.every(({ name }) => TEST_NATION.test(name));
/** Zero for a small match. */
export const interestOf = (match: RealMatch) => Number(isIndia(match)) * 2 + Number(FAVOURITES.test(match.contest) || isInternational(match));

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

export const hoursOf = ({ format }: RealMatch) => (/t20|t10|hundred/i.test(format) ? 4 : 9) * HOUR;

/** The hours of play that are on now or come next. */
function playOf(match: RealMatch, now: Date): { from: number; to: number } {
  const { isMultiDay, startsAt, phase, status } = match;
  const starts = Date.parse(startsAt);
  const length = hoursOf(match);
  if (!isMultiDay || starts > now.getTime()) {
    return { from: starts, to: phase === 'live' ? Math.max(starts + length, now.getTime() + HOUR) : starts + length };
  }
  // Each day starts at about the same time.
  const days = Math.floor((now.getTime() - starts) / DAY);
  const today = starts + days * DAY;
  const from = status === 'Stumps' || now.getTime() > today + length ? today + DAY : today;
  return { from, to: from + length };
}

export interface CardState {
  match: RealMatch;
  askedAt: Date | null;
  hasCard: boolean;
  isFinal: boolean;
}

const hasScore = ({ teams }: RealMatch) => teams.some(({ score }) => score);
const isBig = (match: RealMatch) => interestOf(match) > 0;

/** What is left for scores and scorecards, and how far it has to reach. */
function outlook(usage: Usage, states: CardState[], now: Date) {
  const play = states
    .filter(({ match }) => match.phase !== 'finished')
    .map(({ match }) => ({ ...playOf(match, now), isBig: isBig(match) }))
    .filter(({ to }) => to > now.getTime());
  const midnight = Math.floor(now.getTime() / DAY) * DAY + DAY;
  // An hour over, for the result of the last match.
  const ends = Math.min(midnight, Math.max(now.getTime(), ...play.map(({ to }) => to)) + HOUR);
  const span = ends - now.getTime();
  // While a big match is on, each update takes one more request, for its scorecard.
  const extra = play.filter((item) => item.isBig && item.from < ends).reduce((sum, { from, to }) => sum + Math.min(ends, to) - Math.max(from, now.getTime()), 0);
  const left = PER_DAY - usage.asked - SPARE - Math.max(0, TABLES - usage.askedFor.tables);
  const unfinished = states.filter(({ match, isFinal }) => !isFinal && !isBig(match) && (match.phase !== 'finished' || hasScore(match))).length;
  return { play, midnight, span, need: span + extra, left, forUpdates: left - Math.min(MAX_HELD, unfinished) };
}

/** When scores should be asked for next. */
export function scoresDueAt(usage: Usage, states: CardState[], now: Date): Date {
  const last = usage.scoresAskedAt?.getTime() ?? 0;
  const { play, midnight, need, left, forUpdates } = outlook(usage, states, now);
  // The spare ones see a match that runs late to its end.
  const isOn = play.some(({ from }) => from <= now.getTime());
  if (left <= 0) return new Date(isOn && usage.asked < PER_DAY ? last + LONGEST_GAP : midnight);
  if (dayOf(new Date(last)) !== usage.day) return now;
  if (!isOn) {
    const next = Math.min(...play.map(({ from }) => from));
    return new Date(Math.min(last + QUIET_GAP, Math.max(next, last + SHORTEST_GAP)));
  }
  return new Date(last + Math.min(LONGEST_GAP, Math.max(SHORTEST_GAP, need / Math.max(1, forUpdates))));
}

/**
 * The matches whose scorecards are fetched together with new scores, so that both show the same moment.
 * These are the big ones. Without any, it is a smaller one, if there are enough requests.
 */
export function followed(usage: Usage, states: CardState[], now: Date): Set<string> {
  const open = states.filter(({ match, isFinal }) => hasScore(match) && !isFinal && match.phase !== 'upcoming');
  const big = open.filter(({ match }) => isBig(match)).sort((a, b) => interestOf(b.match) - interestOf(a.match));
  if (big.length > 0) return new Set(big.slice(0, MAX_FOLLOWED).map(({ match }) => match.id));
  const { span, need, forUpdates } = outlook(usage, states, now);
  if (forUpdates <= 0 || (need + span) / forUpdates > GOOD_GAP) return new Set();
  const live = open.filter(({ match }) => match.phase === 'live' && match.status !== 'Stumps');
  // Staying with the same one keeps its scorecard on the page.
  const one = live.find(({ hasCard }) => hasCard) ?? live[0];
  return new Set(one && [one.match.id]);
}

/** A match that ended and still lacks its final scorecard, if one can be asked for now. */
export function nextFinal<T extends CardState>(usage: Usage, states: T[], now: Date): T | null {
  const { need, left } = outlook(usage, states, now);
  // Scores of the matches still on come first.
  if (left < 1 || left - 1 < need / LONGEST_GAP) return null;
  const waited = ({ askedAt }: CardState) => now.getTime() - (askedAt?.getTime() ?? 0);
  return (
    states
      .filter((state) => state.match.phase === 'finished' && hasScore(state.match) && !state.isFinal && waited(state) >= (state.hasCard ? INCOMPLETE_GAP : RETRY_GAP))
      .sort((a, b) => interestOf(b.match) - interestOf(a.match) || waited(b) - waited(a))[0] ?? null
  );
}

/** A match of the league whose table should be asked for now: one never seen, or one with a new result. */
export function nextTable(usage: Usage, matches: RealMatch[], askedAt: (match: RealMatch) => Date | null, now: Date): RealMatch | null {
  if (usage.askedFor.tables >= TABLES || usage.asked >= PER_DAY - SPARE) return null;
  const isDue = (match: RealMatch) => {
    if (match.isBilateral) return false;
    const asked = askedAt(match)?.getTime();
    if (asked === undefined) return true;
    const settled = Date.parse(match.startsAt) + hoursOf(match) + TABLE_LAG;
    return match.phase === 'finished' && !match.isMultiDay && asked < settled && settled <= now.getTime();
  };
  return matches.filter(isDue).sort((a, b) => interestOf(b) - interestOf(a))[0] ?? null;
}
