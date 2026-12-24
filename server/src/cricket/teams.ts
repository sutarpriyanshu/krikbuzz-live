import type { Fixture, Team } from './types.js';
import { tourVenue } from './venues.js';

/**
 * Invented teams of well-known Indian cricketers, past and present. Each squad is in batting order, and
 * the last six bowl. Everything they do here comes from the simulator, not from their real records.
 */
const team = (name: string, short: string, keeper: string, players: string[]): Team => ({ name, short, players, keeper });

export const TEAMS = [
  team('Coastal Comets', 'COM', 'Ishan Kishan', [
    'Rohit Sharma', 'Yashasvi Jaiswal', 'Suryakumar Yadav', 'VVS Laxman', 'Ishan Kishan', 'Shivam Dube',
    'Kapil Dev', 'Harbhajan Singh', 'Umesh Yadav', 'Khaleel Ahmed', 'Varun Chakaravarthy',
  ]),
  team('Desert Dynamos', 'DYN', 'Dinesh Karthik', [
    'Virender Sehwag', 'Sai Sudharsan', 'Virat Kohli', 'Rajat Patidar', 'Dinesh Karthik', 'Krunal Pandya',
    'Irfan Pathan', 'Bhuvneshwar Kumar', 'Anil Kumble', 'Mohammed Siraj', 'Yuzvendra Chahal',
  ]),
  team('Highland Hawks', 'HAW', 'Rishabh Pant', [
    'Gautam Gambhir', 'Abhishek Sharma', 'Shreyas Iyer', 'Rinku Singh', 'Rishabh Pant', 'Hardik Pandya',
    'Axar Patel', 'Avesh Khan', 'Javagal Srinath', 'Amit Mishra', 'Arshdeep Singh',
  ]),
  team('River Rhinos', 'RHI', 'MS Dhoni', [
    'Sachin Tendulkar', 'Vaibhav Suryavanshi', 'Tilak Varma', 'Suresh Raina', 'MS Dhoni', 'Ravindra Jadeja',
    'Nitish Kumar Reddy', 'Ravichandran Ashwin', 'Zaheer Khan', 'Mohammed Shami', 'Ravi Bishnoi',
  ]),
  team('Metro Mavericks', 'MAV', 'KL Rahul', [
    'KL Rahul', 'Sourav Ganguly', 'Devdutt Padikkal', 'Yuvraj Singh', 'Riyan Parag', 'Washington Sundar',
    'Shardul Thakur', 'Harshal Patel', 'Deepak Chahar', 'Ashish Nehra', 'Prasidh Krishna',
  ]),
  team('Valley Vipers', 'VIP', 'Sanju Samson', [
    'Shikhar Dhawan', 'Sanju Samson', 'Rahul Dravid', 'Ambati Rayudu', 'Shashank Singh', 'Yusuf Pathan',
    'Ravi Shastri', 'Piyush Chawla', 'Harshit Rana', 'Ishant Sharma', 'Munaf Patel',
  ]),
  team('Northern Nomads', 'NOM', 'Dhruv Jurel', [
    'Sunil Gavaskar', 'Ruturaj Gaikwad', 'Ajinkya Rahane', 'Mohammad Kaif', 'Dhruv Jurel', 'Rahul Tewatia',
    'Stuart Binny', 'Ajit Agarkar', 'Umran Malik', 'Thangarasu Natarajan', 'Jasprit Bumrah',
  ]),
  team('Lagoon Lancers', 'LAN', 'Jitesh Sharma', [
    'Shubman Gill', 'Kris Srikkanth', 'Cheteshwar Pujara', 'Manish Pandey', 'Jitesh Sharma', 'Deepak Hooda',
    'Vijay Shankar', 'Kuldeep Yadav', 'Lakshmipathy Balaji', 'Venkatesh Prasad', 'Mukesh Kumar',
  ]),
];

/** Part of every instruction to an AI that writes about these players, because it knows the real ones. */
export const SIMULATED = `- The players have the names of real cricketers, but the match is a simulation. Never use anything you know about the real people: no records, careers, real teams, habits, looks or nicknames.`;

/** The teams that play the demo match. All eight play in the Super League. */
const DEMO_TEAMS = TEAMS.slice(0, 4);

/** Rotates through every ordered pairing of teams, one per loop of the demo match, at a new ground each time. */
export function fixtureFor(loop: number): Fixture {
  const pairings = DEMO_TEAMS.flatMap((a) => DEMO_TEAMS.filter((b) => b !== a).map((b) => ({ battingFirst: a, bowlingFirst: b })));
  // 5 shares no factor with the 12 pairings, so each is used once before any repeats.
  return { ...pairings[(loop * 5) % pairings.length]!, venue: tourVenue(loop) };
}

export const ALL_PLAYERS = TEAMS.flatMap(({ players }) => players);

/** Every player and team, for spotting names in text. */
export const ALL_NAMES = TEAMS.flatMap(({ name, players }) => [name, ...players]);
