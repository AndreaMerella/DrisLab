// Port of src/fx.js, the dris-fx worklet and the master chain in src/engine.js.
#include "fx.h"

namespace dris {

const char* const kFxNames[FX_COUNT] = {"FOLD", "CRUSH", "STUT", "CHOP", "FILT", "DLY", "VERB"};
const double kChopDivs[5] = {2, 3, 4, 6, 8};
const double kDlyDivs[8] = {1, 4.0 / 3, 2, 8.0 / 3, 3, 4, 6, 8};

// ───────── FOLD / CRUSH / STUT ─────────
void DrisFx::prepare(double sr, int) {
  sr_ = sr; size_ = int(std::ceil(sr * 0.5));
  for (auto& b : buf_) b.assign(size_, 0.f);
  w_ = 0; frozen_ = false; foldS.init(fold); mixS.init(mix);
}

void DrisFx::process(float* L, float* R, int n, int64_t t0) {
  float* ch[2] = {L, R};
  for (int i = 0; i < n; i++) {
    const int64_t abs = t0 + i;
    const double fo = foldS.next(), mx = mixS.next();
    const bool fz = (gateOn_ >= 0 && abs >= gateOn_ && abs < gateOff_) ? true : hold >= 0.5f;
    const int sd = std::max(1, int(std::lround(srDiv)));
    if (fz && !frozen_) {
      frozen_ = true;
      len_ = std::max(32, std::min(size_ - 1, int(stutLen * sr_ / 1000)));
      start_ = (w_ - len_ + size_) % size_;
      r_ = 0;
    } else if (!fz) frozen_ = false;
    const bool take = hc_ % sd == 0;
    const double q = std::pow(2.0, std::max(1.f, bits) - 1);
    const double edge = frozen_ ? std::min({1.0, r_ / 48.0, (len_ - r_) / 48.0}) : 1;
    for (int c = 0; c < 2; c++) {
      const float x = ch[c][i];
      auto& b = buf_[c];
      if (!frozen_) b[w_] = x;
      double y = frozen_ ? b[(start_ + r_) % size_] * edge : x;
      if (fo > 0.001) y = std::sin(y * (1 + fo * 9) * 1.5707963) * (1 - fo * 0.25);
      if (take) holdv_[c] = float(y);
      y = holdv_[c];
      if (bits < 15.99f) y = std::round(y * q) / q;
      ch[c][i] = float(x * (1 - mx) + y * mx);
    }
    hc_++;
    if (frozen_) { if (++r_ >= len_) r_ = 0; }
    else w_ = (w_ + 1) % size_;
  }
}

// ───────── algorithmic room ─────────
void Reverb::prepare(double sr) {
  sr_ = sr;
  static const double ms[8] = {31.7, 37.9, 41.3, 47.9, 53.1, 61.7, 67.3, 73.9};
  for (int i = 0; i < 8; i++) { len_[i] = int(ms[i] * sr / 1000); line_[i].init(len_[i] + 64); lp_[i] = 0; }
  static const double ap[4] = {4.7, 6.1, 9.3, 12.7};
  for (int i = 0; i < 4; i++) { apLen_[i] = int(ap[i] * sr / 1000); ap_[i].init(apLen_[i] + 4); }
  pre_.init(int(sr * 0.1) + 8);
  set(size_, damp_, 0.02);
}

void Reverb::set(double size, double damp, double predelay) {
  size_ = size; damp_ = damp; pd_ = std::max(1.0, predelay * sr_);
  for (int i = 0; i < 8; i++) g_[i] = std::pow(10.0, -3.0 * len_[i] / (std::max(0.1, size) * sr_));
  const double fc = 11000 * std::pow(0.16, damp);  // darker tail as damp rises
  lpk_ = 1 - std::exp(-TAU * fc / sr_);
}

void Reverb::clear() {
  for (auto& l : line_) l.clear();
  for (auto& a : ap_) a.clear();
  pre_.clear();
  for (double& v : lp_) v = 0;
}

void Reverb::process(const float* inL, const float* inR, float* outL, float* outR, int n) {
  const double gainIn = 0.35 * (1 + damp_ * 0.5);
  for (int i = 0; i < n; i++) {
    pre_.push(0.5f * (inL[i] + inR[i]));
    double x = pre_.read(pd_);
    for (int k = 0; k < 4; k++) {  // diffusion allpasses
      const double d = ap_[k].read(apLen_[k]), v = x + 0.6 * d;
      ap_[k].push(float(v)); x = d - 0.6 * v;
    }
    mod_ += 0.7 / sr_; if (mod_ >= 1) mod_ -= 1;
    const double m = std::sin(TAU * mod_) * 0.0004 * sr_;
    double y[8];
    for (int k = 0; k < 8; k++) {
      double v = line_[k].read(len_[k] + (k == 1 ? m : k == 5 ? -m : 0));
      lp_[k] += lpk_ * (v - lp_[k]);
      y[k] = lp_[k] * g_[k];
    }
    // 8×8 Hadamard (normalised)
    double h[8];
    for (int k = 0; k < 8; k++) h[k] = y[k];
    for (int s = 1; s < 8; s <<= 1)
      for (int a = 0; a < 8; a += s << 1)
        for (int b = a; b < a + s; b++) { const double u = h[b], v = h[b + s]; h[b] = u + v; h[b + s] = u - v; }
    for (int k = 0; k < 8; k++) line_[k].push(float(h[k] * 0.35355339 + x * gainIn * ((k & 1) ? -1 : 1)));
    outL[i] = float((y[0] - y[2] + y[4] - y[6] + y[1] * 0.5 - y[7] * 0.5) * 0.9);
    outR[i] = float((y[1] - y[3] + y[5] - y[7] + y[2] * 0.5 - y[6] * 0.5) * 0.9);
  }
}

// ───────── CHOP ─────────
void Chop::beat(int64_t at, double dur) {
  if (depth < 0.01f) { q_.push_back({at, 1.f, 0.005f}); return; }
  const int n = int(kChopDivs[clampv(int(std::lround(div)), 0, 4)]);
  const double len = dur / n; const float low = 1 - depth;
  for (int k = 0; k < n; k++) {
    const int64_t t = at + int64_t(k * len);
    const bool cut = rnd()() < drop;
    q_.push_back({t, cut ? low : 1.f, 0.002f});
    if (!cut && duty < 0.98f) q_.push_back({t + int64_t(len * duty), low, 0.004f});
  }
  std::stable_sort(q_.begin(), q_.end(), [](const Seg& a, const Seg& b) { return a.at < b.at; });
}

void Chop::process(float* L, float* R, int n, int64_t t0) {
  size_t qi = 0;
  for (int i = 0; i < n; i++) {
    const int64_t abs = t0 + i;
    while (qi < q_.size() && q_[qi].at <= abs) { tgt_ = q_[qi].target; k_ = 1 - std::exp(-1.0 / (q_[qi].tau * sr_)); qi++; }
    g_ += (tgt_ - g_) * k_;
    L[i] *= float(g_); R[i] *= float(g_);
  }
  if (qi) q_.erase(q_.begin(), q_.begin() + qi);
}

// ───────── FILT ─────────
void Filt::process(float* L, float* R, int n, int64_t t0) {
  const Biquad::Type T = mode < 0.5f ? Biquad::LP : mode < 1.5f ? Biquad::HP : Biquad::BP;
  // FILT.rate: sweeps per bar (fx.js FILT_RATES). BAR = ± 2 octaves around cut; faster rates wobble up to 4 octaves above it
  static const double kCpb[9] = {1, 2, 4, 6, 8, 12, 16, 24, 32};
  const double cpb = kCpb[std::clamp(int(std::lround(rate)), 0, 8)];
  const double barS = stepS_ > 0 ? stepS_ * 16 : sr_ * 240 / bpm;
  for (int off = 0; off < n; off += 32) {
    const int m = std::min(32, n - off);
    double c = 0; for (int i = 0; i < m; i++) c = cutS.next();
    const double r = resS.next();
    const double ph = double(t0 + off - (bar0_ < 0 ? 0 : bar0_)) / barS * cpb;
    const double det = cpb <= 1 ? std::sin(TAU * ph) * lfo * 2400 : lfo * 4800 * (0.5 - 0.5 * std::cos(TAU * ph));
    const double f = clampv(c * std::pow(2.0, det / 1200), 20.0, sr_ * 0.45);
    f_[0].set(T, f, r, sr_); f_[1] = Biquad{f_[0].b0, f_[0].b1, f_[0].b2, f_[0].a1, f_[0].a2, f_[1].x1, f_[1].x2, f_[1].y1, f_[1].y2};
    for (int i = off; i < off + m; i++) { L[i] = f_[0].process(L[i]); R[i] = f_[1].process(R[i]); }
  }
}

// ───────── DLY ─────────
void Dly::prepare(double sr, int) {
  sr_ = sr; dL_.init(int(sr * 3) + 8); dR_.init(int(sr * 3) + 8);
  hp_.set(Biquad::HP, 260, 1, sr); lp_.set(Biquad::LP, 4200, 1, sr);
  fbS.init(fb); wetS.init(wet); sync(); timeS.cur = timeS.target;
}
void Dly::sync() {
  const double t = std::min(2.9, (60 / bpm / 4) * kDlyDivs[clampv(int(std::lround(div)), 0, 7)]);
  timeS.to(t * sr_, 0.03, sr_);
}
void Dly::process(float* L, float* R, int n, int64_t) {
  for (int i = 0; i < n; i++) {
    const double d = timeS.next(), f = fbS.next(), w = wetS.next();
    const float mono = 0.5f * (L[i] + R[i]);
    const float l = dL_.read(d), r = dR_.read(d);
    dL_.push(mono + fbSig_);
    dR_.push(l);
    fbSig_ = float(lp_.process(hp_.process(r)) * f);
    L[i] += float(l * w); R[i] += float(r * w);
  }
}

// ───────── VERB ─────────
void Verb::prepare(double sr, int maxBlock) {
  sr_ = sr; rv_.prepare(sr); update();
  for (auto& h : hp_) h.set(Biquad::HP, 180, 1, sr);
  wl_.assign(maxBlock, 0.f); wr_.assign(maxBlock, 0.f);
  dryS.init(std::cos(mix * PI / 2)); wetS.init(std::sin(mix * PI / 2) * 1.2);
}
void Verb::process(float* L, float* R, int n, int64_t) {
  rv_.process(L, R, wl_.data(), wr_.data(), n);
  for (int i = 0; i < n; i++) {
    const double d = dryS.next(), w = wetS.next();
    L[i] = float(L[i] * d + hp_[0].process(wl_[i]) * w);
    R[i] = float(R[i] * d + hp_[1].process(wr_[i]) * w);
  }
}

// ───────── dynamics ─────────
void Comp::process(float* L, float* R, int n) {
  const double ka = std::exp(-1.0 / (atk * sr_)), kr = std::exp(-1.0 / (rel * sr_)), mk = dbToGain(makeup);
  for (int i = 0; i < n; i++) {
    const double lv = std::max(std::abs(L[i]), std::abs(R[i])), db = 20 * std::log10(lv + 1e-9);
    const double over = db - thr;
    double gr;
    if (2 * over < -knee) gr = 0;
    else if (2 * std::abs(over) <= knee) gr = (1 / ratio - 1) * (over + knee / 2) * (over + knee / 2) / (2 * knee);
    else gr = (1 / ratio - 1) * over;
    const double k = gr < env_ ? ka : kr;
    env_ = gr + (env_ - gr) * k;
    const double g = dbToGain(env_) * mk;
    L[i] = float(L[i] * g); R[i] = float(R[i] * g);
  }
}

void Limiter::prepare(double sr) {
  la_ = std::max(8, int(sr * 0.0015));
  for (auto& d : dl_) d.assign(la_, 0.f);
  peak_.assign(la_, 0.f); w_ = pw_ = 0; g_ = 1;
  rel_ = std::exp(-1.0 / (0.08 * sr));
}
void Limiter::process(float* L, float* R, int n) {
  for (int i = 0; i < n; i++) {
    const float pk = std::max(std::abs(L[i]), std::abs(R[i]));
    peak_[pw_] = pk; pw_ = (pw_ + 1) % la_;
    float m = 0; for (float p : peak_) m = std::max(m, p);  // window max over the look-ahead
    const double need = m > ceiling ? ceiling / m : 1.0;
    g_ = need < g_ ? need : need + (g_ - need) * rel_;
    const float l = dl_[0][w_], r = dl_[1][w_];
    dl_[0][w_] = L[i]; dl_[1][w_] = R[i]; w_ = (w_ + 1) % la_;
    L[i] = clampv(float(l * g_), -1.f, 1.f); R[i] = clampv(float(r * g_), -1.f, 1.f);
  }
}

// ───────── MASTER ─────────
void Master::prepare(double sr, int maxBlock) {
  sr_ = sr;
  for (int c = 0; c < 2; c++) {
    hp_[c].set(Biquad::HP, 28, 0.6, sr); tone_[c].set(Biquad::LP, 18000, 0.4, sr);
    shelf_[c].set(Biquad::HSHELF, 8500, 0, sr, -4.5); air_[c].set(Biquad::LP, 16000, 0.5, sr);
    rhp_[c].set(Biquad::HP, 240, 1, sr); rlp_[c].set(Biquad::LP, 6500, 1, sr);
  }
  room_.prepare(sr); room_.set(3.6, 0.6, 0.025);
  glue_.prepare(sr); glue_.thr = -16; glue_.knee = 10; glue_.ratio = 2.5; glue_.atk = 0.012; glue_.rel = 0.2; glue_.makeup = 5;
  lim_.prepare(sr);
  toneF_.init(18000); sendS_.init(space * 0.7);
  sl_.assign(maxBlock, 0.f); sr2_.assign(maxBlock, 0.f); rl_.assign(maxBlock, 0.f); rr_.assign(maxBlock, 0.f);
}

void Master::tick(double now, double& wow) {
  const double d = drift;
  wow = clampv(wow * 0.96 + rnd().bi() * 14 * d, -60.0, 60.0);
  const double f = 18000 * std::pow(0.12, d * (0.5 + 0.5 * std::sin(now * 1000 / 3100)));
  toneF_.to(f, 0.4, sr_ / 32);
  sendS_.to(space * 0.7, 0.05, sr_);
}

void Master::process(float* L, float* R, int n) {
  for (int i = 0; i < n; i++) {
    float l = hp_[0].process(L[i] * 0.72f), r = hp_[1].process(R[i] * 0.72f);
    const float s = float(sendS_.next());
    sl_[i] = l * s; sr2_[i] = r * s;
    if ((toneCount_++ & 31) == 0) { const double f = toneF_.next(); tone_[0].set(Biquad::LP, f, 0.4, sr_); tone_[1] = Biquad{tone_[0].b0, tone_[0].b1, tone_[0].b2, tone_[0].a1, tone_[0].a2, tone_[1].x1, tone_[1].x2, tone_[1].y1, tone_[1].y2}; }
    l = air_[0].process(shelf_[0].process(tone_[0].process(l)));
    r = air_[1].process(shelf_[1].process(tone_[1].process(r)));
    L[i] = l; R[i] = r;
  }
  room_.process(sl_.data(), sr2_.data(), rl_.data(), rr_.data(), n);
  for (int i = 0; i < n; i++) {
    L[i] += rlp_[0].process(rhp_[0].process(rl_[i]));
    R[i] += rlp_[1].process(rhp_[1].process(rr_[i]));
  }
  glue_.process(L, R, n);
  for (int i = 0; i < n; i++) { L[i] *= 0.9f; R[i] *= 0.9f; }
  lim_.process(L, R, n);
  float pl = 0, pr = 0;
  for (int i = 0; i < n; i++) { pl = std::max(pl, std::abs(L[i])); pr = std::max(pr, std::abs(R[i])); }
  peakL = pl; peakR = pr;
}

}  // namespace dris
