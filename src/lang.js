// DRIS code-to-music runtime.
//
// Evolved from the original live coder: same verbs (noise, play, synth, tone,
// beat, wait, loop, bpm, rand, choose, prob, euclidean) compiled with new Function,
// but instead of firing setTimeouts once, the whole program is a *cycle* that the
// clock re-runs on every bar line. Ctrl/Cmd+Enter compiles + dry-runs the new
// code and hot-swaps it on the next bar — playback never stops.
//
// Mini-notation for seq(target, 'pattern'):
//   x  hit       X  accent      .  -  ~  _  rest
//   x*4         ratchet (4 hits inside the step)
//   x?0.75      probability   (bare ? = 0.5)
//   7  -12      pitched hit, semitone offset
//   x(3,8)      euclidean: 3 hits over 8 steps (x(3,8,2) rotated)
//   [x x]       several steps squeezed into one       <0 7 -5>  one of them per bar, in turn
//   combine: X*2?0.3   7*3   [x <x x*2>]   |  is a visual separator
//
// slices('0 1 2 3 4 5 6 7 | …', { bars: 2 }) — a breakbeat sequencer: numbers are 16th slices of
//   the source (break, jungle, or your own 1- or 2-bar loop from FILE), re-pitched to the tempo.
//   '0 1 2 … 31' plays it straight; repeat, reorder or ratchet slices (12*4) to edit it.
//   opts: bars, of (number of slices in the sample, default 32), fit (false = no re-pitch), voice.
//
// chords('Am9 Fmaj7 - G', { style: 'pad', bars: 1, rhythm: 'x . . x | ...' })
//   one chord per bar (or per `bars`), '-' holds the previous chord one more slot.
//   Without rhythm each chord is held; with rhythm it is re-struck on each hit.
//
// mix(channel, { level, pan, mute, solo, room, echo }, { over: bars })
//   the mixing desk, from the score. channel: HIT SUB BAND GRAIN PAD · ROOM ECHO · MASTER
//   level in dB (0 = as designed, -60 = off) · pan -1..1 · room/echo = send amounts 0..1
//   ROOM also takes size (seconds), ECHO takes fb (0..0.85), MASTER takes level.
//   A value written [from, to] glides across `over` bars (default 1):
//     mix('BAND', { echo: [0, 0.7] }, { over: 4 })     // the melody slowly melts into echoes
//     every(8, () => mix('HIT', { mute: true }))        // drums drop out every 8th bar
// radio(line?, { vol, pitch, clean }) — a spoken line from an intercepted radio conversation:
//     radio() next line · radio(3) line 3 · radio('numbers') a scene (nightjar numbers tower all)
//     radio('Bravo six, hold position', { as: 'bravo' }) — any words, spoken live (browser)
// say('any words', { as: 'name', vol, pitch, radio: false }) — a live voice, clean by default
//
// wob('8 8 16 4t | 2 . 16t 32', { notes: '0 0 3 -2', cut, res, depth, grit, bars }) — a wobble bass on SUB.
//   Each number is a held note whose filter wobbles that many times per bar (t = triplets: 4t, 8t, 16t);
//   every note restarts its wobble on the grid.  .  is silence,  -  holds the note before (and its wobble).
//   notes: semitones, one per note, in turn.  cut (Hz, closed) · res · depth 0..1 (how far it opens) · grit 0..1 (drive).
//   0 = a plain held note (no wobble: deep sub).  shape: sine (wub) · down (opens hard, closes slowly) · up (yoy) · square (gated).
//   glide: seconds to slide from the note before.  key: 'F' (else the song's key(), else the source's own low note).
// key('E') — SUB, BAND and wob() are tuned to this key from here on, so they sit with chords().

export const VERBS = [
  'seq', 'p', 'hit', 'chords', 'slices', 'wob', 'set', 'mix', 'source', 'rule', 'mutate', 'every', 'bar',
  'noise', 'play', 'synth', 'tone', 'radio', 'say',
  'bpm', 'tempo', 'key', 'beat', 'wait', 'loop',
  'rand', 'choose', 'prob', 'euclidean', 'sine', 'log',
];

// key('F') · key('C#') · key('Bb') · key('E2'): the root in Hz at octave 1 (F1 = 43.65 Hz) unless an octave is given
const NOTE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export function keyHz(name) {
  const m = /^\s*([A-Ga-g])([#b]?)(-?\d)?\s*$/.exec(String(name));
  if (!m) throw new Error(`key: can't read "${name}" — use a note like 'F', 'C#', 'Bb' or 'E2'`);
  const semi = NOTE[m[1].toUpperCase()] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0), oct = m[3] != null ? +m[3] : 1;
  return 440 * Math.pow(2, (semi + (oct + 1) * 12 - 69) / 12);
}
const TUNED = new Set(['SUB', 'BAND']);
export const WOB_SHAPES = ['sine', 'down', 'up', 'square'];

export function compile(code) {
  // SyntaxError surfaces here, before anything is swapped in
  return new Function(...VERBS, '"use strict";\n' + code);
}

// mix() → MIX.* params (the same keys the MIXER shows)
const MIX_KEYS = { level: 'LEVEL', pan: 'PAN', mute: 'MUTE', solo: 'SOLO', room: 'ROOM', echo: 'ECHO', size: 'SIZE', fb: 'FB' };
export function mixKey(channel, field) {
  const ch = String(channel).toUpperCase(), f = MIX_KEYS[String(field).toLowerCase()];
  if (!f) throw new Error(`mix: unknown setting "${field}" — use ${Object.keys(MIX_KEYS).join(' ')}`);
  if (ch === 'MASTER') { if (f !== 'LEVEL') throw new Error('mix: MASTER only takes level'); return 'MIX.MASTER'; }
  if ((ch === 'ROOM' || ch === 'ECHO') && !['LEVEL', 'SIZE', 'FB'].includes(f)) throw new Error(`mix: ${ch} takes level${ch === 'ROOM' ? ' and size' : ' and fb'}`);
  return `MIX.${ch}.${f}`;
}

const GHOST = new Set(['GRAIN', 'HIT', 'CRACK', 'PINK', 'SCAN']);
const TOKEN = /^([+-]?\d+|[xXo]|[.\-~_])(?:\*(\d+))?(?:\?(\d*\.?\d+)?)?(?:\((\d+),(\d+)(?:,(-?\d+))?\))?$/;
const patCache = new Map();
// Pattern grammar (one string = one bar, or `bars` bars):
//   step   x X . 7 -12, with *N ratchet, ?P probability, (k,n[,r]) euclidean: x(3,8) = 8 steps, 3 hits
//   [a b]  several steps squeezed into one          <a b c>  one of them per bar, in turn
// A step is null (rest), an atom { vel, pitch, ratchet, prob, at:[start,len] }, { sub: [...] } or { alt: [...] }.
export function parsePattern(src) {
  if (Array.isArray(src)) src = src.map((v) => (v ? 'x' : '.')).join(' ');   // euclidean() arrays
  src = String(src);
  if (patCache.has(src)) return patCache.get(src);
  let i = 0;
  const fail = (msg) => { throw new Error(`${msg} in pattern '${src}'`); };
  const atom = (t, at) => {
    const m = TOKEN.exec(t);
    if (!m) fail(`bad step "${t}"`);
    const head = m[1];
    const one = '.-~_'.includes(head) ? null : {
      vel: head === 'X' ? 1 : 0.75,
      pitch: /\d/.test(head) ? parseInt(head, 10) : 0,
      ratchet: m[2] ? Math.max(1, Math.min(16, +m[2])) : 1,
      prob: t.includes('?') ? (m[3] != null ? +m[3] : 0.5) : 1,
      at,
    };
    if (!m[5]) return [one];
    const k = +m[4], n = Math.max(1, Math.min(64, +m[5])), r = +(m[6] || 0);   // x(3,8) → 8 steps
    const hit = (q) => (q * Math.min(k, n)) % n < Math.min(k, n);   // the Tidal / Bjorklund spread: x(3,8) = x . . x . . x .
    return Array.from({ length: n }, (_, q) => (hit((((q - r) % n) + n) % n) && one ? one : null));
  };
  const seq = (close) => {
    const out = [];
    while (i < src.length) {
      const c = src[i];
      if (/\s|\|/.test(c)) { i++; continue; }
      if (c === close) { i++; return out; }
      if (c === ']' || c === '>') fail(`unexpected "${c}"`);
      if (c === '[' || c === '<') {
        i++;
        const inner = seq(c === '[' ? ']' : '>');
        if (!inner.length) fail(`empty ${c}${c === '[' ? ']' : '>'}`);
        out.push(c === '[' ? { sub: inner } : { alt: inner });
        continue;
      }
      const start = i;
      while (i < src.length && !/[\s|[\]<>]/.test(src[i])) { if (src[i] === '(') { while (i < src.length && src[i] !== ')') i++; } i++; }
      out.push(...atom(src.slice(start, i), [start, i - start]));
    }
    if (close) fail(`missing "${close}"`);
    return out;
  };
  const steps = seq(null);
  patCache.set(src, steps);
  return steps;
}

function euclidean(steps, pulses) {
  const out = []; let bucket = 0;
  for (let i = 0; i < steps; i++) { bucket += pulses; if (bucket >= steps) { bucket -= steps; out.push(1); } else out.push(0); }
  return out;
}

// Run one cycle of a compiled program.
// env: { bar, bpm(), setBpm(n), log(msg), rot: {TARGET: n} }
// returns { events, steps, rules }   (event.pos is in 16th steps from the cycle start)
export function runCycle(fn, env) {
  const events = [], seqs = [], rules = [];
  let cur = 0, chordEnd = 0, rampEnd = 0, songHz = 0;
  const up = (s) => String(s).toUpperCase();
  const api = {
    seq(target, pattern, opts = {}) { const t = up(target), o = { ...opts }; if (o.key != null) { o.hz = keyHz(o.key); delete o.key; } else if (songHz && TUNED.has(t)) o.hz = songHz; seqs.push({ target: t, steps: parsePattern(pattern), src: String(pattern), opts: o }); },
    // key('E'): SUB, BAND and wob() play in this key from here on (as the chords do), instead of the source's own pitch
    key(name) { songHz = name == null || name === false ? 0 : keyHz(name); },
    // slices('0 1 2 3 …', { bars, of, fit, voice }) — play the source as a chopped break: each number
    // is a 16th slice of the sample, played on that step (re-pitched to the tempo unless fit: false)
    slices(pattern, opts = {}) { const { voice = 'HIT', ...o } = opts; seqs.push({ target: up(voice), steps: parsePattern(pattern), src: String(pattern), opts: { ...o, sliced: true } }); },
    chords(prog, opts = {}) {
      const list = [], psrc = String(prog);
      for (const m of psrc.matchAll(/[^\s|]+/g)) {
        const t = m[0];
        if ('-_~'.includes(t)) { if (list.length) list[list.length - 1].n++; }
        else { if (env.checkChord) env.checkChord(t); list.push({ name: t, n: 1, hl: [psrc, m.index, t.length] }); }
      }
      const per = Math.max(0.25, opts.bars || 1), rhythm = opts.rhythm ? parsePattern(opts.rhythm) : null;
      const { rhythm: _r, bars: _b, gate = rhythm ? 0.8 : 1, ...rest } = opts;
      let pos = cur;
      for (const c of list) {
        const span = c.n * per * 16;
        if (rhythm && rhythm.length) {
          const len = 16 / rhythm.length;
          for (let b = 0; b < span; b += 16) rhythm.forEach((tk, i) => { const tok = tk && (tk.alt ? tk.alt[0] : tk.sub ? tk.sub[0] : tk);
            if (!tok || b + i * len >= span || Math.random() >= tok.prob) return;
            events.push({ pos: pos + b + i * len, target: 'PAD', hl: c.hl, opts: { ...rest, chord: c.name, vel: tok.vel * (rest.vel ?? 1), pitch: tok.pitch + (rest.pitch || 0), steps: len * tok.ratchet ** -1 * gate * (rest.hold || 1) } });
          });
        } else events.push({ pos, target: 'PAD', hl: c.hl, opts: { vel: 0.8, ...rest, chord: c.name, steps: span * gate } });
        pos += span;
      }
      chordEnd = Math.max(chordEnd, pos);
    },
    wob(pattern, opts = {}) {
      const src = String(pattern), toks = [], notes = opts.notes != null ? String(opts.notes).split(/[\s|]+/).filter(Boolean).map(Number) : [0];
      if (notes.some((n) => !Number.isFinite(n))) throw new Error(`wob: notes are semitones, like '0 0 3 -2'`);
      for (const m of src.matchAll(/[^\s|]+/g)) {
        const t = m[0], hl = [src, m.index, t.length];
        if ('.~_'.includes(t)) toks.push({ rest: true });
        else if (t === '-') toks.push({ hold: true });
        else {
          const r = /^(\d+)(t?)$/i.exec(t);
          if (!r || ![0, 1, 2, 4, 8, 16, 32].includes(+r[1])) throw new Error(`wob: can't read "${t}" — use 1 2 4 8 16 32 (wobbles per bar), add t for triplets (8t), 0 for a plain held note, . for silence, - to hold`);
          toks.push({ cpb: +r[1] * (r[2] ? 1.5 : 1), hl });
        }
      }
      if (!toks.length) return;
      const bars = Math.max(0.25, opts.bars || 1), len = (bars * 16) / toks.length;
      const { notes: _n, bars: _b, key: kk, glide = 0, shape = 'sine', ...rest } = opts;
      const hz = kk != null ? keyHz(kk) : songHz;
      const sh = WOB_SHAPES.indexOf(String(shape).toLowerCase());
      if (sh < 0) throw new Error(`wob: shape is one of ${WOB_SHAPES.join(' ')}`);
      let k = 0, last = null;
      toks.forEach((tk, i) => {
        if (tk.hold) { if (last) last.opts.steps += len; return; }
        if (tk.rest) { last = null; return; }
        const pitch = notes[k++ % notes.length] + (rest.pitch || 0);
        const o = { vel: 0.85, ...rest, wob: tk.cpb, shape: sh, pitch, steps: len };
        if (hz) o.hz = hz;
        if (glide > 0 && last && last.opts.pitch !== pitch) { o.from = last.opts.pitch; o.glide = Math.min(1, +glide); }   // slide in from the note before
        last = { pos: cur + i * len, target: 'SUB', hl: tk.hl, opts: o };
        events.push(last);
      });
      chordEnd = Math.max(chordEnd, cur + bars * 16);
    },
    hit(target, opts = {}) { events.push({ pos: cur, target: up(target), opts }); },
    set(key, val) { events.push({ pos: cur, kind: 'set', key: String(key), val: +val }); },
    mix(channel, settings = {}, opts = {}) {
      const over = Math.max(1 / 16, opts.over || 1) * 16;   // in steps
      for (const [field, raw] of Object.entries(settings)) {
        const key = mixKey(channel, field);
        const num = (v) => (typeof v === 'boolean' ? (v ? 1 : 0) : +v);
        if (Array.isArray(raw) && raw.length === 2) {         // glide [from, to] across `over`
          const a = num(raw[0]), b = num(raw[1]), n = Math.max(1, Math.round(over));
          for (let i = 0; i <= n; i++) events.push({ pos: cur + Math.min(over - 0.01, (i * over) / n), kind: 'set', key, val: a + (b - a) * (i / n) });
          rampEnd = Math.max(rampEnd, cur + over);
        } else events.push({ pos: cur, kind: 'set', key, val: num(raw) });
      }
    },
    // applies when the program is (re)evaluated, so the SOURCE buttons still work afterwards
    // source('rain', 3) · source('rhodes', 2, ['vapor']) — sample tools as a list
    source(kind, seed = 1, fx = []) { if (env.fresh) events.push({ pos: cur, kind: 'source', src: kind, seed, fx }); },
    rule(kind, opts = {}) { rules.push(typeof kind === 'function' ? { kind: 'fn', fn: kind, ...opts } : { kind, ...opts }); },
    mutate(kind = 'rewire', opts = {}) { events.push({ pos: cur, kind: 'mutate', rule: { kind, ...opts } }); },
    every(n, f) { if (env.bar % n === 0) f(); },
    // --- original verbs (KIT voices + cursor timing) ---
    noise(type, opts) {
      const o = typeof type === 'object' ? { ...type } : { type: type || 'pink' };
      Object.assign(o, opts || {});
      events.push({ pos: cur, target: 'KIT', opts: { kind: 'noise', ...o } });
    },
    // radio() next line · radio(3) a line · radio('numbers') a scene · radio(x, { vol, clean, pitch })
    radio(line, opts = {}) {
      if (line && typeof line === 'object') { opts = line; line = undefined; }
      events.push({ pos: cur, target: 'RADIO', opts: { ...opts, line } });
    },
    // say('any words', { as: 'nightjar', vol, pitch, radio: true }) — a live voice (browser)
    say(text, opts = {}) {
      const { radio: onAir = false, ...rest } = opts;
      events.push({ pos: cur, target: 'RADIO', opts: { clean: !onAir, ...rest, text: String(text) } });
    },
    play(name) { events.push({ pos: cur, target: 'KIT', opts: { kind: 'drum', name } }); },
    synth(type, note, vel = 1) { events.push({ pos: cur, target: 'KIT', opts: { kind: 'synth', type, note, vel } }); },
    tone(freq, dur = 0.3) { events.push({ pos: cur, target: 'KIT', opts: { kind: 'tone', freq, dur } }); },
    bpm(n) { env.setBpm(n); },
    beat(b) { cur += b * 4; },
    wait(s) { cur += s * (env.bpm() / 60) * 4; },
    loop(n, f) { for (let i = 0; i < n; i++) f(i); },
    rand(a, b) { if (b === undefined) { b = a == null ? 1 : a; a = 0; } return a + Math.random() * (b - a); },
    choose(arr) { return arr[Math.floor(Math.random() * arr.length)]; },
    prob(p, f) { if (Math.random() < p) f(); },
    euclidean,
    sine(period = 8, lo = 0, hi = 1) { return lo + (hi - lo) * (0.5 + 0.5 * Math.sin((env.bar / period) * Math.PI * 2)); },
    log(...a) { env.log(a.join(' ')); },
  };
  api.p = api.seq; api.tempo = api.bpm;
  fn(...VERBS.map((v) => (v === 'bar' ? env.bar : api[v])));

  // cycle length: whole bars covering the cursor and the longest seq
  let bars = Math.max(1, Math.ceil(Math.max(cur, chordEnd, rampEnd - 1e-6) / 16 - 1e-9));
  for (const s of seqs) bars = Math.max(bars, s.opts.bars || 1);
  for (const e of events) if (e.kind !== 'set') bars = Math.max(bars, Math.floor(e.pos / 16 + 1e-9) + 1); // a line placed right at the end still sounds
  for (const s of seqs) {
    const n = s.steps.length; if (!n) continue;
    const span = (s.opts.bars || 1) * 16, len = span / n;
    const rot = ((env.rot[s.target] || 0) % n + n) % n;
    const dens = env.density ?? 0.5, ghost = GHOST.has(s.target), sl = s.opts.sliced;
    // one step (atom, [group] or <alternation>) over [pos, pos+w)
    const emit = (tok, pos, w, round) => {
      if (!tok) return;
      if (tok.alt) return emit(tok.alt[((round % tok.alt.length) + tok.alt.length) % tok.alt.length], pos, w, Math.floor(round / tok.alt.length));
      if (tok.sub) { const m = tok.sub.length; tok.sub.forEach((t, k) => emit(t, pos + (k * w) / m, w / m, round)); return; }
      if (Math.random() >= tok.prob) return;
      if (dens < 0.45 && tok.vel < 1 && Math.random() < (0.5 - dens) * 2) return;
      const hl = tok.at ? [s.src, tok.at[0], tok.at[1]] : undefined;
      for (let r = 0; r < tok.ratchet; r++) {
        events.push({
          pos: pos + (r * w) / tok.ratchet,
          target: s.target, hl,
          opts: sl
            ? { ...s.opts, slice: tok.pitch, vel: (tok.vel === 1 ? 1 : 0.9) * (s.opts.vel ?? 1) * (r ? 0.85 : 1), pitch: s.opts.pitch || 0, steps: w / tok.ratchet }
            : { ...s.opts, vel: tok.vel * (s.opts.vel ?? 1) * (r ? 0.85 : 1), pitch: tok.pitch + (s.opts.pitch || 0), steps: w / tok.ratchet },
        });
      }
    };
    for (let b = 0; b < bars; b += s.opts.bars || 1) {
      const round = Math.floor(((env.bar || 1) - 1 + b) / (s.opts.bars || 1));   // which turn of <a b>
      for (let i = 0; i < n; i++) {
        const tok = s.steps[(i + rot) % n];
        // DENSITY macro: above the middle adds soft ghost hits to texture voices, below it thins unaccented hits
        if (!tok) {
          if (sl) continue;
          if (ghost && dens > 0.55 && Math.random() < (dens - 0.5) * 0.7) events.push({ pos: b * 16 + i * len, target: s.target, opts: { ...s.opts, vel: 0.4 * (s.opts.vel ?? 1), pitch: s.opts.pitch || 0, steps: len } });
          continue;
        }
        emit(tok, b * 16 + i * len, len, round);
      }
    }
  }
  events.sort((a, b) => a.pos - b.pos);
  return { events, steps: bars * 16, rules };
}
