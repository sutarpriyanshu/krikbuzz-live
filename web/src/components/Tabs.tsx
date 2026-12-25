import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

interface Tab {
  name: string;
  content: ReactNode;
  /** With icons, the tabs share the full width of a page, and stay below the score while it scrolls. */
  icon?: string;
  hasNews?: boolean;
}

interface Props {
  label: string;
  tabs: Tab[];
  /** Where to start, and who to tell, when a page wants to come back to the same tab. */
  startAt?: string;
  onOpen?: (name: string) => void;
}

const PAGE_LIST = 'card sticky top-11 z-20 flex gap-0.5 p-1.5';
const PAGE_TAB = 'flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-1 text-xs leading-none md:min-h-11 md:flex-row md:gap-2 md:text-base';

/** Tabs with the usual keyboard control: arrow keys move, Tab goes into the panel. */
export function Tabs({ label, tabs, startAt, onOpen }: Props) {
  const [chosen, setChosen] = useState(() => Math.max(0, tabs.findIndex(({ name }) => name === startAt)));
  // A tab can disappear, such as the admin's after logging out.
  const active = chosen < tabs.length ? chosen : 0;
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const isForPage = Boolean(tabs[0]?.icon);

  // Another tab starts at its top, also when the fan was far down in this one.
  useLayoutEffect(() => {
    const element = box.current;
    if (isForPage && element && element.getBoundingClientRect().top < parseFloat(getComputedStyle(element).scrollMarginTop)) element.scrollIntoView();
  }, [active, isForPage]);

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
    <div ref={box} className="scroll-mt-11">
      <div role="tablist" aria-label={label} onKeyDown={onKeyDown} className={isForPage ? PAGE_LIST : 'sticky top-0 z-10 flex overflow-x-auto bg-surface p-2 md:gap-1 md:px-4'}>
        {tabs.map(({ name, icon, hasNews }, i) => (
          <button
            key={name}
            ref={(element) => void (buttons.current[i] = element)}
            role="tab"
            id={`${id}-tab-${i}`}
            aria-selected={i === active}
            aria-controls={`${id}-panel`}
            tabIndex={i === active ? 0 : -1}
            onClick={() => setActive(i)}
            className={`rounded-lg font-bold whitespace-nowrap text-muted hover:text-ink aria-selected:bg-accent aria-selected:text-on-accent ${icon ? PAGE_TAB : 'min-h-11 flex-auto px-2 md:flex-none md:px-5'}`}
          >
            {icon && (
              <span className="relative">
                <svg viewBox="0 0 24 24" className="size-5.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d={icon} />
                </svg>
                {hasNews && <span className="absolute -top-1 -right-1.5 size-2.5 rounded-full border-2 border-surface bg-wicket" />}
              </span>
            )}
            {name}
            {hasNews && <span className="sr-only">, new messages</span>}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-tab-${active}`} tabIndex={0} className={isForPage ? 'min-h-[70dvh] pt-4 outline-offset-4' : '-outline-offset-2!'}>
        {tabs[active]!.content}
      </div>
    </div>
  );
}
