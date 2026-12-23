import { useSyncExternalStore, type ReactNode } from 'react';
import { alertSupport, useWicketAlerts } from '../app/alerts';
import { installOffer } from '../app/pwa';

const time = (date: Date) => date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

/** Wicket alerts, and installing the app where the browser offers it. */
export function AppExtras({ matchId }: { matchId: string }) {
  const support = alertSupport();
  const { until, isBusy, error, toggle } = useWicketAlerts(matchId);
  const canInstall = useSyncExternalStore(installOffer.subscribe, installOffer.get) !== null;
  if (support === 'no' && !canInstall) return null;

  return (
    <section aria-label="App" className="divide-y divide-line border-b border-line bg-surface px-4 md:mt-4 md:rounded-xl md:border-0">
      {support === 'yes' && (
        <Row
          title="Wicket alerts"
          note={
            error ? (
              <span className="text-leather">{error}</span>
            ) : until ? (
              `On until ${time(until)}, even with the app closed.`
            ) : (
              'A notification for every wicket, for an hour.'
            )
          }
          button={isBusy ? 'Wait…' : until ? 'Turn off' : 'Turn on'}
          onClick={toggle}
          isBusy={isBusy}
        />
      )}
      {support === 'needsHomeScreen' && <Row title="Wicket alerts" note="Add this page to your Home Screen first, then open it from there." />}
      {canInstall && <Row title="Install the app" note="Opens offline with the last scorecard." button="Install" onClick={installOffer.accept} />}
    </section>
  );
}

interface RowProps {
  title: string;
  note: ReactNode;
  button?: string;
  onClick?: () => void;
  isBusy?: boolean;
}

function Row({ title, note, button, onClick, isBusy }: RowProps) {
  return (
    <div className="flex items-center justify-between gap-3 py-2.5">
      <div>
        <h2 className="text-sm font-semibold">{title}</h2>
        <p role="status" className="text-sm text-muted">
          {note}
        </p>
      </div>
      {button && (
        <button
          onClick={onClick}
          aria-disabled={isBusy}
          aria-label={`${button}: ${title}`}
          className="shrink-0 rounded-lg border border-line px-3 py-2 text-sm font-medium hover:border-ink"
        >
          {button}
        </button>
      )}
    </div>
  );
}
