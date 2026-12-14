// Audio engine: context, master bus (DRIFT / SPACE), worklet loading, bounce recorder.
import { WORKLET_SRC } from './worklet.js';
import { encodeWav } from './dsp.js';

export class Engine {
  constructor() {
    const c = (this.ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' }));
    this.bus = c.createGain();                       // patch graph OUT lands here
    this.tone = c.createBiquadFilter();              // DRIFT wobbles this
    this.tone.type = 'lowpass'; this.tone.frequency.value = 18000; this.tone.Q.value = 0.4;
    this.spaceSend = c.createGain();
    this.reverb = c.createConvolver(); this.reverb.buffer = this._impulse(3.2);
    this.limiter = c.createDynamicsCompressor();
    this.limiter.threshold.value = -6; this.limiter.knee.value = 6; this.limiter.ratio.value = 12;
    this.limiter.attack.value = 0.003; this.limiter.release.value = 0.2;
    this.out = c.createGain(); this.out.gain.value = 0.9;
    this.analyser = c.createAnalyser(); this.analyser.fftSize = 1024;

    this.bus.connect(this.tone).connect(this.limiter);
    this.bus.connect(this.spaceSend).connect(this.reverb).connect(this.limiter);
    this.limiter.connect(this.out).connect(c.destination);
    this.out.connect(this.analyser);

    this.drift = 0.2; this.space = 0.25; this.wow = 0;   // wow: cents, random walk
    this.setSpace(this.space);
    this.hasWorklet = false;
    this.ready = this._loadWorklet();
    setInterval(() => this._driftTick(), 90);
  }

  _impulse(sec) {
    const c = this.ctx, len = Math.floor(c.sampleRate * sec);
    const b = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.4);
    }
    return b;
  }

  async _loadWorklet() {
    try {
      const url = URL.createObjectURL(new Blob([WORKLET_SRC], { type: 'application/javascript' }));
      await this.ctx.audioWorklet.addModule(url);
      URL.revokeObjectURL(url);
      this.hasWorklet = true;
      this.rec = new AudioWorkletNode(this.ctx, 'dris-rec', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
      const sink = this.ctx.createGain(); sink.gain.value = 0;
      this.out.connect(this.rec); this.rec.connect(sink).connect(this.ctx.destination);
      this.rec.port.onmessage = (e) => {
        if (e.data && e.data.done) { this._recDone && this._recDone(); return; }
        if (this._chunks) { this._chunks[0].push(e.data[0]); this._chunks[1].push(e.data[1]); }
      };
    } catch (err) {
      console.warn('[dris] AudioWorklet unavailable — FX modules pass through.', err);
    }
  }

  resume() { return this.ctx.state === 'running' ? Promise.resolve() : this.ctx.resume(); }
  get now() { return this.ctx.currentTime; }
  // run fn when the audio clock reaches `time` (for UI + control-rate changes)
  at(time, fn) {
    const ms = (time - this.ctx.currentTime) * 1000;
    if (ms <= 4) fn(); else setTimeout(fn, ms);
  }

  setSpace(v) { this.space = v; this.spaceSend.gain.setTargetAtTime(v * 0.85, this.ctx.currentTime, 0.05); }
  setDrift(v) { this.drift = v; }
  _driftTick() {
    // tape-wow random walk (cents) + slowly wandering top end
    const d = this.drift;
    this.wow = Math.max(-60, Math.min(60, this.wow * 0.96 + (Math.random() * 2 - 1) * 14 * d));
    const f = 18000 * Math.pow(0.12, d * (0.5 + 0.5 * Math.sin(performance.now() / 3100)));
    this.tone.frequency.setTargetAtTime(f, this.ctx.currentTime, 0.4);
  }
  // cents of drift to add to a voice
  driftCents() { return this.wow * this.drift + (Math.random() * 2 - 1) * 8 * this.drift; }

  makeFX(params = {}) {
    if (!this.hasWorklet) { const g = this.ctx.createGain(); g._fallback = true; return g; }
    return new AudioWorkletNode(this.ctx, 'dris-fx', {
      numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2], parameterData: params,
    });
  }

  // --- BOUNCE WAV (realtime capture of the master) ---
  get canRecord() { return !!this.rec; }
  startRecording() { this._chunks = [[], []]; this.rec.port.postMessage('start'); }
  stopRecording() {
    return new Promise((res) => {
      this._recDone = () => {
        const join = (arr) => {
          const len = arr.reduce((a, b) => a + b.length, 0), out = new Float32Array(len);
          let o = 0; for (const a of arr) { out.set(a, o); o += a.length; }
          return out;
        };
        const blob = encodeWav([join(this._chunks[0]), join(this._chunks[1])], this.ctx.sampleRate);
        this._chunks = null; this._recDone = null;
        res(blob);
      };
      this.rec.port.postMessage('stop');
    });
  }
}
