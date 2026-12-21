// Minimal PWA Service Worker for FOBS AI Admin (enables native Install App on Android/Desktop)
const CACHE_NAME = 'fobs-ai-admin-v1';

self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  // Always use live network for API & app freshness
  if (event.request.method !== 'GET') return;
  event.respondWith(fetch(event.request).catch(() => caches.match(event.request)));
});
