/**
 * sw.js — Service Worker for offline-first operation.
 *
 * Strategy
 *  - Install: pre-cache the complete application shell (every file the app needs).
 *  - Activate: delete old caches of this app only (prefix match), then take control.
 *  - Fetch: same-origin GET → cache-first (instant + offline), falling back to network.
 *           Navigations → cached index.html (SPA shell), else offline.html.
 *  - Update: bump CACHE_VERSION; the page shows "update available" and sends SKIP_WAITING.
 *
 * No financial data ever passes through here: records live in IndexedDB only.
 */
const CACHE_PREFIX = 'wayn-msha-';
const CACHE_VERSION = 'v1.1.0';
const CACHE_NAME = `${CACHE_PREFIX}${CACHE_VERSION}`;

const APP_SHELL = [
  './',
  './index.html',
  './offline.html',
  './manifest.webmanifest',
  './css/main.css',
  './css/forms.css',
  './css/dashboard.css',
  './css/responsive.css',
  './js/theme-init.js',
  './js/app.js',
  './js/state.js',
  './js/i18n.js',
  './js/ui.js',
  './js/icons.js',
  './js/charts.js',
  './js/utilities.js',
  './js/database.js',
  './js/transactions.js',
  './js/categories.js',
  './js/budgets.js',
  './js/reports.js',
  './js/savings.js',
  './js/backup.js',
  './js/settings.js',
  './js/license.js',
  './js/views/dashboard.js',
  './js/views/transactions-view.js',
  './js/views/transaction-form.js',
  './js/views/budget-view.js',
  './js/views/reports-view.js',
  './js/views/savings-view.js',
  './js/views/settings-view.js',
  './assets/vendor/chart.umd.min.js',
  './assets/fonts/cairo-arabic-400-normal.woff2',
  './assets/fonts/cairo-arabic-600-normal.woff2',
  './assets/fonts/cairo-arabic-700-normal.woff2',
  './assets/fonts/cairo-latin-400-normal.woff2',
  './assets/fonts/cairo-latin-600-normal.woff2',
  './assets/fonts/cairo-latin-700-normal.woff2',
  './assets/icons/icon.svg',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/icon-maskable-512.png',
  './assets/icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    // cache: 'reload' bypasses the HTTP cache so a new version never stores stale files.
    await cache.addAll(APP_SHELL.map((url) => new Request(url, { cache: 'reload' })));
    // First install: activate immediately so the very first visit becomes offline-capable.
    // Updates wait for the user to accept the "update available" prompt.
    if (!self.registration.active) await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME)
      .map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // the app never needs third-party requests

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const shell = await cache.match('./index.html');
      if (shell) return shell;
      try {
        return await fetch(request);
      } catch {
        return (await cache.match('./offline.html')) || new Response('Offline', { status: 503 });
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(request, { ignoreSearch: true });
    if (cached) return cached;
    try {
      const response = await fetch(request);
      // Cache successful same-origin responses for files added after install.
      if (response.ok && response.type === 'basic') cache.put(request, response.clone());
      return response;
    } catch {
      return new Response('', { status: 504, statusText: 'Offline' });
    }
  })());
});
