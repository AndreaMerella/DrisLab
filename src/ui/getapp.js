// GET THE APP (plugin + desktop app downloads) and ⤓ INSTALL (this site as an installable app).
import { h } from './drag.js';

const REL = 'https://github.com/AndreaMerella/NOKT/releases';
const FILE = (os) => `${REL}/download/app-latest/NOKT-${os}.zip`;

function guessOS() {
  const p = (navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || navigator.userAgent;
  if (/iPhone|iPad|iPod|Android/i.test(navigator.userAgent)) return 'phone';
  if (/Mac/i.test(p)) return 'macOS';
  if (/Win/i.test(p)) return 'Windows';
  if (/Linux/i.test(p)) return 'Linux';
  return 'macOS';
}

export function showGetApp() {
  const os = guessOS();
  const card = (name, what, steps) => h('div', { class: 'dl' + (os === name ? ' mine' : '') },
    h('div', { class: 'dl-top' }, h('b', {}, name), os === name ? h('span', { class: 'fine' }, 'your computer') : null),
    h('p', {}, what),
    h('a', { class: 'btn big' + (os === name ? ' sig' : ''), href: FILE(name), download: '' }, `⤓ DOWNLOAD FOR ${name.toUpperCase()}`),
    h('p', { class: 'fine' }, steps));
  const close = () => box.remove();
  const box = h('div', { class: 'overlay getapp', role: 'dialog', 'aria-label': 'Get the app', onclick: (e) => e.target === box && close() },
    h('div', { class: 'card wide' },
      h('div', { class: 'brand big' }, document.querySelector('.top .brand .logo').cloneNode(true)),
      h('p', { class: 'lead' }, 'The browser is the quickest way to play. The download is for the studio: the same instrument as a plugin inside your DAW, and a desktop app.'),
      h('div', { class: 'dl-why' },
        h('div', {}, h('b', {}, 'PLUGIN'), ' AU + VST3 for Logic, Ableton, Bitwig, Reaper, FL Studio… It follows the song’s tempo, its knobs can be automated, MIDI plays it.'),
        h('div', {}, h('b', {}, 'APP'), ' your audio interface, mic in, the MIXER console, renders straight to a folder, no browser, works offline.'),
        h('div', {}, h('b', {}, 'SAME CODE'), ' presets, scenes and .dris files move between the browser, the app and the plugin.')),
      h('div', { class: 'dl-grid' },
        card('macOS', 'Apple Silicon + Intel. AU (Logic, GarageBand), VST3 and the app.',
          'Not notarised yet: after unzipping, run once in Terminal  xattr -dr com.apple.quarantine "NOKT.app" (same for the .vst3 / .component). Plugins go in ~/Library/Audio/Plug-Ins/.'),
        card('Windows', 'VST3 and the app (64-bit).',
          'Copy NOKT.vst3 to C:\\Program Files\\Common Files\\VST3. SmartScreen: More info → Run anyway (not code-signed yet).'),
        card('Linux', 'VST3 and the app (x86-64).', 'Copy NOKT.vst3 to ~/.vst3. INSTALL.txt in the zip has the details.')),
      os === 'phone' ? h('p', { class: 'fine' }, 'On a phone? Use ⤓ INSTALL (or Share → Add to Home Screen) to keep NOKT as an app. The plugin is for computers.') : null,
      h('div', { class: 'row' }, h('a', { class: 'btn', href: REL, target: '_blank', rel: 'noopener' }, 'ALL RELEASES ↗'), h('a', { class: 'btn', href: 'manual/', target: '_blank', rel: 'noopener' }, 'MANUAL'), h('span', { class: 'spacer' }), h('button', { class: 'btn', onclick: close }, 'CLOSE'))));
  document.body.append(box);
  const esc = (e) => { if (e.key === 'Escape') { close(); removeEventListener('keydown', esc, true); } };
  addEventListener('keydown', esc, true);
}

// ⤓ INSTALL: Chrome/Edge/Android give us a prompt to show; iOS Safari only has Share → Add to Home Screen
export function setupInstall(btn, log) {
  let prompt = null;
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent);
  if (standalone) return;
  if (ios) btn.hidden = false;
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); prompt = e; btn.hidden = false; });
  addEventListener('appinstalled', () => { btn.hidden = true; log('NOKT is installed — open it from its icon', 'ok'); });
  btn.onclick = async () => {
    if (prompt) { prompt.prompt(); await prompt.userChoice; prompt = null; return; }
    if (ios) log('on iPhone / iPad: tap Share, then "Add to Home Screen"', 'warn');
  };
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('sw.js').catch((e) => console.warn('[dris] offline mode unavailable', e));
  }
}
