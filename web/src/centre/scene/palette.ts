/** The colours of the 3D stadium: under floodlights after sunset, or in daylight. */
export interface Palette {
  isDay: boolean;
  white: string;
  deep: string;
  bright: string;
  accent: string;
  coral: string;
  trail: string;
  fog: string;
  plate: string;
  /** From the horizon up, as the shader wants them. */
  sky: [string, string, string];
}

const NIGHT: Palette = {
  isDay: false,
  white: '#ffffff',
  deep: '#131833',
  bright: '#4456d8',
  accent: '#ffb648',
  coral: '#ff6464',
  trail: '#5063cc',
  fog: '#4a2140',
  plate: '#1f285a',
  sky: ['vec3(0.95, 0.36, 0.16)', 'vec3(0.30, 0.08, 0.26)', 'vec3(0.015, 0.02, 0.09)'],
};

const DAY: Palette = {
  isDay: true,
  white: '#ffffff',
  deep: '#1b2550',
  bright: '#4b5ce0',
  accent: '#f58f16',
  coral: '#e23b4e',
  trail: '#5b6be8',
  fog: '#bcd3ee',
  plate: '#2c3a7a',
  sky: ['vec3(0.56, 0.74, 0.95)', 'vec3(0.24, 0.48, 0.86)', 'vec3(0.09, 0.25, 0.64)'],
};

/** In use now. There is only ever one stadium, so its parts share this. */
export let COLOURS = NIGHT;

/** Call before building a stadium, because its parts are painted as they are made. */
export function paintFor(isDay: boolean) {
  COLOURS = isDay ? DAY : NIGHT;
}
