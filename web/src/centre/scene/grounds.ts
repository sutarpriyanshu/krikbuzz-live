import type { VenueId } from '@cricket/venues';

/**
 * What makes each real ground look like itself. The models are simplified and drawn from code: the field
 * has one size everywhere, and what surrounds a ground stands closer than it does in life.
 *
 * Angles are in degrees. 0 is behind the batter, straight ahead of the main camera. 90 is on its left,
 * 180 behind the bowler. Lengths are in metres from the middle of the pitch.
 */
export type Arc = readonly [from: number, to: number];

export interface Tier {
  inner: number;
  outer: number;
  bottom: number;
  top: number;
  /** How full it is, from 0 to 1. */
  crowd?: number;
  /** A bank of grass instead of seats. */
  isGrass?: boolean;
}

export interface Roof {
  /** `flat` hangs over the seats, `tents` is a row of white cones, `sail` curves upwards. */
  kind: 'flat' | 'tents' | 'sail';
  inner: number;
  outer: number;
  /** Height of the inner and of the outer edge. */
  low: number;
  high: number;
  colour: string;
  /** Lamps along the inner edge. */
  hasLamps?: boolean;
  /** Masts behind the stand that hold the roof with cables. */
  hasMasts?: boolean;
}

export interface Stand {
  arc: Arc;
  tiers: Tier[];
  roof?: Roof;
  seats: string;
}

export interface Facade {
  colour: string;
  trim: string;
  style: 'glass' | 'arches' | 'columns' | 'brick';
}

export type Landmark =
  | 'howrahBridge'
  | 'marineDrive'
  | 'kotla'
  | 'mountainPavilion'
  | 'fortOnHill'
  | 'mediaCentre'
  | 'lordsPavilion'
  | 'galleFort'
  | 'dubaiTower'
  | 'cruiseShip'
  | 'lighthouse'
  | 'clubhouse'
  | 'threeTierPavilion';

export interface Ground {
  stands: Stand[];
  facade: Facade;
  /** What the sign on the wall says. */
  sign: string;
  towers?: { at: number[]; radius: number; height: number; style: 'mast' | 'lattice' | 'crown'; colour?: string };
  /** `hang` when they are held by the roof and not by a frame behind them. */
  screens: { at: number[]; radius: number; height: number; hang?: boolean };
  /** `soil` is what the land looks like by day. */
  land: { soil: string; water?: Arc[]; parks?: Arc[]; trees: 'round' | 'pine' | 'palm'; treeCount: number };
  city: { count: number; /** How tall, 1 for a usual city. */ height: number; colour: string; downtown?: Arc };
  hills?: { arc: Arc; kind: 'snow' | 'green' | 'table' | 'dry'; height: number }[];
  landmarks: Landmark[];
}

const LOWER: Tier = { inner: 77, outer: 98, bottom: 1.8, top: 11 };
const upper = (outer: number, top: number): Tier => ({ inner: 99, outer, bottom: 17.4, top });
const single = (outer: number, top: number, crowd?: number): Tier => ({ inner: 77, outer, bottom: 1.8, top, crowd });
const bank = (outer: number, top: number): Tier => ({ inner: 75, outer, bottom: 0.4, top, crowd: 0.28, isGrass: true });

const ROUND: Arc = [0, 360];
const CLOTH = '#f1f0ea';
const STEEL = '#b9c0cc';

export const GROUNDS: Record<VenueId, Ground> = {
  // The largest of all: one round bowl, with lamps all along the roof instead of towers.
  ahmedabad: {
    stands: [
      { arc: [-28, 28], tiers: [LOWER, { inner: 99, outer: 114, bottom: 17.4, top: 27 }, { inner: 115, outer: 133, bottom: 31, top: 44 }], seats: '#2f6fd0', roof: { kind: 'flat', inner: 108, outer: 146, low: 55, high: 60, colour: CLOTH, hasLamps: true } },
      ...[28, 88, 148, 208, 268].map((from, i): Stand => ({ arc: [from, i === 4 ? 332 : from + 60], tiers: [LOWER, upper(132, 41)], seats: i % 2 ? '#2f6fd0' : '#ef7d22', roof: { kind: 'flat', inner: 108, outer: 146, low: 55, high: 60, colour: CLOTH, hasLamps: true } })),
    ],
    facade: { colour: '#e6e2d8', trim: '#ef7d22', style: 'columns' },
    sign: 'NARENDRA MODI STADIUM',
    screens: { at: [40, 320, 220], radius: 106, height: 47, hang: true },
    land: { soil: '#cdbf9d', water: [[60, 118]], trees: 'round', treeCount: 200 },
    city: { count: 420, height: 0.7, colour: '#e3d3b8' },
    landmarks: ['threeTierPavilion'],
  },
  // Two deep tiers under long roofs, four towers, the Maidan and the river.
  kolkata: {
    stands: [
      { arc: [-24, 24], tiers: [LOWER, { inner: 99, outer: 110, bottom: 17.4, top: 25 }, { inner: 111, outer: 121, bottom: 28, top: 35 }], seats: '#2b83c0', roof: { kind: 'sail', inner: 98, outer: 130, low: 45, high: 50, colour: '#fafafa' } },
      ...[[26, 84], [88, 146], [150, 210], [214, 272], [276, 334]].map(([from, to]): Stand => ({ arc: [from!, to!], tiers: [LOWER, upper(124, 34)], seats: '#2ba3a8', roof: { kind: 'flat', inner: 101, outer: 132, low: 42, high: 46, colour: '#d3d6da' } })),
    ],
    facade: { colour: '#dfe5ea', trim: '#2f7fb8', style: 'glass' },
    sign: 'EDEN GARDENS',
    towers: { at: [48, 132, 228, 312], radius: 142, height: 82, style: 'lattice', colour: '#b5463c' },
    screens: { at: [86, 274], radius: 106, height: 31 },
    land: { soil: '#7fae68', water: [[52, 128]], parks: [[128, 345], [15, 50]], trees: 'round', treeCount: 420 },
    city: { count: 380, height: 0.75, colour: '#e0c9b0', downtown: [330, 392] },
    landmarks: ['howrahBridge', 'clubhouse'],
  },
  // White fabric roofs hung from masts, between the railway and the sea.
  mumbai: {
    stands: [[-40, 40], [48, 86], [94, 134], [140, 220], [226, 266], [274, 312]].map(([from, to], i): Stand => ({
      arc: [from!, to!],
      tiers: [LOWER, upper(i % 3 === 0 ? 124 : 119, i % 3 === 0 ? 35 : 31)],
      seats: '#2a6fc9',
      roof: { kind: 'sail', inner: 95, outer: 128, low: 42, high: i % 3 === 0 ? 50 : 45, colour: '#ffffff', hasMasts: true },
    })),
    facade: { colour: '#dfe3ea', trim: '#1d63b8', style: 'glass' },
    sign: 'WANKHEDE STADIUM',
    towers: { at: [44, 137, 223, 316], radius: 128, height: 74, style: 'mast' },
    screens: { at: [90, 270], radius: 108, height: 27 },
    land: { soil: '#c9c6bd', water: [[215, 325]], trees: 'palm', treeCount: 120 },
    city: { count: 760, height: 1.5, colour: '#d5dbe6', downtown: [20, 110] },
    landmarks: ['marineDrive'],
  },
  // Close, low and loud, with dark solar panels on the roofs and Cubbon Park next door.
  bengaluru: {
    stands: [
      { arc: [-34, 34], tiers: [LOWER, upper(116, 29)], seats: '#d4433c', roof: { kind: 'flat', inner: 98, outer: 124, low: 36, high: 40, colour: '#29406e' } },
      { arc: [38, 142], tiers: [LOWER, upper(114, 27)], seats: '#e0a93a', roof: { kind: 'flat', inner: 100, outer: 122, low: 34, high: 38, colour: '#29406e' } },
      { arc: [146, 214], tiers: [LOWER, { inner: 99, outer: 108, bottom: 17.4, top: 24 }, { inner: 109, outer: 118, bottom: 27, top: 33 }], seats: '#d4433c', roof: { kind: 'flat', inner: 98, outer: 126, low: 41, high: 44, colour: '#8f98a8' } },
      { arc: [218, 322], tiers: [LOWER, upper(114, 27)], seats: '#3b8f5a', roof: { kind: 'flat', inner: 100, outer: 122, low: 34, high: 38, colour: '#29406e' } },
    ],
    facade: { colour: '#d9c7b2', trim: '#b9322f', style: 'columns' },
    sign: 'M. CHINNASWAMY STADIUM',
    towers: { at: [36, 90, 144, 216, 270, 324], radius: 130, height: 68, style: 'lattice' },
    screens: { at: [36, 324], radius: 108, height: 24 },
    land: { soil: '#a9b78a', parks: [[150, 290]], trees: 'round', treeCount: 380 },
    city: { count: 520, height: 1.1, colour: '#d9dde4', downtown: [310, 410] },
    landmarks: [],
  },
  // White cones of fabric over separate stands, open to the breeze from the bay.
  chennai: {
    stands: [[-32, 32], [40, 76], [84, 120], [126, 158], [164, 196], [202, 234], [242, 276], [284, 320]].map(([from, to]): Stand => ({
      arc: [from!, to!],
      tiers: [LOWER, upper(118, 31)],
      seats: '#e7c53a',
      roof: { kind: 'tents', inner: 97, outer: 126, low: 37, high: 54, colour: '#ffffff' },
    })),
    facade: { colour: '#e9e5d8', trim: '#e0b321', style: 'columns' },
    sign: 'M. A. CHIDAMBARAM STADIUM',
    towers: { at: [36, 80, 161, 199, 280, 324], radius: 130, height: 72, style: 'mast' },
    screens: { at: [80, 280], radius: 106, height: 24 },
    land: { soil: '#d3c7a4', water: [[32, 148]], trees: 'palm', treeCount: 220 },
    city: { count: 480, height: 0.8, colour: '#e7d8c4' },
    landmarks: ['lighthouse'],
  },
  // Stands of every size, and the ruins of the Kotla behind them.
  delhi: {
    stands: [
      { arc: [-36, 30], tiers: [LOWER, { inner: 99, outer: 110, bottom: 17.4, top: 26 }, { inner: 111, outer: 124, bottom: 30, top: 40 }], seats: '#c8513f', roof: { kind: 'flat', inner: 100, outer: 132, low: 50, high: 53, colour: '#e8e8e8' } },
      { arc: [36, 100], tiers: [single(108, 17)], seats: '#3f6fc0' },
      { arc: [106, 158], tiers: [LOWER, upper(116, 29)], seats: '#d98b3c' },
      { arc: [164, 222], tiers: [LOWER, upper(119, 31)], seats: '#3f6fc0', roof: { kind: 'flat', inner: 101, outer: 127, low: 40, high: 43, colour: '#e8e8e8' } },
      { arc: [228, 318], tiers: [single(110, 18)], seats: '#d98b3c' },
    ],
    facade: { colour: '#d9b99b', trim: '#b5422f', style: 'arches' },
    sign: 'ARUN JAITLEY STADIUM',
    towers: { at: [33, 103, 225, 321], radius: 128, height: 78, style: 'lattice' },
    screens: { at: [68, 273], radius: 116, height: 30 },
    land: { soil: '#c4b48f', parks: [[40, 130]], trees: 'round', treeCount: 260 },
    city: { count: 460, height: 0.65, colour: '#dcc3a6' },
    landmarks: ['kotla'],
  },
  // A wide open bowl with great white canopies at its ends, among rocky hills.
  hyderabad: {
    stands: [
      { arc: [-42, 42], tiers: [LOWER, upper(124, 34)], seats: '#ef7d22', roof: { kind: 'sail', inner: 96, outer: 134, low: 43, high: 56, colour: '#fbfbfb', hasMasts: true } },
      { arc: [46, 134], tiers: [LOWER, upper(116, 28)], seats: '#3a6fc4', roof: { kind: 'flat', inner: 102, outer: 124, low: 37, high: 40, colour: '#f1f1f1' } },
      { arc: [138, 222], tiers: [LOWER, upper(124, 34)], seats: '#ef7d22', roof: { kind: 'sail', inner: 96, outer: 134, low: 43, high: 56, colour: '#fbfbfb', hasMasts: true } },
      { arc: [226, 314], tiers: [LOWER, upper(116, 28)], seats: '#3a6fc4', roof: { kind: 'flat', inner: 102, outer: 124, low: 37, high: 40, colour: '#f1f1f1' } },
    ],
    facade: { colour: '#e2dccf', trim: '#ef7d22', style: 'columns' },
    sign: 'RAJIV GANDHI STADIUM',
    towers: { at: [44, 90, 136, 224, 270, 316], radius: 134, height: 76, style: 'mast' },
    screens: { at: [44, 316], radius: 110, height: 27 },
    land: { soil: '#c7ae88', trees: 'round', treeCount: 120 },
    city: { count: 420, height: 0.7, colour: '#e6d6c2', downtown: [300, 340] },
    hills: [{ arc: [20, 150], kind: 'dry', height: 34 }],
    landmarks: [],
  },
  // Low stands on purpose, because of what is behind them: the snow of the Dhauladhar range.
  dharamsala: {
    stands: [
      { arc: [-46, 46], tiers: [single(88, 6.5)], seats: '#d8463c' },
      { arc: [50, 82], tiers: [single(95, 10)], seats: '#2f62c4' },
      { arc: [86, 134], tiers: [single(95, 10)], seats: '#e6b52e' },
      { arc: [226, 274], tiers: [single(95, 10)], seats: '#e6b52e' },
      { arc: [278, 310], tiers: [single(95, 10)], seats: '#2f62c4' },
      { arc: [138, 158], tiers: [single(93, 9)], seats: '#d8463c' },
      { arc: [202, 222], tiers: [single(93, 9)], seats: '#d8463c' },
    ],
    facade: { colour: '#d9cdb8', trim: '#b8392e', style: 'brick' },
    sign: 'HPCA STADIUM',
    towers: { at: [48, 136, 224, 312], radius: 106, height: 58, style: 'mast' },
    screens: { at: [66, 294], radius: 101, height: 19 },
    land: { soil: '#7da35e', parks: [[-70, 70], [100, 260]], trees: 'pine', treeCount: 420 },
    city: { count: 130, height: 0.28, colour: '#e9ddcb' },
    hills: [
      { arc: [-100, 100], kind: 'snow', height: 175 },
      { arc: [-125, 125], kind: 'green', height: 52 },
    ],
    landmarks: ['mountainPavilion'],
  },
  // An open ring of concrete in the pink city, below the Aravalli hills.
  jaipur: {
    stands: [
      { arc: [-30, 30], tiers: [LOWER, upper(115, 28)], seats: '#e6509a', roof: { kind: 'flat', inner: 98, outer: 123, low: 36, high: 39, colour: '#e9b9a4' } },
      { arc: [34, 146], tiers: [single(110, 19)], seats: '#e6509a' },
      { arc: [150, 210], tiers: [LOWER, upper(113, 27)], seats: '#3a62b8', roof: { kind: 'flat', inner: 98, outer: 121, low: 35, high: 38, colour: '#e9b9a4' } },
      { arc: [214, 326], tiers: [single(110, 19)], seats: '#3a62b8' },
    ],
    facade: { colour: '#e39a80', trim: '#fff1e4', style: 'arches' },
    sign: 'SAWAI MANSINGH STADIUM',
    towers: { at: [32, 90, 148, 212, 270, 328], radius: 124, height: 70, style: 'lattice' },
    screens: { at: [60, 300], radius: 114, height: 29 },
    land: { soil: '#d8b48c', trees: 'round', treeCount: 130 },
    city: { count: 560, height: 0.45, colour: '#efa68b' },
    hills: [{ arc: [-80, 60], kind: 'dry', height: 70 }],
    landmarks: ['fortOnHill'],
  },
  // A deep bowl in the open country: two covered sides, and hills all round.
  pune: {
    stands: [
      { arc: [-48, 48], tiers: [{ inner: 77, outer: 121, bottom: 1.8, top: 33 }], seats: '#3b62b5', roof: { kind: 'tents', inner: 99, outer: 129, low: 41, high: 53, colour: '#ffffff' } },
      { arc: [48, 132], tiers: [single(106, 17)], seats: '#5a82cc' },
      { arc: [132, 228], tiers: [{ inner: 77, outer: 121, bottom: 1.8, top: 33 }], seats: '#3b62b5', roof: { kind: 'tents', inner: 99, outer: 129, low: 41, high: 53, colour: '#ffffff' } },
      { arc: [228, 312], tiers: [single(106, 17)], seats: '#5a82cc' },
    ],
    facade: { colour: '#dcdad4', trim: '#3b62b5', style: 'columns' },
    sign: 'MCA STADIUM',
    towers: { at: [54, 126, 234, 306], radius: 122, height: 76, style: 'mast' },
    screens: { at: [76, 284], radius: 111, height: 27 },
    land: { soil: '#a8b476', parks: [[60, 300]], trees: 'round', treeCount: 160 },
    city: { count: 90, height: 0.6, colour: '#e4ddd0' },
    hills: [{ arc: [-130, 130], kind: 'green', height: 74 }, { arc: [140, 230], kind: 'green', height: 42 }],
    landmarks: [],
  },
  // The Media Centre at one end, the Pavilion of 1890 at the other.
  london: {
    stands: [
      { arc: [-46, -14], tiers: [LOWER, upper(113, 26)], seats: '#e9e9e4', roof: { kind: 'sail', inner: 101, outer: 119, low: 33, high: 36, colour: '#fafafa' } },
      { arc: [14, 46], tiers: [LOWER, upper(113, 26)], seats: '#e9e9e4', roof: { kind: 'sail', inner: 101, outer: 119, low: 33, high: 36, colour: '#fafafa' } },
      { arc: [52, 102], tiers: [LOWER, upper(112, 25)], seats: '#e9e9e4', roof: { kind: 'tents', inner: 96, outer: 120, low: 31, high: 44, colour: '#ffffff' } },
      { arc: [108, 146], tiers: [LOWER, upper(108, 23)], seats: '#e9e9e4', roof: { kind: 'flat', inner: 99, outer: 114, low: 30, high: 31, colour: '#e4e4de' } },
      { arc: [214, 248], tiers: [LOWER, upper(108, 23)], seats: '#e9e9e4', roof: { kind: 'sail', inner: 97, outer: 114, low: 30, high: 33, colour: '#fafafa' } },
      { arc: [254, 308], tiers: [LOWER, upper(112, 25)], seats: '#e9e9e4', roof: { kind: 'flat', inner: 99, outer: 118, low: 32, high: 34, colour: '#e4e4de' } },
    ],
    facade: { colour: '#b4694c', trim: '#f4efe2', style: 'brick' },
    sign: "LORD'S",
    towers: { at: [49, 105, 251, 311], radius: 117, height: 54, style: 'mast' },
    screens: { at: [60, 300], radius: 118, height: 43 },
    land: { soil: '#7f9b62', parks: [[-60, -10], [100, 200]], trees: 'round', treeCount: 420 },
    city: { count: 620, height: 0.42, colour: '#c98f74', downtown: [110, 160] },
    landmarks: ['mediaCentre', 'lordsPavilion'],
  },
  // Four tiers high all the way round, with six giant towers in the park.
  melbourne: {
    stands: [-30, 30, 90, 150, 210, 270].map((from, i): Stand => ({
      arc: [from, from + 60],
      tiers: [LOWER, { inner: 99, outer: 109, bottom: 17.4, top: 24 }, { inner: 107, outer: 128, bottom: 29, top: 44 }],
      seats: i > 1 && i < 5 ? '#4f6076' : '#3d5a94',
      roof: { kind: 'flat', inner: 103, outer: 138, low: 53, high: 51, colour: i > 1 && i < 5 ? STEEL : '#d7e2ea' },
    })),
    facade: { colour: '#b6c2cc', trim: '#e7c14a', style: 'glass' },
    sign: 'MELBOURNE CRICKET GROUND',
    towers: { at: [26, 90, 154, 206, 270, 334], radius: 146, height: 100, style: 'crown' },
    screens: { at: [44, 316, 220], radius: 104, height: 43, hang: true },
    land: { soil: '#8fa56c', water: [[128, 160]], parks: [[-90, 220]], trees: 'round', treeCount: 420 },
    city: { count: 420, height: 0.8, colour: '#c9d3de', downtown: [215, 300] },
    landmarks: [],
  },
  // A round white roof with its ring of 350 lamps, in the desert.
  dubai: {
    stands: [0, 90, 180, 270].map((from): Stand => ({
      arc: [from, from + 90],
      tiers: [LOWER, upper(115, 28)],
      seats: '#3e74c4',
      roof: { kind: 'sail', inner: 92, outer: 130, low: 41, high: 46, colour: '#ffffff', hasLamps: true },
    })),
    facade: { colour: '#e9e4d6', trim: '#2f7fd0', style: 'columns' },
    sign: 'DUBAI INTERNATIONAL STADIUM',
    screens: { at: [40, 320, 220], radius: 98, height: 33.5, hang: true },
    land: { soil: '#e3c793', trees: 'palm', treeCount: 110 },
    city: { count: 150, height: 0.8, colour: '#e6ddcb', downtown: [60, 110] },
    landmarks: ['dubaiTower'],
  },
  // Grass banks and oaks under Table Mountain.
  capetown: {
    stands: [
      { arc: [-24, 26], tiers: [bank(98, 9)], seats: '#4f9a4a' },
      { arc: [30, 84], tiers: [LOWER, upper(112, 25)], seats: '#3b74c0', roof: { kind: 'flat', inner: 98, outer: 119, low: 33, high: 35, colour: '#dfe6ea' } },
      { arc: [88, 136], tiers: [bank(96, 8)], seats: '#4f9a4a' },
      { arc: [140, 218], tiers: [LOWER, upper(113, 26)], seats: '#3b74c0', roof: { kind: 'flat', inner: 98, outer: 120, low: 34, high: 37, colour: '#dfe6ea' } },
      { arc: [222, 270], tiers: [LOWER, upper(110, 24)], seats: '#e08a2e', roof: { kind: 'flat', inner: 99, outer: 117, low: 32, high: 34, colour: '#dfe6ea' } },
      { arc: [274, 332], tiers: [single(100, 13)], seats: '#e08a2e' },
    ],
    facade: { colour: '#d8b79c', trim: '#3b74c0', style: 'brick' },
    sign: 'NEWLANDS',
    towers: { at: [28, 86, 138, 220, 272, 334], radius: 122, height: 66, style: 'mast' },
    screens: { at: [58, 303], radius: 116, height: 38 },
    land: { soil: '#7f9f5f', parks: [[-60, 60]], trees: 'round', treeCount: 420 },
    city: { count: 380, height: 0.36, colour: '#ecdfcf' },
    hills: [{ arc: [-78, 78], kind: 'table', height: 150 }, { arc: [-110, 110], kind: 'green', height: 40 }],
    landmarks: [],
  },
  // A small ground between the sea and the walls of a fort from 1588.
  galle: {
    stands: [
      { arc: [-50, 52], tiers: [bank(90, 4)], seats: '#5fa552' },
      { arc: [60, 104], tiers: [bank(91, 5)], seats: '#5fa552' },
      { arc: [112, 150], tiers: [single(93, 9)], seats: '#c8453c', roof: { kind: 'flat', inner: 80, outer: 98, low: 15, high: 17, colour: '#c65f45' } },
      { arc: [158, 204], tiers: [LOWER, upper(108, 24)], seats: '#e9e4d6', roof: { kind: 'flat', inner: 97, outer: 114, low: 31, high: 33, colour: '#f2efe6' } },
      { arc: [212, 250], tiers: [single(93, 9)], seats: '#c8453c', roof: { kind: 'flat', inner: 80, outer: 98, low: 15, high: 17, colour: '#c65f45' } },
      { arc: [258, 304], tiers: [bank(91, 5)], seats: '#5fa552' },
    ],
    facade: { colour: '#efe6d2', trim: '#c65f45', style: 'arches' },
    sign: 'GALLE INTERNATIONAL STADIUM',
    towers: { at: [56, 154, 208, 306], radius: 104, height: 46, style: 'mast' },
    screens: { at: [82, 281], radius: 98, height: 16 },
    land: { soil: '#84ab62', water: [[56, 128], [232, 304]], trees: 'palm', treeCount: 300 },
    city: { count: 240, height: 0.24, colour: '#f0ddc4' },
    landmarks: ['galleFort'],
  },
  // Sweeping white roofs, a grass bank, palms and the harbour.
  bridgetown: {
    stands: [
      { arc: [-42, 20], tiers: [LOWER, upper(118, 30)], seats: '#2f8fc9', roof: { kind: 'sail', inner: 92, outer: 130, low: 38, high: 56, colour: '#ffffff' } },
      { arc: [26, 74], tiers: [LOWER, upper(112, 25)], seats: '#f0c52e', roof: { kind: 'sail', inner: 95, outer: 121, low: 33, high: 43, colour: '#ffffff' } },
      { arc: [82, 142], tiers: [bank(95, 7)], seats: '#5fa552' },
      { arc: [150, 214], tiers: [LOWER, upper(118, 30)], seats: '#2f8fc9', roof: { kind: 'sail', inner: 92, outer: 130, low: 38, high: 54, colour: '#ffffff' } },
      { arc: [220, 262], tiers: [LOWER, upper(110, 24)], seats: '#f0c52e', roof: { kind: 'sail', inner: 95, outer: 119, low: 32, high: 41, colour: '#ffffff' } },
      { arc: [268, 312], tiers: [single(101, 13)], seats: '#2f8fc9' },
    ],
    facade: { colour: '#f3e8cf', trim: '#1f86c4', style: 'columns' },
    sign: 'KENSINGTON OVAL',
    towers: { at: [23, 78, 146, 217, 265, 316], radius: 126, height: 66, style: 'mast' },
    screens: { at: [112, 290], radius: 112, height: 24 },
    land: { soil: '#a9bd74', water: [[40, 160]], trees: 'palm', treeCount: 340 },
    city: { count: 300, height: 0.26, colour: '#f3dcc0' },
    landmarks: ['cruiseShip'],
  },
};

export const isFullRing = (ground: Ground) => ground.stands.reduce((sum, { arc }) => sum + arc[1] - arc[0], 0) >= ROUND[1];
