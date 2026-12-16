// The mixing desk (same params as the native app's MIXER, so mix() in the code sounds the same):
//   voice → [strip: level · pan · mute/solo] → patch graph (the inserts) → OUT ┐
//                  └─ sends (post-fader) → ROOM (reverb) / ECHO (1/8. ping-pong) ┴→ master chain → MASTER
// Params: MIX.<CH>.LEVEL (dB) · .PAN · .MUTE · .SOLO · .ROOM · .ECHO
//         MIX.ROOM.LEVEL · MIX.ROOM.SIZE · MIX.ECHO.LEVEL · MIX.ECHO.FB · MIX.MASTER
import { makeIR } from './dsp.js';

const db = (d) => (d <= -59.5 ? 0 : Math.pow(10, d / 20));
// The mix by role, before any fader: only SUB owns the low end, so the others are high-passed
// below what they need (no mud, more headroom), and SUB sits 3 dB back so the rest can be heard.
// Mirrored in native/core/mixer.cpp (kClean) so the plugin sounds the same.
export const CLEAN = { HIT: { hp: 90 }, SUB: { trim: -3 }, BAND: { hp: 150 }, GRAIN: { hp: 220 }, PAD: { hp: 35 } };

export class Mixer {
  constructor(engine, params) {
    const c = (this.c = engine.ctx);
    this.engine = engine; this.params = params; this.strips = new Map();
    this.v = { roomLevel: 0, roomSize: 2.8, echoLevel: 0, echoFb: 0.38, master: 0 };
    // ROOM return
    this.roomIn = c.createGain();
    this.roomHp = c.createBiquadFilter(); this.roomHp.type = 'highpass'; this.roomHp.frequency.value = 220;
    this.room = c.createConvolver(); this.room.buffer = makeIR(c, this.v.roomSize, 0.55, 0.02);
    this.roomRet = c.createGain();
    this.roomIn.connect(this.roomHp).connect(this.room).connect(this.roomRet).connect(engine.bus);
    // ECHO return: L gets the input + R's repeat, R only repeats L → ping-pong
    this.echoIn = c.createGain();
    this.echoHp = c.createBiquadFilter(); this.echoHp.type = 'highpass'; this.echoHp.frequency.value = 160;
    this.dL = c.createDelay(2.5); this.dR = c.createDelay(2.5);
    this.lpL = c.createBiquadFilter(); this.lpL.type = 'lowpass'; this.lpL.frequency.value = 4200;
    this.lpR = c.createBiquadFilter(); this.lpR.type = 'lowpass'; this.lpR.frequency.value = 4200;
    this.fbL = c.createGain(); this.fbR = c.createGain();
    this.merge = c.createChannelMerger(2);
    this.echoRet = c.createGain();
    this.echoIn.connect(this.echoHp).connect(this.dL);
    this.dL.connect(this.lpL).connect(this.fbL).connect(this.dR);
    this.dR.connect(this.lpR).connect(this.fbR).connect(this.dL);
    this.dL.connect(this.merge, 0, 0); this.dR.connect(this.merge, 0, 1);
    this.merge.connect(this.echoRet).connect(engine.bus);
    this.masterBase = engine.out.gain.value;

    const P = params, num = (get, set, min, max, def, step) => ({ get, set, min, max, def, ...(step ? { step } : {}) });
    P.define('MIX.ROOM.LEVEL', num(() => this.v.roomLevel, (x) => { this.v.roomLevel = x; this._ramp(this.roomRet.gain, db(x)); }, -60, 6, 0));
    P.define('MIX.ROOM.SIZE', { ...num(() => this.v.roomSize, (x) => { this.v.roomSize = x; this._size(); }, 0.6, 8, 2.8), log: true });
    P.define('MIX.ECHO.LEVEL', num(() => this.v.echoLevel, (x) => { this.v.echoLevel = x; this._ramp(this.echoRet.gain, db(x)); }, -60, 6, 0));
    P.define('MIX.ECHO.FB', num(() => this.v.echoFb, (x) => { this.v.echoFb = x; this._ramp(this.fbL.gain, x); this._ramp(this.fbR.gain, x); }, 0, 0.85, 0.38));
    P.define('MIX.MASTER', num(() => this.v.master, (x) => { this.v.master = x; this._ramp(engine.out.gain, this.masterBase * db(x)); }, -60, 6, 0));
    for (const k of ['MIX.ROOM.LEVEL', 'MIX.ECHO.LEVEL', 'MIX.ECHO.FB', 'MIX.MASTER']) P.set(k, P.spec(k).def);
    this.setBpm(120);
  }

  _ramp(param, v) { param.setTargetAtTime(v, this.c.currentTime, 0.015); }
  _size() {
    clearTimeout(this._st);  // rebuilding an impulse is heavy: wait until the value settles
    this._st = setTimeout(() => { this.room.buffer = makeIR(this.c, this.v.roomSize, 0.55, 0.02); }, 120);
  }
  setBpm(bpm) {
    const t = Math.min(2.4, (60 / Math.max(20, bpm)) * 0.75);
    this.dL.delayTime.setTargetAtTime(t, this.c.currentTime, 0.08);
    this.dR.delayTime.setTargetAtTime(t, this.c.currentTime, 0.08);
  }

  // a channel strip in front of a graph source; returns the node the graph should use as its output
  strip(id, input, defPan = 0) {
    const c = this.c, s = { level: 0, pan: defPan, mute: 0, solo: 0, room: 0, echo: 0 };
    s.gain = c.createGain(); s.pan_ = c.createStereoPanner(); s.a = c.createGain(); s.b = c.createGain();
    s.a.gain.value = 0; s.b.gain.value = 0;
    const cl = CLEAN[id] || {};
    let head = input;
    if (cl.hp) { s.hp = c.createBiquadFilter(); s.hp.type = 'highpass'; s.hp.frequency.value = cl.hp; s.hp.Q.value = 0; head = head.connect(s.hp); }
    if (cl.trim) { s.trim = c.createGain(); s.trim.gain.value = db(cl.trim); head = head.connect(s.trim); }
    head.connect(s.gain).connect(s.pan_);
    s.pan_.connect(s.a).connect(this.roomIn);
    s.pan_.connect(s.b).connect(this.echoIn);
    s.input = input;
    this.strips.set(id, s);
    const k = `MIX.${id}.`, P = this.params;
    const def = (f, min, max, d, step) => P.define(k + f, { get: () => s[f.toLowerCase()], set: (x) => { s[f.toLowerCase()] = x; this._apply(); }, min, max, def: d, ...(step ? { step } : {}) });
    def('LEVEL', -60, 6, 0); def('PAN', -1, 1, defPan); def('MUTE', 0, 1, 0, 1); def('SOLO', 0, 1, 0, 1); def('ROOM', 0, 1, 0); def('ECHO', 0, 1, 0);
    this._apply();
    return s.pan_;
  }
  remove(id) {
    const s = this.strips.get(id); if (!s) return;
    try { s.input.disconnect(s.hp || s.trim || s.gain); } catch (_) {}
    for (const n of [s.hp, s.trim, s.gain, s.pan_, s.a, s.b]) if (n) n.disconnect();
    this.params.undefine(`MIX.${id}.`);
    this.strips.delete(id);
    this._apply();
  }
  _apply() {
    const any = [...this.strips.values()].some((s) => s.solo >= 0.5);
    for (const s of this.strips.values()) {
      const g = s.mute < 0.5 && (!any || s.solo >= 0.5) ? db(s.level) : 0;
      this._ramp(s.gain.gain, g);
      this._ramp(s.pan_.pan, s.pan);
      this._ramp(s.a.gain, s.room);
      this._ramp(s.b.gain, s.echo);
    }
  }
}
