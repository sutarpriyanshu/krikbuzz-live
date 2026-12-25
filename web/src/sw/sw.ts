/// <reference lib="webworker" />
/** Keeps the app available offline and shows wicket alerts. Built to /sw.js, see vite.config.ts. */
export {};

declare const self: ServiceWorkerGlobalScope & {
  /** The files of this build. Filled in by the build. */
  __FILES__: string[];
  __VERSION__: string;
};

const FILES = self.__FILES__;
const CACHE = `krikbuzz-${self.__VERSION__}`;
/** On a connection this slow, the stored page is better than a blank one. */
const PAGE_TIMEOUT_MS = 4000;

async function store() {
  const cache = await caches.open(CACHE);
  await Promise.all(
    FILES.map(async (path) => {
      const response = await fetch(path, { cache: 'no-cache' });
      // During a deploy, the server may answer with the page in place of a file it doesn't have.
      const isPage = response.headers.get('content-type')?.includes('text/html') ?? false;
      if (!response.ok || isPage !== (path === '/')) throw new Error(`Could not store ${path}`);
      await cache.put(path, response);
    }),
  );
}

async function openPage(request: Request): Promise<Response> {
  try {
    return await fetch(request, { signal: AbortSignal.timeout(PAGE_TIMEOUT_MS) });
  } catch {
    return (await caches.match('/')) ?? Response.error();
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(store().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const old = (await caches.keys()).filter((name) => name !== CACHE);
      await Promise.all(old.map((name) => caches.delete(name)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const { origin, pathname } = new URL(request.url);
  if (request.method !== 'GET' || origin !== location.origin || pathname.startsWith('/api')) return;
  if (request.mode === 'navigate') event.respondWith(openPage(request));
  else if (FILES.includes(pathname)) event.respondWith(caches.match(pathname).then((stored) => stored ?? fetch(request)));
});

self.addEventListener('push', (event) => {
  const { title, body } = event.data!.json() as { title: string; body: string };
  const options = {
    body,
    icon: '/icons/logo-192.png',
    badge: '/icons/logo-badge-96.png',
    // A new wicket takes the place of the last one, but still makes a sound.
    tag: 'wicket',
    renotify: true,
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const [open] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      if (open) await open.focus();
      else await self.clients.openWindow('/#/');
    })(),
  );
});
