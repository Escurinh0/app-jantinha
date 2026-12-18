const CACHE = 'jantinha-quintal-v10';
const CORE = ['./', './index.html', './garcom.html', './cozinha.html', './admin.html', './manifest.json', './manifest-admin.json', './manifest-garcom.json', './manifest-cozinha.json', './css/theme.css', './js/store.js', './js/app.js', './js/customer.js', './js/waiter.js', './js/kitchen.js', './js/admin.js', './js/auth-gate.js', './js/install-app.js', './js/register-sw.js', './js/supabase-config.js', './assets/logo.jpg', './assets/icon-192.png', './assets/icon-512.png', './assets/icon-maskable-512.png', './assets/apple-touch-icon.png'];
self.addEventListener('install', event => event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(CORE)).then(() => self.skipWaiting())));
self.addEventListener('activate', event => event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim())));
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || new URL(event.request.url).origin !== self.location.origin) return;
  event.respondWith(caches.match(event.request).then(cached => cached || fetch(event.request).then(response => { const copy = response.clone(); caches.open(CACHE).then(cache => cache.put(event.request, copy)); return response; }).catch(() => caches.match('./index.html'))));
});
