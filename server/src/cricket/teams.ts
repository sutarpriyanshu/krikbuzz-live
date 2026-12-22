import type { Fixture, Team } from './types.js';

// Invented teams and players, so nothing here can be mistaken for a real person's record.
const team = (name: string, short: string, players: string[]): Team => ({ name, short, players, keeper: players[4]! });

const TEAMS = [
  team('Coastal Comets', 'COM', [
    'Arin Velkar', 'Devak Rone', 'Ishaan Trell', 'Neel Marwick', 'Rohan Sabe', 'Kavin Doss',
    'Tejas Orlan', 'Yuvan Peshi', 'Harith Colm', 'Omkar Jeyn', 'Vivan Stroud',
  ]),
  team('Desert Dynamos', 'DYN', [
    'Zubin Karro', 'Aarav Fenn', 'Mihir Tolan', 'Samar Quill', 'Lakshan Bode', 'Pranav Isk',
    'Reyansh Dule', 'Farid Mosk', 'Girik Anso', 'Tanay Wex', 'Bilal Norr',
  ]),
  team('Highland Hawks', 'HAW', [
    'Kiran Aldous', 'Vedant Loy', 'Jay Morvane', 'Ritvik Sund', 'Anay Creel', 'Dhruv Pellam',
    'Eshan Varr', 'Nikhil Gost', 'Sahir Imber', 'Tushar Beck', 'Uday Kestrin',
  ]),
  team('River Rhinos', 'RHI', [
    'Manan Tarrow', 'Parth Elsin', 'Shaurya Venn', 'Aditya Rusk', 'Hrithik Boma', 'Ojas Linden',
    'Rudra Cavel', 'Kabir Thole', 'Naman Yord', 'Imran Selk', 'Varun Ashby',
  ]),
];

/** Rotates through every ordered pairing of teams, one per loop of the demo match. */
export function fixtureFor(loop: number): Fixture {
  const pairings = TEAMS.flatMap((a) => TEAMS.filter((b) => b !== a).map((b) => ({ battingFirst: a, bowlingFirst: b })));
  // 5 shares no factor with the 12 pairings, so each is used once before any repeats.
  return pairings[(loop * 5) % pairings.length]!;
}

export const ALL_PLAYERS = TEAMS.flatMap(({ players }) => players);

/** Every player and team, for spotting names in text. */
export const ALL_NAMES = TEAMS.flatMap(({ name, players }) => [name, ...players]);
