import type { InningsSummary, LiveData } from './types';

/** Change the number whenever the shape of the stored data changes. */
const PREFIX = 'krikbuzz.match.2.';
const keyFor = (matchId: string) => PREFIX + matchId;
/** Kept with the match that was open last. More would soon fill the phone's storage. */
const DEMO_KEY = keyFor('demo');

interface SavedMatch {
  data: LiveData;
  summary: InningsSummary | null;
}

/** The last scorecard this phone saw, for opening the app without a connection. */
export const saved = {
  write(matchId: string, match: SavedMatch) {
    try {
      for (const key of Object.keys(localStorage)) {
        if (key.startsWith(PREFIX) && key !== DEMO_KEY && key !== keyFor(matchId)) localStorage.removeItem(key);
      }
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
