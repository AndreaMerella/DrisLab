// NOKT service worker: the app works offline once it has been opened.
// Strategy: precache the app shell, then stale-while-revalidate — you get the cached
// copy instantly and the newest one next time. Bump VERSION to drop old caches.
const VERSION = 'nokt-v23';
const SHELL = [
  './', 'index.html', 'manifest.webmanifest', 'css/dris.css', 'css/themes.css',
  'src/main.js', 'src/engine.js', 'src/params.js', 'src/clock.js', 'src/graph.js', 'src/fx.js', 'src/presets.js',
  'src/pad.js', 'src/kit.js', 'src/radio.js', 'src/tts.js', 'src/tts-worker.js', 'audio/radio-bank.json', 'audio/radio-bank.ulaw', 'src/lang.js', 'src/mutate.js', 'src/mixer.js', 'src/dsp.js', 'src/worklet.js', 'src/chains.js',
  'src/ui/help.js', 'src/ui/simple.js', 'src/ui/live.js', 'src/ui/tips.js', 'src/ui/guide.js', 'src/ui/video.js', 'src/ui/editor.js', 'src/ui/drag.js', 'src/ui/midimap.js', 'src/ui/getapp.js',
  'src/instruments/index.js', 'src/instruments/archaeology.js', 'src/instruments/bytes.js', 'src/instruments/noise.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/favicon-32.png', 'icons/logo.svg', 'brand/nokt-logo-light.svg', 'fonts/barlow-latin-400-normal.woff2','fonts/barlow-latin-600-normal.woff2','fonts/barlow-semi-condensed-latin-400-normal.woff2','fonts/barlow-semi-condensed-latin-600-normal.woff2','fonts/ibm-plex-mono-latin-400-normal.woff2','fonts/ibm-plex-mono-latin-600-normal.woff2','fonts/ibm-plex-sans-condensed-latin-400-normal.woff2','fonts/ibm-plex-sans-condensed-latin-600-normal.woff2','fonts/jetbrains-mono-latin-400-normal.woff2','fonts/jetbrains-mono-latin-700-normal.woff2',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => Promise.allSettled(SHELL.map((u) => c.add(u)))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;  // downloads, fonts… go straight to the network
  if (new URL(req.url).pathname.includes('/manual/')) return;                       // the manual is always the latest
  e.respondWith(caches.open(VERSION).then(async (c) => {
    const hit = await c.match(req, { ignoreSearch: true });
    const net = fetch(req).then((res) => { if (res.ok) c.put(req, res.clone()); return res; }).catch(() => hit);
    return hit || net;
  }));
});
