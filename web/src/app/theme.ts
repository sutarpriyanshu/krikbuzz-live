import { useSyncExternalStore } from 'react';

export type Theme = 'night' | 'light';

/** Read by `public/theme.js` too, which sets the theme before the first paint. */
const KEY = 'krikbuzz.theme';
const BARS: Record<Theme, string> = { night: '#0c1022', light: '#eceffa' };
const listeners = new Set<() => void>();
const root = document.documentElement;

const read = (): Theme => (root.dataset.theme === 'light' ? 'light' : 'night');

export function setTheme(theme: Theme) {
  if (theme === 'light') root.dataset.theme = theme;
  else delete root.dataset.theme;
  // The bar above the page on a phone.
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BARS[theme]);
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    // The choice then lasts for this visit.
  }
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export const useTheme = () => useSyncExternalStore(subscribe, read);
