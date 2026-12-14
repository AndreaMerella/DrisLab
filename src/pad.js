// PAD — the chord engine. One patchable source node ('PAD' in the graph).
//
//   chords('Am9 Fmaj7 Cmaj9 G', { style: 'pad', bars: 2 })
//
// Chord names: root (C, F#, Bb…) + quality, optional /bass:
//   (none) m  maj7 m7 7  maj9 m9 9  6 m6 69  sus2 sus4 7sus4  add9 madd9  m11  dim m7b5 aug
// Styles: pad (warm detuned saws) · keys (electric piano) · stab (short + plucky)
//         glass (soft bells) · choir (formant voices)
// Voicing is automatic: each chord picks the inversion closest to the last one,
// so progressions move smoothly instead of jumping around.
import { midiToFreq, clamp } from './dsp.js';

export const STYLES = ['pad', 'keys', 'stab', 'glass', 'choir'];
const Q = {
  '': [0, 4, 7], M: [0, 4, 7], maj: [0, 4, 7], m: [0, 3, 7], min: [0, 3, 7],
  maj7: [0, 4, 7, 11], M7: [0, 4, 7, 11], m7: [0, 3, 7, 10], 7: [0, 4, 7, 10],
  maj9: [0, 4, 7, 11, 14], M9: [0, 4, 7, 11, 14], m9: [0, 3, 7, 10, 14], 9: [0, 4, 7, 10, 14],
  6: [0, 4, 7, 9], m6: [0, 3, 7, 9], 69: [0, 4, 7, 9, 14],
  sus2: [0, 2, 7], sus4: [0, 5, 7], sus: [0, 5, 7], '7sus4': [0, 5, 7, 10],
  add9: [0, 4, 7, 14], madd9: [0, 3, 7, 14], m11: [0, 3, 7, 10, 14, 17], maj7s11: [0, 4, 7, 11, 18],
  dim: [0, 3, 6], m7b5: [0, 3, 6, 10], aug: [0, 4, 8], 5: [0, 7, 12],
};
const ROOT = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

export function parseChord(name) {
  const m = /^([A-G])([#b]?)([^/]*)(?:\/([A-G][#b]?))?$/.exec(String(name).trim());
  if (!m) throw new Error(`can't read chord "${name}" — try Am9, Fmaj7, C, G7, Dsus2`);
  const q = m[3].replace('#11', 's11');
  if (!(q in Q)) throw new Error(`unknown chord type "${m[3]}" in "${name}" — try m, maj7, m7, 7, m9, maj9, sus2, add9`);
  const pc = (r, acc) => (ROOT[r] + (acc === '#' ? 1 : acc === 'b' ? -1 : 0) + 12) % 12;
  const root = pc(m[1], m[2]);
  return { root, iv: Q[q], bass: m[4] ? pc(m[4][0], m[4][1]) : root };
}

export function createPad(engine, params) {
  const c = engine.ctx;
  const out = c.createGain();
  const S = { vol: 0.8, cut: 2600, attack: 0.6, release: 1.6, width: 0.35, oct: 4, style: 0 };
  out.gain.value = S.vol;
  const def = (k, min, max, extra = {}) => params.define('PAD.' + k, {
    get: () => S[k], set: (v) => { S[k] = v; if (k === 'vol') out.gain.setTargetAtTime(v, c.currentTime, 0.03); }, min, max, def: S[k], ...extra,
  });
  def('vol', 0, 1.5); def('cut', 200, 12000, { log: true }); def('attack', 0.003, 4, { log: true });
  def('release', 0.05, 6, { log: true }); def('width', 0, 1); def('oct', 2, 6, { step: 1 }); def('style', 0, STYLES.length - 1, { step: 1 });

  const panL = c.createStereoPanner(), panR = c.createStereoPanner();
  panL.connect(out); panR.connect(out);
  const live = new Set();
  let last = null, current = 'Am9';

  function voice(chord, oct) {
    const { root, iv } = chord;
    const base = 12 * (oct + 1) + root;
    const target = last ?? (12 * (oct + 1) + 5);
    let best = null;
    for (let inv = 0; inv < iv.length; inv++) {
      for (const sh of [-12, 0, 12]) {
        const notes = iv.map((x, i) => base + x + (i < inv ? 12 : 0) + sh).sort((a, b) => a - b);
        const mean = notes.reduce((a, b) => a + b, 0) / notes.length;
        const cost = Math.abs(mean - target) + (notes[notes.length - 1] - notes[0] > 19 ? 3 : 0);
        if (!best || cost < best.cost) best = { notes, mean, cost };
      }
    }
    last = best.mean;
    return best.notes;
  }

  // one note: returns the gain node that carries it (enveloped)
  function note(style, f, t, dur, vel, i, n, o) {
    const env = c.createGain(), pan = i % 2 ? panR : panL;
    const a = o.attack ?? (style === 'pad' || style === 'choir' ? S.attack : style === 'keys' ? 0.004 : 0.002);
    const rel = o.release ?? S.release;
    const peak = (vel * 0.5) / Math.sqrt(n);
    const end = t + dur;
    const kill = (x) => { x.stop(end + rel * 1.5 + 0.1); };
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.5;
    const cut = (o.cut ?? S.cut) * (0.7 + vel * 0.4);
    lp.frequency.value = clamp(cut, 120, 16000);
    lp.connect(env).connect(pan);
    const det = S.width * 14;
    if (style === 'pad' || style === 'choir') {
      const g = c.createGain(); g.gain.value = style === 'choir' ? 0.5 : 0.33;
      for (const d of [-det, det * 0.3, det]) {
        const s = c.createOscillator(); s.type = 'sawtooth'; s.frequency.value = f; s.detune.value = d + engine.driftCents();
        s.connect(g); s.start(t); kill(s);
      }
      const tri = c.createOscillator(); tri.type = 'triangle'; tri.frequency.value = f / 2; const tg = c.createGain(); tg.gain.value = 0.35;
      tri.connect(tg).connect(lp); tri.start(t); kill(tri);
      if (style === 'choir') { // two vowel formants ('ah' drifting to 'oh')
        for (const [f1, f2, gain] of [[760, 560, 1], [1150, 880, 0.55], [2500, 2400, 0.15]]) {
          const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 5;
          bp.frequency.setValueAtTime(f1, t); bp.frequency.linearRampToValueAtTime(f2, end + rel);
          const bg = c.createGain(); bg.gain.value = gain * 2.2;
          g.connect(bp).connect(bg).connect(lp);
        }
      } else g.connect(lp);
      lp.frequency.setValueAtTime(lp.frequency.value * 0.5, t);
      lp.frequency.linearRampToValueAtTime(lp.frequency.value, t + Math.max(0.05, a * 1.5));
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(peak, t + a);
      env.gain.setValueAtTime(peak, Math.max(t + a, end));
      env.gain.setTargetAtTime(0.0001, Math.max(t + a, end), rel / 3);
    } else if (style === 'keys') { // FM electric piano: soft bell attack, warm body
      const car = c.createOscillator(), mod = c.createOscillator(), mg = c.createGain();
      car.frequency.value = f; mod.frequency.value = f; car.detune.value = mod.detune.value = engine.driftCents();
      mg.gain.setValueAtTime(f * 1.6 * vel, t); mg.gain.setTargetAtTime(f * 0.15, t, 0.25);
      mod.connect(mg).connect(car.frequency);
      const tine = c.createOscillator(), tg = c.createGain(); tine.frequency.value = f * 7.02;
      tg.gain.setValueAtTime(0.06 * vel, t); tg.gain.setTargetAtTime(0, t, 0.02);
      car.connect(lp); tine.connect(tg).connect(lp);
      for (const x of [car, mod, tine]) { x.start(t); kill(x); }
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(peak * 1.4, t + a);
      env.gain.setTargetAtTime(peak * 0.5, t + a, 0.5);
      env.gain.setTargetAtTime(0.0001, end, rel / 4);
    } else if (style === 'stab') {
      const g = c.createGain(); g.gain.value = 0.45;
      for (const [type, d] of [['sawtooth', -det], ['square', det]]) {
        const s = c.createOscillator(); s.type = type; s.frequency.value = f; s.detune.value = d; s.connect(g); s.start(t); kill(s);
      }
      g.connect(lp);
      lp.frequency.setValueAtTime(clamp(cut * 2.2, 200, 16000), t); lp.frequency.setTargetAtTime(clamp(cut * 0.4, 120, 16000), t, 0.06);
      env.gain.setValueAtTime(0.0001, t); env.gain.linearRampToValueAtTime(peak * 1.2, t + a);
      env.gain.setTargetAtTime(0.0001, t + a, Math.min(dur, 0.3) / 2.5);
    } else { // glass
      for (const [ratio, g0, dk] of [[1, 1, 1], [2.0, 0.22, 0.6], [3.01, 0.12, 0.35], [5.4, 0.05, 0.2]]) {
        const s = c.createOscillator(), sg = c.createGain(); s.frequency.value = f * ratio; s.detune.value = engine.driftCents();
        sg.gain.setValueAtTime(g0, t); sg.gain.setTargetAtTime(0, t, (0.8 + rel * 0.4) * dk);
        s.connect(sg).connect(lp); s.start(t); kill(s);
      }
      env.gain.setValueAtTime(0.0001, t); env.gain.linearRampToValueAtTime(peak * 1.3, t + a);
      env.gain.setTargetAtTime(0.0001, end + 0.4, rel / 2);
    }
    const item = { env, end: end + rel * 1.5 };
    live.add(item); setTimeout(() => live.delete(item), (end + rel * 1.5 - c.currentTime) * 1000 + 200);
  }

  function bass(pc, t, dur, vel) {
    const f = midiToFreq(36 + pc) * Math.pow(2, engine.driftCents() / 1200);
    const o = c.createOscillator(), o2 = c.createOscillator(), g = c.createGain(), lp = c.createBiquadFilter();
    o.type = 'sine'; o2.type = 'triangle'; o.frequency.value = f; o2.frequency.value = f;
    lp.type = 'lowpass'; lp.frequency.value = 420;
    const g2 = c.createGain(); g2.gain.value = 0.3;
    o.connect(g); o2.connect(g2).connect(g); g.connect(lp).connect(out);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vel * 0.55, t + 0.02);
    g.gain.setValueAtTime(vel * 0.55, t + dur * 0.9); g.gain.setTargetAtTime(0.0001, t + dur * 0.9, 0.08);
    o.start(t); o2.start(t); o.stop(t + dur + 0.6); o2.stop(t + dur + 0.6);
    const item = { env: g, end: t + dur + 0.6 }; live.add(item); setTimeout(() => live.delete(item), (t + dur + 0.6 - c.currentTime) * 1000 + 200);
  }

  return {
    output: out,
    get current() { return current; },
    // opts: { chord, style, oct, dur(sec), vel, pitch, bass, cut, attack, release }
    trigger(t, o = {}) {
      const name = o.chord || current; current = name;
      const ch = parseChord(name);
      const style = String(o.style ?? STYLES[Math.round(S.style)]).toLowerCase();
      if (!STYLES.includes(style)) throw new Error(`no chord style "${style}" — try ${STYLES.join(' ')}`);
      const dur = Math.max(0.05, o.dur || 1), vel = o.vel ?? 0.8, tr = o.pitch || 0;
      const notes = voice(ch, o.oct ?? Math.round(S.oct));
      notes.forEach((m, i) => note(style, midiToFreq(m + tr) * Math.pow(2, engine.driftCents() / 1200), t + (style === 'keys' ? i * 0.006 : 0), dur, vel, i, notes.length, o));
      if (o.bass) bass((ch.bass + tr + 120) % 12, t, dur, vel);
    },
    check(name) { parseChord(name); },
    // fade everything out (transport stop)
    hush(t = c.currentTime) {
      for (const it of live) { const g = it.env.gain; if (g.cancelAndHoldAtTime) g.cancelAndHoldAtTime(t); else g.cancelScheduledValues(t); g.setTargetAtTime(0.0001, t, 0.12); }
      last = null;
    },
  };
}
