const CACHE = 'jantinha-quintal-v13-logo2';
const CORE = [
  './', './index.html', './garcom.html', './cozinha.html', './admin.html',
  './manifest.json', './manifest-admin.json', './manifest-garcom.json', './manifest-cozinha.json',
  './css/theme.css', './js/store.js', './js/app.js', './js/customer.js', './js/waiter.js',
  './js/kitchen.js', './js/admin.js', './js/auth-gate.js', './js/install-app.js',
  './js/register-sw.js', './js/supabase-config.js', './assets/logo.jpg',
  './assets/icon-192.png?v=logo2', './assets/icon-512.png?v=logo2',
  './assets/icon-maskable-512.png?v=logo2', './assets/apple-touch-icon.png?v=logo2'
];
self.addEventListener('install', event => {
  event.waitUntil(Promise.all([caches.open(CACHE).then(cache => cache.addAll(CORE)), self.skipWaiting()]));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  const networkFirst = /\\.(?:html|js)$/i.test(url.pathname) || url.pathname.endsWith('/');
  if (networkFirst) {
    event.respondWith(fetch(request).then(response => {
      if (response.ok) caches.open(CACHE).then(cache => cache.put(request, response.clone()));
      return response;
    }).catch(async () => (await caches.match(request)) || caches.match('./index.html')));
    return;
  }
  event.respondWith(caches.match(request).then(cached => cached || fetch(request).then(response => {
    if (response.ok) caches.open(CACHE).then(cache => cache.put(request, response.clone()));
    return response;
  })));
});
