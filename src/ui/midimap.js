// MIDI LEARN: any controller, any control.
//   press MIDI → click a knob, number or button → move a knob/fader or hit a pad → mapped.
//   Knobs and numbers follow a CC (0–127 across their range). Buttons fire on a note or a CC above 63.
//   Right-click a mapped control while learning to forget it. Mappings are kept in this browser.
const KEY = 'dris:midimap';

// a stable way to find the same control again after a reload
function targetOf(el) {
  const dv = el.closest('[data-param]');
  if (dv) return { type: 'param', key: dv.dataset.param, el: dv };
  const kn = el.closest('[data-macro]');
  if (kn) return { type: 'macro', key: kn.dataset.macro, el: kn };
  const b = el.closest('button');
  if (!b) return null;
  if (b.id) return { type: 'button', key: '#' + b.id, el: b };
  for (const a of b.attributes) if (a.name.startsWith('data-') && a.value) return { type: 'button', key: `button[${a.name}="${a.value}"]`, el: b };
  return null;
}
const find = (t) => document.querySelector(t.type === 'param' ? `[data-param="${t.key}"]` : t.type === 'macro' ? `[data-macro="${t.key}"]` : t.key);
const label = (t) => (t.type === 'button' ? (find(t)?.textContent || t.key).trim().slice(0, 24) : t.key);

export function createMidiMap({ clock, params, setMacro, log, button }) {
  let map = {}, learning = false, pending = null;
  try { map = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (_) {}
  const save = () => localStorage.setItem(KEY, JSON.stringify(map));
  const last = {};  // last CC value per source, for button edges

  const mark = () => {
    document.querySelectorAll('.midi-mapped').forEach((n) => n.classList.remove('midi-mapped'));
    for (const t of Object.values(map)) { const n = find(t); if (n) n.classList.add('midi-mapped'); }
    button.classList.toggle('on', learning);
    const txt = learning ? (pending ? 'MOVE A CONTROL…' : 'MIDI LEARN ●') : Object.keys(map).length ? `MIDI · ${Object.keys(map).length}` : 'MIDI';
    if (button.textContent !== txt) button.textContent = txt;   // (only on change: a DOM observer calls mark)
  };

  const stopLearning = () => {
    learning = false; pending = null;
    document.body.classList.remove('midi-learn');
    document.querySelectorAll('.midi-pending').forEach((n) => n.classList.remove('midi-pending'));
    mark();
  };

  // clicks while learning choose a target instead of doing their usual thing
  const pick = (e) => {
    if (!learning) return;
    if (e.target.closest('#midi')) return;
    const t = targetOf(e.target);
    e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
    if (e.type !== 'click' && e.type !== 'contextmenu') return;
    if (!t) return;
    if (e.type === 'contextmenu') {
      for (const [src, m] of Object.entries(map)) if (m.type === t.type && m.key === t.key) delete map[src];
      save(); mark(); log(`MIDI: forgot ${label(t)}`); return;
    }
    document.querySelectorAll('.midi-pending').forEach((n) => n.classList.remove('midi-pending'));
    pending = { type: t.type, key: t.key };
    t.el.classList.add('midi-pending');
    mark();
  };
  for (const ev of ['pointerdown', 'mousedown', 'click', 'dblclick', 'contextmenu']) addEventListener(ev, pick, true);
  addEventListener('keydown', (e) => { if (learning && e.key === 'Escape') { e.preventDefault(); stopLearning(); log('MIDI learn off'); } }, true);

  const apply = (t, v01, edge) => {
    if (t.type === 'param') {
      const sp = params.spec(t.key); if (!sp) return;
      const v = sp.log && sp.min > 0 ? sp.min * Math.pow(sp.max / sp.min, v01) : sp.min + (sp.max - sp.min) * v01;
      params.set(t.key, v);
    } else if (t.type === 'macro') setMacro(t.key, v01);
    else if (edge) { const b = find(t); if (b && !b.disabled) b.click(); }
  };

  // from the clock: every non-clock MIDI message. Returns true if it was used.
  clock.onMidi = (data) => {
    const [s, d1, d2] = data, kind = s & 0xf0, ch = (s & 0x0f) + 1;
    let src, v01, edge = false;
    if (kind === 0xb0) {
      src = `cc:${ch}:${d1}`; v01 = d2 / 127;
      edge = d2 >= 64 && (last[src] ?? 0) < 64; last[src] = d2;
    } else if (kind === 0x90 && d2 > 0) { src = `note:${ch}:${d1}`; v01 = d2 / 127; edge = true; }
    else return false;
    if (learning && pending) {
      for (const [k, m] of Object.entries(map)) if (m.type === pending.type && m.key === pending.key) delete map[k];
      map[src] = pending; save();
      const [kd, c, n] = src.split(':');
      log(`MIDI: ${kd === 'cc' ? 'CC ' + n : 'note ' + n} (channel ${c}) → ${label(pending)}`, 'ok');
      document.querySelectorAll('.midi-pending').forEach((n) => n.classList.remove('midi-pending'));
      pending = null; mark();
      return true;
    }
    const t = map[src];
    if (!t) return false;
    apply(t, v01, edge);
    return true;
  };

  button.onclick = async () => {
    const ok = await clock.enableMIDI();
    if (!ok) { log('✗ MIDI: this browser has no Web MIDI (try Chrome or Edge), or access was refused', 'err'); return; }
    if (learning) { stopLearning(); log('MIDI learn off'); return; }
    learning = true; document.body.classList.add('midi-learn'); mark();
    log(`MIDI learn: click a knob, number or button, then move a control · right-click forgets · Esc or MIDI = done · ${clock.midiInputs()} input(s)`, 'warn');
  };

  if (Object.keys(map).length) clock.enableMIDI();   // reconnect saved mappings
  setTimeout(mark, 0);
  return { mark, get map() { return map; }, clear() { map = {}; save(); mark(); } };
}
