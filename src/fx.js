// Fixed processing modules of the patch graph. FOLD / STUT / CRUSH are each an
// instance of the inline 'dris-fx' worklet with one stage engaged; DLY is a
// tempo-synced feedback delay.

const f2 = (v) => v.toFixed(2).replace(/^0/, '');
export function createFX(engine, params) {
  const c = engine.ctx;
  const ap = (node, name) => (node.parameters ? node.parameters.get(name) : null);
  const setAP = (node, name, v) => { const p = ap(node, name); if (p) p.setTargetAtTime(v, c.currentTime, 0.01); };
  const mods = {};

  // FOLD — wavefolder
  const fold = engine.makeFX({ fold: 0.35 });
  let foldAmt = 0.35;
  params.define('FOLD.amt', { get: () => foldAmt, set: (v) => { foldAmt = v; setAP(fold, 'fold', v); }, min: 0, max: 1, def: 0.35 });
  mods.FOLD = { id: 'FOLD', kind: 'fx', input: fold, output: fold, params: [{ key: 'FOLD.amt', label: 'amt', fmt: f2 }] };

  // STUT — 500 ms micro-stutter / freeze buffer
  const stut = engine.makeFX({ stutLen: 125 });
  let stutLen = 125, hold = 0;
  params.define('STUT.len', { get: () => stutLen, set: (v) => { stutLen = v; setAP(stut, 'stutLen', v); }, min: 5, max: 500, def: 125, log: true });
  params.define('STUT.hold', { get: () => hold, set: (v) => { hold = v >= 0.5 ? 1 : 0; setAP(stut, 'freeze', hold); }, min: 0, max: 1, def: 0, step: 1 });
  mods.STUT = {
    id: 'STUT', kind: 'fx', input: stut, output: stut,
    params: [{ key: 'STUT.len', label: 'ms', fmt: (v) => Math.round(v) }, { key: 'STUT.hold', label: 'hold', fmt: (v) => (v ? 'ON' : 'off'), toggle: true }],
    // gate the freeze from patterns: seq('STUT', ...)
    gate(time, len) {
      const p = ap(stut, 'freeze'); if (!p) return;
      p.setValueAtTime(1, time);
      p.setValueAtTime(hold, time + Math.max(0.02, len));
    },
  };

  // CRUSH — bit depth + sample-rate degrader
  const crush = engine.makeFX({ bits: 8, srDiv: 3 });
  let bits = 8, sr = 3;
  params.define('CRUSH.bits', { get: () => bits, set: (v) => { bits = v; setAP(crush, 'bits', v); }, min: 1, max: 16, def: 8, step: 0.5 });
  params.define('CRUSH.sr', { get: () => sr, set: (v) => { sr = v; setAP(crush, 'srDiv', v); }, min: 1, max: 64, def: 3, step: 1 });
  mods.CRUSH = {
    id: 'CRUSH', kind: 'fx', input: crush, output: crush,
    params: [{ key: 'CRUSH.bits', label: 'bits', fmt: (v) => v.toFixed(1) }, { key: 'CRUSH.sr', label: 'sr÷', fmt: (v) => Math.round(v) }],
  };

  // DLY — synced feedback delay
  const din = c.createGain(), dout = c.createGain(), dl = c.createDelay(2), fb = c.createGain(), wet = c.createGain();
  din.connect(dout); din.connect(dl); dl.connect(fb).connect(dl); dl.connect(wet).connect(dout);
  let dfb = 0.45, dwet = 0.6, div = 3; // in 16ths
  fb.gain.value = dfb; wet.gain.value = dwet;
  const syncDelay = (bpm) => dl.delayTime.setTargetAtTime(Math.min(1.9, (60 / bpm / 4) * div), c.currentTime, 0.05);
  params.define('DLY.fb', { get: () => dfb, set: (v) => { dfb = v; fb.gain.setTargetAtTime(v, c.currentTime, 0.02); }, min: 0, max: 0.95, def: 0.45 });
  params.define('DLY.wet', { get: () => dwet, set: (v) => { dwet = v; wet.gain.setTargetAtTime(v, c.currentTime, 0.02); }, min: 0, max: 1, def: 0.6 });
  params.define('DLY.div', { get: () => div, set: (v) => { div = v; syncDelay(mods.DLY.bpm || 138); }, min: 1, max: 16, def: 3, step: 1 });
  mods.DLY = {
    id: 'DLY', kind: 'fx', input: din, output: dout, bpm: 138,
    params: [{ key: 'DLY.div', label: '16th', fmt: (v) => Math.round(v) }, { key: 'DLY.fb', label: 'fb', fmt: f2 }, { key: 'DLY.wet', label: 'wet', fmt: f2 }],
    sync(bpm) { this.bpm = bpm; syncDelay(bpm); },
  };
  mods.DLY.sync(138);

  mods.OUT = { id: 'OUT', kind: 'out', input: engine.bus, output: null, label: 'OUT ▸ MASTER' };
  return mods;
}
