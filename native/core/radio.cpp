#include "radio.h"

#include <algorithm>
#include <cmath>

#include "generated/radio_bank.h"

namespace dris {
namespace {
float ulaw(unsigned char b) {
  const int u = ~b & 0xff, sign = u & 0x80, exp = (u >> 4) & 7, man = u & 0x0f;
  const int mag = (((man << 3) + 0x84) << exp) - 0x84;
  return float(sign ? -mag : mag) / 32768.f;
}
const std::vector<std::vector<float>>& lines() {
  static const std::vector<std::vector<float>> L = [] {
    std::vector<std::vector<float>> o(radiobank::kCount);
    for (int i = 0; i < radiobank::kCount; i++) {
      const auto& e = radiobank::kLines[i];
      o[i].resize(size_t(e.len));
      for (int j = 0; j < e.len; j++) o[i][size_t(j)] = ulaw(radiobank::kData[e.off + j]);
    }
    return o;
  }();
  return L;
}
}  // namespace

int radioCount() { return radiobank::kCount; }
const std::vector<float>& radioLine(int i) { return lines()[size_t(i)]; }
const char* radioText(int i) { return radiobank::kLines[i].text; }
const char* radioTag(int i) { return radiobank::kLines[i].tag; }

int RadioVoice::pick(const Json& o, std::string& err) {
  const int N = radioCount();
  static const char* kLive = "live voices — say('…') and radio('your own words') — run in the browser version for now; the app plays the 22 built-in radio lines";
  if (o.has("text")) { err = kLive; return -1; }
  const Json* a = o.get("line");
  if (a && a->type == Json::NUM) { const int k = int(std::lround(a->n)); return ((k % N) + N) % N; }
  std::string tag = a && a->type == Json::STR ? a->s : "";
  for (auto& c : tag) c = char(std::tolower(c));
  if (tag == "random") return int(rng_() * N) % N;
  std::vector<int> pool;
  for (int i = 0; i < N; i++) if (tag.empty() || tag == radioTag(i)) pool.push_back(i);
  if (pool.empty()) { err = kLive; return -1; }
  const int k = cursors_[tag]++;
  return pool[size_t(k) % pool.size()];
}

int RadioVoice::trigger(int64_t at, const Json& o, std::string& err) {
  const int i = pick(o, err); if (i < 0) return -1;
  V* slot = &v_[0];
  for (auto& v : v_) if (!v.on) { slot = &v; break; }
  V v; v.on = true; v.line = i; v.start = at; v.clean = o.truthy("clean");
  v.vol = o.has("vol") ? o.num("vol", 0.9) : o.num("vel", 0.9);
  v.rate = std::pow(2.0, o.num("pitch", 0) / 12.0);
  v.lfoF = 2.3 + rng_() * 2;
  if (const Json* r = o.get("robot")) v.robot = r->type == Json::NUM && r->n > 0 ? std::clamp(r->n, 20.0, 400.0) : (o.truthy("robot") ? 60 : 0);   // radio.js robotHz
  *slot = v;
  return i;
}

void RadioVoice::render(int64_t t0, int n, float* L, float* R) {
  const double squelch = 0.07 * sr_;   // the voice starts after the squelch opens
  for (auto& v : v_) {
    if (!v.on) continue;
    const auto& d = radioLine(v.line);
    const double len = d.size() / kRadioSR / v.rate * sr_;            // in output samples
    const double total = (v.clean ? 0 : squelch + 0.45 * sr_) + len;
    const double kH = 1 - std::exp(-TAU * 420 / sr_), kL = 1 - std::exp(-TAU * 2800 / sr_);
    for (int i = 0; i < n; i++) {
      const double t = double(t0 + i - v.start);
      if (t < 0) continue;
      if (t > total) { v.on = false; break; }
      const double vt = t - (v.clean ? 0 : squelch);
      double s = 0;
      if (vt >= 0 && vt < len) {
        const double x = vt / sr_ * kRadioSR * v.rate; const size_t i0 = size_t(x); const double f = x - i0;
        s = (i0 < d.size() ? d[i0] : 0) * (1 - f) + (i0 + 1 < d.size() ? d[i0 + 1] : 0) * f;
        if (v.robot > 0) s *= std::sin(TAU * v.robot * vt / sr_);   // robot: ring modulation
      }
      if (!v.clean) {
        v.h1 += kH * (s - v.h1); s -= v.h1;
        s = std::tanh(s * 3.2) * 0.7;
        v.l1 += kL * (s - v.l1); v.l2 += kL * (v.l1 - v.l2); s = v.l2;
        v.lfo += v.lfoF / sr_; s *= 0.85 + 0.18 * std::sin(TAU * v.lfo);
        // static: band-limited noise, loud at the squelch open / tail, quiet under the voice
        const double secs = t / sr_, end = (squelch + len) / sr_;
        double ng = secs < 0.005 ? secs / 0.005 * 0.5 : secs < 0.07 ? 0.5 * std::pow(0.1, (secs - 0.005) / 0.065) : 0.05;
        if (secs > end) ng = secs < end + 0.02 ? 0.05 + (secs - end) / 0.02 * 0.4 : 0.45 * std::pow(0.0022, (secs - end - 0.02) / 0.41);
        const double nz = rng_.bi(); v.nh += 0.3 * (nz - v.nh); v.nl += 0.5 * ((nz - v.nh) - v.nl);
        s += v.nl * ng * 0.9;
      }
      const float o = float(s * v.vol * 0.55);  // speech is dense next to music: sit it lower (same as the web)
      L[i] += o; R[i] += o;
    }
  }
}

}  // namespace dris
