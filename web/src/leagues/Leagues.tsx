import type { Route } from '../app/route';
import { RealMatchPage } from '../realCricket/RealMatchPage';
import { NewsPage } from '../news/News';
import { LeaguePage } from './LeaguePage';
import { LeaguesPage } from './LeaguesPage';
import { MatchPage } from './MatchPage';
import { PlayerPage } from './PlayerPage';
import { RankingsPage } from './RankingsPage';
import { SeriesPage } from './SeriesPage';
import { TeamPage } from './TeamPage';
import { TeamsPage } from './TeamsPage';

/** Schedules, scorecards and figures of real leagues, apart from the live match. */
export function Leagues({ route }: { route: Exclude<Route, { page: 'live' | 'super' }> }) {
  switch (route.page) {
    case 'leagues':
      return <LeaguesPage />;
    case 'news':
      return <NewsPage />;
    case 'league':
      return <LeaguePage key={`${route.id} ${route.series}`} {...route} />;
    case 'rankings':
      return <RankingsPage {...route} />;
    case 'series':
      return <SeriesPage {...route} />;
    case 'teams':
      return <TeamsPage {...route} />;
    case 'team':
      return <TeamPage key={`${route.id} ${route.women}`} {...route} />;
    case 'real':
      return <RealMatchPage key={route.id} id={route.id} />;
    case 'match':
      return <MatchPage id={route.id} />;
    case 'player':
      return <PlayerPage id={route.id} />;
  }
}
