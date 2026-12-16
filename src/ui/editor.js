// Tight monospace editor: textarea over a highlight layer + line gutter.
// Ctrl/Cmd+Enter evaluates, Tab indents, Ctrl/Cmd+/ toggles comments.
import { VERBS } from '../lang.js';

const esc = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const TOK = new RegExp(
  String.raw`(\/\/.*$)|('(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|\`[^\`]*\`)|\b(${VERBS.join('|')})\b|(\b\d+\.?\d*\b)`,
  'gm'
);
// [{ text, kind }] per line: the same colouring as the editor (for drawing the code elsewhere)
export function tokenLines(src) {
  return src.split('\n').map((line) => {
    const out = []; let last = 0;
    line.replace(TOK, (m, com, str, verb, num, idx) => {
      if (idx > last) out.push({ text: line.slice(last, idx), kind: '' });
      out.push({ text: m, kind: com ? 'com' : str ? 'str' : verb ? 'verb' : 'num' });
      last = idx + m.length; return m;
    });
    if (last < line.length) out.push({ text: line.slice(last), kind: '' });
    return out;
  });
}

function highlight(src) {
  let out = '', last = 0;
  src.replace(TOK, (m, com, str, verb, num, idx) => {
    out += esc(src.slice(last, idx));
    if (com) out += `<span class="t-com">${esc(m)}</span>`;
    else if (str) out += `<span class="t-str">${esc(m).replace(/(?<=[\s'"|])([xX])(?=[\s*?|'"]|$)/g, '<b>$1</b>')}</span>`;
    else if (verb) out += `<span class="t-verb">${m}</span>`;
    else out += `<span class="t-num">${m}</span>`;
    last = idx + m.length;
    return m;
  });
  return out + esc(src.slice(last)) + '\n';
}

// what goes inside each call: shown above the line while the cursor is in its brackets
export const SIGS = {
  seq: "seq('WHO', 'pattern', { bars, vel, pitch }) · WHO: SUB HIT BAND GRAIN STUT · x X . x*3 x?0.5 x(3,8) [x x] <a b>",
  p: "p('WHO', 'pattern') · short for seq",
  slices: "slices('0 1 2 3 …', { bars, of, fit, voice }) · numbers are 16th slices of the break; 12*4 rolls one",
  wob: "wob('8 8 16 4t', { notes: '0 0 3 -2', shape, glide, cut, res, depth, grit, bars }) · wobbles per bar: 0 (none) 1 2 4 8 16 32, t = triplet · . silence · - hold · shape: sine down up square",
  key: "key('E') · the sub, the bass and the melody play in this key (match it to your chords)",
  chords: "chords('Am9 Fmaj7 - G', { style: 'pad', bars, rhythm: 'x . . x', bass: true }) · - holds a chord",
  mix: "mix('WHO', { level, pan, mute, solo, room, echo }, { over: bars }) · [from, to] glides",
  source: "source('kind', variation, ['vapor', 'rev', …]) · rain forest waves fan hum radio chord rhodes choir glass break jungle glitch metal",
  set: "set('NODE.param', value) · e.g. set('FILT.cut', 1200), set('HIT.rev', 1)",
  rule: "rule('nudge' | 'dig' | 'shift' | 'rewire', { every, target, voice, range, prob })",
  mutate: "mutate('rewire' | 'dig' | 'shift', { … }) · change the patch now",
  every: "every(n, () => { … }) · run what's inside every n bars",
  hit: "hit('WHO', { vel, pitch }) · one hit, at the cursor",
  radio: "radio(line | 'scene' | 'words', { vol, pitch, clean, as, robot })",
  say: "say('any words', { as, vol, pitch, robot, radio: true })",
  bpm: 'bpm(170) · the tempo',
  euclidean: 'euclidean(steps, hits) · e.g. euclidean(16, 5), use it as a pattern',
  choose: 'choose([a, b, c]) · one of them, at random each bar',
  prob: 'prob(0.3, () => { … }) · sometimes',
  sine: 'sine(bars, low, high) · a slow wave, e.g. sine(8, 400, 4000)',
  rand: 'rand(low, high) · a random number each bar',
  loop: 'loop(n, (i) => { … })',
};

export class Editor {
  constructor(root, { onEval }) {
    this.root = root;
    this.gutter = root.querySelector('.gutter');
    this.hl = root.querySelector('.hl');
    this.ta = root.querySelector('textarea');
    // the playhead in the code: a soft light behind each pattern step as it sounds
    this.glowLayer = document.createElement('div'); this.glowLayer.className = 'glow-layer'; this.glowLayer.setAttribute('aria-hidden', 'true');
    this.glowIn = document.createElement('div'); this.glowLayer.append(this.glowIn);
    this.hl.before(this.glowLayer);
    this.onEval = onEval;
    this.errLine = document.createElement('div'); this.errLine.className = 'err-line'; this.errLine.hidden = true; this.glowIn.append(this.errLine);
    this.ta.addEventListener('input', () => { this.markError(-1); this.refresh(); root.classList.add('typed'); });   // the 'click and type' hint has done its job
    this._dragNumbers();
    this.ta.addEventListener('scroll', () => { this._sync(); this._hint(); });
    this.sig = document.createElement('div'); this.sig.className = 'sig-hint'; this.sig.hidden = true; this.sig.setAttribute('aria-hidden', 'true');
    this.ta.after(this.sig);
    for (const ev of ['keyup', 'click', 'input']) this.ta.addEventListener(ev, () => this._hint());
    this.ta.addEventListener('blur', () => { this.sig.hidden = true; });
    this.ta.addEventListener('keydown', (e) => this._key(e));
    this.refresh();
  }
  get value() { return this.ta.value; }
  set value(v) { this.ta.value = v; this.refresh(); }
  refresh() {
    this.hl.innerHTML = highlight(this.ta.value);
    this._lits = null; this._lh = 0;
    const n = this.ta.value.split('\n').length;
    if (n !== this._n) { this._n = n; this.gutter.textContent = Array.from({ length: n }, (_, i) => i + 1).join('\n'); }
    this._sync();
  }
  _sync() {
    this.hl.scrollTop = this.ta.scrollTop; this.hl.scrollLeft = this.ta.scrollLeft; this.gutter.scrollTop = this.ta.scrollTop;
    this.glowIn.style.transform = `translate(${-this.ta.scrollLeft}px, ${-this.ta.scrollTop}px)`;
  }
  // string literals in the code → where their content starts (rebuilt when the text changes)
  _literals() {
    if (this._lits) return this._lits;
    const v = this.ta.value, lits = new Map(), lineStarts = [0];
    for (let i = 0; i < v.length; i++) if (v[i] === '\n') lineStarts.push(i + 1);
    for (const m of v.matchAll(/(['"`])((?:(?!\1)[^\\\n]|\\.)*)\1/g)) {
      const at = m.index + 1;
      if (!lits.has(m[2])) lits.set(m[2], []);
      lits.get(m[2]).push(at);
    }
    return (this._lits = { lits, lineStarts });
  }
  // where characters [start, start+len) of every literal whose content is `src` sit: [{ ln, col, len }]
  spotsOf(src, start, len) {
    const { lits, lineStarts } = this._literals(), at = lits.get(src);
    if (!at) return [];
    return at.map((p) => {
      const abs = p + start;
      let ln = 0, lo = 0, hi = lineStarts.length - 1;
      while (lo <= hi) { const mid = (lo + hi) >> 1; if (lineStarts[mid] <= abs) { ln = mid; lo = mid + 1; } else hi = mid - 1; }
      return { ln, col: abs - lineStarts[ln], len };
    });
  }
  // light them up (and tell anyone listening, e.g. the video recorder)
  // the same steps, for a VIDEO clip only (main.js calls it on the engine's clock)
  glowClip(src, start, len) { if (this.onGlow) for (const sp of this.spotsOf(src, start, len)) this.onGlow(sp); }
  glow(src, start, len, opts = {}) {
    const vis = !!this.root.offsetParent;
    if (!vis && !this.onGlow) return;
    const spots = this.spotsOf(src, start, len);
    if (this.onGlow && !opts.screenOnly) for (const sp of spots) this.onGlow(sp);
    if (!vis) return;
    const lh = this._lh || (this._lh = parseFloat(getComputedStyle(this.hl).lineHeight) || 19);
    for (const { ln, col } of spots) {
      const g = document.createElement('i');
      g.style.cssText = `left:${col}ch;top:${ln * lh}px;width:${len}ch;height:${lh}px`;
      this.glowIn.append(g);
      setTimeout(() => g.remove(), 420);
    }
  }
  // the call the cursor is inside: walk back to the unclosed '(' and read the name before it
  _hint() {
    const ta = this.ta, v = ta.value, at = ta.selectionStart;
    if (document.activeElement !== ta || ta.selectionEnd !== at) { this.sig.hidden = true; return; }
    let depth = 0, q = null, name = '';
    for (let i = at - 1; i >= 0 && i > at - 600; i--) {
      const c = v[i];
      if (q) { if (c === q && v[i - 1] !== '\\') q = null; continue; }
      if (c === "'" || c === '"' || c === '`') { q = c; continue; }
      if (c === ')') depth++;
      else if (c === '(') { if (depth === 0) { name = (/([A-Za-z_]\w*)\s*$/.exec(v.slice(Math.max(0, i - 30), i)) || [])[1] || ''; break; } depth--; }
    }
    const text = SIGS[name];
    if (!text) { this.sig.hidden = true; return; }
    const ln = v.slice(0, at).split('\n').length - 1, lh = this._lh || (this._lh = parseFloat(getComputedStyle(this.hl).lineHeight) || 19);
    this.sig.textContent = text;
    const top = 10 + ln * lh - ta.scrollTop;
    this.sig.style.top = `${top > lh * 1.2 ? top - lh - 4 : top + lh + 4}px`;
    this.sig.hidden = false;
  }
  // the line an error points at (0-based; -1 clears it)
  markError(ln) {
    if (ln < 0) { this.errLine.hidden = true; this.gutter.querySelector('.err')?.classList.remove('err'); return; }
    const lh = this._lh || (this._lh = parseFloat(getComputedStyle(this.hl).lineHeight) || 19);
    this.errLine.style.top = `${ln * lh}px`; this.errLine.style.height = `${lh}px`; this.errLine.hidden = false;
  }
  // Alt/Option + drag a number up or down: it changes like a knob, and plays from the next bar
  _dragNumbers() {
    const ta = this.ta;
    const numberAt = (ev) => {
      const r = ta.getBoundingClientRect(), cs = getComputedStyle(ta);
      const lh = parseFloat(cs.lineHeight) || 19, ch = this._chW || (this._chW = (() => { const c = document.createElement('canvas').getContext('2d'); c.font = `${cs.fontSize} ${cs.fontFamily}`; return c.measureText('0').width; })());
      const ln = Math.floor((ev.clientY - r.top - parseFloat(cs.paddingTop) + ta.scrollTop) / lh);
      const col = Math.floor((ev.clientX - r.left - parseFloat(cs.paddingLeft) + ta.scrollLeft) / ch);
      const lines = ta.value.split('\n'); if (ln < 0 || ln >= lines.length) return null;
      let off = 0; for (let i = 0; i < ln; i++) off += lines[i].length + 1;
      for (const m of lines[ln].matchAll(/-?\d+(\.\d+)?/g)) if (col >= m.index && col <= m.index + m[0].length) {
        const before = lines[ln][m.index - 1] || ' ';
        if (/[\w.]/.test(before) && before !== '(' ) continue;   // part of a name, not a number
        return { start: off + m.index, text: m[0], dec: m[1] ? m[1].length - 1 : 0 };
      }
      return null;
    };
    ta.addEventListener('pointerdown', (ev) => {
      if (!ev.altKey || ev.button !== 0) return;
      const n = numberAt(ev); if (!n) return;
      ev.preventDefault(); ta.setPointerCapture(ev.pointerId); ta.classList.add('dragging');
      const y0 = ev.clientY, v0 = parseFloat(n.text), step = n.dec ? Math.pow(10, -n.dec) : Math.abs(v0) >= 100 ? 1 : 1;
      let cur = n.text, last = 0;
      const move = (e) => {
        const v = v0 + Math.round((y0 - e.clientY) / (e.shiftKey ? 12 : 4)) * step;
        const txt = n.dec ? v.toFixed(n.dec) : String(Math.round(v));
        if (txt === cur) return;
        ta.setRangeText(txt, n.start, n.start + cur.length, 'start'); cur = txt; this.refresh();
        const now = performance.now(); if (now - last > 200) { last = now; this.onEval(ta.value, { quiet: true }); }
      };
      const up = () => { ta.removeEventListener('pointermove', move); ta.classList.remove('dragging'); this.onEval(ta.value, { quiet: true }); };
      ta.addEventListener('pointermove', move); ta.addEventListener('pointerup', up, { once: true }); ta.addEventListener('pointercancel', up, { once: true });
    });
    ta.addEventListener('pointermove', (ev) => { ta.classList.toggle('num-hover', ev.altKey && !!numberAt(ev)); });
  }
  flash(cls) {
    this.root.classList.remove('ok', 'err', 'queued'); void this.root.offsetWidth;
    this.root.classList.add(cls);
    clearTimeout(this._t);
    if (cls !== 'queued') this._t = setTimeout(() => this.root.classList.remove(cls), 600);
  }
  _key(e) {
    const ta = this.ta, mod = e.ctrlKey || e.metaKey;
    if (mod && e.key === 'Enter') { e.preventDefault(); this.onEval(ta.value); return; }
    if (mod && e.shiftKey && e.key === 'Backspace') { e.preventDefault(); if (this.onBack) this.onBack(); return; }
    if (e.key === 'Tab') {
      e.preventDefault();
      const s = ta.selectionStart, en = ta.selectionEnd;
      ta.setRangeText('  ', s, en, 'end'); this.refresh(); return;
    }
    if (mod && e.key === '/') {
      e.preventDefault();
      const v = ta.value, s = v.lastIndexOf('\n', ta.selectionStart - 1) + 1;
      let en = v.indexOf('\n', ta.selectionEnd); if (en < 0) en = v.length;
      const lines = v.slice(s, en).split('\n');
      const all = lines.every((l) => /^\s*\/\//.test(l) || !l.trim());
      const next = lines.map((l) => (all ? l.replace(/^(\s*)\/\/ ?/, '$1') : l.trim() ? '// ' + l : l)).join('\n');
      ta.setRangeText(next, s, en, 'select'); this.refresh();
    }
  }
}
