/* بَيان — service worker.
   الغرض: التطبيق المثبّت يفتح من غير إنترنت، ويقرأ اللي اتخزّن.
   - قشرة التطبيق (index.html + الأيقونات + المانيفست): تتخزّن أول ما يتثبّت،
     وبتتحدّث في الخلفية كل مرة يفتح فيها التطبيق.
   - طلبات المحتوى (المصحف والتفسير والمواقيت): بتحاول الشبكة الأول، ولو مفيش
     نت بترجّع آخر نسخة محفوظة. المحتوى اللي ما اتخزنش قبل كده مش بيتخترع. */

const CACHE = 'bayan-shell-v1';
const SHELL = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await Promise.all(SHELL.map((u) => c.add(new Request(u, { cache: 'reload' })).catch(() => {})));
    self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch { return; }

  // Navigation: network first, then the cached shell, so an installed app always opens.
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      try {
        const fresh = await fetch(req);
        const c = await caches.open(CACHE);
        c.put('./index.html', fresh.clone());
        return fresh;
      } catch {
        const c = await caches.open(CACHE);
        return (await c.match('./index.html')) || (await c.match('./')) || Response.error();
      }
    })());
    return;
  }

  // Our own shell files: cache first, refreshed in the background.
  if (url.origin === location.origin) {
    e.respondWith((async () => {
      const c = await caches.open(CACHE);
      const hit = await c.match(req);
      const net = fetch(req).then((r) => { if (r && r.ok) c.put(req, r.clone()); return r; }).catch(() => null);
      return hit || (await net) || Response.error();
    })());
    return;
  }

  // Content from the Quran/hadith/prayer sources: network first, last saved copy as fallback.
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    try {
      const fresh = await fetch(req);
      if (fresh && fresh.ok) c.put(req, fresh.clone());
      return fresh;
    } catch {
      const hit = await c.match(req);
      if (hit) return hit;
      return Response.error();
    }
  })());
});
