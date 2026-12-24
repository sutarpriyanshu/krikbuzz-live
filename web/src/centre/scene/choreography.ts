import type { Delivery } from '@cricket/types';

/**
 * Turns a delivery into movement. The pitch lies along z, with the striker at the far end and off side
 * towards +x. Every fan sees the same movement, because all chance comes from the ball's own number.
 */

export interface Point {
  x: number;
  y: number;
  z: number;
}

/** A stretch of the ball's way. `lift` is how far its middle rises above the straight line. */
export interface Move {
  from: Point;
  to: Point;
  start: number;
  end: number;
  lift: number;
  /** Hops along the ground, each lower than the one before. */
  hops?: number;
}

export type End = 'striker' | 'bowler';

export interface Plan {
  /** Seconds from the start of the run-up. */
  release: number;
  contact: number;
  /** When the outcome is clear, and the score may change. */
  reveal: number;
  end: number;
  moves: Move[];
  bounce: Point;
  /** Null if the ball wasn't hit. */
  shot: string | null;
  isLofted: boolean;
  /** Who goes for the ball, as an index into the field, and where they get it. */
  fielder: { index: number; at: Point; time: number; isCatch: boolean } | null;
  keeperTakes: number | null;
  runs: number;
  broken: { end: End; time: number } | null;
  /** From the bat to where a six came down, in metres. */
  distance: number | null;
}

export const BOUNDARY = 68;
export const CREASE = 8.84;
export const STUMPS = 10.06;
const RELEASE = 0.72;
const CONTACT = 1.2;

interface Place {
  /** Degrees from straight back past the bowler, positive on the off side. */
  angle: number;
  distance: number;
}

const INNER: Place[] = [
  { angle: 150, distance: 54 },
  { angle: 96, distance: 28 },
  { angle: 58, distance: 30 },
  { angle: 24, distance: 32 },
  { angle: -22, distance: 32 },
  { angle: -54, distance: 30 },
  { angle: -92, distance: 28 },
  { angle: -138, distance: 54 },
  { angle: 122, distance: 27 },
];
/** After the powerplay five of them may stand at the rope. */
const SPREAD: Place[] = [
  { angle: 152, distance: 52 },
  { angle: 92, distance: 29 },
  { angle: 56, distance: 60 },
  { angle: 14, distance: 68 },
  { angle: -20, distance: 70 },
  { angle: -56, distance: 62 },
  { angle: -88, distance: 28 },
  { angle: -36, distance: 30 },
  { angle: 34, distance: 30 },
];

const AREAS: Record<string, number> = {
  'long-off': 14,
  'mid-off': 24,
  'extra cover': 42,
  cover: 58,
  point: 90,
  'backward point': 106,
  'third man': 150,
  'long-on': -14,
  'mid-on': -24,
  midwicket: -54,
  'square leg': -92,
  'fine leg': -138,
};

/** How far in front of the striker's stumps each length pitches. */
const LENGTHS: Record<string, number> = { yorker: 1.7, full: 3.6, 'half-volley': 4.4, 'slower ball': 6, 'good length': 6.8, 'back of a length': 8.4, short: 10.4 };

/** Always the same number from 0 to 1 for the same ball and purpose. */
export function chance(seed: number, purpose: number): number {
  const value = Math.sin(seed * 12.9898 + purpose * 78.233) * 43758.5453;
  return value - Math.floor(value);
}

function towards({ angle, distance }: Place): Point {
  const radians = (angle * Math.PI) / 180;
  return { x: Math.sin(radians) * distance, y: 0, z: CREASE - Math.cos(radians) * distance };
}

/** How far the rope is from the bat in a direction. */
export function ropeAt(angle: number): number {
  const radians = (angle * Math.PI) / 180;
  const along = Math.cos(radians) * CREASE;
  return along + Math.sqrt(along ** 2 + BOUNDARY ** 2 - CREASE ** 2);
}

/** Nine fielders. The keeper and the bowler have places of their own. */
export function fieldFor(over: number): Point[] {
  return (over < 6 ? INNER : SPREAD).map(({ angle, distance }) => towards({ angle, distance: Math.min(distance, ropeAt(angle) - 4) }));
}

const nearest = (field: Point[], at: Point) => field.reduce((best, { x, z }, i) => (Math.hypot(x - at.x, z - at.z) < Math.hypot(field[best]!.x - at.x, field[best]!.z - at.z) ? i : best), 0);

export function planFor(ball: Delivery, seed: number, field: Point[]): Plan {
  const { detail, wicket, extra, batRuns } = ball;
  const kind = wicket?.kind;
  const isWide = extra?.kind === 'wide';
  const wideSide = chance(seed, 1) < 0.7 ? 1 : -1;
  const line = isWide ? wideSide * 1.35 : kind === 'bowled' || kind === 'lbw' ? 0 : 0.12 + chance(seed, 2) * 0.35;
  const length = LENGTHS[detail?.length ?? ''] ?? 6.8;
  const release = { x: -0.55, y: 2.5, z: -8.6 };
  const bounce = { x: line * 0.7 + (chance(seed, 3) - 0.5) * 0.3, y: 0.1, z: STUMPS - length };
  const height = length < 3 ? 0.35 : length > 8 ? 1.35 : 0.85;
  const bat = { x: line, y: height, z: CREASE - 0.5 };
  const bounceTime = RELEASE + (CONTACT - RELEASE) * ((bounce.z - release.z) / (bat.z - release.z));
  const moves: Move[] = [
    { from: release, to: bounce, start: RELEASE, end: bounceTime, lift: 0.25 },
    { from: bounce, to: bat, start: bounceTime, end: CONTACT, lift: 0.12 },
  ];
  const plan: Plan = {
    release: RELEASE,
    contact: CONTACT,
    reveal: CONTACT + 0.45,
    end: 2.1,
    moves,
    bounce,
    shot: null,
    isLofted: false,
    fielder: null,
    keeperTakes: null,
    runs: 0,
    broken: null,
    distance: null,
  };
  const go = (to: Point, seconds: number, lift: number, hops?: number) => {
    const { to: from, end } = moves.at(-1)!;
    moves.push({ from, to, start: end, end: end + seconds, lift, hops });
    return end + seconds;
  };
  const keeper = { x: line * 0.8, y: 1, z: kind === 'stumped' ? STUMPS + 1.5 : STUMPS + 8.5 };
  const stumps = { x: 0, y: 0.6, z: STUMPS };

  if (kind === 'bowled') {
    const time = go(stumps, 0.09, 0);
    go({ x: 1.8, y: 0.1, z: STUMPS + 7 }, 0.7, 0.5, 2);
    return { ...plan, shot: 'missed', broken: { end: 'striker', time }, reveal: time + 0.15, end: 2.45 };
  }
  if (kind === 'lbw') {
    go({ x: 0.5, y: 0.1, z: CREASE - 2.4 }, 0.5, 0.25, 2);
    return { ...plan, shot: 'missed', reveal: CONTACT + 0.7, end: 2.45 };
  }
  if (kind === 'stumped') {
    const taken = go(keeper, 0.14, 0);
    const time = go({ ...stumps, y: 0.7 }, 0.28, 0.1);
    return { ...plan, shot: 'missed', keeperTakes: taken, broken: { end: 'striker', time }, reveal: time + 0.15, end: 2.45 };
  }
  if (extra?.kind === 'bye' || extra?.kind === 'legBye') {
    const place = { angle: extra.kind === 'bye' ? 172 : -128, distance: 34 };
    const at = towards(place);
    const time = go(at, 0.75, 0, 4);
    go({ x: 0, y: 1, z: STUMPS + 1 }, 0.4, 3);
    return { ...plan, shot: detail?.shot ?? null, runs: Math.min(3, extra.runs), fielder: { index: nearest(field, at), at, time, isCatch: false }, reveal: time + 0.1, end: 2.4 };
  }
  if (!detail?.area) {
    const isMiddled = batRuns > 0;
    if (!isMiddled && detail?.shot === 'defended') {
      go({ x: 0.9 - chance(seed, 4) * 2, y: 0.1, z: CREASE - 4.2 }, 0.6, 0, 3);
      return { ...plan, shot: 'defended', reveal: CONTACT + 0.3 };
    }
    if (!isMiddled) {
      const time = go(keeper, 0.3, 0.1);
      const isExtra = isWide && extra.runs > 1;
      return { ...plan, shot: detail?.shot ?? null, keeperTakes: time, runs: isExtra ? extra.runs - 1 : 0, reveal: CONTACT + 0.35 };
    }
  }

  const angle = (AREAS[detail?.area ?? ''] ?? (chance(seed, 8) - 0.5) * 240) + (chance(seed, 5) - 0.5) * 18;
  const rope = ropeAt(angle);
  const shot = detail?.shot ?? 'driven';
  if (batRuns === 6) {
    const distance = rope + 9 + chance(seed, 6) * 19;
    const landing = { ...towards({ angle, distance }), y: 5 + (distance - rope - 9) * 0.45 };
    const time = go(landing, 1.35, 15 + chance(seed, 7) * 9);
    return { ...plan, shot, isLofted: true, reveal: time - 0.12, end: 2.75, distance: Math.round(distance + 4) };
  }
  if (batRuns === 4) {
    const at = towards({ angle, distance: rope + 1.5 });
    const time = go({ ...at, y: 0.1 }, 1.05, 0, 5);
    const stop = towards({ angle: angle + (chance(seed, 9) < 0.5 ? 7 : -7), distance: rope - 5 });
    return { ...plan, shot, reveal: time - 0.05, end: 2.55, fielder: { index: nearest(field, at), at: stop, time: time + 0.2, isCatch: false } };
  }
  if (kind === 'caught') {
    const isDeep = chance(seed, 6) < 0.6;
    const at = { ...towards({ angle, distance: Math.min(isDeep ? 56 : 29, rope - 4) }), y: 2 };
    const time = go(at, isDeep ? 1.05 : 0.75, isDeep ? 17 : 5);
    return { ...plan, shot, isLofted: true, fielder: { index: nearest(field, at), at: { ...at, y: 0 }, time, isCatch: true }, reveal: time + 0.12, end: 2.75 };
  }

  const isRunOut = kind === 'runOut';
  const runs = isRunOut ? 1 : batRuns;
  const reach = runs >= 2 ? Math.min(58, rope - 5) : 0;
  const straight = towards({ angle, distance: 31 });
  const index = nearest(field, reach ? towards({ angle, distance: reach }) : straight);
  const stands = field[index]!;
  const away = Math.hypot(stands.x, stands.z - CREASE);
  const at = towards({ angle, distance: reach || Math.max(18, Math.min(away, rope - 4)) });
  const time = go({ ...at, y: 0.15 }, runs >= 2 ? 0.95 : 0.7, 0, 4);
  if (isRunOut) {
    const end: End = ball.wicket!.playerOut === ball.striker ? 'bowler' : 'striker';
    const hit = go({ x: 0, y: 0.6, z: end === 'striker' ? STUMPS : -STUMPS }, 0.4, 2.2);
    return { ...plan, shot, runs: 1, fielder: { index, at, time, isCatch: false }, broken: { end, time: hit }, reveal: hit + 0.15, end: 2.75 };
  }
  if (batRuns > 0) go({ x: 0, y: 1, z: STUMPS + 1 }, 0.5, 4);
  const end = batRuns >= 3 ? 3.1 : batRuns === 2 ? 2.8 : 2.35;
  return { ...plan, shot, runs, fielder: { index, at, time, isCatch: false }, reveal: batRuns > 0 ? end - 0.3 : time, end };
}

/** Where the ball is, in seconds from the start of the run-up. */
export function ballAt({ moves }: Pick<Plan, 'moves'>, time: number): Point {
  const move = moves.find(({ end }) => time <= end) ?? moves.at(-1)!;
  const part = Math.min(1, Math.max(0, (time - move.start) / Math.max(0.001, move.end - move.start)));
  const { from, to, lift, hops } = move;
  // A ball along the ground slows down.
  const along = hops ? 1 - (1 - part) ** 1.5 : part;
  const mix = (a: number, b: number) => a + (b - a) * along;
  const hop = hops ? Math.abs(Math.sin(along * Math.PI * hops)) * (1 - along) ** 2 * 1.3 : 4 * lift * part * (1 - part);
  return { x: mix(from.x, to.x), y: mix(from.y, to.y) + hop, z: mix(from.z, to.z) };
}
