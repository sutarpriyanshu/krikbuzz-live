import { useSyncExternalStore } from 'react';

/** From here on, there is room for a second column. The same width as `md:` in the styles. */
const wide = matchMedia('(min-width: 48rem)');

const subscribe = (onChange: () => void) => {
  wide.addEventListener('change', onChange);
  return () => wide.removeEventListener('change', onChange);
};

export const useIsWide = () => useSyncExternalStore(subscribe, () => wide.matches);
