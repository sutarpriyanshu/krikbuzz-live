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
      <div role="tablist" aria-label={label} onKeyDown={onKeyDown} className="sticky top-0 z-10 flex overflow-x-auto border-b border-line bg-surface px-2 md:gap-2 md:px-4">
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
            className="min-h-12 flex-auto border-b-3 border-transparent px-2 text-[0.9375rem] font-semibold whitespace-nowrap text-muted -outline-offset-3! hover:text-ink aria-selected:border-accent aria-selected:text-ink md:flex-none md:px-3 md:text-base"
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
