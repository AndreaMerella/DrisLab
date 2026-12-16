// Processing modules of the patch graph.
//   FOLD   wavefolder           (worklet, wet/dry)
//   CRUSH  bit + rate degrader  (worklet, wet/dry)
//   STUT   500 ms stutter/freeze (worklet; seq('STUT', …) gates it)
//   CHOP   tempo-synced slicer: 1/8 · 1/8T · 1/16 · 1/16T · 1/32, random drops
//   FILT   resonant LP/HP/BP with a bar-synced sweep or wobble (rate BAR … 1/32)
//   DLY    ping-pong delay, straight / triplet / dotted times, filtered feedback
//   VERB   smooth stereo reverb, size + damping
import { makeIR } from './dsp.js';

const f2 = (v) => v.toFixed(2).replace(/^0/, '');
export const CHOP_DIVS = [[2, '1/8'], [3, '1/8T'], [4, '1/16'], [6, '1/16T'], [8, '1/32']];
export const DLY_DIVS = [[1, '1/16'], [4 / 3, '1/8T'], [2, '1/8'], [8 / 3, '1/4T'], [3, '3/16'], [4, '1/4'], [6, '3/8'], [8, '1/2']];
const FILT_MODES = ['lowpass', 'highpass', 'bandpass'];
// FILT.rate: sweeps per bar. BAR is the original slow sweep (± 2 octaves around cut); the rest wobble
// up from cut (up to 4 octaves) and back, starting closed on the bar. Native fx.cpp mirrors this.
export const FILT_RATES = [[1, 'BAR'], [2, '1/2'], [4, '1/4'], [6, '1/4T'], [8, '1/8'], [12, '1/8T'], [16, '1/16'], [24, '1/16T'], [32, '1/32']];
export const filtDetune = (depth, cpb, barPos) => {
  const ph = barPos * cpb;
  return cpb <= 1 ? Math.sin(2 * Math.PI * ph) * depth * 2400 : depth * 4800 * (0.5 - 0.5 * Math.cos(2 * Math.PI * ph));
};

export function createFX(engine, params) {
  const c = engine.ctx;
  const now = () => c.currentTime;
  const ap = (node, name) => (node.parameters ? node.parameters.get(name) : null);
  const setAP = (node, name, v) => { const p = ap(node, name); if (p) p.setTargetAtTime(v, now(), 0.01); };
  const def = (key, get, set, min, max, d, extra = {}) => params.define(key, { get, set, min, max, def: d, ...extra });
  const mods = {};
  let bpm = 138;

  // FOLD
  const fold = engine.makeFX({ fold: 0.25, mix: 0.6 });
  const F = { amt: 0.25, mix: 0.6 };
  def('FOLD.amt', () => F.amt, (v) => { F.amt = v; setAP(fold, 'fold', v); }, 0, 1, 0.25);
  def('FOLD.mix', () => F.mix, (v) => { F.mix = v; setAP(fold, 'mix', v); }, 0, 1, 0.6);
  mods.FOLD = { id: 'FOLD', kind: 'fx', input: fold, output: fold, params: [{ key: 'FOLD.amt', label: 'amt', fmt: f2 }, { key: 'FOLD.mix', label: 'mix', fmt: f2 }] };

  // CRUSH
  const crush = engine.makeFX({ bits: 10, srDiv: 2, mix: 0.6 });
  const C = { bits: 10, sr: 2, mix: 0.6 };
  def('CRUSH.bits', () => C.bits, (v) => { C.bits = v; setAP(crush, 'bits', v); }, 1, 16, 10, { step: 0.5 });
  def('CRUSH.sr', () => C.sr, (v) => { C.sr = v; setAP(crush, 'srDiv', v); }, 1, 64, 2, { step: 1 });
  def('CRUSH.mix', () => C.mix, (v) => { C.mix = v; setAP(crush, 'mix', v); }, 0, 1, 0.6);
  mods.CRUSH = {
    id: 'CRUSH', kind: 'fx', input: crush, output: crush,
    params: [{ key: 'CRUSH.bits', label: 'bits', fmt: (v) => v.toFixed(1) }, { key: 'CRUSH.sr', label: 'sr÷', fmt: (v) => Math.round(v) }, { key: 'CRUSH.mix', label: 'mix', fmt: f2 }],
  };

  // STUT
  const stut = engine.makeFX({ stutLen: 125 });
  let stutLen = 125, hold = 0;
  def('STUT.len', () => stutLen, (v) => { stutLen = v; setAP(stut, 'stutLen', v); }, 5, 500, 125, { log: true });
  def('STUT.hold', () => hold, (v) => { hold = v >= 0.5 ? 1 : 0; setAP(stut, 'freeze', hold); }, 0, 1, 0, { step: 1 });
  mods.STUT = {
    id: 'STUT', kind: 'fx', input: stut, output: stut,
    params: [{ key: 'STUT.len', label: 'ms', fmt: (v) => Math.round(v) }, { key: 'STUT.hold', label: 'hold', fmt: (v) => (v ? 'ON' : 'off'), toggle: true }],
    gate(time, len) {
      const p = ap(stut, 'freeze'); if (!p) return;
      p.setValueAtTime(1, time);
      p.setValueAtTime(hold, time + Math.max(0.02, len));
    },
  };

  // CHOP — scheduled once per beat by main.js
  const chopIn = c.createGain(), chopG = c.createGain();
  chopIn.connect(chopG);
  const K = { div: 3, depth: 0, drop: 0.3, duty: 0.65 };
  def('CHOP.div', () => K.div, (v) => (K.div = v), 0, 4, 3, { step: 1 });
  def('CHOP.depth', () => K.depth, (v) => (K.depth = v), 0, 1, 0);
  def('CHOP.drop', () => K.drop, (v) => (K.drop = v), 0, 1, 0.3);
  def('CHOP.duty', () => K.duty, (v) => (K.duty = v), 0.1, 1, 0.65);
  mods.CHOP = {
    id: 'CHOP', kind: 'fx', input: chopIn, output: chopG,
    params: [{ key: 'CHOP.div', label: 'div', fmt: (v) => CHOP_DIVS[Math.round(v)][1] }, { key: 'CHOP.depth', label: 'depth', fmt: f2 },
      { key: 'CHOP.drop', label: 'drop', fmt: f2 }, { key: 'CHOP.duty', label: 'duty', fmt: f2 }],
    beat(time, dur) {
      const g = chopG.gain;
      if (K.depth < 0.01) { g.setTargetAtTime(1, time, 0.005); return; }
      const n = CHOP_DIVS[Math.round(K.div)][0], len = dur / n, low = 1 - K.depth;
      for (let k = 0; k < n; k++) {
        const t = time + k * len, cut = Math.random() < K.drop;
        g.setTargetAtTime(cut ? low : 1, t, 0.002);
        if (!cut && K.duty < 0.98) g.setTargetAtTime(low, t + len * K.duty, 0.004);
      }
    },
    reset() { chopG.gain.cancelScheduledValues(now()); chopG.gain.setTargetAtTime(1, now(), 0.01); },
  };

  // FILT — resonant filter whose cutoff moves in time with the bar: rate BAR is a slow sweep around cut;
  // faster rates wobble it open from cut and closed again, on the grid (main.js calls step() every 16th)
  const filt = c.createBiquadFilter();
  const R = { cut: 3200, res: 3, mode: 0, lfo: 0.3, rate: 0 };
  filt.frequency.value = R.cut; filt.Q.value = R.res;
  def('FILT.cut', () => R.cut, (v) => { R.cut = v; filt.frequency.setTargetAtTime(v, now(), 0.02); }, 40, 18000, 3200, { log: true });
  def('FILT.res', () => R.res, (v) => { R.res = v; filt.Q.setTargetAtTime(v, now(), 0.02); }, 0.5, 18, 3);
  def('FILT.mode', () => R.mode, (v) => { R.mode = v; filt.type = FILT_MODES[Math.round(v)]; }, 0, 2, 0, { step: 1 });
  def('FILT.lfo', () => R.lfo, (v) => { R.lfo = v; }, 0, 1, 0.3);
  def('FILT.rate', () => R.rate, (v) => { R.rate = v; }, 0, FILT_RATES.length - 1, 0, { step: 1 });
  let lastT = -1;
  mods.FILT = {
    id: 'FILT', kind: 'fx', input: filt, output: filt,
    params: [{ key: 'FILT.mode', label: 'mode', fmt: (v) => ['LP', 'HP', 'BP'][Math.round(v)] }, { key: 'FILT.cut', label: 'cut', fmt: (v) => (v >= 1000 ? (v / 1000).toFixed(1) + 'k' : Math.round(v)) },
      { key: 'FILT.res', label: 'res', fmt: (v) => v.toFixed(1) }, { key: 'FILT.lfo', label: 'sweep', fmt: f2 }, { key: 'FILT.rate', label: 'rate', fmt: (v) => FILT_RATES[Math.round(v)][1] }],
    step(time, dur, s16) {
      const d = filt.detune, cpb = FILT_RATES[Math.round(R.rate)][0], n = Math.max(2, Math.ceil(cpb));
      if (lastT < 0 || time > lastT + dur * 1.5) { d.cancelScheduledValues(time); d.setValueAtTime(filtDetune(R.lfo, cpb, s16 / 16), time); }
      for (let k = 1; k <= n; k++) d.linearRampToValueAtTime(filtDetune(R.lfo, cpb, (s16 + k / n) / 16), time + (k * dur) / n);
      lastT = time + dur;
    },
  };

  // DLY — ping-pong, filtered feedback
  const din = c.createGain(), dout = c.createGain(), mono = c.createGain();
  mono.channelCount = 1; mono.channelCountMode = 'explicit';
  const dL = c.createDelay(3), dR = c.createDelay(3), fb = c.createGain(), wet = c.createGain();
  const fhp = c.createBiquadFilter(), flp = c.createBiquadFilter();
  fhp.type = 'highpass'; fhp.frequency.value = 260; flp.type = 'lowpass'; flp.frequency.value = 4200;
  const merge = c.createChannelMerger(2);
  din.connect(dout); din.connect(mono).connect(dL); dL.connect(dR); dR.connect(fhp).connect(flp).connect(fb).connect(dL);
  dL.connect(merge, 0, 0); dR.connect(merge, 0, 1); merge.connect(wet).connect(dout);
  const D = { div: 1, fb: 0.4, wet: 0.35 };
  fb.gain.value = D.fb; wet.gain.value = D.wet;
  const syncDelay = () => {
    const t = Math.min(2.9, (60 / bpm / 4) * DLY_DIVS[Math.round(D.div)][0]);
    dL.delayTime.setTargetAtTime(t, now(), 0.03); dR.delayTime.setTargetAtTime(t, now(), 0.03);
  };
  def('DLY.div', () => D.div, (v) => { D.div = v; syncDelay(); }, 0, 7, 1, { step: 1 });
  def('DLY.fb', () => D.fb, (v) => { D.fb = v; fb.gain.setTargetAtTime(v, now(), 0.02); }, 0, 0.92, 0.4);
  def('DLY.wet', () => D.wet, (v) => { D.wet = v; wet.gain.setTargetAtTime(v, now(), 0.02); }, 0, 1, 0.35);
  mods.DLY = {
    id: 'DLY', kind: 'fx', input: din, output: dout,
    params: [{ key: 'DLY.div', label: 'time', fmt: (v) => DLY_DIVS[Math.round(v)][1] }, { key: 'DLY.fb', label: 'fb', fmt: f2 }, { key: 'DLY.wet', label: 'wet', fmt: f2 }],
    sync() { syncDelay(); },
  };

  // VERB — its own room, separate from the master SPACE send
  const vin = c.createGain(), vout = c.createGain(), vdry = c.createGain(), vwet = c.createGain();
  const conv = c.createConvolver(), vhp = c.createBiquadFilter();
  vhp.type = 'highpass'; vhp.frequency.value = 180;
  vin.connect(vdry).connect(vout); vin.connect(conv).connect(vhp).connect(vwet).connect(vout);
  const V = { mix: 0.4, size: 2.6, damp: 0.5 };
  const mixVerb = () => { vdry.gain.setTargetAtTime(Math.cos(V.mix * Math.PI / 2), now(), 0.02); vwet.gain.setTargetAtTime(Math.sin(V.mix * Math.PI / 2) * 1.2, now(), 0.02); };
  let irT = null;
  const buildIR = () => { clearTimeout(irT); irT = setTimeout(() => (conv.buffer = makeIR(c, V.size, V.damp, 0.012)), 120); };
  conv.buffer = makeIR(c, V.size, V.damp, 0.012); mixVerb();
  def('VERB.mix', () => V.mix, (v) => { V.mix = v; mixVerb(); }, 0, 1, 0.4);
  def('VERB.size', () => V.size, (v) => { V.size = v; buildIR(); }, 0.4, 8, 2.6, { log: true });
  def('VERB.damp', () => V.damp, (v) => { V.damp = v; buildIR(); }, 0, 1, 0.5);
  mods.VERB = {
    id: 'VERB', kind: 'fx', input: vin, output: vout,
    params: [{ key: 'VERB.mix', label: 'mix', fmt: f2 }, { key: 'VERB.size', label: 'size', fmt: (v) => v.toFixed(1) + 's' }, { key: 'VERB.damp', label: 'damp', fmt: f2 }],
  };

  mods.OUT = { id: 'OUT', kind: 'out', input: engine.bus, output: null, label: 'OUT ▸ MASTER' };
  mods.syncBpm = (b) => { bpm = b; mods.DLY.sync(); };
  mods.syncBpm(138);
  return mods;
}

// display / processing order (also the order chains are built in, so they stay acyclic)
export const FX_ORDER = ['FOLD', 'CRUSH', 'STUT', 'CHOP', 'FILT', 'DLY', 'VERB'];
