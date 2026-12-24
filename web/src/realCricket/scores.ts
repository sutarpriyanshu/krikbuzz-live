import type { RealMatch, RealOverview, RealSide } from '@realCricket/types';
import { dayOf, timeOf } from '../leagues/format';
import { useLoad } from '../leagues/useLoad';

/** The server asks the scores service far less often, so this only picks up what it has. */
export const REFRESH_MS = 60_000;

export const useRealScores = () => useLoad<RealOverview>('/api/real-matches', REFRESH_MS);

/** Those with play today still to come. A Test at stumps isn't one. */
export const liveOnes = (overview: RealOverview | null) => overview?.matches.filter(({ phase, status }) => phase === 'live' && status !== 'Stumps') ?? [];

/** The side that batted first comes first. Before that is known, the home side does. */
export function inBattingOrder({ teams: [home, away] }: RealMatch): RealSide[] {
  return home.isChasing || (!home.score && away.score) ? [away, home] : [home, away];
}

/** Such as "4:12 PM", with the day unless it is today. */
export const momentOf = (at: string) => (dayOf(at) === 'Today' ? timeOf(at) : `${dayOf(at)}, ${timeOf(at)}`);
