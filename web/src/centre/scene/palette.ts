/** The colours of the 3D stadium: under floodlights after sunset, or in daylight. */
export interface Palette {
  isDay: boolean;
  white: string;
  deep: string;
  bright: string;
  accent: string;
  coral: string;
  sightScreen: string;
  stand: string;
  standGlow: string;
  stairs: string;
  shirtLight: string;
  shirtBright: string;
  shirtDark: string;
  canopy: string;
  canopyGlow: string;
  beam: string;
  star: string;
  trail: string;
  fog: string;
  frame: string;
  plate: string;
  land: string;
  street: string;
  squareInner: string;
  squareMiddle: string;
  squareOuter: string;
  paving: string;
  pavingLight: string;
  road: string;
  roadLine: string;
  wallTop: string;
  wallMiddle: string;
  wallFoot: string;
  fin: string;
  tower: string;
  window: string;
  towerTop: string;
  roofInner: string;
  roofMiddle: string;
  roofOuter: string;
  roofInk: string;
  tree: string;
  lit: string;
  /** From the horizon up, as the shader wants them. */
  sky: [string, string, string];
  /** What the far rows of the crowd fade into. */
  haze: string;
}

const NIGHT: Palette = {
  isDay: false,
  white: '#ffffff',
  deep: '#131833',
  bright: '#4456d8',
  accent: '#ffb648',
  coral: '#ff6464',
  sightScreen: '#273061',
  stand: '#161b37',
  standGlow: '#080a17',
  stairs: '#414b82',
  shirtLight: '#c7cdef',
  shirtBright: '#3549b8',
  shirtDark: '#171a2f',
  canopy: '#2b325b',
  canopyGlow: '#0e1124',
  beam: '#5466cd',
  star: '#ffe9d0',
  trail: '#5063cc',
  fog: '#4a2140',
  frame: '#080a16',
  plate: '#1f285a',
  land: '#0a0d1b',
  street: '#151932',
  squareInner: '#3a4793',
  squareMiddle: '#272f5b',
  squareOuter: '#11152a',
  paving: '#384dc2',
  pavingLight: '#485bca',
  road: '#14172a',
  roadLine: '#bac1eb',
  wallTop: '#202752',
  wallMiddle: '#313c78',
  wallFoot: '#141935',
  fin: '#384dc2',
  tower: '#111428',
  window: '#181d36',
  towerTop: '#151930',
  roofInner: '#39499f',
  roofMiddle: '#28305b',
  roofOuter: '#181d3b',
  roofInk: '#ffffff',
  tree: '#1f5c40',
  lit: '#ffd48a',
  sky: ['vec3(0.95, 0.36, 0.16)', 'vec3(0.30, 0.08, 0.26)', 'vec3(0.015, 0.02, 0.09)'],
  haze: 'vec3(0.03, 0.03, 0.10)',
};

const DAY: Palette = {
  isDay: true,
  white: '#ffffff',
  deep: '#1b2550',
  bright: '#4b5ce0',
  accent: '#f58f16',
  coral: '#e23b4e',
  sightScreen: '#b9bfd8',
  stand: '#cdd1e2',
  standGlow: '#dadeec',
  stairs: '#abb1c9',
  shirtLight: '#ffffff',
  shirtBright: '#4b5ce0',
  shirtDark: '#1b2550',
  canopy: '#bcc1d6',
  canopyGlow: '#d4d8e8',
  beam: '#818ec4',
  star: '#ffffff',
  trail: '#5b6be8',
  fog: '#cfdcf0',
  frame: '#1b2550',
  plate: '#2c3a7a',
  land: '#d8dcea',
  street: '#cfd3e3',
  squareInner: '#a3abcc',
  squareMiddle: '#bcc2d8',
  squareOuter: '#d2d6e5',
  paving: '#8e9aca',
  pavingLight: '#8693c6',
  road: '#d3d6e3',
  roadLine: '#7785bf',
  wallTop: '#c0c6dc',
  wallMiddle: '#afb6d2',
  wallFoot: '#cdd2e3',
  fin: '#8e9aca',
  tower: '#d3d7e6',
  window: '#cdd1e1',
  towerTop: '#d0d4e3',
  roofInner: '#9da7cb',
  roofMiddle: '#bcc2d8',
  roofOuter: '#cacfe1',
  roofInk: '#1b2550',
  tree: '#4f9a5b',
  lit: '#ffffff',
  sky: ['vec3(0.80, 0.88, 0.97)', 'vec3(0.34, 0.56, 0.88)', 'vec3(0.14, 0.32, 0.72)'],
  haze: 'vec3(0.62, 0.68, 0.84)',
};

/** In use now. There is only ever one stadium, so its parts share this. */
export let COLOURS = NIGHT;

/** Call before building a stadium, because its parts are painted as they are made. */
export function paintFor(isDay: boolean) {
  COLOURS = isDay ? DAY : NIGHT;
}
