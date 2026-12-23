import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

interface Tab {
  name: string;
  content: ReactNode;
}

/** Tabs with the usual keyboard control: arrow keys move, Tab goes into the panel. */
export function Tabs({ label, tabs }: { label: string; tabs: Tab[] }) {
  const [chosen, setActive] = useState(0);
  // A tab can disappear, such as the admin's after logging out.
  const active = chosen < tabs.length ? chosen : 0;
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const id = useId();

  function onKeyDown(event: KeyboardEvent) {
    const moves: Record<string, number> = {
      ArrowRight: (active + 1) % tabs.length,
      ArrowLeft: (active - 1 + tabs.length) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    };
    const next = moves[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setActive(next);
    buttons.current[next]?.focus();
  }

  return (
    <div>
      <div role="tablist" aria-label={label} onKeyDown={onKeyDown} className="sticky top-0 z-10 flex overflow-x-auto border-b border-line bg-surface md:rounded-t-xl">
        {tabs.map(({ name }, i) => (
          <button
            key={name}
            ref={(element) => void (buttons.current[i] = element)}
            role="tab"
            id={`${id}-tab-${i}`}
            aria-selected={i === active}
            aria-controls={`${id}-panel`}
            tabIndex={i === active ? 0 : -1}
            onClick={() => setActive(i)}
            className="flex-auto whitespace-nowrap border-b-2 border-transparent px-1 py-3 text-sm font-medium text-muted md:text-base -outline-offset-2! aria-selected:border-board aria-selected:text-ink dark:aria-selected:border-ink"
          >
            {name}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-tab-${active}`} tabIndex={0} className="-outline-offset-2!">
        {tabs[active]!.content}
      </div>
    </div>
  );
}
