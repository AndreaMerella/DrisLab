// dris-core DSP primitives. No framework code: plain C++17, so the engine builds
// for a plugin, a command-line renderer, or (later) WebAssembly.
#pragma once
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <vector>

namespace dris {

constexpr double PI = 3.14159265358979323846;
constexpr double TAU = 2 * PI;

template <class T> inline T clampv(T v, T lo, T hi) { return std::min(hi, std::max(lo, v)); }
inline double midiToFreq(double n) { return 440.0 * std::pow(2.0, (n - 69) / 12.0); }
inline double dbToGain(double db) { return std::pow(10.0, db / 20.0); }

// Exact port of the web app's mulberry32 rng(seed): generated sources come out
// sample-for-sample the same as in the browser.
struct Rng {
  uint32_t a;
  explicit Rng(uint32_t seed = 1) : a(seed) {}
  double operator()() {
    a += 0x6D2B79F5u;
    uint32_t t = (a ^ (a >> 15)) * (1u | a);
    t = (t + ((t ^ (t >> 7)) * (61u | t))) ^ t;
    return double(t ^ (t >> 14)) / 4294967296.0;
  }
  double bi() { return (*this)() * 2 - 1; }
};

// Fast non-deterministic randomness for performance-time choices (Math.random()).
struct Fast {
  uint64_t s = 0x9E3779B97F4A7C15ull;
  void seed(uint64_t v) { s = v ? v : 1; }
  double operator()() { s ^= s << 13; s ^= s >> 7; s ^= s << 17; return double(s >> 11) * (1.0 / 9007199254740992.0); }
  double bi() { return (*this)() * 2 - 1; }
};
Fast& rnd();  // shared performance-time random source (engine.cpp)

// Biquad with Web Audio's coefficient formulas (so FILT.res etc. mean the same thing:
// lowpass/highpass Q is in dB, bandpass Q is plain Q).
struct Biquad {
  enum Type { LP, HP, BP, HSHELF };
  double b0 = 1, b1 = 0, b2 = 0, a1 = 0, a2 = 0;
  double x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  void set(Type t, double f, double q, double sr, double gainDb = 0) {
    f = clampv(f, 10.0, sr * 0.49);
    const double w = TAU * f / sr, cw = std::cos(w), sw = std::sin(w);
    double B0, B1, B2, A0, A1, A2;
    if (t == LP || t == HP) {
      const double al = sw / (2 * std::pow(10.0, q / 20.0));
      if (t == LP) { B0 = (1 - cw) / 2; B1 = 1 - cw; B2 = (1 - cw) / 2; }
      else { B0 = (1 + cw) / 2; B1 = -(1 + cw); B2 = (1 + cw) / 2; }
      A0 = 1 + al; A1 = -2 * cw; A2 = 1 - al;
    } else if (t == BP) {
      const double al = sw / (2 * std::max(1e-4, q));
      B0 = al; B1 = 0; B2 = -al; A0 = 1 + al; A1 = -2 * cw; A2 = 1 - al;
    } else {  // high shelf, S = 1
      const double A = std::pow(10.0, gainDb / 40.0), al = sw / 2 * std::sqrt((A + 1 / A) * (1 / 1.0 - 1) + 2), k = 2 * std::sqrt(A) * al;
      B0 = A * ((A + 1) + (A - 1) * cw + k); B1 = -2 * A * ((A - 1) + (A + 1) * cw); B2 = A * ((A + 1) + (A - 1) * cw - k);
      A0 = (A + 1) - (A - 1) * cw + k; A1 = 2 * ((A - 1) - (A + 1) * cw); A2 = (A + 1) - (A - 1) * cw - k;
    }
    b0 = B0 / A0; b1 = B1 / A0; b2 = B2 / A0; a1 = A1 / A0; a2 = A2 / A0;
  }
  inline float process(float x) {
    const double y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    return float(y);
  }
  void reset() { x1 = x2 = y1 = y2 = 0; }
};

// One-pole smoother: setTargetAtTime(v, now, tau) for control values.
struct Smooth {
  double cur = 0, target = 0, k = 0;
  void init(double v) { cur = target = v; }
  void to(double v, double tauSec, double sr) { target = v; k = 1 - std::exp(-1.0 / std::max(1.0, tauSec * sr)); }
  inline double next() { cur += (target - cur) * k; return cur; }
};

// A Web Audio AudioParam automation timeline, evaluated sample by sample with a
// monotonically increasing time. Supports the calls the web engine uses:
// setValueAtTime, linearRamp, exponentialRamp, setTargetAtTime, setValueCurveAtTime.
struct Auto {
  enum Kind : uint8_t { SET, LIN, EXP, TARGET, CURVE };
  struct Ev { Kind k; double t, v, tau, dur; const float* curve; int n; float scale; };
  Ev ev[10];
  int count = 0, idx = 0;
  double value = 0, lastT = 0, lastV = 0;
  int active = -1;
  void reset(double v) { count = 0; idx = 0; value = lastV = v; lastT = 0; active = -1; }
  void push(const Ev& e) {
    if (count >= 10) return;
    int i = count++;
    while (i > 0 && ev[i - 1].t > e.t) { ev[i] = ev[i - 1]; --i; }  // stable by time
    ev[i] = e;
  }
  void set(double v, double t) { push({SET, t, v, 0, 0, nullptr, 0, 1}); }
  void lin(double v, double t) { push({LIN, t, v, 0, 0, nullptr, 0, 1}); }
  void exp(double v, double t) { push({EXP, t, v, 0, 0, nullptr, 0, 1}); }
  void target(double v, double t, double tau) { push({TARGET, t, v, std::max(1e-5, tau), 0, nullptr, 0, 1}); }
  void curve(const float* c, int n, double t, double dur, float scale) { push({CURVE, t, 0, 0, dur, c, n, scale}); }

  double at(double t) {
    while (idx < count && ev[idx].t <= t) {
      const Ev& e = ev[idx];
      if (e.k == SET || e.k == LIN || e.k == EXP) value = e.v;
      lastT = e.t; lastV = value; active = idx; ++idx;
    }
    if (idx < count && (ev[idx].k == LIN || ev[idx].k == EXP)) {
      const Ev& e = ev[idx];
      const double span = e.t - lastT, x = span > 0 ? (t - lastT) / span : 1;
      if (e.k == LIN) value = lastV + (e.v - lastV) * x;
      else if (lastV * e.v > 0) value = lastV * std::pow(e.v / lastV, x);
      else value = lastV;
      return value;
    }
    if (active >= 0) {
      const Ev& e = ev[active];
      if (e.k == TARGET) value = e.v + (lastV - e.v) * std::exp(-(t - e.t) / e.tau);
      else if (e.k == CURVE) {
        const double x = (t - e.t) / e.dur;
        if (x >= 1) value = e.curve[e.n - 1] * e.scale;
        else { const double p = x * (e.n - 1); const int i = int(p); const double f = p - i; value = (e.curve[i] * (1 - f) + e.curve[std::min(e.n - 1, i + 1)] * f) * e.scale; }
      }
    }
    return value;
  }
};

// Band-limited oscillators (PolyBLEP) with a free-running phase in [0, 1).
inline double blep(double t, double dt) {
  if (t < dt) { t /= dt; return t + t - t * t - 1; }
  if (t > 1 - dt) { t = (t - 1) / dt; return t * t + t + t + 1; }
  return 0;
}
struct Osc {
  enum Wave : uint8_t { SINE, SAW, SQUARE, TRI };
  Wave w = SINE;
  double ph = 0, tri = 0;
  inline float next(double freq, double sr) {
    const double dt = std::min(0.5, std::abs(freq) / sr);
    double y;
    switch (w) {
      case SINE: y = std::sin(TAU * ph); break;
      case SAW: y = 2 * ph - 1 - blep(ph, dt); break;
      case SQUARE: { y = ph < 0.5 ? 1 : -1; y += blep(ph, dt); double p2 = ph + 0.5; if (p2 >= 1) p2 -= 1; y -= blep(p2, dt); break; }
      default: y = ph < 0.5 ? 4 * ph - 1 : 3 - 4 * ph; break;
    }
    ph += freq / sr;
    ph -= std::floor(ph);
    return float(y);
  }
};

// 64-point Hann window (grain envelope), as HANN in dsp.js.
const float* hann64();

// The original DRIVE soft-clip curve, analytic form of driveCurve(amount).
inline float drive(float x, float amount) {
  const float k = amount * 100;
  x = clampv(x, -1.f, 1.f);
  return (1 + k) * x / (1 + k * std::abs(x));
}

// Fractional delay line.
struct DelayLine {
  std::vector<float> b; int w = 0;
  void init(int n) { b.assign(std::max(4, n), 0.f); w = 0; }
  inline void push(float x) { b[w] = x; if (++w >= int(b.size())) w = 0; }
  inline float read(double d) const {  // d samples back (>= 1)
    const int n = int(b.size());
    d = clampv(d, 1.0, double(n - 2));
    double p = w - d; while (p < 0) p += n;
    const int i = int(p); const float f = float(p - i);
    return b[i] * (1 - f) + b[(i + 1) % n] * f;
  }
  void clear() { std::fill(b.begin(), b.end(), 0.f); }
};

}  // namespace dris
