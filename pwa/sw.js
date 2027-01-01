/* SMART ROOM BOOKING — service worker
 * - Cache "app shell" (HTML/CSS/JS/ikon) supaya aplikasi dibuka laju dan boleh dibuka tanpa internet.
 * - Panggilan API (script.google.com) TIDAK disentuh dan TIDAK dicache: data sentiasa terkini,
 *   tempahan hanya boleh dibuat dalam talian (elak pertindihan).
 * - VERSION ditukar automatik oleh tools/build-pwa.js setiap kali kandungan berubah.
 */
'use strict';
const VERSION = "6689acdc4276";
const CACHE = 'srb-shell-' + VERSION;
const SHELL = ["./","./index.html","./app.css","./app.js","./config.js","./manifest.webmanifest","./icons/icon-192.png","./icons/icon-512.png","./icons/maskable-512.png","./icons/apple-touch-icon.png","./icons/favicon-32.png"];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k.indexOf('srb-shell-') === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (e) {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // API & luar: terus ke rangkaian

  // config.js: rangkaian dahulu (URL API sekolah boleh berubah), cache sebagai sandaran
  if (url.pathname.endsWith('/config.js')) {
    e.respondWith(fetch(req).then(function (res) {
      const copy = res.clone();
      caches.open(CACHE).then(function (c) { c.put(req, copy); });
      return res;
    }).catch(function () { return caches.match(req); }));
    return;
  }
  // Navigasi (termasuk pautan emel ?action=...&token=...): sentiasa app shell
  if (req.mode === 'navigate') {
    e.respondWith(caches.match('./index.html').then(function (hit) { return hit || fetch(req); }));
    return;
  }
  e.respondWith(caches.match(req, { ignoreSearch: true }).then(function (hit) { return hit || fetch(req); }));
});
