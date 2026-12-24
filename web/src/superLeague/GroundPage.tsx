import { venueOf, VENUE_IDS, type VenueId } from '@cricket/venues';
import { lazy, Suspense, useState } from 'react';
import { groundLink, superLeagueLink } from '../app/route';
import { useTheme } from '../app/theme';
import { pictureOf } from '../app/venues';
import { Boundary } from '../components/Boundary';
import { PageBody, PageHead } from '../leagues/parts';

const GroundView = lazy(() => import('../centre/GroundView'));
const NOTE = 'Drawn by Krikbuzz Live. The models are simplified: the field has the same size at every ground, and the surroundings stand closer than they do in life.';

/** One ground in 3D, to look around without a match. */
export function GroundPage({ venue }: { venue: VenueId }) {
  const { name, city, country } = venueOf(venue);
  const theme = useTheme();
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const at = VENUE_IDS.indexOf(venue);
  const beside = [at - 1, at + 1].map((i) => VENUE_IDS[(i + VENUE_IDS.length) % VENUE_IDS.length]!) as [VenueId, VenueId];
  const fail = () => setState('failed');
  return (
    <>
      <PageHead back={{ href: superLeagueLink, label: 'Super League' }} title={name}>
        <p className="mt-3 text-lg font-semibold">
          {city}, {country}
        </p>
      </PageHead>
      <PageBody note={NOTE}>
        <div className="relative h-[60dvh] min-h-80 overflow-hidden rounded-(--radius-lg) bg-surface">
          <img src={pictureOf(venue, theme)} alt="" className={`absolute inset-0 size-full object-cover ${state === 'ready' ? 'invisible' : ''}`} />
          {state !== 'failed' && (
            <Boundary onError={fail}>
              <Suspense fallback={null}>
                <GroundView venue={venue} onReady={() => setState('ready')} onFail={fail} />
              </Suspense>
            </Boundary>
          )}
          <p role="status" className="pointer-events-none absolute bottom-3 left-3 rounded-full bg-surface/90 px-4 py-1.5 text-sm font-bold">
            {state === 'loading' ? 'Opening the stadium…' : state === 'ready' ? 'Drag to look around' : "This browser can't draw the stadium in 3D"}
          </p>
        </div>
        <nav aria-label="Other grounds" className="grid grid-cols-2 gap-3">
          {beside.map((id, i) => (
            <a key={id} href={groundLink(id)} className="button-quiet flex-col items-start! py-2.5 text-left leading-snug">
              <span className="text-sm font-medium text-muted">{i ? 'Next ground' : 'Previous ground'}</span>
              {venueOf(id).name}
            </a>
          ))}
        </nav>
      </PageBody>
    </>
  );
}
