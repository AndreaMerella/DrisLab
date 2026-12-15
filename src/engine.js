// Audio engine: context, master bus (DRIFT / SPACE), worklet loading, bounce recorder.
import { WORKLET_SRC } from './worklet.js';
import { encodeWav, makeIR } from './dsp.js';

export class Engine {
  constructor() {
    const c = (this.ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' }));
    // clean master: DC/rumble high-pass -> DRIFT tone -> de-harsh shelf + air LP -> glue comp -> brickwall
    this.bus = c.createGain(); this.bus.gain.value = 0.72;   // patch graph OUT lands here
    this.hp = c.createBiquadFilter(); this.hp.type = 'highpass'; this.hp.frequency.value = 28; this.hp.Q.value = 0.6;
    this.tone = c.createBiquadFilter();              // DRIFT wobbles this
    this.tone.type = 'lowpass'; this.tone.frequency.value = 18000; this.tone.Q.value = 0.4;
    // de-harsh: a gentle shelf off the top and nothing above ~16 kHz, so nothing in the
    // patch (crusher aliasing, folded noise, bright grains) can turn into hiss
    this.shelf = c.createBiquadFilter(); this.shelf.type = 'highshelf'; this.shelf.frequency.value = 8500; this.shelf.gain.value = -4.5;
    this.air = c.createBiquadFilter(); this.air.type = 'lowpass'; this.air.frequency.value = 16000; this.air.Q.value = 0.5;
    this.spaceSend = c.createGain();
    this.reverb = c.createConvolver(); this.reverb.buffer = makeIR(c, 3.6, 0.6, 0.025);
    this.revHP = c.createBiquadFilter(); this.revHP.type = 'highpass'; this.revHP.frequency.value = 240; // keep the low end dry
    this.revLP = c.createBiquadFilter(); this.revLP.type = 'lowpass'; this.revLP.frequency.value = 6500;  // dark, soft tail
    this.glue = c.createDynamicsCompressor();
    this.glue.threshold.value = -16; this.glue.knee.value = 10; this.glue.ratio.value = 2.5;
    this.glue.attack.value = 0.012; this.glue.release.value = 0.2;
    this.limiter = c.createDynamicsCompressor();
    this.limiter.threshold.value = -2.5; this.limiter.knee.value = 0; this.limiter.ratio.value = 20;
    this.limiter.attack.value = 0.001; this.limiter.release.value = 0.12;
    this.out = c.createGain(); this.out.gain.value = 0.9;
    this.analyser = c.createAnalyser(); this.analyser.fftSize = 1024;

    this.bus.connect(this.hp).connect(this.tone).connect(this.shelf).connect(this.air).connect(this.glue);
    this.hp.connect(this.spaceSend).connect(this.reverb).connect(this.revHP).connect(this.revLP).connect(this.glue);
    this.glue.connect(this.limiter).connect(this.out).connect(c.destination);
    this.out.connect(this.analyser);

    this.drift = 0.2; this.space = 0.25; this.wow = 0;   // wow: cents, random walk
    this.setSpace(this.space);
    this.hasWorklet = false;
    this.ready = this._loadWorklet();
    setInterval(() => this._driftTick(), 90);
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

  setSpace(v) { this.space = v; this.spaceSend.gain.setTargetAtTime(v * 0.7, this.ctx.currentTime, 0.05); }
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

  // --- MIC IN: your voice / instrument live in the mix (so BOUNCE records it over the music) ---
  async micOn() {
    if (this.mic) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('this browser cannot open the microphone (it needs https or localhost)');
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    const c = this.ctx, src = c.createMediaStreamSource(stream);
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 70; hp.Q.value = 0.7; // rumble / handling noise
    const g = c.createGain(); g.gain.value = 0.9;
    const room = c.createGain(); room.gain.value = 0.5;   // a bit of the SPACE room, so the voice sits in the music
    src.connect(hp).connect(g);
    g.connect(this.glue);                // dry, after DRIFT, into glue + limiter → heard and recorded
    g.connect(room).connect(this.spaceSend);
    this.mic = { stream, src, hp, g, room };
  }
  micOff() {
    const m = this.mic; if (!m) return;
    m.stream.getTracks().forEach((t) => t.stop());
    for (const n of [m.src, m.hp, m.g, m.room]) n.disconnect();
    this.mic = null;
  }
  get micLive() { return !!this.mic; }

  // --- BOUNCE WAV (realtime capture of the master) ---
  get canRecord() { return !!this.rec; }
  startRecording() { this._chunks = [[], []]; this.rec.port.postMessage('start'); }
  // exact-length capture starting at an audio-clock time (loopable renders)
  recordWindow(from, seconds) {
    this._chunks = [[], []];
    const done = this._finish();
    this.rec.port.postMessage({ from, frames: Math.round(seconds * this.ctx.sampleRate) });
    return done;
  }
  _finish() {
    return new Promise((res) => {
      this._recDone = () => {
        const join = (arr) => { const len = arr.reduce((a, b) => a + b.length, 0), out = new Float32Array(len); let o = 0; for (const a of arr) { out.set(a, o); o += a.length; } return out; };
        const blob = encodeWav([join(this._chunks[0]), join(this._chunks[1])], this.ctx.sampleRate);
        this._chunks = null; this._recDone = null;
        res(blob);
      };
    });
  }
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
