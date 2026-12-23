/** Chrome's offer to install the app. Not in the standard DOM types. */
interface InstallPrompt extends Event {
  prompt(): Promise<unknown>;
}

let offer: InstallPrompt | null = null;
const listeners = new Set<() => void>();
function setOffer(next: InstallPrompt | null) {
  offer = next;
  for (const listener of listeners) listener();
}

/** Stores the app for offline use. Runs before React, because the install offer comes only once. */
export function startPwa() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    setOffer(event as InstallPrompt);
  });
  addEventListener('appinstalled', () => setOffer(null));
  navigator.serviceWorker.register('/sw.js').catch((error) => console.warn('The app is not stored for offline use.', error));
}

export const installOffer = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
  get: () => offer,
  async accept() {
    const current = offer;
    // The browser allows each offer to be used once.
    setOffer(null);
    await current?.prompt();
  },
};
