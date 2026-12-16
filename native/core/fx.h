// Patch-graph effects (FOLD CRUSH STUT CHOP FILT DLY VERB) and the master bus.
#pragma once
#include <array>
#include <vector>

#include "dsp.h"
#include "params.h"

namespace dris {

enum FxId { FX_FOLD, FX_CRUSH, FX_STUT, FX_CHOP, FX_FILT, FX_DLY, FX_VERB, FX_COUNT };
extern const char* const kFxNames[FX_COUNT];  // in FX_ORDER
extern const double kChopDivs[5];
extern const double kDlyDivs[8];

struct Fx {
  virtual ~Fx() = default;
  virtual void prepare(double sr, int maxBlock) = 0;
  virtual void process(float* L, float* R, int n, int64_t t0) = 0;
  virtual void reset() {}
};

// FOLD / CRUSH / STUT share one processor, as the dris-fx worklet.
struct DrisFx : Fx {
  float fold = 0, bits = 16, srDiv = 1, mix = 1, stutLen = 125, hold = 0;
  void prepare(double sr, int) override;
  void process(float* L, float* R, int n, int64_t t0) override;
  void gate(int64_t at, int64_t until) { gateOn_ = at; gateOff_ = until; }
  void reset() override { gateOn_ = gateOff_ = -1; frozen_ = false; }
  Smooth foldS, mixS;

 private:
  double sr_ = 44100; int size_ = 1, w_ = 0, start_ = 0, len_ = 1, r_ = 0, hc_ = 0;
  std::vector<float> buf_[2]; float holdv_[2] = {0, 0};
  bool frozen_ = false; int64_t gateOn_ = -1, gateOff_ = -1;
};

struct Reverb {  // 8-line FDN with input diffusion; size = RT60 seconds, damp 0..1
  void prepare(double sr);
  void set(double size, double damp, double predelaySec);
  void process(const float* inL, const float* inR, float* outL, float* outR, int n);
  void clear();

 private:
  double sr_ = 44100;
  DelayLine line_[8], pre_, ap_[4];
  int len_[8] = {}, apLen_[4] = {};
  double g_[8] = {}, lp_[8] = {}, lpk_ = 0.5, pd_ = 0, mod_ = 0, size_ = 2, damp_ = 0.5;
};

struct Chop : Fx {
  float div = 3, depth = 0, drop = 0.3f, duty = 0.65f;
  void prepare(double sr, int) override { sr_ = sr; g_ = 1; q_.clear(); }
  void beat(int64_t at, double durSamples);
  void process(float* L, float* R, int n, int64_t t0) override;
  void reset() override { q_.clear(); tgt_ = 1; k_ = 1 - std::exp(-1.0 / (0.01 * sr_)); }

 private:
  struct Seg { int64_t at; float target; float tau; };
  std::vector<Seg> q_; double sr_ = 44100, g_ = 1, tgt_ = 1, k_ = 1;
};

struct Filt : Fx {
  float cut = 3200, res = 3, mode = 0, lfo = 0.3f, rate = 0;
  double bpm = 138;
  void prepare(double sr, int) override { sr_ = sr; cutS.init(cut); resS.init(res); }
  void process(float* L, float* R, int n, int64_t t0) override;
  // the sequencer calls this every 16th, so the sweep/wobble starts on the bar (as fx.js step())
  void step(int64_t at, double durSamples, int s16) { if (s16 == 0) bar0_ = at; else if (bar0_ < 0) bar0_ = at - int64_t(s16 * durSamples); stepS_ = durSamples; }
  Smooth cutS, resS;

 private:
  Biquad f_[2]; double sr_ = 44100; int64_t bar0_ = -1; double stepS_ = 0;
};

struct Dly : Fx {
  float div = 1, fb = 0.4f, wet = 0.35f;
  double bpm = 138;
  void prepare(double sr, int) override;
  void process(float* L, float* R, int n, int64_t t0) override;
  void reset() override { dL_.clear(); dR_.clear(); }
  Smooth fbS, wetS, timeS;
  void sync();

 private:
  DelayLine dL_, dR_; Biquad hp_, lp_; double sr_ = 44100; float fbSig_ = 0;
};

struct Verb : Fx {
  float mix = 0.4f, size = 2.6f, damp = 0.5f;
  void prepare(double sr, int maxBlock) override;
  void process(float* L, float* R, int n, int64_t t0) override;
  void reset() override { rv_.clear(); }
  void update() { rv_.set(size, damp, 0.012); }
  Smooth dryS, wetS;

 private:
  Reverb rv_; Biquad hp_[2]; std::vector<float> wl_, wr_; double sr_ = 44100;
};

struct Comp {  // feed-forward, soft knee, stereo-linked
  double thr = -16, knee = 10, ratio = 2.5, atk = 0.012, rel = 0.2, makeup = 0;
  void prepare(double sr) { sr_ = sr; env_ = 0; }
  void process(float* L, float* R, int n);
  double reductionDb() const { return env_; }

 private:
  double sr_ = 44100, env_ = 0;
};

struct Limiter {  // look-ahead brickwall
  double ceiling = 0.97;
  void prepare(double sr);
  void process(float* L, float* R, int n);

 private:
  std::vector<float> dl_[2]; int w_ = 0, la_ = 64; double g_ = 1, rel_ = 0.999; std::vector<float> peak_; int pw_ = 0;
};

// clean master: DC/rumble HP → DRIFT tone LP → de-harsh shelf + air LP → glue → limiter.
// SPACE: send to a dark room (3.6 s) that comes back into the glue.
struct Master {
  float space = 0.25f, drift = 0.2f;
  void prepare(double sr, int maxBlock);
  void process(float* L, float* R, int n);
  void tick(double nowSec, double& wow);  // ~every 90 ms: tape wow + wandering top end
  float peakL = 0, peakR = 0;

 private:
  double sr_ = 44100;
  Biquad hp_[2], tone_[2], shelf_[2], air_[2], rhp_[2], rlp_[2];
  Reverb room_; Comp glue_; Limiter lim_;
  Smooth toneF_, sendS_;
  std::vector<float> sl_, sr2_, rl_, rr_;
  int toneCount_ = 0;
};

}  // namespace dris
