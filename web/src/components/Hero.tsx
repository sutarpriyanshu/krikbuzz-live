import type { ReactNode } from 'react';
import { Stadium } from './Stadium';

/** The ground in the page's colours, at the top of the live match and of every other page. */
export function Hero({ label, lightsAt, children }: { label?: string; lightsAt?: number; children: ReactNode }) {
  return (
    <>
      <section aria-label={label} className="on-team relative isolate overflow-hidden bg-team text-ink">
        <div className="absolute inset-0 -z-10">
          <Stadium lightsAt={lightsAt} />
        </div>
        {children}
      </section>
      <div className="seam" />
    </>
  );
}

export function Figure({ name, children, isSmall = false }: { name: string; children: ReactNode; isSmall?: boolean }) {
  return (
    <div>
      <dt className="text-sm text-muted">{name}</dt>
      <dd className={`font-display leading-none tabular-nums ${isSmall ? 'mt-0.5 text-[1.75rem] md:text-4xl' : 'text-[1.75rem] md:text-5xl'}`}>{children}</dd>
    </div>
  );
}

/** A cricket ball. */
export const BallMark = () => (
  <svg viewBox="0 0 32 32" aria-hidden="true" className="size-6 shrink-0 md:size-8">
    <circle cx="16" cy="16" r="14.500" fill="#c01c26" stroke="#fff" strokeWidth="2" />
    <path d="M11 3.500q7 12.500 0 25M20.500 3q7 13 0 26" fill="none" stroke="#fff3dc" strokeWidth="1.800" strokeDasharray="2.600 2" />
  </svg>
);
