import { chanceForBattingFirst, prepareForecastGently, projectedTotal, situationOf } from '@cricket/forecast';
import { startMatch } from '@cricket/scoring';
import { useEffect, useMemo, useState } from 'react';
import type { Ball, LiveData } from './types';

export interface Swing {
  ball: Ball;
  /** How far the side batting first's chance moved, from -1 to 1. */
  by: number;
}

export interface Chances {
  /** The side batting first's chance before the match and after every ball. */
  all: number[];
  now: number;
  projected: number | null;
  /** The balls that moved it most, biggest first. */
  swings: Swing[];
}

const SWINGS = 3;

/** Win chances for the whole match, or null for the moment it takes to prepare them. */
export function useChances({ balls, situations, state, loop }: LiveData): Chances | null {
  const [isReady, setIsReady] = useState(false);
  useEffect(() => {
    let isGone = false;
    void prepareForecastGently().then(() => isGone || setIsReady(true));
    return () => void (isGone = true);
  }, []);

  return useMemo(() => {
    if (!isReady) return null;
    const all = [situationOf(startMatch(state.fixture)), ...situations].map(chanceForBattingFirst);
    const swings = balls
      .map((ball, i) => ({ ball, by: all[i + 1]! - all[i]! }))
      .sort((a, b) => Math.abs(b.by) - Math.abs(a.by))
      .slice(0, SWINGS);
    return { all, now: all.at(-1)!, projected: situations.length > 0 ? projectedTotal(situations.at(-1)!) : null, swings };
  }, [isReady, situations, loop]);
}
