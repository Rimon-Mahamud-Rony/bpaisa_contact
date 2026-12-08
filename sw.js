/**
 * sw.js — Service Worker (PWA)।
 * ডেস্ক্রিপশন: অ্যাপের ফাইল ও CDN লাইব্রেরি ক্যাশ করে অ্যাপ দ্রুত খোলে (stale-while-revalidate)।
 * Google Apps Script (ডাটা API) রিকোয়েস্ট কখনো ক্যাশ হয় না, ডাটা সবসময় লাইভ।
 * কোড আপডেট করলে VERSION বদলান, নইলে ফোনে পুরোনো ফাইল দেখাতে পারে।
 */
const VERSION = 'cms-v1';
const SHELL = ['./', 'index.html', 'app.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))));
  self.clients.claim();
});

self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || /script\.google(usercontent)?\.com/.test(r.url)) return; // API সরাসরি নেটওয়ার্কে
  e.respondWith(caches.match(r).then(hit => {
    const net = fetch(r).then(res => {
      if (res && (res.ok || res.type === 'opaque')) { const cp = res.clone(); caches.open(VERSION).then(c => c.put(r, cp)); }
      return res;
    }).catch(() => hit);
    return hit || net;
  }));
});
