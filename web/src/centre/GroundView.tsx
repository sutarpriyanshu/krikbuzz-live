import type { VenueId } from '@cricket/venues';
import { useEffect, useRef } from 'react';
import { useTheme } from '../app/theme';
import { openStadium } from './open';

/** One ground in 3D without a match, turning slowly until the fan takes hold of it. */
export default function GroundView({ venue, onReady, onFail }: { venue: VenueId; onReady: () => void; onFail: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const isDay = useTheme() === 'light';
  useEffect(
    () =>
      openStadium(
        box.current!,
        { isDay, venue },
        (stadium) => {
          stadium.tour();
          onReady();
        },
        onFail,
      ),
    [isDay, venue],
  );
  return <div ref={box} aria-hidden="true" className="absolute inset-0" />;
}
