/** What the league pages receive. The web app uses these types too. */

export interface Watch {
  name: string;
  url: string;
}

export interface LeagueSummary {
  id: string;
  name: string;
  season: string;
  phase: 'ongoing' | 'upcoming' | 'finished';
  /** Stored matches, over all seasons. */
  matches: number;
  watch: Watch | null;
  /** Scheduled to be on at this moment. */
  live: Fixture[];
  next: Fixture | null;
}

export interface Fixture {
  id: string;
  league: string;
  /** Such as "Final". Null for an ordinary league match. */
  stage: string | null;
  /** Null when the teams aren't known yet, which only happens in knockouts. */
  teams: [string, string] | null;
  venue: string;
  startsAt: string;
  /** Goes by the clock alone: nobody reports delays or washouts. `awaited` means the scorecard isn't out yet. */
  phase: 'live' | 'upcoming' | 'awaited';
}

export interface TeamScore {
  team: string;
  /** Such as "172/5 (20)", or null if they didn't bat. */
  score: string | null;
}

export interface ResultSummary {
  id: string;
  league: string;
  season: string;
  playedOn: string;
  stage: string | null;
  venue: string;
  teams: [TeamScore, TeamScore];
  result: string;
}

export interface Leader {
  playerId: string;
  name: string;
  team: string;
  matches: number;
  value: number;
}

export interface LeagueDetail {
  league: LeagueSummary;
  seasons: string[];
  /** The one shown here. */
  season: string;
  teams: string[];
  fixtures: Fixture[];
  /** Newest first. */
  results: ResultSummary[];
  leaders: { runs: Leader[]; wickets: Leader[]; sixes: Leader[] };
}

export interface BattingLine {
  playerId: string;
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  isOut: boolean;
  howOut: string;
}

export interface BowlingLine {
  playerId: string;
  name: string;
  balls: number;
  maidens: number;
  runs: number;
  wickets: number;
}

export interface CardInnings {
  team: string;
  runs: number;
  wickets: number;
  balls: number;
  extras: { wides: number; noballs: number; byes: number; legbyes: number; penalty: number };
  batting: BattingLine[];
  didNotBat: string[];
  bowling: BowlingLine[];
  fallOfWickets: { name: string; wicket: number; runs: number; balls: number }[];
}

export interface Card {
  innings: CardInnings[];
  /** Kept apart, because super overs don't count towards anyone's figures. */
  superOvers: { team: string; runs: number; wickets: number }[];
  toss: string;
  playerOfMatch: string[];
}

export interface LeagueMatch extends ResultSummary {
  leagueName: string;
  card: Card;
}

export interface Figures {
  matches: number;
  innings: number;
  runs: number;
  ballsFaced: number;
  fours: number;
  sixes: number;
  highest: number | null;
  highestNotOut: boolean;
  outs: number;
  fifties: number;
  hundreds: number;
  ballsBowled: number;
  conceded: number;
  wickets: number;
  bestWickets: number | null;
  bestRuns: number | null;
  catches: number;
}

export interface Player {
  id: string;
  name: string;
  teams: string[];
  total: Figures;
  leagues: ({ league: string; leagueName: string; first: string; last: string } & Figures)[];
  /** Newest first. */
  recent: {
    matchId: string;
    league: string;
    playedOn: string;
    team: string;
    opponent: string;
    batting: { runs: number; balls: number; isOut: boolean } | null;
    bowling: { balls: number; runs: number; wickets: number } | null;
  }[];
}

export interface SearchResults {
  leagues: { id: string; name: string }[];
  teams: { name: string; league: string; leagueName: string }[];
  players: { id: string; name: string; team: string; matches: number }[];
  /** Filled in when the search names teams. */
  matches: ResultSummary[];
}
