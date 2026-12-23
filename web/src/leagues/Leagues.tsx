import type { Route } from '../app/route';
import { LeaguePage } from './LeaguePage';
import { LeaguesPage } from './LeaguesPage';
import { MatchPage } from './MatchPage';
import { PlayerPage } from './PlayerPage';

/** Schedules, scorecards and figures of real leagues, apart from the live match. */
export function Leagues({ route }: { route: Exclude<Route, { page: 'live' }> }) {
  switch (route.page) {
    case 'leagues':
      return <LeaguesPage />;
    case 'league':
      return <LeaguePage {...route} />;
    case 'match':
      return <MatchPage id={route.id} />;
    case 'player':
      return <PlayerPage id={route.id} />;
  }
}
