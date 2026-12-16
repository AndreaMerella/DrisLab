// Audio engine: context, master bus (DRIFT / SPACE), worklet loading, bounce recorder.
import { WORKLET_SRC } from './worklet.js';
import { encodeWav, makeIR, driveCurve } from './dsp.js';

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

    // scene: the preset-change fader (dip out, swap, come back in on the downbeat)
    this.scene = c.createGain();
    this.bus.connect(this.scene).connect(this.hp); this.hp.connect(this.tone).connect(this.shelf).connect(this.air).connect(this.glue);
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

  // capture(node): record any node to a WAV in the audio thread (no codecs, sample-exact).
  // returns { stop() → Promise<Blob WAV> }
  capture(node) {
    if (!this.hasWorklet) return null;
    const c = this.ctx, rec = new AudioWorkletNode(c, 'dris-rec', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
    const sink = c.createGain(); sink.gain.value = 0;
    node.connect(rec); rec.connect(sink).connect(c.destination);
    const L = [], R = []; let done = null;
    rec.port.onmessage = (e) => { if (e.data && e.data.done) return done && done(); L.push(e.data[0]); R.push(e.data[1]); };
    rec.port.postMessage('start');
    const join = (arr) => { const n = arr.reduce((a, b) => a + b.length, 0), out = new Float32Array(n); let o = 0; for (const a of arr) { out.set(a, o); o += a.length; } return out; };
    return {
      stop: () => new Promise((res) => {
        done = () => { try { node.disconnect(rec); } catch {} rec.disconnect(); sink.disconnect(); res(encodeWav([join(L), join(R)], c.sampleRate)); };
        rec.port.postMessage('stop');
      }),
    };
  }

  resume() { return this.ctx.state === 'running' ? Promise.resolve() : this.ctx.resume(); }
  get now() { return this.ctx.currentTime; }
  // run fn when the audio clock reaches `time` (for UI + control-rate changes)
  at(time, fn) {
    const ms = (time - this.ctx.currentTime) * 1000;
    if (ms <= 4) fn(); else setTimeout(fn, ms);
  }
  // for things you see: fire when the sound actually reaches the speakers, not when it leaves the
  // engine (output latency: a few ms wired, 150 ms or more on Bluetooth). Sound timing is untouched.
  atHeard(time, fn) {
    const lat = (this.ctx.outputLatency || 0) + (this.ctx.baseLatency || 0);
    this.at(time + lat, fn);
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

  // preset changes: fade the music (not the live input) out quickly, then back in at `time`
  sceneDip(tau = 0.025) { const g = this.scene.gain, t = this.ctx.currentTime; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.setTargetAtTime(0, t, tau); }
  sceneRise(time, dur = 0.03) { const g = this.scene.gain, t = Math.max(time, this.ctx.currentTime); g.cancelScheduledValues(this.ctx.currentTime); g.setValueAtTime(0, t); g.linearRampToValueAtTime(1, t + dur); }

  // --- MIC IN: your voice / instrument live in the mix (so BOUNCE records it over the music) ---
  // MIC IN. Echo cancellation stays ON: without it the mic hears the speakers
  // a few ms late and feeds them back = the "everything is flanged" comb sound.
  // While it's on, what you send is recorded; micOff() resolves to that take.
  // line: a guitar, a record player, a mixer through your audio interface — nothing touches the signal
  // (no echo cancelling, stereo kept, no rumble filter), so use headphones. to: an effect's input node,
  // so the input goes through the patch from there (null = straight to the master).
  async micOn({ radio = false, deviceId = '', line = false, to = null } = {}) {
    if (this.mic) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('this browser cannot open the microphone (it needs https or localhost)');
    const audio = line
      ? { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: { ideal: 2 }, latency: { ideal: 0 } }
      : { echoCancellation: true, noiseSuppression: false, autoGainControl: false };
    if (deviceId) audio.deviceId = { exact: deviceId };
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio }); }
    catch (e) { if (!deviceId || e.name !== 'OverconstrainedError') throw e; delete audio.deviceId; stream = await navigator.mediaDevices.getUserMedia({ audio }); }   // that input is gone: use the default
    const c = this.ctx, src = c.createMediaStreamSource(stream);
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = line ? 12 : 70; hp.Q.value = 0.7; // rumble / handling noise (a line keeps its bass)
    const clean = c.createGain();
    // RADIO VOICE: a 450 Hz–2.7 kHz band, driven, with a bed of static
    const rHP = c.createBiquadFilter(); rHP.type = 'highpass'; rHP.frequency.value = 450; rHP.Q.value = 0.9;
    const rLP = c.createBiquadFilter(); rLP.type = 'lowpass'; rLP.frequency.value = 2700; rLP.Q.value = 1.4;
    const rSh = c.createWaveShaper(); rSh.curve = driveCurve(0.55); rSh.oversample = '2x';
    const rade = c.createGain();
    const nb = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), nd = nb.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    const hiss = c.createBufferSource(); hiss.buffer = nb; hiss.loop = true;
    const hBP = c.createBiquadFilter(); hBP.type = 'bandpass'; hBP.frequency.value = 1600; hBP.Q.value = 0.6;
    const hG = c.createGain();
    const g = c.createGain(); g.gain.value = 0.9;
    const room = c.createGain(); room.gain.value = 0.5;   // a bit of the SPACE room, so the voice sits in the music
    src.connect(hp);
    hp.connect(clean).connect(g);
    hp.connect(rHP).connect(rLP).connect(rSh).connect(rade).connect(g);
    hiss.connect(hBP).connect(hG).connect(g); hiss.start();
    if (to) g.connect(to);               // through the patch from that effect on
    else { g.connect(this.glue); g.connect(room).connect(this.spaceSend); }   // after DRIFT, into glue + limiter → heard and in BOUNCE
    // record while MIC IN is on: your voice alone, and the whole mix (music + you), as WAV in the
    // audio thread — no browser codecs, so the takes are exact and play everywhere
    const voice = this.capture(g), mix = this.capture(this.out);
    let rec = null; const chunks = [];
    if (!voice && window.MediaRecorder) {   // fallback: no AudioWorklet
      const dest = c.createMediaStreamDestination(); g.connect(dest);
      try { rec = new MediaRecorder(dest.stream); rec.ondataavailable = (e) => e.data.size && chunks.push(e.data); rec.start(250); } catch { rec = null; }
    }
    // a level meter for the button: how loud you are right now
    const an = c.createAnalyser(); an.fftSize = 512; hp.connect(an);
    const buf = new Float32Array(an.fftSize);
    const level = () => { an.getFloatTimeDomainData(buf); let m = 0; for (const v of buf) m = Math.max(m, Math.abs(v)); return m; };
    this.micInfo = { line, label: (stream.getAudioTracks()[0] || {}).label || 'default input' };
    this.mic = { stream, nodes: [src, hp, clean, rHP, rLP, rSh, rade, hiss, hBP, hG, g, room, an], clean, rade, hG, rec, chunks, voice, mix, level, t0: performance.now() };
    this.setMicRadio(radio);
  }
  setMicRadio(on) {
    const m = this.mic; if (!m) return;
    const t = this.ctx.currentTime;
    m.radio = !!on;
    m.clean.gain.setTargetAtTime(on ? 0 : 1, t, 0.03);
    m.rade.gain.setTargetAtTime(on ? 1.3 : 0, t, 0.03);
    m.hG.gain.setTargetAtTime(on ? 0.035 : 0, t, 0.03);
  }
  get micRadio() { return !!(this.mic && this.mic.radio); }
  // stops the mic; resolves to { blob, secs } of what was sent (null if nothing)
  async micOff() {
    const m = this.mic; if (!m) return null;
    this.mic = null;
    const secs = (performance.now() - m.t0) / 1000;
    let voice = null, mix = null;
    if (m.voice) { [voice, mix] = await Promise.all([m.voice.stop(), m.mix.stop()]); }
    else if (m.rec && m.rec.state !== 'inactive') {
      const done = new Promise((res) => (m.rec.onstop = res));
      m.rec.stop(); await done;
      if (m.chunks.length) voice = new Blob(m.chunks, { type: m.rec.mimeType || 'audio/webm' });
    }
    m.stream.getTracks().forEach((t) => t.stop());
    for (const n of m.nodes) { try { if (n.stop) n.stop(); } catch {} n.disconnect(); }
    return (voice || mix) && secs > 0.5 ? { voice, mix, secs } : null;
  }
  micLevel() { return this.mic ? this.mic.level() : 0; }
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
