'use strict';

// Only first-party, explicitly listed app-shell files are cached.
// No arbitrary same-origin responses and no third-party resources are stored.
const CACHE = 'bagback-shell-v4';

// make-max-strict.ps1 replaces this empty list after vendoring MapLibre.
const VENDOR = [
  './vendor/maplibre-gl-csp.js',
  './vendor/maplibre-gl-csp-worker.js',
  './vendor/maplibre-gl.css'
];

const SHELL = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  ...VENDOR
];

const SHELL_PATHS = new Set(SHELL.map(path => new URL(path, self.location.href).pathname));

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE).then(cache => cache.addAll(SHELL))
  );
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(
      keys.filter(key => key !== CACHE).map(key => caches.delete(key))
    ))
  );
  self.clients.claim();
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  const isNavigation = request.mode === 'navigate';
  const isShell = SHELL_PATHS.has(url.pathname);
  if (!isNavigation && !isShell) return;

  // Network-first keeps fixed releases from being masked by an old cache.
  // Cache is used only as an offline fallback.
  event.respondWith((async () => {
    try {
      const response = await fetch(request, { cache: 'no-store' });
      if (response && response.ok && response.type === 'basic') {
        const cache = await caches.open(CACHE);
        if (isNavigation) {
          await cache.put(new Request('./index.html'), response.clone());
        } else if (isShell) {
          await cache.put(request, response.clone());
        }
      }
      return response;
    } catch (_) {
      if (isNavigation) {
        return (await caches.match('./index.html')) || Response.error();
      }
      return (await caches.match(request)) || Response.error();
    }
  })());
});

