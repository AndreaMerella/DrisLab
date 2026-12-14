// BYTES — data-as-instrument (reference plugin for the instrument contract).
// Any file's raw bytes become 8-bit PCM. Default source: this page's own HTML.
//   READ  play a byte slice at the read head
//   SCAN  like READ, but every hit advances its head by one slice (walks the file)
//   BIT   the byte under the head becomes a pitch (square blip)
import { clamp } from '../dsp.js';
import { dragValue, h } from '../ui/drag.js';

const VOICES = ['READ', 'SCAN', 'BIT'];
const RATE = 8000;

const CODE = `// BYTES — raw data as sound. LOAD FILE any file (zip, png, exe…)
bpm(172)
seq('READ', 'x . x*2 . | x? . . x | . x . x*4? | x . . .')
seq('SCAN', 'x x x x | x x x x | x x x x | x*2 x x x')
seq('BIT',  '. . 0 . | . 12 . . | . . 0 . | 7 . -5 .')
every(2, () => set('READ.pos', rand()))
rule('rewire', { every: 4, prob: 0.5 })
rule('dig', { every: 4, voice: 'BIT' })
`;

export default { id: 'bytes', name: 'BYTES', create: (host) => new Bytes(host) };

class Bytes {
  constructor(host) {
    this.host = host; this.e = host.engine; this.c = host.engine.ctx; this.params = host.params;
    this.voices = VOICES; this.code = CODE;
    this.cables = [['READ', 'CRUSH'], ['SCAN', 'DLY'], ['BIT', 'FOLD'], ['CRUSH', 'OUT'], ['DLY', 'OUT'], ['FOLD', 'OUT'], ['STUT', 'OUT'], ['KIT', 'OUT']];
    this.outputs = Object.fromEntries(VOICES.map((v) => [v, this.c.createGain()]));
    this.v = { READ: { pos: 0.2, len: 0.08 }, SCAN: { pos: 0, len: 0.03 }, BIT: { pos: 0.5, len: 0.06 } };
    for (const v of VOICES) {
      this.params.define(`${v}.pos`, { get: () => this.v[v].pos, set: (x) => { this.v[v].pos = x; this.dirty = true; }, min: 0, max: 1, def: this.v[v].pos });
      this.params.define(`${v}.len`, { get: () => this.v[v].len, set: (x) => (this.v[v].len = x), min: 0.005, max: 0.5, def: this.v[v].len, log: true });
    }
    this.flash = {};
    this.setBytes(new TextEncoder().encode(document.documentElement.outerHTML), 'SELF (index.html)');
  }
  setBytes(bytes, name) {
    this.bytes = bytes.length > 4e6 ? bytes.subarray(0, 4e6) : bytes; this.name = name;
    const buf = this.c.createBuffer(1, Math.max(1, this.bytes.length), RATE), d = buf.getChannelData(0);
    for (let i = 0; i < this.bytes.length; i++) d[i] = (this.bytes[i] - 128) / 128;
    this.buf = buf; this.map = null; this.dirty = true;
    if (this.lbl) this.lbl.textContent = `${name} · ${this.bytes.length} B`;
  }
  trigger(voice, time, o = {}) {
    const v = this.v[voice]; if (!v) return;
    const c = this.c, g = c.createGain(), vel = (o.vel ?? 0.8) * 0.7;
    const rate = Math.pow(2, ((o.pitch || 0) * 100 + this.e.driftCents()) / 1200);
    if (voice === 'BIT') {
      const b = this.bytes[Math.floor(v.pos * (this.bytes.length - 1))] || 0;
      const osc = c.createOscillator(); osc.type = 'square'; osc.frequency.value = (40 + b * 6) * rate;
      g.gain.setValueAtTime(vel * 0.5, time); g.gain.exponentialRampToValueAtTime(0.001, time + v.len);
      osc.connect(g).connect(this.outputs.BIT); osc.start(time); osc.stop(time + v.len + 0.02);
    } else {
      const s = c.createBufferSource(); s.buffer = this.buf; s.playbackRate.value = rate;
      g.gain.setValueAtTime(vel, time); g.gain.setTargetAtTime(0.0001, time + v.len * 0.7, v.len * 0.15);
      s.connect(g).connect(this.outputs[voice]);
      s.start(time, v.pos * this.buf.duration * 0.999); s.stop(time + v.len + 0.03);
      if (voice === 'SCAN') this.e.at(time, () => !this.disposed && this.params.set('SCAN.pos', (v.pos + v.len / this.buf.duration) % 1));
    }
    this.host.flash(voice, time);
    this.e.at(time, () => { this.flash[voice] = performance.now(); });
  }
  dig(voice) {
    voice = voice && VOICES.includes(voice.toUpperCase()) ? voice.toUpperCase() : VOICES[Math.floor(Math.random() * 3)];
    const p = Math.random(); this.params.set(`${voice}.pos`, p);
    return `dig ${voice} @byte ${Math.floor(p * this.bytes.length)}`;
  }
  getState() { return { name: this.name }; }
  async setState() {}
  mount(root) {
    this.offs = [];
    const fileIn = h('input', { type: 'file', hidden: '' });
    fileIn.addEventListener('change', async () => { const f = fileIn.files[0]; if (f) this.setBytes(new Uint8Array(await f.arrayBuffer()), f.name.toUpperCase()); });
    this.lbl = h('span', { class: 'src-name' }, `${this.name} · ${this.bytes.length} B`);
    this.cv = h('canvas', { class: 'wave' });
    const pads = h('div', { class: 'pads three' });
    VOICES.forEach((v, i) => {
      const len = h('span'); this.offs.push(dragValue(len, this.params, `${v}.len`, (x) => (x * 1000 | 0) + 'ms'));
      const pad = h('div', { class: 'pad', 'data-voice': v }, h('div', { class: 'pad-top' }, h('b', {}, v), h('kbd', {}, String(i + 1))), h('div', { class: 'pad-vals' }, h('label', {}, h('i', {}, 'len'), len)));
      pad.addEventListener('pointerdown', () => { this.sel = v; this.e.resume(); this.trigger(v, this.c.currentTime + 0.005); });
      pads.append(pad);
    });
    this.sel = 'READ';
    this.cv.addEventListener('pointerdown', (e) => {
      const set = (ev) => this.params.set(`${this.sel}.pos`, clamp((ev.clientX - this.cv.getBoundingClientRect().left) / this.cv.clientWidth, 0, 1));
      set(e); this.cv.setPointerCapture(e.pointerId);
      this.cv.onpointermove = (ev) => ev.buttons && set(ev);
    });
    root.append(h('div', { class: 'arch' },
      h('div', { class: 'srcbar' }, h('span', { class: 'lbl' }, 'DATA'), h('button', { class: 'btn', onclick: () => fileIn.click() }, 'LOAD FILE'),
        h('button', { class: 'btn', onclick: () => this.setBytes(new TextEncoder().encode(document.documentElement.outerHTML), 'SELF (index.html)') }, 'SELF'), fileIn, this.lbl,
        h('span', { class: 'hint' }, 'any file becomes 8-bit PCM')),
      h('div', { class: 'views one' }, this.cv), pads));
    this.dirty = true;
  }
  unmount() { (this.offs || []).forEach((f) => f()); this.cv = this.lbl = null; }
  dispose() { this.disposed = true; this.unmount(); VOICES.forEach((v) => { this.params.undefine(v + '.'); this.outputs[v].disconnect(); }); }
  draw(css) {
    if (!this.cv) return;
    const now = performance.now(), hot = VOICES.some((v) => now - (this.flash[v] || 0) < 140);
    if (!this.dirty && !hot && !this._was) return; this._was = hot; this.dirty = false;
    const dpr = devicePixelRatio || 1, W = Math.round(this.cv.clientWidth * dpr), H = Math.round(this.cv.clientHeight * dpr);
    if (this.cv.width !== W || this.cv.height !== H) { this.cv.width = W; this.cv.height = H; this.map = null; }
    const g = this.cv.getContext('2d');
    if (!this.map) { // byte map: one column per bucket, brightness = byte value, rows = 8 bit planes
      this.map = g.createImageData(W, H);
      const per = this.bytes.length / W;
      for (let x = 0; x < W; x++) {
        const b = this.bytes[Math.floor(x * per)] || 0;
        for (let y = 0; y < H; y++) {
          const bit = (b >> Math.floor((y / H) * 8)) & 1, i = (y * W + x) * 4;
          const lum = bit ? 40 + b * 0.25 : 14;
          this.map.data[i] = this.map.data[i + 1] = this.map.data[i + 2] = lum; this.map.data[i + 3] = 255;
        }
      }
    }
    g.putImageData(this.map, 0, 0);
    g.font = `${10 * dpr}px ${css.mono}`;
    VOICES.forEach((v) => {
      const x = this.v[v].pos * W, lit = now - (this.flash[v] || 0) < 140;
      g.fillStyle = lit ? css.sig : this.sel === v ? css.fg : css.dim;
      g.fillRect(x, 0, Math.max(1, dpr * (lit ? 2 : 1)), H); g.fillText(v, x + 3 * dpr, 11 * dpr);
    });
  }
}
