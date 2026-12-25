import { venueOf, VENUE_IDS } from '@cricket/venues';
import { groundLink } from '../app/route';
import { useTheme } from '../app/theme';
import { pictureOf } from '../app/venues';
import { PageBody, PageHead } from '../leagues/parts';

/** Every ground in 3D: where the league is played, and where the demo match goes on its tour. */
export function GroundsPage() {
  const theme = useTheme();
  return (
    <>
      <PageHead title="Grounds in 3D">
        <p className="mt-3 text-lg font-semibold">Pick a stadium and look around</p>
      </PageHead>
      <PageBody note="Real grounds, drawn by Krikbuzz Live. The matches played on them here are simulated.">
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-4 lg:grid-cols-4">
          {VENUE_IDS.map(venueOf).map(({ id, name, city, country }) => (
            <li key={id}>
              <a href={groundLink(id)} className="block h-full overflow-hidden rounded-(--radius-md) bg-surface hover:bg-raised">
                <img src={pictureOf(id, theme)} alt="" loading="lazy" width={880} height={416} className="aspect-16/9 w-full object-cover" />
                <span className="block px-3 pt-2 leading-tight font-bold">{name}</span>
                <span className="block px-3 pt-0.5 pb-2.5 text-sm text-muted">
                  {city}, {country}
                </span>
              </a>
            </li>
          ))}
        </ul>
      </PageBody>
    </>
  );
}
