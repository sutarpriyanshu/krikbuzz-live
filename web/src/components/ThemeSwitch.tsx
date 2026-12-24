import { setTheme, useTheme } from '../app/theme';

/** Night or light. It shows what a press brings: a sun at night, a moon by day. */
export function ThemeSwitch({ className = 'grid size-11 shrink-0 place-items-center rounded-full bg-raised hover:brightness-110' }: { className?: string }) {
  const isNight = useTheme() === 'night';
  const label = isNight ? 'Switch to light mode' : 'Switch to night mode';
  return (
    <button aria-label={label} title={label} onClick={() => setTheme(isNight ? 'light' : 'night')} className={className}>
      <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={isNight ? 'M12 8a4 4 0 1 0 0 8a4 4 0 0 0 0-8M12 2.500v1.500M12 20v1.500M2.500 12H4M20 12h1.500M5.300 5.300l1 1M17.700 17.700l1 1M5.300 18.700l1-1M17.700 6.300l1-1' : 'M20 14.500A8.500 8.500 0 0 1 9.500 4a8.500 8.500 0 1 0 10.500 10.500'} />
      </svg>
    </button>
  );
}
