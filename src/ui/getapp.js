// INSTALL: one place for every way to keep NOKT.
//   · on this device: add it to the home screen / dock (the site as an app: own icon, full screen, offline)
//   · for the studio: the plugin (VST3 · AU) and the desktop app, as installers
import { h } from './drag.js';

const REL = 'https://github.com/AndreaMerella/NOKT/releases';
const FILE = (os) => `${REL}/download/app-latest/NOKT-${os}.zip`;
const UA = navigator.userAgent;
const IOS = /iPhone|iPad|iPod/i.test(UA) || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 1);   // iPadOS says "Macintosh"
const ANDROID = /Android/i.test(UA);
const PHONE = IOS || ANDROID;
const SAFARI_MAC = !IOS && /Macintosh/.test(UA) && /Safari/.test(UA) && !/Chrome|Chromium|Edg|Firefox/.test(UA);
let prompt = null, log = () => {};
const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

function guessOS() {
  const p = (navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || UA;
  if (/Win/i.test(p)) return 'Windows';
  if (/Linux/i.test(p) && !ANDROID) return 'Linux';
  return 'macOS';
}

// how to put the web version on this device, in this browser
function homeScreen(close) {
  const box = h('div', { class: 'dl mine' }, h('div', { class: 'dl-top' }, h('b', {}, PHONE ? 'ON THIS PHONE' : 'ON THIS COMPUTER')));
  if (installed()) { box.append(h('p', {}, 'NOKT is installed here: open it from its icon.')); return box; }
  box.append(h('p', {}, 'Keep NOKT as an app: its own icon, full screen, no browser bars, and it works offline. Free, nothing to sign up for.'));
  if (prompt) {
    box.append(h('button', { class: 'btn big sig', onclick: async () => { prompt.prompt(); const r = await prompt.userChoice; prompt = null; if (r.outcome === 'accepted') close(); } }, '⤓ INSTALL NOKT'));
  } else if (IOS) {
    box.append(h('ol', { class: 'how-install' }, h('li', {}, 'Tap ', h('b', {}, 'Share'), ' (the square with the arrow) in Safari.'), h('li', {}, 'Choose ', h('b', {}, 'Add to Home Screen'), '.'), h('li', {}, 'Open NOKT from its new icon.')));
    if (!/Safari/.test(UA) || /CriOS|FxiOS|EdgiOS/.test(UA)) box.append(h('p', { class: 'fine' }, 'In Chrome or another browser on iPhone, look for the same Share button, or open this page in Safari.'));
  } else if (ANDROID) {
    box.append(h('ol', { class: 'how-install' }, h('li', {}, 'Open the browser menu ', h('b', {}, '⋮'), '.'), h('li', {}, 'Choose ', h('b', {}, 'Install app'), ' or ', h('b', {}, 'Add to Home screen'), '.')));
  } else if (SAFARI_MAC) {
    box.append(h('ol', { class: 'how-install' }, h('li', {}, 'In Safari, choose ', h('b', {}, 'File › Add to Dock'), '.')));
  } else {
    box.append(h('p', { class: 'fine' }, 'In Chrome or Edge, click the install icon at the right of the address bar. Firefox can’t install web apps; use the download below instead.'));
  }
  return box;
}

const STEPS = {
  macOS: 'Unzip and open “Install NOKT.pkg”. If macOS can’t verify the developer: System Settings › Privacy & Security › Open Anyway.',
  Windows: 'Unzip and open “NOKT Setup.exe”. If SmartScreen appears: More info › Run anyway.',
  Linux: 'Unzip and run ./install.sh. VST3 and the app (x86-64).',
};

export function showGetApp() {
  const os = guessOS();
  const close = () => { box.remove(); removeEventListener('keydown', esc, true); };
  const esc = (e) => { if (e.key === 'Escape') close(); };
  const dl = (name) => h('a', { class: 'btn' + (!PHONE && os === name ? ' big sig' : ''), href: FILE(name), download: '' }, `⤓ ${name.toUpperCase()}`);
  const studio = h('div', { class: 'dl' },
    h('div', { class: 'dl-top' }, h('b', {}, 'PLUGIN + DESKTOP APP'), h('span', { class: 'fine' }, 'for computers')),
    h('p', {}, 'The same instrument inside your DAW (VST3, and AU on macOS): it follows the song’s tempo, its knobs can be automated, MIDI plays it. Plus a desktop app for your audio interface.'),
    h('div', { class: 'dl-btns' }, ...(PHONE ? ['macOS', 'Windows', 'Linux'] : [os, ...['macOS', 'Windows', 'Linux'].filter((x) => x !== os)]).map(dl)),
    h('p', { class: 'fine' }, PHONE ? 'Open this page on your computer to download the plugin.' : STEPS[os]));
  const box = h('div', { class: 'overlay getapp', role: 'dialog', 'aria-label': 'Install NOKT', onclick: (e) => e.target === box && close() },
    h('div', { class: 'card wide' },
      h('div', { class: 'brand big' }, document.querySelector('.top .brand .logo').cloneNode(true)),
      h('div', { class: 'dl-grid' }, homeScreen(close), studio),
      h('p', { class: 'fine' }, 'Presets, scenes and .dris files move freely between the browser, the app and the plugin.'),
      h('div', { class: 'row' }, h('a', { class: 'btn', href: 'manual/', target: '_blank', rel: 'noopener' }, 'MANUAL'), h('a', { class: 'btn', href: REL, target: '_blank', rel: 'noopener' }, 'ALL RELEASES ↗'), h('span', { class: 'spacer' }), h('button', { class: 'btn ghost', onclick: close }, '✕'))));
  document.body.append(box);
  addEventListener('keydown', esc, true);
}

// the browser's own install prompt (Chrome, Edge, Android), kept for the INSTALL window; offline mode via the service worker
export function setupInstall(_btn, logFn) {
  log = logFn || log;
  if (_btn) _btn.hidden = true;   // one INSTALL button now: #getapp
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); prompt = e; });
  addEventListener('appinstalled', () => { prompt = null; log('NOKT is installed — open it from its icon', 'ok'); });
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('sw.js').catch((e) => console.warn('[nokt] offline mode unavailable', e));
  }
}
