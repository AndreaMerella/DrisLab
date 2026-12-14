// NOISE — the original DrisLab noise instrument, ported to the plugin contract.
// Four colored-noise voices share the original macro engine
// (resonant filter + motion sweep + drive + envelope) and the XY performance pad.
import { noiseBuffers, driveCurve, clamp } from '../dsp.js';
import { dragValue, h } from '../ui/drag.js';

const VOICES = ['WHITE', 'PINK', 'BROWN', 'CRACK'];
const BUF = { WHITE: 'white', PINK: 'pink', BROWN: 'brown', CRACK: 'crackle' };

const CODE = `// NOISE — the original noise instrument, now pattern-driven
bpm(110)
seq('PINK',  'x . x? . | x . . x | x . x? . | x*2 . . .')
seq('BROWN', 'X . . . | . . . . | X . . . | . . . .')
seq('CRACK', euclidean(16, 7))
seq('WHITE', '. . . . | X . . . | . . . . | X . . x?0.3')
set('NOISE.cutoff', rand(400, 4000))

// the classic verbs still work on the KIT voice
loop(4, () => { prob(0.3, () => noise('crackle', { cutoff: 8000, release: 0.05 })); beat(1) })

rule('rewire', { every: 4, prob: 0.4 })
rule('nudge',  { every: 2, target: 'NOISE.res', range: [1, 20] })
`;

export default { id: 'noise', name: 'NOISE', create: (host) => new Noise(host) };

class Noise {
  constructor(host) {
    this.host = host; this.e = host.engine; this.c = host.engine.ctx; this.params = host.params;
    this.voices = VOICES; this.code = CODE;
    this.cables = [['WHITE', 'STUT'], ['PINK', 'DLY'], ['BROWN', 'FOLD'], ['CRACK', 'CRUSH'], ['STUT', 'OUT'], ['DLY', 'OUT'], ['FOLD', 'OUT'], ['CRUSH', 'OUT'], ['KIT', 'OUT']];
    this.outputs = Object.fromEntries(VOICES.map((v) => [v, this.c.createGain()]));
    this.s = { cutoff: 1200, res: 6, drive: 0.15, motion: 0.25, release: 0.3, level: 0.7 };
    const d = (k, min, max, x = {}) => this.params.define(`NOISE.${k}`, { get: () => this.s[k], set: (v) => (this.s[k] = v), min, max, def: this.s[k], ...x });
    d('cutoff', 40, 18000, { log: true }); d('res', 0.5, 28); d('drive', 0, 1); d('motion', 0, 1); d('release', 0.02, 2, { log: true }); d('level', 0, 1);
  }
  trigger(voice, time, o = {}) {
    const c = this.c, s = this.s, out = this.outputs[voice]; if (!out) return;
    const attack = 0.005, dur = attack + s.release + 0.05, cutoff = s.cutoff * Math.pow(2, (o.pitch || 0) / 12);
    const src = c.createBufferSource(); src.buffer = noiseBuffers(c)[BUF[voice]]; src.loop = true;
    src.playbackRate.value = (0.6 + Math.random() * 0.8) * Math.pow(2, this.e.driftCents() / 1200);
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = s.res;
    f.frequency.setValueAtTime(clamp(cutoff, 40, 18000), time);
    if (s.motion > 0.01) {
      f.frequency.exponentialRampToValueAtTime(clamp(cutoff * (1 + s.motion * 6), 60, 18000), time + attack + 0.001);
      f.frequency.exponentialRampToValueAtTime(clamp(cutoff, 40, 18000), time + dur);
    }
    let node = src.connect(f);
    if (s.drive > 0.01) { const w = c.createWaveShaper(); w.curve = driveCurve(s.drive); w.oversample = '2x'; node = node.connect(w); }
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, time); g.gain.exponentialRampToValueAtTime(Math.max(0.001, s.level * (o.vel ?? 0.8)), time + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    node.connect(g).connect(out);
    src.start(time, Math.random()); src.stop(time + dur + 0.05);
    this.host.flash(voice, time);
  }
  dig() { // mutation: re-voice the filter
    this.params.set('NOISE.cutoff', 80 * Math.pow(225, Math.random()));
    this.params.set('NOISE.res', 1 + Math.random() * 20);
    return `re-voice cutoff ${Math.round(this.s.cutoff)}Hz`;
  }
  getState() { return {}; }
  async setState() {}
  mount(root) {
    const P = this.params; this.offs = []; this.padEls = {};
    const macro = (k, f) => { const s = h('span'); this.offs.push(dragValue(s, P, `NOISE.${k}`, f)); return h('label', { class: 'macro' }, h('i', {}, k), s); };
    const xy = h('div', { class: 'xy', title: 'X = cutoff · Y = resonance · fires the selected color' });
    const dot = h('i'); xy.append(dot);
    const pads = h('div', { class: 'pads' });
    this.sel = 'PINK';
    VOICES.forEach((v, i) => {
      const pad = h('div', { class: 'pad', 'data-voice': v }, h('div', { class: 'pad-top' }, h('b', {}, v), h('kbd', {}, String(i + 1))));
      pad.addEventListener('pointerdown', () => { this.sel = v; Object.values(this.padEls).forEach((p) => p.classList.toggle('sel', p === pad)); this.e.resume(); this.trigger(v, this.c.currentTime + 0.005, { vel: 0.95 }); });
      pads.append(pad); this.padEls[v] = pad;
    });
    this.padEls.PINK.classList.add('sel');
    const play = (e) => {
      const r = xy.getBoundingClientRect(), x = clamp((e.clientX - r.left) / r.width, 0, 1), y = clamp(1 - (e.clientY - r.top) / r.height, 0, 1);
      P.set('NOISE.cutoff', 80 * Math.pow(18000 / 80, x)); P.set('NOISE.res', 1 + y * 24);
      dot.style.left = x * 100 + '%'; dot.style.top = (1 - y) * 100 + '%';
      this.e.resume(); this.trigger(this.sel, this.c.currentTime + 0.005, { vel: 0.9 });
    };
    xy.addEventListener('pointerdown', (e) => { xy.setPointerCapture(e.pointerId); play(e); });
    xy.addEventListener('pointermove', (e) => e.buttons && play(e));
    root.append(h('div', { class: 'noise-inst' },
      h('div', { class: 'srcbar' }, h('span', { class: 'lbl' }, 'MACROS'),
        macro('cutoff', (v) => (v | 0) + 'Hz'), macro('res', (v) => v.toFixed(1)), macro('drive', (v) => (v * 100 | 0) + ''),
        macro('motion', (v) => (v * 100 | 0) + ''), macro('release', (v) => (v * 1000 | 0) + 'ms'), macro('level', (v) => (v * 100 | 0) + '')),
      h('div', { class: 'noise-body' }, pads, xy)));
  }
  unmount() { (this.offs || []).forEach((f) => f()); this.padEls = null; }
  dispose() { this.unmount(); this.params.undefine('NOISE.'); VOICES.forEach((v) => this.outputs[v].disconnect()); }
}
