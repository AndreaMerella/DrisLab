// RADIO — intercepted transmissions. A bank of 22 short spoken lines (audio/radio-bank.*,
// 8 kHz µ-law, made offline with Piper TTS — see audio/CREDITS.md) played through a radio
// chain: squelch burst → telephone band → overdrive → static → squelch tail.
//   radio()            next line of the conversation (wraps around)
//   radio(3)           line 3
//   radio('numbers')   next line of a scene: nightjar · numbers · tower · all
//   radio(…, { vol: 0.8, clean: true, pitch: -2, robot: true | Hz })
import { driveCurve } from './dsp.js';

export const RADIO_SR = 8000;
export const robotHz = (r) => (typeof r === 'number' && r > 0 ? Math.min(400, Math.max(20, r)) : 60);   // native radio.cpp mirrors it
const ULAW = (() => {          // G.711 µ-law → float
  const t = new Float32Array(256);
  for (let i = 0; i < 256; i++) {
    const u = ~i & 0xff, sign = u & 0x80, exp = (u >> 4) & 7, man = u & 0x0f;
    const mag = (((man << 3) + 0x84) << exp) - 0x84;
    t[i] = (sign ? -mag : mag) / 32768;
  }
  return t;
})();
export const ulawDecode = (bytes) => { const o = new Float32Array(bytes.length); for (let i = 0; i < bytes.length; i++) o[i] = ULAW[bytes[i]]; return o; };

// one shared bank: { lines: [{ tag, who, text, data: Float32Array @ 8 kHz }] }
let bankP = null;
export const bank = { lines: [] };
export function loadRadioBank(base = '') {
  if (bankP) return bankP;
  bankP = (async () => {
    const [idx, bin] = await Promise.all([
      fetch(base + 'audio/radio-bank.json').then((r) => r.json()),
      fetch(base + 'audio/radio-bank.ulaw').then((r) => r.arrayBuffer()),
    ]);
    const all = new Uint8Array(bin);
    bank.lines = idx.map((e) => ({ ...e, data: ulawDecode(all.subarray(e.off, e.off + e.len)) }));
    return bank;
  })();
  return bankP;
}

// which line does radio(arg) mean? keeps one cursor per scene so radio() walks the conversation
export function pickLine(arg, cursors) {
  const L = bank.lines; if (!L.length) return -1;
  if (typeof arg === 'number' && isFinite(arg)) return ((Math.round(arg) % L.length) + L.length) % L.length;
  const tag = typeof arg === 'string' ? arg.toLowerCase() : '';
  if (tag === 'random') return Math.floor(Math.random() * L.length);
  const pool = tag ? L.map((l, i) => (l.tag === tag ? i : -1)).filter((i) => i >= 0) : L.map((_, i) => i);
  if (!pool.length) throw new Error(`radio: no scene "${arg}" — try nightjar numbers tower all, a line number 0–${L.length - 1}, or 'random'`);
  const k = cursors[tag] || 0; cursors[tag] = k + 1;
  return pool[k % pool.length];
}

const SCENES = new Set(['nightjar', 'numbers', 'tower', 'all', 'random']);

export class RadioVoice {
  constructor(engine, voices = null) {
    this.voices = voices;
    this.e = engine; const c = (this.c = engine.ctx);
    // speech is dense next to music: sit it lower, on its own mixer strip (RADIO) so mix('RADIO', { level }) rides it
    this.out = c.createGain(); this.out.gain.value = 0.5;
    const sp = c.createGain(); sp.gain.value = 0.35; this.out.connect(sp).connect(engine.spaceSend); // a little of the master room
    this.cursors = {}; this.bufs = new Map(); this.live = new Set();
    const nb = c.createBuffer(1, c.sampleRate, c.sampleRate), nd = nb.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    this.noise = nb;
  }
  buf(i) {
    if (!this.bufs.has(i)) { const d = bank.lines[i].data, b = this.c.createBuffer(1, d.length, RADIO_SR); b.copyToChannel(d, 0); this.bufs.set(i, b); }
    return this.bufs.get(i);
  }
  // live text: say('…') or radio('words that are not a scene name')
  isText(o = {}) { return o.text != null || (typeof o.line === 'string' && !SCENES.has(o.line.toLowerCase().trim())); }
  textOf(o = {}) { return String(o.text ?? o.line).trim(); }
  whoOf(o = {}) { return o.as ?? o.who ?? o.voice ?? 'control'; }
  // play a line at audio time t; returns { text } for the log, { text, pending } while a live voice is made, or null
  trigger(t, opts = {}) {
    const c = this.c, vol = opts.vol ?? opts.vel ?? 0.9, clean = !!opts.clean;
    const src = c.createBufferSource();
    let line;
    if (this.isText(opts)) {
      const text = this.textOf(opts); if (!text) return null;
      if (!this.voices) throw new Error('live voices are not available here');
      const v = this.voices.get(text, this.whoOf(opts));
      if (!v) return this.voices.state === 'failed' ? null : { text, pending: true };
      const b = c.createBuffer(1, v.audio.length, v.sr); b.copyToChannel(v.audio, 0);
      src.buffer = b; line = { text };
    } else {
      if (!bank.lines.length) { loadRadioBank(); return null; }
      const i = pickLine(opts.line, this.cursors); if (i < 0) return null;
      src.buffer = this.buf(i); line = bank.lines[i];
    }
    if (opts.pitch) src.playbackRate.value = Math.pow(2, opts.pitch / 12);
    const len = src.buffer.duration / src.playbackRate.value;
    const g = c.createGain(); g.gain.value = vol;
    // robot: ring modulation, the voice multiplied by a low sine (true = 60 Hz, or a number in Hz)
    let head = src;
    if (opts.robot) {
      const ring = c.createGain(), car = c.createOscillator(); ring.gain.value = 0;
      car.frequency.value = robotHz(opts.robot); car.connect(ring.gain); car.start(t); car.stop(t + len + 0.6);
      src.connect(ring); head = ring;
    }
    if (clean) head.connect(g);
    else {
      const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 420; hp.Q.value = 0.9;
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2800; lp.Q.value = 1.3;
      const sh = c.createWaveShaper(); sh.curve = driveCurve(0.5);
      const fade = c.createGain();     // the signal breathes, like a weak carrier
      const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = 2.3 + Math.random() * 2; lg.gain.value = 0.18;
      fade.gain.value = 0.85; lfo.connect(lg).connect(fade.gain); lfo.start(t); lfo.stop(t + len + 0.5);
      head.connect(hp).connect(sh).connect(lp).connect(fade).connect(g);
      // static under the voice + squelch open / tail
      const n = c.createBufferSource(); n.buffer = this.noise; n.loop = true;
      const nf = c.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 1700; nf.Q.value = 0.5;
      const ng = c.createGain(); const a = ng.gain;
      a.setValueAtTime(0, t); a.linearRampToValueAtTime(0.5, t + 0.005); a.exponentialRampToValueAtTime(0.05, t + 0.07);
      a.setValueAtTime(0.05, t + 0.07 + len); a.linearRampToValueAtTime(0.45, t + 0.09 + len); a.exponentialRampToValueAtTime(0.001, t + 0.5 + len);
      n.connect(nf).connect(ng).connect(g); n.start(t, Math.random() * 0.5); n.stop(t + len + 0.55);
    }
    g.connect(this.out);
    const v = { g, src }; this.live.add(v); src.onended = () => { this.live.delete(v); setTimeout(() => g.disconnect(), 700); };
    src.start(t + (clean ? 0 : 0.07));
    return line;
  }
  // STOP: cut what's on air and start the conversation from the top next time
  stop() {
    const t = this.c.currentTime;
    for (const v of this.live) { v.g.gain.setTargetAtTime(0, t, 0.02); try { v.src.stop(t + 0.1); } catch {} }
    this.live.clear(); this.cursors = {};
  }
}
