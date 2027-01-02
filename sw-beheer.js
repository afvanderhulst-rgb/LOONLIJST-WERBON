/* © 2026 Arjan van der Hulst. Alle rechten voorbehouden. */
// MIT Beheer (mit-beheer.web.app, v262): kleine service worker, zodat beheer als eigen programma te installeren is.
// Alles komt altijd live van internet (beheer werkt online); zonder internet: de laatst geladen pagina.
var V = 'mit-beheer-v1';
self.addEventListener('install', function (e) { e.waitUntil(caches.open(V).then(function (c) { return c.add(new Request('./', {cache: 'reload'})); }).catch(function () {}).then(function () { return self.skipWaiting(); })); });
self.addEventListener('activate', function (e) { e.waitUntil(caches.keys().then(function (k) { return Promise.all(k.filter(function (n) { return n !== V; }).map(function (n) { return caches.delete(n); })); }).then(function () { return self.clients.claim(); })); });
self.addEventListener('fetch', function (e) {
  if (e.request.mode !== 'navigate') return;
  e.respondWith(fetch(e.request).then(function (r) { var cp = r.clone(); caches.open(V).then(function (c) { c.put('./', cp); }); return r; }).catch(function () { return caches.match('./'); }));
});
