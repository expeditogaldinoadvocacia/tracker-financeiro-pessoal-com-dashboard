// Deixa o aplicativo abrir sem internet e envia pendências quando a conexão volta.
import { sincronizar } from './js/sync.js';
const VERSAO = 'mf-7';
const ARQ = ['./', './index.html', './manifest.webmanifest', './css/app.css', './js/app.js', './js/db.js', './js/sync.js', './js/parser.js', './js/padroes.js', './js/calc.js', './js/insights.js', './js/reservas.js', './js/semelhantes.js', './js/graficos.js', './js/acesso.js', './icons/icone-192.png', './icons/icone-512.png', './icons/mascara-512.png', './icons/apple.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(VERSAO).then(c => c.addAll(ARQ.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSAO).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(VERSAO).then(c => c.match(e.request.mode === 'navigate' ? './index.html' : e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
self.addEventListener('sync', e => { if (e.tag === 'enviar') e.waitUntil(sincronizar().then(async () => { for (const c of await self.clients.matchAll()) c.postMessage('sincronizado'); })); });
