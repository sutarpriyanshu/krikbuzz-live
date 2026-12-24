import type { ReactNode } from 'react';

/** A label above its number. */
export function Figure({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-sm text-muted">{name}</dt>
      <dd className="font-display text-3xl leading-none tabular-nums md:text-4xl">{children}</dd>
    </div>
  );
}
