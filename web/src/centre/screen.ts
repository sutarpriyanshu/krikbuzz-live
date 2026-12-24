import { useEffect } from 'react';

type Lockable = ScreenOrientation & { lock?: (orientation: 'landscape') => Promise<void> };

/** The whole screen, and on a phone turned to landscape. Browsers that can't do it leave the page as it is. */
export async function fillScreen() {
  try {
    await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    await (screen.orientation as Lockable).lock?.('landscape');
  } catch {
    // iPhones have no full screen for pages, and computers can't turn.
  }
}

export const leaveFullScreen = () => void (document.fullscreenElement && document.exitFullscreen().catch(() => {}));

/** For links into the match centre: a phone turns on its side at once. */
export function onEnter() {
  if (matchMedia('(pointer: coarse)').matches) void fillScreen();
}

/** Stops a phone from going dark while the match is on. */
export function useScreenAwake() {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let isGone = false;
    const ask = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        lock = await navigator.wakeLock.request('screen');
        if (isGone) void lock.release();
      } catch {
        // Not every browser can, and a phone low on power says no.
      }
    };
    void ask();
    // Leaving the page gives the lock back.
    document.addEventListener('visibilitychange', ask);
    return () => {
      isGone = true;
      document.removeEventListener('visibilitychange', ask);
      void lock?.release();
    };
  }, []);
}
