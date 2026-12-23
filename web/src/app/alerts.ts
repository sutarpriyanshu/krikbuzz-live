import { useEffect, useState } from 'react';
import { request } from '../api';

const UNTIL_KEY = 'krikbuzz.alertsUntil';

const isIos = () => /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/** What this browser can do. iPhones allow alerts only for apps on the Home Screen. */
export function alertSupport(): 'yes' | 'needsHomeScreen' | 'no' {
  if (!import.meta.env.PROD) return 'no';
  if ('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window) return 'yes';
  return isIos() ? 'needsHomeScreen' : 'no';
}

function storedUntil(): Date | null {
  const until = new Date(localStorage.getItem(UNTIL_KEY) ?? 0);
  return until.getTime() > Date.now() && Notification.permission === 'granted' ? until : null;
}

async function subscribe(matchId: string): Promise<string> {
  const permission = await Notification.requestPermission();
  if (permission === 'denied') throw new Error("Notifications are blocked. Allow them for this site in your browser's settings.");
  if (permission !== 'granted') throw new Error('Alerts need your permission to show notifications.');

  const { pushManager } = await navigator.serviceWorker.ready;
  const { publicKey } = await request<{ publicKey: string }>('/api/alerts/key');
  // One left from an earlier visit may have been signed for another key.
  await (await pushManager.getSubscription())?.unsubscribe();
  let subscription: PushSubscription;
  try {
    subscription = await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey });
  } catch {
    throw new Error("Your browser couldn't reach its notification service. Try again, or use another browser.");
  }
  const { endpoint, keys } = subscription.toJSON();
  return (await request<{ until: string }>(`/api/matches/${matchId}/alerts`, { endpoint, keys })).until;
}

async function unsubscribe(matchId: string) {
  const { pushManager } = await navigator.serviceWorker.ready;
  const subscription = await pushManager.getSubscription();
  if (!subscription) return;
  // Without its subscription the browser gets nothing, even if the server can't be told.
  await subscription.unsubscribe();
  await request(`/api/matches/${matchId}/alerts/off`, { endpoint: subscription.endpoint }).catch(() => {});
}

export function useWicketAlerts(matchId: string) {
  const [until, setUntil] = useState(() => (alertSupport() === 'yes' ? storedUntil() : null));
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!until) return;
    const timer = setTimeout(() => setUntil(null), until.getTime() - Date.now());
    return () => clearTimeout(timer);
  }, [until]);

  async function toggle() {
    if (isBusy) return;
    setIsBusy(true);
    setError('');
    try {
      if (until) {
        await unsubscribe(matchId);
        localStorage.removeItem(UNTIL_KEY);
        setUntil(null);
      } else {
        const next = await subscribe(matchId);
        localStorage.setItem(UNTIL_KEY, next);
        setUntil(new Date(next));
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setIsBusy(false);
    }
  }
  return { until, isBusy, error, toggle };
}
