import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

interface Tab {
  name: string;
  content: ReactNode;
}

interface Props {
  label: string;
  tabs: Tab[];
  /** Where to start, and who to tell, when a page wants to come back to the same tab. */
  startAt?: string;
  onOpen?: (name: string) => void;
}

/** Tabs with the usual keyboard control: arrow keys move, Tab goes into the panel. */
export function Tabs({ label, tabs, startAt, onOpen }: Props) {
  const [chosen, setChosen] = useState(() => Math.max(0, tabs.findIndex(({ name }) => name === startAt)));
  // A tab can disappear, such as the admin's after logging out.
  const active = chosen < tabs.length ? chosen : 0;
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const id = useId();

  function setActive(index: number) {
    setChosen(index);
    onOpen?.(tabs[index]!.name);
  }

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
      <div role="tablist" aria-label={label} onKeyDown={onKeyDown} className="sticky top-0 z-10 flex overflow-x-auto bg-surface px-3 py-2 md:gap-1 md:px-5">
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
            className="slant min-h-11 flex-auto px-2.5 font-bold whitespace-nowrap text-muted hover:text-ink aria-selected:text-on-accent aria-selected:[--slant:var(--color-accent)] md:flex-none md:px-5"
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
