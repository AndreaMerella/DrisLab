// KIT: the original DrisLab voices, ported so old live-code keeps working —
// play('kick'|'snare'|'hihat'|'perc'|'clap'|'rim'), synth(type, note), tone(f, d),
// noise(type, {cutoff,res,drive,motion,attack,release,level}).
// All of it lands on one output that is patchable in the graph as KIT.
import { noiseBuffers, driveCurve, midiToFreq } from './dsp.js';

export function createKit(engine) {
  const c = engine.ctx;
  const out = c.createGain(); out.gain.value = 0.8;
  const env = (g, t, peak, dur, attack = 0) => {
    g.gain.setValueAtTime(attack ? 0.0001 : peak, t);
    if (attack) g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  };
  const nz = (t, dur, type = 'white') => {
    const s = c.createBufferSource(); s.buffer = noiseBuffers(c)[type]; s.loop = true;
    s.start(t, Math.random()); s.stop(t + dur + 0.02); return s;
  };
  const osc = (type, f, t, dur) => { const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.start(t); o.stop(t + dur + 0.02); return o; };

  const drums = {
    kick(t) { const o = osc('sine', 150, t, 0.5), g = c.createGain(); o.frequency.exponentialRampToValueAtTime(0.01, t + 0.5); env(g, t, 1, 0.5); o.connect(g).connect(out); },
    snare(t) { const n = nz(t, 0.2), f = c.createBiquadFilter(), g = c.createGain(); f.type = 'highpass'; f.frequency.value = 1000; env(g, t, 1, 0.2); n.connect(f).connect(g).connect(out); },
    hihat(t) { const n = nz(t, 0.05), f = c.createBiquadFilter(), g = c.createGain(); f.type = 'highpass'; f.frequency.value = 7000; env(g, t, 0.5, 0.05); n.connect(f).connect(g).connect(out); },
    perc(t) { const o = osc('sine', 800, t, 0.1), g = c.createGain(); o.frequency.exponentialRampToValueAtTime(100, t + 0.1); env(g, t, 0.3, 0.1); o.connect(g).connect(out); },
    clap(t) {
      const n = nz(t, 0.1), g = c.createGain();
      g.gain.setValueAtTime(0.8, t); g.gain.setValueAtTime(0, t + 0.02); g.gain.setValueAtTime(0.7, t + 0.04);
      g.gain.exponentialRampToValueAtTime(0.01, t + 0.1); n.connect(g).connect(out);
    },
    bass(t) { synth(t, 'bass', 50); },
    rim(t) { const o = osc('square', 400, t, 0.08), g = c.createGain(); env(g, t, 0.2, 0.08); o.connect(g).connect(out); },
  };

  const SYN = {
    bass: { w: 'sawtooth', q: 5, dur: 0.5, amp: 0.5 },
    lead: { w: 'square', q: 10, dur: 0.5, amp: 0.3 },
    pad: { w: 'sine', q: 2, dur: 1.2, amp: 0.2, attack: 0.1 },
    pluck: { w: 'sawtooth', q: 8, dur: 0.3, amp: 0.4 },
    stab: { w: 'square', q: 15, dur: 0.15, amp: 0.5 },
  };
  function synth(t, type = 'bass', note = 48, vel = 1) {
    const s = SYN[type] || SYN.bass, f = midiToFreq(note);
    const o = osc(s.w, f, t, s.dur), fl = c.createBiquadFilter(), g = c.createGain();
    o.detune.value = engine.driftCents();
    fl.type = 'lowpass'; fl.Q.value = s.q;
    fl.frequency.setValueAtTime(f * (type === 'pluck' ? 8 : type === 'stab' ? 6 : type === 'lead' ? 4 : 3), t);
    if (type === 'bass' || type === 'pluck') fl.frequency.exponentialRampToValueAtTime(f, t + (type === 'bass' ? 0.2 : 0.1));
    env(g, t, s.amp * vel, s.dur, s.attack);
    o.connect(fl).connect(g).connect(out);
  }
  function tone(t, freq = 440, dur = 0.3) { const o = osc('sine', freq, t, dur), g = c.createGain(); env(g, t, 0.3, dur); o.connect(g).connect(out); }

  // original noise voice: colored noise -> resonant filter (+motion sweep) -> drive -> env
  function noise(t, o) {
    const n = (v, d) => (v == null ? d : v > 1 ? v / 100 : v);
    const type = o.type || 'pink', cutoff = o.cutoff ?? 1200, res = o.res ?? 6;
    const drive = n(o.drive, 0.15), motion = n(o.motion, 0.25), level = n(o.level, 0.7);
    const attack = o.attack ?? 0.01, release = o.release ?? 0.6, dur = attack + release + 0.05;
    const s = c.createBufferSource(); s.buffer = noiseBuffers(c)[type] || noiseBuffers(c).pink; s.loop = true;
    s.playbackRate.value = 0.6 + Math.random() * 0.8;
    const f = c.createBiquadFilter(); f.type = o.filterType || 'lowpass'; f.Q.value = res;
    f.frequency.setValueAtTime(Math.max(40, cutoff), t);
    if (motion > 0.01) {
      f.frequency.exponentialRampToValueAtTime(Math.max(60, Math.min(18000, cutoff * (1 + motion * 6))), t + attack + 0.001);
      f.frequency.exponentialRampToValueAtTime(Math.max(40, cutoff), t + dur);
    }
    let node = s.connect(f);
    if (drive > 0.01) { const w = c.createWaveShaper(); w.curve = driveCurve(drive); w.oversample = '2x'; node = node.connect(w); }
    const g = c.createGain(); env(g, t, Math.max(0.001, level), dur, attack);
    node.connect(g).connect(out);
    s.start(t); s.stop(t + dur + 0.05);
  }

  return {
    output: out,
    trigger(time, o) {
      if (o.kind === 'drum') (drums[o.name] || drums.perc)(time);
      else if (o.kind === 'synth') synth(time, o.type, o.note, o.vel);
      else if (o.kind === 'tone') tone(time, o.freq, o.dur);
      else if (o.kind === 'noise') noise(time, o);
    },
  };
}
