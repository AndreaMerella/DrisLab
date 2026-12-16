// SINGLE-SAMPLE SPECTRAL ARCHAEOLOGY
// One source — a generated place (rain, forest, waves…), a generated instrument
// (chord, rhodes, choir…), your own file or 4 s from the microphone — optionally
// edited (REV / SLOW / VAPOR / WARM / SHUF / OCT) — is analysed (onsets +
// spectral peaks) and carved into four voices:
//   HIT   transient slice, high-passed, snapped to detected onsets
//   SUB   looped low segment, pitched down, low-passed + driven
//   BAND  slice pushed through a resonant band carved at a detected spectral peak
//   GRAIN windowed micro-grains sprayed around a dig point
import { rng, normalize, fft, HANN, clamp, driveCurve, encodeWav } from '../dsp.js';
import { dragValue, h } from '../ui/drag.js';
import { chains } from '../chains.js';
import { bank, RADIO_SR } from '../radio.js';

const SR = 44100, LEN_S = 4;
const VOICES = ['HIT', 'SUB', 'BAND', 'GRAIN'];
// wob() bass (native voices.cpp mirrors these numbers)
const wobOpts = (o) => ({ shape: Math.round(clamp(o.shape || 0, 0, 3)), cut: clamp(o.cut ?? 160, 30, 4000), res: clamp(o.res ?? 6, 0.5, 18), depth: clamp(o.depth ?? 0.75, 0, 1), grit: clamp(o.grit ?? 0.5, 0, 1) });
// cutoff after `ph` wobbles: closed at the start of each, fully open halfway, up to 5 octaves above cut
// shapes: 0 sine (wub) · 1 down (opens at once, closes over the cycle) · 2 up (yoy) · 3 square (gated, edges softened)
const wobShape = (s, ph) => { const p = ph - Math.floor(ph);
  return s === 1 ? Math.pow(1 - p, 1.6) : s === 2 ? p * p : s === 3 ? 0.5 + 0.5 * Math.tanh(6 * Math.sin(2 * Math.PI * p)) : 0.5 - 0.5 * Math.cos(2 * Math.PI * p); };
const wobCut = (W, ph) => Math.min(16000, W.cut * Math.pow(2, W.depth * 5 * wobShape(W.shape, ph)));
// grit: tanh drive on the saw, 1x … 13x into the curve (keeps its edge, adds weight)
const gritCurves = new Map();
const gritCurve = (amt) => {
  const k = Math.round(amt * 20) / 20; if (gritCurves.has(k)) return gritCurves.get(k);
  const n = 2048, cv = new Float32Array(n), g = 1 + 12 * k;
  for (let i = 0; i < n; i++) cv[i] = Math.tanh(((i / (n - 1)) * 2 - 1) * g) / Math.tanh(g);
  gritCurves.set(k, cv); return cv;
};
// rhythm sources are drummed on a 16th grid: seconds per 16th (break 120 bpm, jungle 136 bpm)
const SLICE_SEC = { break: 0.125, jungle: 60 / 136 / 4 };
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
  jungle(r, d) { // 2 bars of an amen-STYLE break at 136 bpm on a straight 16th grid, synthesised (no sample):
    // tight kick, ringing snare with ghosts, ride with bell, crash — slices() plays it at any tempo
    const st = (60 / 136 / 4) * SR, hit = (at, fn, len) => { for (let j = 0; j < len && at + j < d.length; j++) d[at + j] += fn(j / SR, j); };
    const kick = (a, g) => hit(a, (t) => (Math.sin(TAU * (58 * t + (140 / 40) * (1 - Math.exp(-t * 40)))) * Math.exp(-t * 16) + (t < 0.0015 ? 0.4 : 0)) * 0.95 * g, SR * 0.22);
    let sp = 0;
    const snare = (a, g) => hit(a, (t) => { const n = r() * 2 - 1, y = n - sp * 0.85; sp = n;
      const body = Math.sin(TAU * 196 * t) * 0.6 + Math.sin(TAU * 362 * t + 1) * 0.25 + Math.sin(TAU * 524 * t) * 0.12;
      return Math.tanh((body * Math.exp(-t * 26) + y * 0.9 * Math.exp(-t * 11)) * 1.7) * 0.78 * g; }, SR * 0.3);
    const RF = [3120, 4307, 5280, 6421, 7533, 9017];
    let rp = 0;
    const ride = (a, g, bell) => hit(a, (t) => { let m = 0; for (const f of RF) m += Math.sin(TAU * f * t) > 0 ? 1 : -1;
      const n = r() * 2 - 1, x = (m / 6) * 0.55 + n * 0.45, y = x - rp; rp = x;
      return (y * Math.exp(-t * 7) * 0.15 + (bell ? Math.sin(TAU * 1180 * t) * Math.exp(-t * 9) * 0.07 : 0)) * g; }, SR * 0.45);
    const crash = (a, g) => hit(a, (t) => { const n = r() * 2 - 1, y = n - rp; rp = n; return y * Math.exp(-t * 3.2) * 0.22 * g; }, SR * 1.2);
    // bar 1 is the classic: K . K . S . . S . S K K . S . S ; bar 2 moves the last snare and drops a crash
    const K = { 0: 1, 2: 0.9, 10: 0.9, 11: 0.85, 16: 1, 18: 0.9, 26: 0.9 };
    const S = { 4: 1, 7: 0.5, 9: 0.55, 12: 1, 15: 0.5, 20: 1, 23: 0.5, 25: 0.55, 30: 0.9 };
    if (r() < 0.5) K[27] = 0.8; else { S[28] = 0.45; S[31] = 0.4; }
    const crashAt = r() < 0.6 ? 26 : -1;
    for (let i = 0; i < 32; i++) {
      const at = Math.floor(i * st);
      if (K[i]) kick(at, K[i]);
      if (S[i]) snare(at, S[i]); else if (r() < 0.08) snare(at, 0.16);
      if (i === crashAt) crash(at, 1);
      else if (i % 2 === 0) ride(at, i % 4 ? 0.75 : 1, i % 8 === 0); else if (r() < 0.2) ride(at, 0.3, false);
    }
    for (let i = 0; i < d.length; i++) d[i] = Math.tanh(d[i] * 1.25) / 1.05;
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
  radio(r, d) { // intercepted radio: band-limited static, squelch, garbled voices, a whistle, morse
    const N = d.length;
    let hp = 0, lp1 = 0, lp2 = 0, n1 = 0;
    for (let i = 0; i < N; i++) { // the noise floor between transmissions
      const t = i / SR, n = r() * 2 - 1;
      hp += 0.06 * (n - hp); lp1 += 0.35 * ((n - hp) - lp1); n1 = lp1;
      d[i] = n1 * 0.09 + Math.sin(TAU * (900 + 600 * Math.sin(TAU * 0.37 * t)) * t) * 0.018;
    }
    let at;
    if (bank.lines.length) { // real words: lines from the radio bank, squelch between them
      const L = bank.lines, first = Math.floor(r() * L.length);
      at = Math.floor((0.12 + r() * 0.1) * SR);
      for (let k = 0; k < L.length; k++) {
        const src = L[(first + k) % L.length].data, len = Math.floor(src.length * SR / RADIO_SR);
        if (k > 0 && at + 600 + len + 5000 > N) break;
        for (let j = 0; j < 600 && at + j < N; j++) d[at + j] += (r() * 2 - 1) * 0.5 * (1 - j / 600);
        let h1 = 0, l1 = 0, l2 = 0; const b = at + 600;
        for (let j = 0; j < len && b + j < N; j++) {
          const x = j * RADIO_SR / SR, i0 = Math.floor(x), f = x - i0;
          let v = (src[i0] || 0) * (1 - f) + (src[i0 + 1] || 0) * f;
          h1 += 0.055 * (v - h1); v -= h1; l1 += 0.33 * (v - l1); l2 += 0.33 * (l1 - l2);
          d[b + j] = d[b + j] * 0.35 + Math.tanh(l2 * 3) * 0.6 * (0.8 + 0.2 * Math.sin(TAU * 3.1 * ((b + j) / SR)));
        }
        const end = Math.min(N - 5000, b + len);
        for (let j = 0; j < 5000; j++) d[end + j] += (r() * 2 - 1) * 0.45 * Math.exp(-j / 1600);
        at = end + 5000 + Math.floor((0.12 + r() * 0.18) * SR);
      }
    } else { // bank not loaded yet: garbled formant voices stand in
      const VOW = [[800, 1200], [500, 1900], [300, 2300], [500, 900], [350, 800], [650, 1700]];
      const reso = (F, BW) => { const rr = Math.exp(-Math.PI * BW / SR); return [2 * rr * Math.cos(TAU * F / SR), -rr * rr]; };
      const tx = 2 + Math.floor(r() * 2);
      at = Math.floor(r() * 0.25 * SR);
      for (let k = 0; k < tx && at < N - SR * 0.5; k++) {
        const len = Math.floor((0.7 + r() * 0.7) * SR), end = Math.min(N - 6000, at + len);
        for (let j = 0; j < 600; j++) d[at + j] += (r() * 2 - 1) * 0.5 * (1 - j / 600); // squelch opens
        // a voice: glottal pulses through two moving formants, syllable by syllable
        const f0 = 95 + r() * 90; let pos = at + 600, ph = 0, y1 = 0, y2 = 0, z1 = 0, z2 = 0, h1 = 0, l1 = 0, l2 = 0;
        while (pos < end) {
          const sl = Math.floor((0.06 + r() * 0.13) * SR), v = VOW[Math.floor(r() * VOW.length)], fric = r() < 0.35, gap = r() < 0.2;
          const [a1, a2] = reso(v[0], 90), [b1, b2] = reso(v[1], 140);
          for (let j = 0; j < sl && pos + j < end; j++) {
            const x = j / sl, i = pos + j, t = (i - at) / len;
            const pitch = f0 * (1.15 - 0.3 * t) * (1 + 0.04 * Math.sin(TAU * 5 * j / SR));
            ph += pitch / SR; let src = 0; if (ph >= 1) { ph -= 1; src = 1; }
            src += (r() * 2 - 1) * 0.03;
            const ya = src + a1 * y1 + a2 * y2; y2 = y1; y1 = ya;
            const yb = src + b1 * z1 + b2 * z2; z2 = z1; z1 = yb;
            let s = (ya * 0.06 + yb * 0.045) * Math.pow(Math.sin(Math.PI * x), 0.6);
            if (fric && x < 0.3) s += (r() * 2 - 1) * 0.25 * (1 - x / 0.3);
            if (gap) s *= 0.08;
            h1 += 0.055 * (s - h1); s -= h1;                 // radio band: ~400 Hz…
            l1 += 0.33 * (s - l1); l2 += 0.33 * (l1 - l2);  // …to ~2.8 kHz
            s = Math.tanh(l2 * 5) * 0.55 * (0.78 + 0.22 * Math.sin(TAU * 3.1 * (i / SR)));
            d[i] = d[i] * 0.35 + s;                           // the carrier quiets the static
          }
          pos += sl;
        }
        for (let j = 0; j < 5000; j++) d[end + j] += (r() * 2 - 1) * 0.45 * Math.exp(-j / 1600); // squelch tail
        at = end + 5000 + Math.floor((0.15 + r() * 0.35) * SR);
      }
    }
    if (at < N - SR * 0.4) { // morse in the last gap
      let p = at;
      while (p < N - 9000) {
        const L = Math.floor((r() < 0.5 ? 0.06 : 0.18) * SR);
        for (let j = 0; j < L; j++) d[p + j] += Math.sin(TAU * 620 * j / SR) * 0.22 * Math.min(1, j / 80, (L - j) / 80);
        p += L + Math.floor(0.06 * SR);
      }
    }
  },
  // ---- places: field-recording style atmospheres ----
  rain(r, d) { // soft band of rain, droplets on leaves and glass, a far roof
    let a = 0, b = 0, c2 = 0;
    for (let i = 0; i < d.length; i++) {
      const n = r() * 2 - 1; a += 0.22 * (n - a); b += 0.018 * (n - b); c2 += 0.004 * (n - c2);
      const swell = 0.75 + 0.25 * Math.sin(TAU * 0.13 * i / SR + 1.3);
      d[i] = (a - b) * 0.3 * swell + c2 * 0.9;
    }
    const drops = 300 + Math.floor(r() * 200);
    for (let k = 0; k < drops; k++) {
      const at = Math.floor(r() * (d.length - 2000)), f = 1400 + r() * 3200, g = 0.02 + r() ** 3 * 0.25, dec = 180 + r() * 500;
      for (let j = 0; j < 1600; j++) { const e = Math.exp(-j / dec); d[at + j] += Math.sin(TAU * f * (1 - j / 5000) * j / SR) * e * g; }
    }
    for (let k = 0; k < 14; k++) { // heavier drops: little lowpassed thuds
      const at = Math.floor(r() * (d.length - 3000)); let lp = 0;
      for (let j = 0; j < 3000; j++) { lp += 0.08 * ((r() * 2 - 1) - lp); d[at + j] += lp * Math.exp(-j / 500) * 1.6; }
    }
  },
  forest(r, d) { // wind through trees, birdsong phrases, one far bird
    let w = 0, w2 = 0;
    for (let i = 0; i < d.length; i++) {
      const t = i / SR, gust = 0.55 + 0.45 * Math.sin(TAU * 0.21 * t + 0.4) * Math.sin(TAU * 0.07 * t);
      const n = r() * 2 - 1; w += (0.01 + 0.03 * gust) * (n - w); w2 += 0.25 * (w - w2);
      d[i] = w2 * 1.8 * gust;
    }
    const phrases = 4 + Math.floor(r() * 4);
    for (let p = 0; p < phrases; p++) {
      let at = Math.floor(r() * (d.length - SR)); const f0 = 2200 + r() * 2600, far = r() < 0.3 ? 0.25 : 1;
      const syl = 2 + Math.floor(r() * 5), kind = Math.floor(r() * 3);
      for (let s = 0; s < syl; s++) {
        const L = Math.floor((0.05 + r() * 0.12) * SR); let ph = 0;
        for (let j = 0; j < L && at + j < d.length; j++) {
          const x = j / L, env = Math.sin(Math.PI * x) ** 2;
          const f = kind === 0 ? f0 * (1.3 - 0.5 * x) : kind === 1 ? f0 * (1 + 0.12 * Math.sin(TAU * 38 * j / SR)) : f0 * (0.8 + 0.5 * x * x);
          ph += TAU * f / SR; d[at + j] += Math.sin(ph) * env * 0.22 * far;
        }
        at += L + Math.floor((0.03 + r() * 0.08) * SR);
      }
    }
  },
  waves(r, d) { // surf: swell, break, foam, undertow
    let lp = 0, low = 0; const T = 3.2 + r() * 1.6, off = r() * T;
    for (let i = 0; i < d.length; i++) {
      const t = i / SR, ph = ((t + off) % T) / T;
      const env = ph < 0.55 ? (ph / 0.55) ** 2 : Math.exp(-(ph - 0.55) * 6);
      const n = r() * 2 - 1; lp += (0.015 + 0.2 * env) * (n - lp); low += 0.003 * (n - low);
      d[i] = lp * (0.25 + 1.1 * env) + low * 2.2;
    }
  },
  // ---- music: harmonic material to dig notes out of ----
  rhodes(r, d) { // two electric-piano chords, strummed, with tremolo
    const PROG = [[[53, 57, 60, 64], [52, 55, 59, 62]], [[50, 53, 57, 60, 64], [55, 59, 62, 65]], [[56, 60, 63, 67], [55, 58, 62, 65]], [[57, 60, 64, 67], [53, 57, 60, 64]]];
    const prog = PROG[Math.floor(r() * PROG.length)], tr = Math.floor(r() * 5) - 2;
    prog.forEach((ch, ci) => {
      const at0 = Math.floor(ci * d.length / 2);
      [ch[0] - 12, ...ch].forEach((m, k) => {
        const f = 440 * Math.pow(2, (m + tr - 69) / 12), at = at0 + Math.floor(k * (0.012 + r() * 0.01) * SR), g = k ? 0.32 : 0.4;
        for (let j = 0; j < d.length / 2 && at + j < d.length; j++) {
          const t = j / SR, I = 1.5 * Math.exp(-t * 3) + 0.25;
          const s = Math.sin(TAU * f * t + I * Math.sin(TAU * f * t)) + Math.sin(TAU * f * 7.02 * t) * 0.04 * Math.exp(-t * 40);
          d[at + j] += s * g * Math.exp(-t * 0.8) * Math.min(1, j / 60);
        }
      });
    });
    for (let i = 0; i < d.length; i++) d[i] *= 1 + 0.18 * Math.sin(TAU * 4.2 * i / SR);
  },
  choir(r, d) { // three-note ensemble through moving vowel formants
    const root = 48 + Math.floor(r() * 7), ivs = [[0, 3, 7, 10], [0, 4, 7, 14], [0, 3, 7, 14]][Math.floor(r() * 3)];
    const osc = ivs.flatMap((x) => [-9, 0, 8].map((c) => ({ f: 440 * Math.pow(2, (root + x + 12 - 69 + c / 100) / 12), ph: r(), vib: 4.5 + r() })));
    const src = new Float32Array(d.length);
    for (let i = 0; i < d.length; i++) {
      const t = i / SR; let s = 0;
      for (const o of osc) { o.ph = (o.ph + o.f * (1 + 0.004 * Math.sin(TAU * o.vib * t)) / SR) % 1; s += o.ph * 2 - 1; }
      src[i] = s / osc.length;
    }
    const bp = (f0, f1, q, g) => { // RBJ bandpass with a gliding centre
      let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
      for (let i = 0; i < d.length; i++) {
        if (i % 64 === 0) {
          const f = f0 + (f1 - f0) * (0.5 - 0.5 * Math.cos(TAU * 0.2 * i / SR)), w = TAU * f / SR, al = Math.sin(w) / (2 * q), a0 = 1 + al;
          var b0 = al / a0, b2 = -al / a0, a1 = -2 * Math.cos(w) / a0, a2 = (1 - al) / a0;
        }
        const y = b0 * src[i] + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = src[i]; y2 = y1; y1 = y;
        d[i] += y * g;
      }
    };
    bp(750, 520, 6, 1); bp(1150, 850, 7, 0.6); bp(2600, 2450, 9, 0.18);
    for (let i = 0; i < d.length; i++) d[i] *= Math.min(1, i / (SR * 0.5));
  },
  glass(r, d) { // music-box bells on a pentatonic
    const scale = [0, 2, 4, 7, 9, 12, 14, 16, 19], root = 60 + Math.floor(r() * 7);
    const n = 7 + Math.floor(r() * 6);
    for (let k = 0; k < n; k++) {
      const at = Math.floor((k / n) * (d.length - SR * 0.4) + r() * SR * 0.15), m = root + scale[Math.floor(r() * scale.length)];
      const f = 440 * Math.pow(2, (m - 69) / 12), g = 0.25 + r() * 0.25;
      for (let j = 0; j < SR * 2.2 && at + j < d.length; j++) {
        const t = j / SR;
        d[at + j] += (Math.sin(TAU * f * t) * Math.exp(-t * 1.6) + Math.sin(TAU * f * 2 * t) * 0.2 * Math.exp(-t * 3) + Math.sin(TAU * f * 3.01 * t) * 0.1 * Math.exp(-t * 6)) * g * Math.min(1, j / 40);
      }
    }
  },
};

// source picker groups (UI)
export const GROUPS = [['PLACES', ['rain', 'forest', 'waves', 'fan', 'hum', 'radio']], ['MUSIC', ['chord', 'rhodes', 'choir', 'glass']], ['RHYTHM', ['break', 'jungle', 'glitch', 'metal']]];
export const SRC_TIPS = {
  rain: 'rain on leaves and glass', forest: 'wind in trees + birdsong', waves: 'surf breaking on a shore', fan: 'an old desk fan', hum: 'mains hum + relay clicks', radio: 'intercepted radio: squelch, static, garbled voices, morse',
  chord: 'a dark minor-9 synth chord', rhodes: 'two electric-piano chords', choir: 'a small vowel choir', glass: 'music-box bells',
  break: 'a swung breakbeat', jungle: 'a syncopated jungle break: ghost snares, rolls, ride (synthesised, amen-style)', glitch: 'digital failure, clicks, chirps', metal: 'FM clangs and bells',
};

// ---------- sample tools: non-destructive, re-applied from the original ----------
export const TOOLS = {
  rev: { tip: 'play the whole sample backwards', fn: (d) => d.slice().reverse() },
  slow: { tip: 'half-speed tape: an octave lower and twice as long', fn: (d) => resample(d, 0.5) },
  vapor: { tip: 'vaporwave: 80% speed, warm, wobbly tape', fn: (d, sr) => warm(resample(d, 0.8, 0.006), sr) },
  warm: { tip: 'roll off the highs and add soft tape saturation', fn: (d, sr) => warm(d, sr) },
  shuf: { tip: 'cut into 8 slices and shuffle them (breakcore)', fn: (d, sr, r) => { const n = 8, L = Math.floor(d.length / n), order = [...Array(n).keys()].sort(() => r() - 0.5), o = new Float32Array(L * n); order.forEach((k, i) => o.set(d.subarray(k * L, k * L + L), i * L)); return o; } },
  oct: { tip: 'double speed: an octave up', fn: (d) => resample(d, 2) },
};
function resample(d, rate, wow = 0) {
  const n = Math.min(Math.floor(d.length / rate), SR * 30), o = new Float32Array(n);
  let p = 0;
  for (let i = 0; i < n; i++) {
    const k = Math.floor(p), f = p - k; o[i] = (d[k] || 0) * (1 - f) + (d[k + 1] || 0) * f;
    p += rate * (1 + wow * Math.sin(TAU * 0.45 * i / SR) + wow * 0.5 * Math.sin(TAU * 1.7 * i / SR));
  }
  return o;
}
function warm(d, sr) {
  const o = new Float32Array(d.length), a = 1 - Math.exp(-TAU * 3800 / sr), k = Math.tanh(1.8);
  let y = 0, y2 = 0;
  for (let i = 0; i < d.length; i++) { y += a * (d[i] - y); y2 += a * (y - y2); o[i] = Math.tanh(y2 * 1.8) / k; }
  return o;
}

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

const DEFAULT_CODE = `// SPECTRAL ARCHAEOLOGY — every voice is carved from the SOURCE above.
// Change anything, then Ctrl/Cmd+Enter: it switches on the next bar. Stuck? HOW TO CODE ↑
bpm(84)

chords('Am9 Fmaj7 Cmaj9 G6', { style: 'pad', bars: 2 })   // the harmony

seq('SUB',   'X . . . | . . . . | . . X . | . . . .')      // kick / sub
seq('HIT',   '. . . . | X . . . | . . . . | X . x*3 .')    // snare-ish slice
seq('GRAIN', 'x x x | x x x | x x x | x x*3 x')            // triplet texture
seq('BAND',  '0 . . . | 7 . . . | . 3 . . | 10 . . .')     // melody from the sample's own notes

every(4, () => set('BAND.peak', choose([0, 1, 2])))
rule('nudge', { every: 2, target: 'FILT.cut', range: [800, 6000] })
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
    this.source = { kind: 'hum', seed: 7, name: 'HUM #7', fx: [] };
    this.v = {
      HIT: { pos: 0.1, len: 0.09, tone: 900, pitch: 0, vol: 1, rev: 0 },
      SUB: { pos: 0.3, len: 0.8, cut: 140, pitch: -12, vol: 1, rev: 0 },
      BAND: { pos: 0.5, len: 0.35, peak: 0, q: 18, pitch: 0, vol: 1, rev: 0 },
      GRAIN: { pos: 0.7, spray: 0.3, dens: 5, size: 0.06, pitch: 0, vol: 1, rev: 0 },
    };
    const def = (k, spec) => params.define(k, spec);
    const P = (voice, key, min, max, extra = {}) => def(`${voice}.${key}`, {
      get: () => this.v[voice][key], set: (val) => { this.v[voice][key] = val; this.dirty = true; }, min, max, def: this.v[voice][key], ...extra,
    });
    for (const v of VOICES) {
      P(v, 'pos', 0, 1); P(v, 'pitch', -36, 24, { step: 1 }); P(v, 'rev', 0, 1, { step: 1 });
      def(`${v}.vol`, { get: () => this.v[v].vol, set: (x) => { this.v[v].vol = x; this.outputs[v].gain.setTargetAtTime(x, c.currentTime, 0.02); }, min: 0, max: 1.5, def: 1 });
    }
    P('HIT', 'len', 0.01, 0.4, { log: true }); P('HIT', 'tone', 40, 8000, { log: true });
    P('SUB', 'len', 0.1, 2.5, { log: true }); P('SUB', 'cut', 40, 600, { log: true });
    P('BAND', 'len', 0.04, 1.5, { log: true }); P('BAND', 'peak', 0, 7, { step: 1 }); P('BAND', 'q', 1, 60, { log: true });
    P('GRAIN', 'spray', 0, 1); P('GRAIN', 'dens', 1, 16, { step: 1 }); P('GRAIN', 'size', 0.005, 0.25, { log: true });
    this.synth('hum', 7);
  }

  // ---------- sources ----------
  refreshRadio() { if (this.source.kind === 'radio') this.synth('radio', this.source.seed, this.source.fx); }
  synth(kind, seed, fx = []) {
    const d = new Float32Array(SR * LEN_S);
    SOURCES[kind](rng(seed), d);
    this.source = { kind, seed, name: `${kind.toUpperCase()} #${seed}`, fx: [...fx] };
    this.fileB64 = null;
    this.sliceFrac = SLICE_SEC[kind] ? SLICE_SEC[kind] / LEN_S : null;   // where the 16ths sit, for slices()
    this.orig = d; this.origSR = SR;
    this._apply();
  }
  // sample tools: rebuild the playable buffer from the untouched original
  _apply() {
    let d = this.orig;
    const fx = (this.source.fx || []).filter((t) => TOOLS[t]);
    fx.forEach((t, i) => { d = TOOLS[t].fn(d, this.origSR, rng((this.source.seed || 1) * 31 + i)); });
    d = d === this.orig ? d.slice() : d;
    normalize(d);
    const n = Math.min(32, Math.floor(this.origSR * 0.004)); // tiny edge fades: no clicks at the loop points
    for (let i = 0; i < n; i++) { d[i] *= i / n; d[d.length - 1 - i] *= i / n; }
    const buf = this.c.createBuffer(1, d.length, this.origSR); buf.getChannelData(0).set(d);
    const bufR = this.c.createBuffer(1, d.length, this.origSR); bufR.getChannelData(0).set(d.slice().reverse());
    this.bufR = bufR;
    this.setBuffer(buf);
    this._markTools();
  }
  tool(name) {
    if (name === 'reset') this.source.fx = [];
    else if (TOOLS[name]) { const fx = this.source.fx || (this.source.fx = []); const i = fx.indexOf(name); if (i >= 0) fx.splice(i, 1); else fx.push(name); }
    else throw new Error(`no sample tool "${name}" — try ${Object.keys(TOOLS).join(' ')} reset`);
    this._apply();
    this.host.log(`◇ sample ${this.source.fx.length ? this.source.fx.join(' → ') : 'reset to original'}`);
  }
  _markTools() {
    if (!this.toolEls) return;
    for (const k in this.toolEls) this.toolEls[k].classList.toggle('on', (this.source.fx || []).includes(k));
  }
  async loadFile(file) {
    const ab = await file.arrayBuffer();
    const dec = await this.c.decodeAudioData(ab);
    const len = Math.min(dec.length, Math.floor(dec.sampleRate * 30));
    const buf = this.c.createBuffer(1, len, dec.sampleRate), d = buf.getChannelData(0);
    for (let ch = 0; ch < dec.numberOfChannels; ch++) { const s = dec.getChannelData(ch); for (let i = 0; i < len; i++) d[i] += s[i] / dec.numberOfChannels; }
    normalize(d);
    this.source = { kind: 'file', name: file.name.slice(0, 40).toUpperCase(), fx: [] };
    this.orig = d.slice(); this.origSR = dec.sampleRate; this.sliceFrac = null;
    this._apply();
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
    const R = v.rev >= 0.5 && this.bufR;
    const src = (r = rate) => { const s = c.createBufferSource(); s.buffer = R ? this.bufR : buf; s.playbackRate.value = r; return s; };
    // where a slice starts: mirrored when the voice plays reversed, so it digs the same spot
    const at = (pos, len) => (R ? clamp(D - pos * D - len, 0, D * 0.999) : pos * D * 0.999);
    const g = c.createGain();
    if (voice === 'HIT' && o.slice != null) {
      // slices(): the source as a chopped break — slice k on its step, re-pitched so a 16th of the
      // sample lasts a 16th of the song, gated at the step (or the slice end) with tiny fades
      const sl0 = this.sliceFrac ? this.sliceFrac * D : D / 32, N = o.of ? Math.max(1, Math.round(o.of)) : Math.max(1, Math.floor(D / sl0 + 1e-6));
      const sl = o.of ? D / N : sl0, k = ((Math.round(o.slice) % N) + N) % N;
      const r = rate * (o.fit === false || !o.step16 ? 1 : sl / o.step16);
      const gate = Math.max(0.012, Math.min(o.dur || sl / r, sl / r));
      const s = src(r), hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = v.tone <= 400 ? v.tone : 20;   // a whole break: only a low cut, if you set one
      g.gain.setValueAtTime(0, time); g.gain.linearRampToValueAtTime(vel, time + 0.0015);
      g.gain.setValueAtTime(vel, time + gate - 0.006); g.gain.linearRampToValueAtTime(0, time + gate);
      const off = R ? clamp(D - (k + 1) * sl, 0, D * 0.999) : k * sl;
      s.connect(hp).connect(g).connect(out); s.start(time, off); s.stop(time + gate + 0.01);
    } else if (voice === 'HIT') {
      const s = src(), hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = v.tone;
      g.gain.setValueAtTime(0, time); g.gain.linearRampToValueAtTime(vel * 0.95, time + 0.002);
      g.gain.exponentialRampToValueAtTime(0.001, time + v.len);
      s.connect(hp).connect(g).connect(out); s.start(time, at(v.pos, v.len)); s.stop(time + v.len + 0.03);
    } else if (voice === 'SUB' && o.wob != null) {
      // wob(): a clean sine sub under a driven saw that goes through a resonant low-pass that opens and closes o.wob times per bar,
      // restarting with the note (mirrored in native voices.cpp)
      const W = wobOpts(o); if (!o.wob) W.depth = 0;   // 0: a plain held note, filter closed
      const dur = Math.max(0.03, o.dur || 0.25), bar = (o.step16 || 0.11) * 16, cps = o.wob / bar;
      const base = (o.hz || this.subF) * Math.pow(2, (v.pitch + 12) / 12) * Math.pow(2, this.e.driftCents() / 1200);
      const f = base * Math.pow(2, (o.pitch || 0) / 12), f0 = o.from != null ? base * Math.pow(2, o.from / 12) : f, gl = o.from != null ? Math.max(0.005, o.glide || 0.06) : 0;
      const glideTo = (p) => { p.setValueAtTime(f0, time); if (gl) p.exponentialRampToValueAtTime(f, time + gl); };
      const osc = c.createOscillator(), pre = c.createGain(), ws = c.createWaveShaper(), lp = c.createBiquadFilter();
      osc.type = 'sawtooth'; glideTo(osc.frequency); pre.gain.value = vel * 0.8; ws.curve = gritCurve(W.grit);
      const sub = c.createOscillator(), sg = c.createGain(); glideTo(sub.frequency); sg.gain.value = vel * 0.6;
      lp.type = 'lowpass'; lp.Q.value = W.res;
      const n = Math.min(4000, Math.max(8, Math.ceil(dur * cps * 48))), curve = new Float32Array(n + 1);
      for (let i = 0; i <= n; i++) curve[i] = wobCut(W, (i / n) * dur * cps);
      lp.frequency.setValueAtTime(curve[0], time); lp.frequency.setValueCurveAtTime(curve, time, dur);
      g.gain.setValueAtTime(0, time); g.gain.linearRampToValueAtTime(0.8, time + 0.004);
      g.gain.setValueAtTime(0.8, time + Math.max(0.005, dur - 0.012)); g.gain.linearRampToValueAtTime(0, time + dur);
      osc.connect(pre).connect(ws).connect(lp).connect(g).connect(out); osc.start(time); osc.stop(time + dur + 0.02);
      sub.connect(sg).connect(g); sub.start(time); sub.stop(time + dur + 0.02);
    } else if (voice === 'SUB') {
      // clean sine body tuned to the source's own low fundamental, with a short pitch drop for punch
      const semis = v.pitch + 12 + (o.pitch || 0);
      const f = (o.hz || this.subF) * Math.pow(2, semis / 12) * Math.pow(2, this.e.driftCents() / 1200);
      const osc = c.createOscillator(), og = c.createGain();
      osc.frequency.setValueAtTime(f * 2.4, time); osc.frequency.exponentialRampToValueAtTime(f, time + 0.04);
      og.gain.setValueAtTime(0.0001, time); og.gain.exponentialRampToValueAtTime(vel * 0.95, time + 0.004);
      og.gain.setTargetAtTime(0.0001, time + v.len * 0.4, v.len * 0.22);
      osc.connect(og).connect(out); osc.start(time); osc.stop(time + v.len * 1.6 + 0.05);
      // the dug-up slice, low-passed, gives it the source's texture
      const s = src(); s.loop = true; s.loopStart = Math.min(at(v.pos, 0.25), D * 0.98); s.loopEnd = Math.min(D, s.loopStart + 0.25);
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = v.cut; lp.Q.value = 0.7;
      const ws = c.createWaveShaper(); ws.curve = driveCurve(0.12);
      g.gain.setValueAtTime(0.0001, time); g.gain.exponentialRampToValueAtTime(vel * 0.5, time + 0.006);
      g.gain.setTargetAtTime(0.0001, time + v.len * 0.3, v.len * 0.2);
      s.connect(lp).connect(ws).connect(g).connect(out); s.start(time, s.loopStart); s.stop(time + v.len * 1.6 + 0.05);
    } else if (voice === 'BAND') {
      // in a key(): the slice is re-pitched so its spectral peak lands on the key's root (nearest octave)
      const pk = this.an.peaks[Math.round(v.peak) % 8].f, kr = o.hz ? o.hz * Math.pow(2, Math.round(Math.log2(pk / o.hz))) / pk : 1;
      const f = clamp(pk * rate * kr, 30, 16000);
      const s = src(rate * kr), b1 = c.createBiquadFilter(), b2 = c.createBiquadFilter();
      b1.type = b2.type = 'bandpass'; b1.frequency.value = b2.frequency.value = f; b1.Q.value = v.q; b2.Q.value = v.q * 0.5;
      g.gain.setValueAtTime(0, time); g.gain.linearRampToValueAtTime(vel * (0.5 + Math.sqrt(v.q) * 0.24), time + 0.004);
      g.gain.exponentialRampToValueAtTime(0.001, time + v.len);
      s.connect(b1).connect(b2).connect(g).connect(out); s.start(time, at(v.pos, v.len)); s.stop(time + v.len + 0.03);
    } else if (voice === 'GRAIN') {
      const n = Math.round(v.dens), win = Math.max(0.04, o.dur || 0.12), size = v.size;
      const curve = new Float32Array(HANN.length); for (let i = 0; i < curve.length; i++) curve[i] = HANN[i] * vel * 0.6;
      for (let k = 0; k < n; k++) {
        const tt = time + (k * win) / n + Math.random() * 0.004;
        const off = at(clamp(v.pos + (Math.random() * 2 - 1) * v.spray * 0.5, 0, 1) * Math.max(0, 1 - size / D), size);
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
  setSource(kind, seed = 1, fx = []) {
    kind = String(kind).toLowerCase();
    fx = (Array.isArray(fx) ? fx : [fx]).map((t) => String(t).toLowerCase());
    if (!SOURCES[kind]) throw new Error(`no source "${kind}" — try ${Object.keys(SOURCES).join(' ')}`);
    for (const t of fx) if (!TOOLS[t]) throw new Error(`no sample tool "${t}" — try ${Object.keys(TOOLS).join(' ')}`);
    if (this.source.kind === kind && this.source.seed === seed && (this.source.fx || []).join() === fx.join()) return null;
    this.synth(kind, seed, fx);
    return `source ${kind} #${seed}${fx.length ? ' · ' + fx.join(' → ') : ''}`;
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

  // ● TAKE: record from the microphone (press again to stop, max 30 s). The take becomes the
  // SOURCE — the four voices carve it — and a WAV copy lands in TAPES.
  async recordMic() {
    if (this._take) { this._take.stop(); return; }   // second press: stop
    const btn = this.micBtn, say = (t) => { if (btn) btn.textContent = t; };
    let stream;
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder)
        throw new Error('this browser cannot record audio (it needs https or localhost)');
      say('● …');
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false } }); // AEC: the speakers don't leak into the take
      const rec = new MediaRecorder(stream), chunks = [];
      rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      const done = new Promise((res) => (rec.onstop = res));
      const t0 = performance.now();
      this._take = rec;
      if (btn) btn.classList.add('rec');
      rec.start(250);
      this.host.log('● TAKE: recording the microphone — press ● TAKE again to stop (max 30 s)', 'warn');
      const tick = setInterval(() => {
        const s = (performance.now() - t0) / 1000;
        say(`■ STOP ${s.toFixed(1)}s`);
        if (s >= 30 && rec.state === 'recording') rec.stop();
      }, 100);
      await done; clearInterval(tick);
      const secs = (performance.now() - t0) / 1000;
      const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
      if (secs < 0.3 || !blob.size) throw new Error('the take was empty — is the right microphone selected?');
      // decode once → WAV (for TAPES and .DRIS) → carve it
      const dec = await this.c.decodeAudioData(await blob.arrayBuffer());
      const chs = [dec.getChannelData(0), dec.numberOfChannels > 1 ? dec.getChannelData(1) : dec.getChannelData(0)];
      let pk = 0; for (const v of chs[0]) pk = Math.max(pk, Math.abs(v));
      if (pk < 1e-4) throw new Error('the take is silent — check the microphone permission / input');
      const wav = encodeWav(chs, dec.sampleRate);
      const name = 'TAKE ' + new Date().toTimeString().slice(0, 8);
      await this.loadFile({ arrayBuffer: () => wav.arrayBuffer(), name });
      if (this.host.addTape) this.host.addTape(wav, name.replace(/[ :]/g, '-').toLowerCase() + '.wav', +secs.toFixed(1));
      this.host.log(`● take (${secs.toFixed(1)} s) is now the SOURCE — and it's in TAPES`, 'ok');
      say('● TAKE');
    } catch (e) {
      const msg = e.name === 'NotAllowedError' ? 'microphone blocked — allow it in the browser (lock icon in the address bar)'
        : e.name === 'NotFoundError' ? 'no microphone found' : e.message;
      this.host.log('✗ take: ' + msg, 'err');
      say('✗ MIC BLOCKED'); setTimeout(() => say('● TAKE'), 2500);
    } finally {
      this._take = null;
      if (btn) btn.classList.remove('rec');
      if (stream) stream.getTracks().forEach((t) => t.stop());
    }
  }

  getState() { return { source: this.source, sample: this.source.kind === 'file' ? this.fileB64 : undefined }; }
  async setState(s) {
    if (!s || !s.source) return;
    if (s.source.kind === 'file' && s.sample) {
      const f = fromB64(s.sample), buf = this.c.createBuffer(1, f.length, 22050);
      buf.getChannelData(0).set(f);
      this.source = { fx: [], ...s.source }; this.fileB64 = s.sample; this.orig = f; this.origSR = 22050; this.sliceFrac = null; this._apply();
    } else if (SOURCES[s.source.kind]) this.synth(s.source.kind, s.source.seed || 1, s.source.fx || []);
  }

  // ---------- UI ----------
  mount(root) {
    const P = this.params;
    this.offs = [];
    const fileIn = h('input', { type: 'file', accept: 'audio/*', hidden: '' });
    fileIn.addEventListener('change', () => fileIn.files[0] && this.loadFile(fileIn.files[0]).catch((e) => this.host.log('✗ ' + e.message, 'err')));
    const srcBtn = (k) => h('button', { class: 'btn', 'data-src': k, title: SRC_TIPS[k] || '', onclick: () => this.synth(k, this.source.kind === k ? this.source.seed : 7, this.source.fx) }, k.toUpperCase());
    this.srcLabel = h('span', { class: 'src-name', title: 'the sample every voice below is carved from' }, this.source.name);
    const bar = h('div', { class: 'srcbar main' },
      h('span', { class: 'lbl step' }, 'SOURCE'),
      ...GROUPS.map(([g, ks]) => h('span', { class: 'sgrp' }, h('i', {}, g), ...ks.map(srcBtn))),
      h('button', { class: 'btn', title: 'a new variation of this generated sound', onclick: () => this.source.kind !== 'file' && this.synth(this.source.kind, 1 + Math.floor(Math.random() * 9999), this.source.fx) }, '↻ VARIATION'),
      h('button', { class: 'btn', title: 'use your own audio file (or drop one anywhere on this strip)', onclick: () => fileIn.click() }, '⇪ FILE'),
      this.micBtn = h('button', { class: 'btn', title: 'TAKE: record from your microphone — press again to stop (max 30 s). Your voice / room becomes the SOURCE and is kept in TAPES', onclick: () => this.recordMic() }, '● TAKE'),
      fileIn);
    this.toolEls = {};
    const tools = h('div', { class: 'srcbar tools' },
      h('span', { class: 'lbl step' }, 'EDIT SAMPLE'),
      ...Object.entries(TOOLS).map(([k, t]) => (this.toolEls[k] = h('button', { class: 'btn', title: t.tip, onclick: () => this.tool(k) }, k.toUpperCase()))),
      h('button', { class: 'btn', title: 'back to the original sound', onclick: () => this.tool('reset') }, 'RESET'),
      this.srcLabel,
      h('span', { class: 'hint' }, 'drag on the waveform to move the selected voice · click a peak on the spectrum'));
    this.wv = h('canvas', { class: 'wave', title: 'the source sample · each letter marks where a voice digs · drag to move the selected voice' });
    this.sp = h('canvas', { class: 'spec', title: 'spectrum · the numbered peaks are the notes BAND can sing' });
    const pads = h('div', { class: 'pads' });
    const ms = (v) => (v * 1000 | 0) + 'ms';
    const ctl = {
      HIT: { tip: 'a short transient slice — your drum hit', p: [['len', ms], ['tone', (v) => (v | 0) + 'Hz']] },
      SUB: { tip: 'a clean sub tuned to the source + its low texture — your kick / bass', p: [['len', (v) => v.toFixed(2) + 's'], ['cut', (v) => (v | 0) + 'Hz']] },
      BAND: { tip: 'a slice sung through a resonant filter at one spectral peak — your melody', p: [['peak', (v) => '#' + Math.round(v)], ['q', (v) => v.toFixed(1)], ['len', ms]] },
      GRAIN: { tip: 'tiny windowed grains sprayed around a point — your texture / hats', p: [['spray', (v) => v.toFixed(2)], ['dens', (v) => Math.round(v) + '×'], ['size', ms]] },
    };
    this.padEls = {};
    VOICES.forEach((v, i) => {
      const val = (k, f, lbl = k) => { const s = h('span'); this.offs.push(dragValue(s, P, `${v}.${k}`, f)); return h('label', {}, h('i', {}, lbl), s); };
      const rev = h('button', { class: 'btn mini rev', title: 'play this voice backwards', onclick: (e) => { e.stopPropagation(); P.set(`${v}.rev`, this.v[v].rev >= 0.5 ? 0 : 1); } }, '◀ REV');
      this.offs.push(P.on(`${v}.rev`, (x) => rev.classList.toggle('on', x >= 0.5))); rev.classList.toggle('on', this.v[v].rev >= 0.5);
      rev.addEventListener('pointerdown', (e) => e.stopPropagation());
      const pad = h('div', { class: 'pad', 'data-voice': v, title: ctl[v].tip + ' · click to play · drag the numbers' },
        h('div', { class: 'pad-top' }, h('b', {}, v), h('span', { class: 'pad-what' }, ctl[v].tip.split(' — ')[1] || ''), rev, h('kbd', {}, String(i + 1))),
        h('div', { class: 'pad-vals' }, ...ctl[v].p.map(([k, f]) => val(k, f)), val('pitch', (x) => (x > 0 ? '+' : '') + Math.round(x), 'st'), val('vol', (x) => Math.round(x * 100) + '%')));
      pad.addEventListener('pointerdown', () => { this.select(v); this.e.resume(); this.trigger(v, this.c.currentTime + 0.005, { vel: 0.95 }); });
      pads.append(pad); this.padEls[v] = pad;
    });
    root.append(h('div', { class: 'arch' }, bar, tools, h('div', { class: 'views' }, this.wv, this.sp), pads));
    this._markSrc(); this._markTools(); this.select(this.sel);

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
    this.wv = this.sp = this.srcLabel = this.micBtn = this.toolEls = null;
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
