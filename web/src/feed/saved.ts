import type { InningsSummary, LiveData } from './types';

/** Change the number whenever the shape of the stored data changes. */
const keyFor = (matchId: string) => `krikbuzz.match.2.${matchId}`;

interface SavedMatch {
  data: LiveData;
  summary: InningsSummary | null;
}

/** The last scorecard this phone saw, for opening the app without a connection. */
export const saved = {
  write(matchId: string, match: SavedMatch) {
    try {
      localStorage.setItem(keyFor(matchId), JSON.stringify(match));
    } catch {
      // The phone's storage is full or switched off. Only the offline scorecard is lost.
    }
  },
  read(matchId: string): SavedMatch | null {
    try {
      return JSON.parse(localStorage.getItem(keyFor(matchId)) ?? 'null');
    } catch {
      return null;
    }
  },
};
