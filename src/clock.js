// Transport + sync.
//   OFF      : internal lookahead scheduler (16th-note steps).
//   MASTER   : internal scheduler, and emits 24 PPQN clock on
//              BroadcastChannel('vngrd-clock') and Web MIDI (0xF8/0xFA/0xFC).
//   FOLLOWER : steps advance from incoming 24 PPQN ticks (BroadcastChannel or MIDI);
//              every 6th tick = one 16th step. BPM is estimated from tick spacing.
//
// BroadcastChannel message shapes (sent; also accepted when following):
//   { type:'clock', ppqn:24, tick, bpm, at }   at = epoch ms (performance.timeOrigin + performance.now())
//   { type:'start', bpm, at }   { type:'stop' }   { type:'bpm', bpm }
// Followers also accept type 'tick'/'pulse' and messages without `at` (treated as "now").

const PPQN = 24;
const TICKS_PER_STEP = PPQN / 4;

export class Clock {
  constructor(engine) {
    this.e = engine;
    this.bpm = 138;
    this.mode = 'OFF';
    this.playing = false;
    this.step = 0;
    this.lookahead = 0.12;
    this.status = '';
    this.onStep = () => {};
    this.onState = () => {};
    this.onBpm = () => {};
    this.onNote = () => {};
    this.midiOuts = [];
    this.bc = 'BroadcastChannel' in window ? new BroadcastChannel('vngrd-clock') : null;
    if (this.bc) this.bc.onmessage = (e) => this._onBC(e.data);
  }

  get stepDur() { return 60 / this.bpm / 4; }

  setBpm(b, silent) {
    b = Math.max(20, Math.min(300, +b || this.bpm));
    if (this.mode === 'FOLLOWER' && !silent) return this.bpm; // tempo belongs to the master
    this.bpm = b;
    this.onBpm(b);
    if (this.mode === 'MASTER' && this.bc) this.bc.postMessage({ type: 'bpm', bpm: b, src: 'drislab' });
    return b;
  }

  async setMode(m) {
    this.mode = m;
    if (this._timer && m === 'FOLLOWER') { clearInterval(this._timer); this._timer = null; }
    if (m !== 'OFF') await this._initMIDI();
    if (m === 'FOLLOWER') this.status = this.playing ? 'WAIT CLOCK' : 'FOLLOW';
    else if (m === 'MASTER') this.status = `MASTER · ${this.midiOuts.length} MIDI OUT`;
    else this.status = '';
    if (this.playing && m !== 'FOLLOWER' && !this._timer) this._startInternal();
    this.onState();
  }

  start() {
    if (this.playing) return;
    this.playing = true;
    this.step = 0;
    if (this.mode === 'FOLLOWER') { this.status = 'WAIT CLOCK'; this._ext = 0; this.onState(); return; }
    this._startInternal();
    this.onState();
  }
  _startInternal() {
    this._next = this.e.now + 0.08;
    this._tick = 0;
    if (this.mode === 'MASTER') this._sendStart(this._next);
    clearInterval(this._timer);
    this._timer = setInterval(() => this._pump(), 25);
    this._pump();
  }
  stop() {
    if (!this.playing) return;
    this.playing = false;
    clearInterval(this._timer); this._timer = null;
    if (this.mode === 'MASTER') this._sendStop();
    if (this.mode === 'FOLLOWER') this.status = 'FOLLOW';
    this.onState();
  }

  _pump() {
    const now = this.e.now;
    if (this._next < now - 0.25) this._next = now + 0.05; // tab was throttled: skip, don't burst
    while (this._next < now + this.lookahead) {
      const t = this._next, d = this.stepDur;
      if (this.mode === 'MASTER') this._sendTicks(t, d);
      this.onStep(this.step, t, d);
      this.step++;
      this._next += d;
    }
  }

  // ---------- time conversion ----------
  _perf(t) { return performance.now() + (t - this.e.now) * 1000; }
  _epoch(t) { return performance.timeOrigin + this._perf(t); }
  _fromEpoch(at) {
    if (at == null) return this.e.now + 0.04;
    const t = this.e.now + (at - (performance.timeOrigin + performance.now())) / 1000;
    return Math.max(this.e.now + 0.005, t);
  }

  // ---------- MASTER out ----------
  _sendTicks(t, d) {
    for (let k = 0; k < TICKS_PER_STEP; k++) {
      const tt = t + (k * d) / TICKS_PER_STEP;
      const ts = this._perf(tt);
      for (const o of this.midiOuts) try { o.send([0xf8], ts); } catch (_) {}
      if (this.bc) this.bc.postMessage({ type: 'clock', ppqn: PPQN, tick: this._tick, bpm: this.bpm, at: this._epoch(tt), src: 'drislab' });
      this._tick++;
    }
  }
  _sendStart(t) {
    for (const o of this.midiOuts) try { o.send([0xfa], this._perf(t)); } catch (_) {}
    if (this.bc) this.bc.postMessage({ type: 'start', bpm: this.bpm, at: this._epoch(t), src: 'drislab' });
  }
  _sendStop() {
    for (const o of this.midiOuts) try { o.send([0xfc]); } catch (_) {}
    if (this.bc) this.bc.postMessage({ type: 'stop', src: 'drislab' });
  }

  // ---------- FOLLOWER in ----------
  _extStart() {
    this.playing = true; this.step = 0; this._ext = 0; this._win = [];
    this.status = 'EXT CLOCK'; this.onState();
  }
  _extStop() { if (this.playing) this.stop(); }
  _extTick(time, ppqn = PPQN) {
    if (this.mode !== 'FOLLOWER' || !this.playing) return;
    // tempo from the span of the last 4 beats of ticks (steadier than per-tick deltas)
    const win = this._win || (this._win = []);
    win.push(time * (PPQN / ppqn));
    if (win.length > PPQN * 4 + 1) win.shift();
    if (win.length > PPQN / 2) {
      const span = win[win.length - 1] - win[0];
      if (span > 0) {
        const est = Math.round(((60 * (win.length - 1)) / (PPQN * span)) * 10) / 10;
        if (est > 20 && est < 400 && Math.abs(est - this.bpm) >= 0.3) { this.bpm = est; this.onBpm(est); }
      }
    }
    const per = Math.max(1, Math.round(TICKS_PER_STEP * ppqn / PPQN));
    if (this._ext % per === 0) {
      if (this.status !== 'EXT CLOCK') { this.status = 'EXT CLOCK'; this.onState(); }
      this.onStep(this.step++, time, this.stepDur);
    }
    this._ext++;
  }
  _onBC(m) {
    if (!m || typeof m !== 'object' || this.mode !== 'FOLLOWER') return;
    const type = m.type || m.cmd;
    if (type === 'start' || type === 'continue') { if (m.bpm) this.setBpm(m.bpm, true); this._extStart(); }
    else if (type === 'stop') this._extStop();
    else if (type === 'bpm' && m.bpm) this.setBpm(m.bpm, true);
    else if (type === 'clock' || type === 'tick' || type === 'pulse') {
      if (!this.playing) this._extStart();        // join a running master mid-stream
      this._extTick(this._fromEpoch(m.at), m.ppqn || PPQN);
    }
  }

  // ---------- Web MIDI ----------
  async _initMIDI() {
    if (this.midi || !navigator.requestMIDIAccess) return;
    try {
      this.midi = await navigator.requestMIDIAccess({ sysex: false });
      const bind = () => {
        this.midiOuts = [...this.midi.outputs.values()];
        for (const inp of this.midi.inputs.values()) inp.onmidimessage = (ev) => this._onMIDI(ev);
      };
      bind();
      this.midi.onstatechange = () => { bind(); if (this.mode === 'MASTER') { this.status = `MASTER · ${this.midiOuts.length} MIDI OUT`; this.onState(); } };
    } catch (err) {
      console.warn('[dris] MIDI unavailable', err);
    }
  }
  // for MIDI learn: open Web MIDI (asks once), count inputs
  async enableMIDI() { await this._initMIDI(); return !!this.midi; }
  midiInputs() { return this.midi ? this.midi.inputs.size : 0; }
  _onMIDI(ev) {
    const [s, d1, d2] = ev.data;
    if (s >= 0xf8) {
      if (this.mode !== 'FOLLOWER') return;
      const t = Math.max(this.e.now, this.e.now + (ev.timeStamp - performance.now()) / 1000) + 0.04;
      if (s === 0xf8) this._extTick(t);
      else if (s === 0xfa || s === 0xfb) this._extStart();
      else if (s === 0xfc) this._extStop();
      return;
    }
    if (this.onMidi && this.onMidi(ev.data)) return;   // a MIDI-learn mapping took it
    if ((s & 0xf0) === 0x90 && d2 > 0) this.onNote(d1, d2 / 127);
  }
}
