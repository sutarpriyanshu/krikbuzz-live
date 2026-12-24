import type { LiveData } from '../feed/types';

/**
 * What to do when the match has moved on from what the fan sees. A single new ball is played, and its
 * score shown once the ball has got there. After anything else, such as a lost connection, the page
 * goes straight to the newest score.
 */
export function nextStep(shown: LiveData | null, live: LiveData, canPlay: boolean): 'play' | 'show' {
  if (!canPlay || !shown || live.balls.length === 0) return 'show';
  // The first ball of the next match follows the last ball of this one.
  return live.lastSeq === shown.lastSeq + 1 ? 'play' : 'show';
}
