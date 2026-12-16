// SIMPLE view: four macro knobs that move many params at once, plus a loopable RENDER.
// Macros are relative to a baseline (the preset / patch as loaded): 50 = as designed,
// turning a knob bends the baseline. The baseline is re-captured on every preset load
// and whenever you enter the SIMPLE view, and the knobs return to 50.
import { h } from './drag.js';
import { clamp } from '../dsp.js';

// [key, kind, amount, min?, max?]  kind 'log' = multiply by amount^(±1), 'lin' = add ±amount
const MAP = {
  MOOD: [['PAD.cut', 'log', 3], ['FILT.cut', 'log', 3], ['HIT.tone', 'log', 2], ['VERB.damp', 'lin', -0.35], ['BAND.q', 'log', 1.6]],
  DENSITY: [['GRAIN.dens', 'log', 2.2], ['CHOP.duty', 'lin', 0.3]],
  SPACE: [['VERB.mix', 'lin', 0.45, 0, 0.8], ['VERB.size', 'log', 2.2], ['DLY.wet', 'lin', 0.35, 0, 0.6], ['DLY.fb', 'lin', 0.3, 0, 0.72], ['PAD.release', 'log', 2.5]],
  CHAOS: [['CHOP.depth', 'lin', 0.9], ['CHOP.drop', 'lin', 0.45, 0, 0.55], ['FOLD.amt', 'lin', 0.35, 0, 0.45], ['CRUSH.mix', 'lin', 0.25, 0, 0.45], ['STUT.len', 'log', -2.5]],
};
export const KNOBS = [
  ['MOOD', 'dark ↔ bright', 'how bright the chords, filters and hits are'],
  ['DENSITY', 'sparse ↔ busy', 'how many notes play — low thins the pattern, high adds ghost notes'],
  ['SPACE', 'dry ↔ huge', 'reverb, echoes and how long chords ring'],
  ['CHAOS', 'calm ↔ broken', 'chops, glitches, tape wobble and how often the patch mutates itself'],
];

export function createSimple({ params, master, onMacro, onRender }) {
  const vals = { MOOD: 0.5, DENSITY: 0.5, SPACE: 0.5, CHAOS: 0.5 };
  let base = {};
  const capture = () => {
    base = { master: master.get() };
    for (const list of Object.values(MAP)) for (const [k] of list) if (params.has(k)) base[k] = params.get(k);
    for (const k in vals) { vals[k] = 0.5; draw[k] && draw[k](); }
    onMacro(vals);
  };
  const apply = (name) => {
    const m = (vals[name] - 0.5) * 2; // -1 … 1
    for (const [k, kind, amt, lo, hi] of MAP[name]) {
      if (!(k in base) || !params.has(k)) continue;
      const sp = params.spec(k);
      let v = kind === 'log' ? base[k] * Math.pow(Math.abs(amt), Math.sign(amt) * m) : base[k] + amt * m;
      v = clamp(v, lo ?? sp.min, hi ?? sp.max);
      params.set(k, v);
    }
    if (name === 'SPACE') master.set({ space: clamp(base.master.space + m * 0.25, 0, 0.6) });
    if (name === 'CHAOS') master.set({ drift: clamp(base.master.drift + m * 0.3, 0, 0.8) });
    onMacro(vals);
  };

  const draw = {};
  const knob = ([name, range, tip]) => {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 64 64');
    const arc = (a0, a1) => { const p = (a) => [32 + 26 * Math.cos(a), 32 + 26 * Math.sin(a)]; const [x0, y0] = p(a0), [x1, y1] = p(a1); return `M${x0},${y0} A26,26 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${x1},${y1}`; };
    const A0 = Math.PI * 0.75, A1 = Math.PI * 2.25;
    // a ring of tick lines round the knob: the ones between the middle and the pointer light up
    let ticks = '';
    for (let i = 0; i <= 20; i++) {
      const a = A0 + ((A1 - A0) * i) / 20, r0 = 29.5, r1 = i % 5 === 0 ? 32.5 : 31.5;
      ticks += `<line class="k-tick${i % 5 === 0 ? ' big' : ''}" x1="${32 + r0 * Math.cos(a)}" y1="${32 + r0 * Math.sin(a)}" x2="${32 + r1 * Math.cos(a)}" y2="${32 + r1 * Math.sin(a)}"/>`;
    }
    svg.innerHTML = `<g class="k-ticks">${ticks}</g><path class="k-track" d="${arc(A0, A1)}"/><path class="k-val"/><line class="k-ptr" x1="32" y1="32" x2="32" y2="10"/><circle class="k-mid" cx="32" cy="5" r="1.5"/>`;
    const tickEls = [...svg.querySelectorAll('.k-tick')];
    const val = h('b', {}), el = h('div', { class: 'knob', 'data-macro': name, title: `${tip} · drag up/down · double-click = back to the preset` }, svg, h('span', { class: 'k-name' }, name), val, h('span', { class: 'k-range' }, range));
    draw[name] = () => {
      const v = vals[name], a = A0 + (A1 - A0) * v;
      svg.querySelector('.k-val').setAttribute('d', v > 0.5 ? arc(A0 + (A1 - A0) / 2, a) : arc(a, A0 + (A1 - A0) / 2 + 0.0001));
      svg.querySelector('.k-ptr').setAttribute('transform', `rotate(${(a * 180) / Math.PI + 90} 32 32)`);
      val.textContent = Math.round(v * 100);
      el.classList.toggle('moved', Math.abs(v - 0.5) > 0.01);
      const at = v * 20, lo = Math.min(10, at), hi = Math.max(10, at);
      tickEls.forEach((t, i) => t.classList.toggle('lit', Math.abs(v - 0.5) > 0.01 && i >= Math.floor(lo + 1e-6) && i <= Math.ceil(hi - 1e-6)));
    };
    const set = (v) => { vals[name] = clamp(v, 0, 1); draw[name](); apply(name); };
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault(); el.setPointerCapture(e.pointerId); el.classList.add('drag');
      const y0 = e.clientY, v0 = vals[name];
      const mv = (ev) => set(v0 + ((y0 - ev.clientY) / 180) * (ev.shiftKey ? 0.2 : 1));
      const up = () => { el.classList.remove('drag'); el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up); };
      el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up);
    });
    // turning with the scroll wheel lights the knob up the same way as dragging, then it settles
    let wheelT = 0;
    el.addEventListener('wheel', (e) => {
      e.preventDefault(); set(vals[name] + (e.deltaY < 0 ? 0.03 : -0.03));
      el.classList.add('drag'); clearTimeout(wheelT); wheelT = setTimeout(() => el.classList.remove('drag'), 450);
    }, { passive: false });
    el.addEventListener('dblclick', () => set(0.5));
    draw[name]();
    return el;
  };

  let bars = +(localStorage.getItem('dris:renderBars') || 16);
  const barBtns = [4, 8, 16, 32].map((n) => h('button', { class: 'btn', 'data-bars': n, onclick: () => { bars = n; localStorage.setItem('dris:renderBars', n); mark(); } }, String(n)));
  const mark = () => barBtns.forEach((b) => b.classList.toggle('on', +b.dataset.bars === bars));
  const fill = h('i'), status = h('span', { class: 'r-status' }, '');
  const go = h('button', { class: 'btn big sig', title: 'waits for the next bar line, records exactly the chosen number of bars, saves a WAV and adds it to TAPES', onclick: () => onRender(bars) }, '⤓ EXPORT LOOP');
  const el = h('div', { class: 'macros' },
    h('div', { class: 'knobs' }, ...KNOBS.map(knob)),
    h('div', { class: 'render' },
      h('div', { class: 'row' }, h('span', { class: 'lbl step' }, 'EXPORT'), ...barBtns, h('span', { class: 'lbl' }, 'BARS'), h('span', { class: 'hint' }, 'EXPORT LOOP waits for the next bar, records exactly that many bars of what is playing, and saves a WAV that loops perfectly. It lands in TAPES.')),
      h('div', { class: 'row' }, go),
      h('div', { class: 'r-bar' }, fill), status));
  mark();
  return {
    el, capture, vals,
    setMacro(name, v) { if (draw[name]) { vals[name] = clamp(v, 0, 1); draw[name](); apply(name); } },
    get bars() { return bars; },
    progress(p, msg) { fill.style.width = `${Math.round(p * 100)}%`; if (msg) status.textContent = msg; go.disabled = p > 0 && p < 1; el.classList.toggle('rendering', p > 0 && p < 1); },
  };
}
