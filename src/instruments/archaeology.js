// SINGLE-SAMPLE SPECTRAL ARCHAEOLOGY
// One source — an uploaded file or an offline-synthesized HUM / GLITCH / FAN —
// is analysed (onsets + spectral peaks) and carved into four voices:
//   HIT   transient slice, high-passed, snapped to detected onsets
//   SUB   looped low segment, pitched down, low-passed + driven
//   BAND  slice pushed through a resonant band carved at a detected spectral peak
//   GRAIN windowed micro-grains sprayed around a dig point
import { rng, normalize, fft, HANN, clamp, driveCurve } from '../dsp.js';
import { dragValue, h } from '../ui/drag.js';
import { chains } from '../chains.js';

const SR = 44100, LEN_S = 4;
const VOICES = ['HIT', 'SUB', 'BAND', 'GRAIN'];
const TAU = Math.PI * 2;

// ---------- offline sources (seeded, deterministic) ----------
const SOURCES = {
  hum(r, d) { // mains hum, transformer buzz, relay clicks
    const ph = Array.from({ length: 13 }, () => r() * TAU);
    for (let i = 0; i < d.length; i++) {
      const t = i / SR; let s = 0;
      for (let k = 1; k <= 12; k++) s += ((k % 2 ? 1 : 0.35) / Math.pow(k, 0.8)) * Math.sin(TAU * 50 * k * t + ph[k]);
      s *= 0.22 * (1 + 0.35 * Math.sin(TAU * 0.31 * t));
      s += Math.sign(Math.sin(TAU * 100 * t + ph[0])) * 0.035 * (1 + Math.sin(TAU * 0.07 * t));
      d[i] = s + (r() * 2 - 1) * 0.012;
    }
    for (let k = 0; k < 6; k++) {
      const T = Math.floor(r() * (d.length - 4000)), ring = 1200 + r() * 2400;
      for (let j = 0; j < 4000; j++) d[T + j] += (r() * 2 - 1) * Math.exp(-j / 70) * 0.9 + Math.sin((TAU * ring * j) / SR) * Math.exp(-j / 420) * 0.5;
    }
  },
  glitch(r, d) { // digital failure: sweeps, S&H noise, chirps, click trains, dropouts
    let i = 0;
    while (i < d.length) {
      const L = Math.floor((0.015 + r() * 0.3) * SR), kind = Math.floor(r() * 6);
      const f0 = 80 * Math.pow(2, r() * 7), amp = 0.3 + r() * 0.7, step = Math.floor(8 + f0 / 40);
      const click = Math.floor(SR / (20 + f0 / 10));
      let ph = 0, hold = 0;
      for (let j = 0; j < L && i + j < d.length; j++) {
        const t = j / SR; let s = 0;
        if (kind === 0) { ph += (TAU * f0 * Math.pow(8, j / L)) / SR; s = Math.round(Math.sin(ph) * 4) / 4; }
        else if (kind === 1) { if (j % step === 0) hold = r() * 2 - 1; s = hold; }
        else if (kind === 2) s = (r() * 2 - 1) * 0.004;
        else if (kind === 3) { ph += f0 / SR; s = (ph % 1 < 0.5 ? 1 : -1) * Math.exp(-t * 12); }
        else if (kind === 4) s = j % click < 3 ? 1 : 0;
        else { ph += (TAU * f0) / SR; s = (Math.round(Math.sin(ph) * 3) / 3) * (1 - j / L); }
        d[i + j] = s * amp;
      }
      i += L;
    }
  },
  fan(r, d) { // brown air, 7-blade pass tone with rpm drift, bearing whine, rattle
    let b = 0, ph = 0, rot = 0; const base = 24 + r() * 10;
    for (let i = 0; i < d.length; i++) {
      const t = i / SR;
      const rpm = base + 1.8 * Math.sin(TAU * 0.05 * t) + 0.6 * Math.sin(TAU * 0.31 * t);
      b = (b + 0.02 * (r() * 2 - 1)) / 1.02;
      ph += (TAU * rpm * 7) / SR; rot += (TAU * rpm) / SR;
      let s = b * 2.1 + 0.18 * Math.sin(ph) + 0.09 * Math.sin(2 * ph + 0.3) + 0.05 * Math.sin(3 * ph + 1.1);
      s *= 1 + 0.25 * Math.sin(rot);
      s += 0.02 * Math.sin(TAU * 3170 * t + 3 * Math.sin(TAU * 0.4 * t));
      if (Math.sin(rot * 3) > 0.985) s += (r() * 2 - 1) * 0.25;
      d[i] = s;
    }
  },
  break(r, d) { // 2-bar synthesized breakbeat at 120 bpm (16th = 0.125 s)
    const st = 0.125 * SR, hit = (at, fn, len) => { for (let j = 0; j < len && at + j < d.length; j++) d[at + j] += fn(j / SR, j); };
    const kick = (a) => hit(a, (t) => Math.sin(TAU * (45 * t + (105 / 22) * (1 - Math.exp(-t * 22)))) * Math.exp(-t * 7) * 0.95, SR * 0.4);
    const snare = (a, g = 1) => hit(a, (t) => ((r() * 2 - 1) * 0.7 + Math.sin(TAU * 190 * t) * 0.5) * Math.exp(-t * 18) * g, SR * 0.25);
    let hp = 0;
    const hat = (a, g, open) => hit(a, (t) => { const n = r() * 2 - 1, y = n - hp; hp = n; return y * Math.exp(-t * (open ? 14 : 60)) * 0.35 * g; }, SR * (open ? 0.25 : 0.06));
    const kicks = [0, 10, 16, 26].concat(r() < 0.5 ? [7] : [23]);
    for (let i = 0; i < 32; i++) {
      const at = Math.floor(i * st + (i % 2 ? st * 0.08 : 0)); // a little swing
      if (kicks.includes(i)) kick(at);
      if (i % 8 === 4) snare(at);
      else if (r() < 0.12) snare(at, 0.25);           // ghost notes
      if (i % 2 === 0) hat(at, i % 4 ? 0.6 : 1, r() < 0.08); else if (r() < 0.35) hat(at, 0.3);
    }
  },
  chord(r, d) { // detuned minor-9 saw pad with slow swell and dust
    const root = 41.2 * Math.pow(2, Math.floor(r() * 7) / 12), iv = [0, 12, 15, 19, 22, 26];
    const voices = iv.flatMap((s) => [-7, 0, 6].map((c) => ({ f: root * Math.pow(2, (s + c / 100) / 12), ph: r() })));
    let lp = 0;
    for (let i = 0; i < d.length; i++) {
      const t = i / SR; let s = 0;
      for (const v of voices) { v.ph = (v.ph + v.f / SR) % 1; s += v.ph * 2 - 1; }
      const cut = 0.04 + 0.03 * Math.sin(TAU * 0.25 * t);
      lp += cut * (s / voices.length - lp);
      d[i] = lp * Math.min(1, t / 0.6) * (0.85 + 0.15 * Math.sin(TAU * 0.5 * t)) + (r() < 0.0006 ? (r() * 2 - 1) * 0.3 : 0);
    }
  },
  metal(r, d) { // FM bells and clangs
    const n = 6 + Math.floor(r() * 5);
    for (let k = 0; k < n; k++) {
      const at = Math.floor(r() * (d.length - SR)), f = 180 * Math.pow(2, Math.floor(r() * 24) / 12);
      const ratio = [1.4, 2.76, 3.5, 1.99][Math.floor(r() * 4)], idx = 2 + r() * 6, dec = 1.5 + r() * 4, g = 0.3 + r() * 0.5;
      for (let j = 0; j < SR * 1.2 && at + j < d.length; j++) {
        const t = j / SR, e = Math.exp(-t * dec);
        d[at + j] += Math.sin(TAU * f * t + idx * e * Math.sin(TAU * f * ratio * t)) * e * g;
      }
    }
  },
};

// ---------- analysis ----------
function analyze(buf) {
  const d = buf.getChannelData(0), n = d.length, sr = buf.sampleRate;
  // onsets: positive energy flux over 512-sample frames
  const F = 512, frames = Math.floor(n / F), e = new Float32Array(frames);
  for (let f = 0; f < frames; f++) { let s = 0; for (let j = 0; j < F; j++) s += d[f * F + j] ** 2; e[f] = Math.sqrt(s / F); }
  const flux = [...e].map((v, f) => ({ f, v: f ? Math.max(0, v - e[f - 1]) : 0 })).sort((a, b) => b.v - a.v);
  const onsets = [];
  for (const c of flux) { if (onsets.length >= 16) break; if (onsets.every((o) => Math.abs(o - c.f) > 6)) onsets.push(c.f); }
  const med = [...e].sort((a, b) => a - b)[Math.floor(frames / 2)] || 0;
  const loud = []; e.forEach((v, f) => v > med && loud.push(f / frames));
  // spectrum: averaged 4096 FFT magnitudes
  const N = 4096, K = Math.max(1, Math.min(16, Math.floor(n / N))), avg = new Float32Array(N / 2);
  const re = new Float32Array(N), im = new Float32Array(N);
  for (let k = 0; k < K; k++) {
    const off = K > 1 ? Math.floor(((n - N) * k) / (K - 1)) : 0;
    for (let j = 0; j < N; j++) { re[j] = (d[off + j] || 0) * (0.5 - 0.5 * Math.cos((TAU * j) / (N - 1))); im[j] = 0; }
    fft(re, im);
    for (let b = 0; b < N / 2; b++) avg[b] += Math.hypot(re[b], im[b]);
  }
  const hz = (b) => (b * sr) / N;
  const cands = [];
  for (let b = 3; b < N / 2 - 1; b++) {
    const f = hz(b);
    if (f < 45 || f > 9000) continue;
    if (avg[b] > avg[b - 1] && avg[b] >= avg[b + 1]) cands.push({ f, m: avg[b] });
  }
  cands.sort((a, b) => b.m - a.m);
  const peaks = [];
  for (const c of cands) { if (peaks.length >= 8) break; if (peaks.every((p) => Math.abs(Math.log2(p.f / c.f)) > 1 / 6)) peaks.push(c); }
  while (peaks.length < 8) peaks.push({ f: 220 * 2 ** peaks.length, m: 0 });
  // log-binned spectrum for display (40 Hz .. 16 kHz)
  const spec = new Float32Array(160);
  for (let i = 0; i < 160; i++) {
    const f0 = 40 * Math.pow(400, i / 160), f1 = 40 * Math.pow(400, (i + 1) / 160);
    let m = 0, c = 0;
    for (let b = Math.floor((f0 * N) / sr); b <= Math.ceil((f1 * N) / sr) && b < N / 2; b++) { m = Math.max(m, avg[b]); c++; }
    spec[i] = c ? 20 * Math.log10(m / K + 1e-9) : -120;
  }
  return { onsets: onsets.map((f) => f / frames).sort((a, b) => a - b), loud, peaks, spec };
}

// ---------- base64 PCM16 helpers for .DRIS ----------
function toB64(f32) {
  const i16 = new Int16Array(f32.length);
  for (let i = 0; i < f32.length; i++) i16[i] = clamp(f32[i], -1, 1) * 32767;
  const u8 = new Uint8Array(i16.buffer); let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
}
function fromB64(b64) {
  const s = atob(b64), u8 = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i);
  const i16 = new Int16Array(u8.buffer), f = new Float32Array(i16.length);
  for (let i = 0; i < i16.length; i++) f[i] = i16[i] / 32767;
  return f;
}

const DEFAULT_CODE = `// SPECTRAL ARCHAEOLOGY — pick a PRESET or hit RANDOM (top right), or edit + Ctrl/Cmd+Enter
// x hit · X accent · . rest · x*3 triplet roll · x?0.6 chance · 7 / -5 pitch · 12 steps = triplets
bpm(138)

seq('SUB',   'X . . . | . . . . | X . . x? | . . . .')
seq('HIT',   '. . . . | X . . . | . . . . | X . x*3 .')
seq('GRAIN', 'x x x | x x? x | x x x | x x*3 x')
seq('BAND',  '. . 7 . | . . . 3 | . 5 . . | 10 . . .')
seq('STUT',  '. . . . | . . . . | . . . . | . . x .')

every(4, () => set('BAND.peak', choose([0, 1, 2])))
rule('nudge', { every: 2, target: 'FILT.cut', range: [800, 9000] })
rule('dig',   { every: 8, voice: 'GRAIN' })
`;

export default {
  id: 'archaeology',
  name: 'SPECTRAL ARCHAEOLOGY',
  create(host) { return new Archaeology(host); },
};

class Archaeology {
  constructor(host) {
    this.host = host;
    const { engine, params } = host, c = engine.ctx;
    this.c = c; this.e = engine; this.params = params;
    this.voices = VOICES;
    this.code = DEFAULT_CODE;
    this.cables = chains({ SUB: [], HIT: ['CRUSH', 'VERB'], BAND: ['DLY', 'VERB'], GRAIN: ['STUT', 'CHOP', 'FILT', 'VERB'] });
    this.outputs = {};
    for (const v of VOICES) { this.outputs[v] = c.createGain(); }
    this.flash = {}; this.sel = 'HIT';
    this.source = { kind: 'hum', seed: 7, name: 'HUM #7' };
    this.v = {
      HIT: { pos: 0.1, len: 0.09, tone: 900, pitch: 0 },
      SUB: { pos: 0.3, len: 0.8, cut: 140, pitch: -12 },
      BAND: { pos: 0.5, len: 0.35, peak: 0, q: 18, pitch: 0 },
      GRAIN: { pos: 0.7, spray: 0.3, dens: 5, size: 0.06, pitch: 0 },
    };
    const def = (k, spec) => params.define(k, spec);
    const P = (voice, key, min, max, extra = {}) => def(`${voice}.${key}`, {
      get: () => this.v[voice][key], set: (val) => { this.v[voice][key] = val; this.dirty = true; }, min, max, def: this.v[voice][key], ...extra,
    });
    for (const v of VOICES) { P(v, 'pos', 0, 1); P(v, 'pitch', -36, 24, { step: 1 }); }
    P('HIT', 'len', 0.01, 0.4, { log: true }); P('HIT', 'tone', 40, 8000, { log: true });
    P('SUB', 'len', 0.1, 2.5, { log: true }); P('SUB', 'cut', 40, 600, { log: true });
    P('BAND', 'len', 0.04, 1.5, { log: true }); P('BAND', 'peak', 0, 7, { step: 1 }); P('BAND', 'q', 1, 60, { log: true });
    P('GRAIN', 'spray', 0, 1); P('GRAIN', 'dens', 1, 16, { step: 1 }); P('GRAIN', 'size', 0.005, 0.15, { log: true });
    this.synth('hum', 7);
  }

  // ---------- sources ----------
  synth(kind, seed) {
    const buf = this.c.createBuffer(1, SR * LEN_S, SR);
    SOURCES[kind](rng(seed), buf.getChannelData(0));
    normalize(buf.getChannelData(0));
    this.source = { kind, seed, name: `${kind.toUpperCase()} #${seed}` };
    this.fileB64 = null;
    this.setBuffer(buf);
  }
  async loadFile(file) {
    const ab = await file.arrayBuffer();
    const dec = await this.c.decodeAudioData(ab);
    const len = Math.min(dec.length, Math.floor(dec.sampleRate * 30));
    const buf = this.c.createBuffer(1, len, dec.sampleRate), d = buf.getChannelData(0);
    for (let ch = 0; ch < dec.numberOfChannels; ch++) { const s = dec.getChannelData(ch); for (let i = 0; i < len; i++) d[i] += s[i] / dec.numberOfChannels; }
    normalize(d);
    this.source = { kind: 'file', name: file.name.slice(0, 40).toUpperCase() };
    this.setBuffer(buf);
    // compact copy for .DRIS (mono 22.05 kHz PCM16)
    const off = new OfflineAudioContext(1, Math.ceil(buf.duration * 22050), 22050);
    const s = off.createBufferSource(); s.buffer = buf; s.connect(off.destination); s.start();
    this.fileB64 = toB64((await off.startRendering()).getChannelData(0));
    this.host.log(`source ← ${this.source.name} (${buf.duration.toFixed(1)} s)`);
  }
  setBuffer(buf) {
    this.buf = buf;
    this.an = analyze(buf);
    const low = this.an.peaks.map((p) => p.f).filter((f) => f >= 38 && f <= 110).sort((a, b) => a - b)[0];
    this.subF = low || 55;
    this.wave = null; this.dirty = true;
    if (this.an.onsets.length) this.params.set('HIT.pos', this.an.onsets[0]);
    if (this.srcLabel) this.srcLabel.textContent = this.source.name;
    this._markSrc();
  }

  // ---------- sound ----------
  trigger(voice, time, o = {}) {
    const v = this.v[voice], buf = this.buf; if (!v || !buf) return;
    const c = this.c, D = buf.duration, out = this.outputs[voice];
    const vel = o.vel ?? 0.85;
    const rate = Math.pow(2, (this.e.driftCents() + (v.pitch + (o.pitch || 0)) * 100) / 1200);
    const src = (r = rate) => { const s = c.createBufferSource(); s.buffer = buf; s.playbackRate.value = r; return s; };
    const g = c.createGain();
    if (voice === 'HIT') {
      const s = src(), hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = v.tone;
      g.gain.setValueAtTime(0, time); g.gain.linearRampToValueAtTime(vel * 0.95, time + 0.002);
      g.gain.exponentialRampToValueAtTime(0.001, time + v.len);
      s.connect(hp).connect(g).connect(out); s.start(time, v.pos * D * 0.999); s.stop(time + v.len + 0.03);
    } else if (voice === 'SUB') {
      // clean sine body tuned to the source's own low fundamental, with a short pitch drop for punch
      const semis = v.pitch + 12 + (o.pitch || 0);
      const f = this.subF * Math.pow(2, semis / 12) * Math.pow(2, this.e.driftCents() / 1200);
      const osc = c.createOscillator(), og = c.createGain();
      osc.frequency.setValueAtTime(f * 2.4, time); osc.frequency.exponentialRampToValueAtTime(f, time + 0.04);
      og.gain.setValueAtTime(0.0001, time); og.gain.exponentialRampToValueAtTime(vel * 0.95, time + 0.004);
      og.gain.setTargetAtTime(0.0001, time + v.len * 0.4, v.len * 0.22);
      osc.connect(og).connect(out); osc.start(time); osc.stop(time + v.len * 1.6 + 0.05);
      // the dug-up slice, low-passed, gives it the source's texture
      const s = src(); s.loop = true; s.loopStart = v.pos * D * 0.98; s.loopEnd = Math.min(D, s.loopStart + 0.25);
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = v.cut; lp.Q.value = 0.7;
      const ws = c.createWaveShaper(); ws.curve = driveCurve(0.12);
      g.gain.setValueAtTime(0.0001, time); g.gain.exponentialRampToValueAtTime(vel * 0.5, time + 0.006);
      g.gain.setTargetAtTime(0.0001, time + v.len * 0.3, v.len * 0.2);
      s.connect(lp).connect(ws).connect(g).connect(out); s.start(time, s.loopStart); s.stop(time + v.len * 1.6 + 0.05);
    } else if (voice === 'BAND') {
      const f = clamp(this.an.peaks[Math.round(v.peak) % 8].f * rate, 30, 16000);
      const s = src(), b1 = c.createBiquadFilter(), b2 = c.createBiquadFilter();
      b1.type = b2.type = 'bandpass'; b1.frequency.value = b2.frequency.value = f; b1.Q.value = v.q; b2.Q.value = v.q * 0.5;
      g.gain.setValueAtTime(0, time); g.gain.linearRampToValueAtTime(vel * (0.5 + Math.sqrt(v.q) * 0.24), time + 0.004);
      g.gain.exponentialRampToValueAtTime(0.001, time + v.len);
      s.connect(b1).connect(b2).connect(g).connect(out); s.start(time, v.pos * D * 0.99); s.stop(time + v.len + 0.03);
    } else if (voice === 'GRAIN') {
      const n = Math.round(v.dens), win = Math.max(0.04, o.dur || 0.12), size = v.size;
      const curve = new Float32Array(HANN.length); for (let i = 0; i < curve.length; i++) curve[i] = HANN[i] * vel * 0.6;
      for (let k = 0; k < n; k++) {
        const tt = time + (k * win) / n + Math.random() * 0.004;
        const off = clamp(v.pos + (Math.random() * 2 - 1) * v.spray * 0.5, 0, 1) * Math.max(0, D - size);
        const s = src(rate * (1 + (Math.random() * 2 - 1) * 0.03 * v.spray)), gg = c.createGain();
        gg.gain.setValueAtTime(0, tt); gg.gain.setValueCurveAtTime(curve, tt, size);
        s.connect(gg).connect(out); s.start(tt, off); s.stop(tt + size + 0.01);
      }
      this.host.flash(voice, time); this.e.at(time, () => (this.flash[voice] = performance.now()));
      return;
    }
    this.host.flash(voice, time);
    this.e.at(time, () => (this.flash[voice] = performance.now()));
  }

  // source('break', 12) from code: swap the sample (no-op if unchanged)
  setSource(kind, seed = 1) {
    kind = String(kind).toLowerCase();
    if (!SOURCES[kind]) throw new Error(`no source "${kind}" — try ${Object.keys(SOURCES).join(' ')}`);
    if (this.source.kind === kind && this.source.seed === seed) return null;
    this.synth(kind, seed);
    return `source ${kind} #${seed}`;
  }

  // mutation hook: dig somewhere new in the source
  dig(voice) {
    voice = (voice && VOICES.includes(voice.toUpperCase()) ? voice.toUpperCase() : VOICES[Math.floor(Math.random() * 4)]);
    const a = this.an;
    let pos;
    if (voice === 'HIT' && a.onsets.length) pos = a.onsets[Math.floor(Math.random() * a.onsets.length)];
    else pos = a.loud.length ? a.loud[Math.floor(Math.random() * a.loud.length)] : Math.random();
    this.params.set(`${voice}.pos`, pos);
    if (voice === 'BAND') this.params.set('BAND.peak', Math.floor(Math.random() * 8));
    return `dig ${voice} @${pos.toFixed(3)}`;
  }

  getState() { return { source: this.source, sample: this.source.kind === 'file' ? this.fileB64 : undefined }; }
  async setState(s) {
    if (!s || !s.source) return;
    if (s.source.kind === 'file' && s.sample) {
      const f = fromB64(s.sample), buf = this.c.createBuffer(1, f.length, 22050);
      buf.getChannelData(0).set(f);
      this.source = s.source; this.fileB64 = s.sample; this.setBuffer(buf);
    } else if (SOURCES[s.source.kind]) this.synth(s.source.kind, s.source.seed || 1);
  }

  // ---------- UI ----------
  mount(root) {
    const P = this.params;
    this.offs = [];
    const fileIn = h('input', { type: 'file', accept: 'audio/*', hidden: '' });
    fileIn.addEventListener('change', () => fileIn.files[0] && this.loadFile(fileIn.files[0]).catch((e) => this.host.log('✗ ' + e.message, 'err')));
    const srcBtn = (k) => h('button', { class: 'btn', 'data-src': k, onclick: () => this.synth(k, this.source.kind === k ? this.source.seed : 7) }, k.toUpperCase());
    this.srcLabel = h('span', { class: 'src-name' }, this.source.name);
    const bar = h('div', { class: 'srcbar' },
      h('span', { class: 'lbl' }, 'SOURCE'),
      ...Object.keys(SOURCES).map(srcBtn),
      h('button', { class: 'btn', title: 'reseed synthesized source', onclick: () => this.source.kind !== 'file' && this.synth(this.source.kind, 1 + Math.floor(Math.random() * 9999)) }, '↻ SEED'),
      h('button', { class: 'btn', onclick: () => fileIn.click() }, 'LOAD FILE'),
      fileIn, this.srcLabel,
      h('span', { class: 'hint' }, 'drag on the waveform to dig · drop audio here'));
    this.wv = h('canvas', { class: 'wave' });
    this.sp = h('canvas', { class: 'spec', title: 'averaged spectrum · numbered peaks feed BAND.peak' });
    const pads = h('div', { class: 'pads' });
    const ctl = { HIT: [['len', (v) => (v * 1000 | 0) + 'ms'], ['tone', (v) => (v | 0) + 'Hz']], SUB: [['len', (v) => v.toFixed(2) + 's'], ['cut', (v) => (v | 0) + 'Hz']], BAND: [['peak', (v) => '#' + Math.round(v)], ['q', (v) => v.toFixed(1)]], GRAIN: [['spray', (v) => v.toFixed(2)], ['dens', (v) => Math.round(v) + '×']] };
    this.padEls = {};
    VOICES.forEach((v, i) => {
      const vals = ctl[v].map(([k, f]) => { const s = h('span'); this.offs.push(dragValue(s, P, `${v}.${k}`, f)); return h('label', {}, h('i', {}, k), s); });
      const pitch = h('span'); this.offs.push(dragValue(pitch, P, `${v}.pitch`, (x) => (x > 0 ? '+' : '') + Math.round(x)));
      const pad = h('div', { class: 'pad', 'data-voice': v },
        h('div', { class: 'pad-top' }, h('b', {}, v), h('kbd', {}, String(i + 1))),
        h('div', { class: 'pad-vals' }, ...vals, h('label', {}, h('i', {}, 'st'), pitch)));
      pad.addEventListener('pointerdown', () => { this.select(v); this.e.resume(); this.trigger(v, this.c.currentTime + 0.005, { vel: 0.95 }); });
      pads.append(pad); this.padEls[v] = pad;
    });
    root.append(h('div', { class: 'arch' }, bar, h('div', { class: 'views' }, this.wv, this.sp), pads));
    this._markSrc(); this.select(this.sel);

    // dig by dragging on the waveform
    const posFrom = (e) => clamp((e.clientX - this.wv.getBoundingClientRect().left) / this.wv.clientWidth, 0, 1);
    this.wv.addEventListener('pointerdown', (e) => {
      const x = posFrom(e);
      const near = VOICES.map((v) => [v, Math.abs(this.v[v].pos - x)]).sort((a, b) => a[1] - b[1])[0];
      if (near[1] * this.wv.clientWidth < 10) this.select(near[0]);
      P.set(`${this.sel}.pos`, x);
      this.wv.setPointerCapture(e.pointerId);
      const mv = (ev) => P.set(`${this.sel}.pos`, posFrom(ev));
      const up = () => { this.wv.removeEventListener('pointermove', mv); this.wv.removeEventListener('pointerup', up); this.e.resume(); this.trigger(this.sel, this.c.currentTime + 0.005); };
      this.wv.addEventListener('pointermove', mv); this.wv.addEventListener('pointerup', up);
    });
    this.sp.addEventListener('pointerdown', (e) => {
      const x = (e.clientX - this.sp.getBoundingClientRect().left) / this.sp.clientWidth;
      const f = 40 * Math.pow(400, x);
      const best = this.an.peaks.map((p, i) => [i, Math.abs(Math.log2(p.f / f))]).sort((a, b) => a[1] - b[1])[0][0];
      P.set('BAND.peak', best); this.select('BAND'); this.e.resume(); this.trigger('BAND', this.c.currentTime + 0.005);
    });
    const drop = root.closest('.strip') || root;
    this._dragover = (e) => { e.preventDefault(); drop.classList.add('drop'); };
    this._dragleave = () => drop.classList.remove('drop');
    this._drop = (e) => { e.preventDefault(); drop.classList.remove('drop'); const f = e.dataTransfer.files[0]; if (f) this.loadFile(f).catch((err) => this.host.log('✗ ' + err.message, 'err')); };
    drop.addEventListener('dragover', this._dragover); drop.addEventListener('dragleave', this._dragleave); drop.addEventListener('drop', this._drop);
    this._dropEl = drop;
    this.dirty = true;
  }
  unmount() {
    (this.offs || []).forEach((f) => f());
    if (this._dropEl) { this._dropEl.removeEventListener('dragover', this._dragover); this._dropEl.removeEventListener('dragleave', this._dragleave); this._dropEl.removeEventListener('drop', this._drop); }
    this.wv = this.sp = this.srcLabel = null;
  }
  dispose() {
    this.unmount();
    for (const v of VOICES) { this.params.undefine(v + '.'); this.outputs[v].disconnect(); }
  }
  select(v) {
    this.sel = v; this.dirty = true;
    if (this.padEls) for (const k in this.padEls) this.padEls[k].classList.toggle('sel', k === v);
  }
  _markSrc() {
    document.querySelectorAll('.srcbar [data-src]').forEach((b) => b.classList.toggle('on', b.dataset.src === this.source.kind));
  }

  // rAF hook from main
  draw(css) {
    if (!this.wv || !this.buf) return;
    const now = performance.now();
    const hot = VOICES.some((v) => now - (this.flash[v] || 0) < 160);
    if (!this.dirty && !hot && !this._wasHot) return;
    this._wasHot = hot; this.dirty = false;
    const dpr = devicePixelRatio || 1;
    for (const cv of [this.wv, this.sp]) {
      const W = Math.round(cv.clientWidth * dpr), H = Math.round(cv.clientHeight * dpr);
      if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; if (cv === this.wv) this.wave = null; }
    }
    // waveform (min/max per column, cached)
    const g = this.wv.getContext('2d'), W = this.wv.width, H = this.wv.height;
    if (!this.wave || this.wave.length !== W * 2) {
      const d = this.buf.getChannelData(0), per = d.length / W; this.wave = new Float32Array(W * 2);
      for (let x = 0; x < W; x++) { let lo = 1, hi = -1; for (let i = Math.floor(x * per), e = Math.floor((x + 1) * per); i < e; i++) { const s = d[i]; if (s < lo) lo = s; if (s > hi) hi = s; } this.wave[x * 2] = lo; this.wave[x * 2 + 1] = hi; }
    }
    g.clearRect(0, 0, W, H);
    g.fillStyle = css.wave;
    for (let x = 0; x < W; x++) { const lo = this.wave[x * 2], hi = this.wave[x * 2 + 1]; g.fillRect(x, H / 2 - hi * H * 0.46, 1, Math.max(1, (hi - lo) * H * 0.46)); }
    g.fillStyle = css.line; for (const o of this.an.onsets) g.fillRect(o * W, H - 4 * dpr, 1, 4 * dpr);
    g.font = `${10 * dpr}px ${css.mono}`;
    const D = this.buf.duration;
    VOICES.forEach((v, i) => {
      const p = this.v[v], x = p.pos * W;
      const span = v === 'GRAIN' ? p.spray * W : (v === 'SUB' ? 0.25 / D : (p.len / D)) * W;
      const lit = now - (this.flash[v] || 0) < 160, sel = this.sel === v;
      g.fillStyle = lit ? css.sigA : sel ? css.selA : css.dimA;
      if (v === 'GRAIN') g.fillRect(x - span / 2, 0, Math.max(2, span), H); else g.fillRect(x, 0, Math.max(2, span), H);
      g.fillStyle = lit || sel ? css.sig : css.dim;
      g.fillRect(x, 0, Math.max(1, dpr), H);
      g.fillText(v[0], x + 3 * dpr, (11 + i * 0) * dpr);
    });
    // spectrum + peaks
    const s = this.sp.getContext('2d'), SW = this.sp.width, SH = this.sp.height, sp = this.an.spec;
    let mx = -200; for (const v of sp) mx = Math.max(mx, v);
    s.clearRect(0, 0, SW, SH);
    s.strokeStyle = css.wave; s.lineWidth = dpr; s.beginPath();
    sp.forEach((v, i) => { const x = (i / sp.length) * SW, y = SH - clamp((v - mx + 70) / 70, 0, 1) * SH * 0.9; i ? s.lineTo(x, y) : s.moveTo(x, y); });
    s.stroke();
    s.font = `${9 * dpr}px ${css.mono}`;
    const bandLit = now - (this.flash.BAND || 0) < 160;
    this.an.peaks.forEach((p, i) => {
      const x = (Math.log(p.f / 40) / Math.log(400)) * SW, on = Math.round(this.v.BAND.peak) === i;
      s.fillStyle = on ? (bandLit ? css.fg : css.sig) : css.dim;
      s.fillRect(x, 0, on ? 2 * dpr : dpr, SH);
      s.fillText(String(i), x + 2 * dpr, 10 * dpr);
    });
    if (bandLit || this.sel === 'BAND') { const p = this.an.peaks[Math.round(this.v.BAND.peak)]; s.fillStyle = css.sig; s.fillText(`${Math.round(p.f)}Hz`, 4 * dpr, SH - 4 * dpr); }
  }
}
