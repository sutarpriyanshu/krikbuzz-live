import type { Route } from './route';

/** Made-up matches and real ones never share a page. The switch at the top leads from one side to the other. */
export type World = 'simulation' | 'real';

const KEY = 'krikbuzz.world';
export const HOMES: Record<World, string> = { simulation: '#/', real: '#/leagues' };

const SIMULATED: Route['page'][] = ['live', 'centre', 'super', 'grounds', 'ground'];
export const worldOf = ({ page }: Route): World => (SIMULATED.includes(page) ? 'simulation' : 'real');

export function rememberWorld(world: World) {
  try {
    localStorage.setItem(KEY, world);
  } catch {
    // The next visit then starts with the simulation.
  }
}

/** Opens the app on the side the fan chose last. An address that names a page is left alone. */
export function openLastWorld() {
  if (location.hash) return;
  try {
    if (localStorage.getItem(KEY) === 'real') history.replaceState(null, '', HOMES.real);
  } catch {
    // Without storage, every visit starts with the simulation.
  }
}
