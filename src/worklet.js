// Inline AudioWorklet source, loaded through a Blob URL (no extra request,
// works from any static host).
//
//  dris-fx  : wavefolder -> 500 ms micro-stutter / freeze buffer -> bit + SR degrader
//             every stage is neutral at its default, so one processor class backs
//             the FOLD, STUT and CRUSH modules in the patch graph.
//  dris-rec : taps the master bus for BOUNCE WAV.
export const WORKLET_SRC = /* js */ `
const P = (a, i) => (a.length > 1 ? a[i] : a[0]);

class DrisFX extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'fold',    defaultValue: 0,   minValue: 0, maxValue: 1 },
      { name: 'freeze',  defaultValue: 0,   minValue: 0, maxValue: 1 },
      { name: 'stutLen', defaultValue: 125, minValue: 5, maxValue: 500 },
      { name: 'bits',    defaultValue: 16,  minValue: 1, maxValue: 16 },
      { name: 'srDiv',   defaultValue: 1,   minValue: 1, maxValue: 64 },
      { name: 'mix',     defaultValue: 1,   minValue: 0, maxValue: 1 },
    ];
  }
  constructor() {
    super();
    this.size = Math.ceil(sampleRate * 0.5);          // 500 ms ring buffer
    this.buf = [new Float32Array(this.size), new Float32Array(this.size)];
    this.w = 0; this.frozen = false; this.start = 0; this.len = 1; this.r = 0;
    this.hold = [0, 0]; this.hc = 0;
  }
  process(inputs, outputs, p) {
    const inp = inputs[0] || [], out = outputs[0];
    const n = out[0].length, chs = out.length;
    for (let i = 0; i < n; i++) {
      const fold = P(p.fold, i), fz = P(p.freeze, i) >= 0.5, mix = P(p.mix, i);
      const bits = P(p.bits, i), srDiv = Math.max(1, Math.round(P(p.srDiv, i)));
      if (fz && !this.frozen) {           // rising edge: capture the last stutLen ms
        this.frozen = true;
        this.len = Math.max(32, Math.min(this.size - 1, Math.floor(P(p.stutLen, i) * sampleRate / 1000)));
        this.start = (this.w - this.len + this.size) % this.size;
        this.r = 0;
      } else if (!fz) this.frozen = false;
      const take = this.hc % srDiv === 0;
      const q = Math.pow(2, Math.max(1, bits) - 1);
      // short edge fade on the frozen loop to avoid clicks
      const edge = this.frozen ? Math.min(1, this.r / 48, (this.len - this.r) / 48) : 1;
      for (let c = 0; c < chs; c++) {
        const src = inp[c] || inp[0];
        const x = src ? src[i] : 0;
        const b = this.buf[c & 1];
        if (!this.frozen) b[this.w] = x;
        let y = this.frozen ? b[(this.start + this.r) % this.size] * edge : x;
        if (fold > 0.001) y = Math.sin(y * (1 + fold * 9) * 1.5707963) * (1 - fold * 0.25);
        if (take) this.hold[c & 1] = y;
        y = this.hold[c & 1];
        if (bits < 15.99) y = Math.round(y * q) / q;
        out[c][i] = x * (1 - mix) + y * mix;
      }
      this.hc++;
      if (this.frozen) this.r = (this.r + 1) % this.len;
      else this.w = (this.w + 1) % this.size;
    }
    return true;
  }
}
registerProcessor('dris-fx', DrisFX);

class DrisRec extends AudioWorkletProcessor {
  constructor() {
    super();
    this.on = false;
    this.win = null;
    this.port.onmessage = (e) => {
      if (e.data === 'start') this.on = true;
      if (e.data === 'stop') { this.on = false; this.port.postMessage({ done: true }); }
      // sample-accurate window: { from: seconds, frames: n } → exactly n frames, then done
      if (e.data && e.data.frames) this.win = { from: Math.round(e.data.from * sampleRate), left: e.data.frames };
    };
  }
  process(inputs) {
    const i = inputs[0];
    if (!i || !i.length) return true;
    const L = i[0], R = i[1] || i[0];
    if (this.win) {
      const now = Math.round(currentTime * sampleRate), a = Math.max(0, this.win.from - now);
      if (a < L.length) {
        const b = Math.min(L.length, a + this.win.left);
        this.port.postMessage([L.slice(a, b), R.slice(a, b)]);
        this.win.left -= b - a;
        if (this.win.left <= 0) { this.win = null; this.port.postMessage({ done: true }); }
      }
    } else if (this.on) this.port.postMessage([L.slice(0), R.slice(0)]);
    return true;
  }
}
registerProcessor('dris-rec', DrisRec);
`;
