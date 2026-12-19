const CACHE = 'jantinha-quintal-v22-alert-vibration';
const CORE = [
  './', './index.html', './garcom.html', './cozinha.html', './admin.html',
  './manifest.json', './manifest-admin.json', './manifest-garcom.json', './manifest-cozinha.json',
  './css/theme.css', './js/store.js', './js/app.js', './js/customer.js', './js/plate-3d.js', './js/waiter.js',
  './js/kitchen.js', './js/admin.js', './js/auth-gate.js', './js/install-app.js',
  './js/register-sw.js', './js/supabase-config.js', './js/notifications.js',
  './assets/logo-round.png?v=logo3',
  './assets/icon-192.png?v=logo3', './assets/icon-512.png?v=logo3',
  './assets/icon-maskable-512.png?v=logo3', './assets/apple-touch-icon.png?v=logo3', './assets/logo.jpg',
  './assets/plate-jantinha.svg', './assets/plate-espetinho.svg', './assets/plate-bebida.svg',
  './assets/models/plate.glb', './assets/models/can.glb', './assets/models/skewer.glb'
];
self.addEventListener('install', event => {
  event.waitUntil(Promise.all([caches.open(CACHE).then(cache => cache.addAll(CORE)), self.skipWaiting()]));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const scope = self.registration.scope;
  let destination;
  try{const requested=new URL(event.notification.data?.url||'./cozinha.html',scope);destination=requested.origin===self.location.origin&&requested.href.startsWith(scope)?requested.href:new URL('./cozinha.html',scope).href;}
  catch(error){destination=new URL('./cozinha.html',scope).href;}
  event.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(async clients => {
    const existing = clients.find(client => client.url.startsWith(self.registration.scope));
    if (existing) {
      if (existing.url !== destination && typeof existing.navigate === 'function') { try{await existing.navigate(destination);}catch(error){} }
      return existing.focus();
    }
    return self.clients.openWindow(destination);
  }));
});
self.addEventListener('push', event => {
  let payload={};
  try{payload=event.data?.json()||{};}catch(error){try{payload={body:event.data?.text()||''};}catch(readError){payload={};}}
  const scope=self.registration.scope;
  let destination;
  try{const requested=new URL(payload.data?.url||payload.url||'./cozinha.html',scope);destination=requested.origin===self.location.origin&&requested.href.startsWith(scope)?requested.href:new URL('./cozinha.html',scope).href;}
  catch(error){destination=new URL('./cozinha.html',scope).href;}
  const options={
    body:String(payload.body||payload.message||'Há um novo aviso da equipe.'),
    icon:payload.icon||'./assets/icon-192.png?v=logo3',badge:payload.badge||'./assets/icon-192.png?v=logo3',
    vibrate:Array.isArray(payload.vibrate)?payload.vibrate:[400,150,400,150,400],
    tag:String(payload.tag||`jantinha-push-${Date.now()}`),renotify:true,silent:false,
    data:{url:destination}
  };
  event.waitUntil(self.registration.showNotification(String(payload.title||'Jantinha do Quintal'),options));
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  const networkFirst = /\.(?:html|js)$/i.test(url.pathname) || url.pathname.endsWith('/');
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
