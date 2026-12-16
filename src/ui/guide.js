// A quiet guide: no tutorial mode, no text. Whatever you'd naturally do next pulses slowly
// (pick a preset → play → turn a knob → record → listen to the take), and stops as soon as
// you've done it. Once a step is done it never comes back (localStorage).
const KEY = 'dris:guide';
const STEPS = [
  { id: 'preset', target: '#presets .btn:not(.random)', on: '#presets .btn, #genres .btn' },
  { id: 'play', target: '#play', on: '#play' },
  { id: 'shape', target: '.knob', on: '.knob', after: 12 },     // seconds of playing before it shows
  { id: 'record', target: '#bounce', on: '.btn.big.sig, #render-top, #bounce, #mic', after: 45 },
  { id: 'listen', target: '.tape .tape-play', on: '.tape .tape-play' },
];

export function createGuide({ isPlaying }) {
  let done = new Set();
  try { done = new Set(JSON.parse(localStorage.getItem(KEY) || '[]')); } catch (_) {}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify([...done])); } catch (_) {} };
  let lit = null, played = 0, last = performance.now();
  const visible = (el) => el && el.offsetParent !== null && el.getBoundingClientRect().width > 0;
  const first = (sel) => [...document.querySelectorAll(sel)].find(visible);
  const light = (el) => { if (lit === el) return; if (lit) lit.classList.remove('nudge'); lit = el; if (el) el.classList.add('nudge'); };

  function tick() {
    const now = performance.now();
    if (isPlaying()) played += (now - last) / 1000;
    last = now;
    for (const s of STEPS) {
      if (done.has(s.id)) continue;
      if (s.id === 'listen' && !document.querySelector('.tape')) continue;
      if (s.id === 'shape' || s.id === 'record') { if (!isPlaying() || played < s.after) { light(null); return; } }
      return light(first(s.target));
    }
    light(null);
  }
  // doing the thing (or anything that counts as it) finishes that step and everything before it
  document.addEventListener('pointerdown', (e) => {
    const i = STEPS.findIndex((s) => !done.has(s.id) && e.target.closest(s.on));
    if (i < 0) return;
    for (let k = 0; k <= i; k++) if (STEPS[k].id !== 'listen' || k === i) done.add(STEPS[k].id);
    save(); light(null); setTimeout(tick, 50);
  }, true);
  document.addEventListener('wheel', (e) => { if (!done.has('shape') && e.target.closest('.knob')) { done.add('shape'); save(); light(null); } }, { capture: true, passive: true });
  setInterval(tick, 1000); tick();
  return { reset() { done.clear(); save(); played = 0; tick(); } };
}
