// RADIO — intercepted transmissions (port of src/radio.js). 22 spoken lines embedded from
// audio/radio-bank.* (8 kHz µ-law, Piper TTS; see audio/CREDITS.md), played through a radio
// chain: squelch burst → ~420 Hz–2.8 kHz band → overdrive → static → squelch tail.
//   radio() next line · radio(3) a line · radio('numbers') a scene · radio(x, {vol, clean, pitch})
#pragma once
#include <array>
#include <cstdint>
#include <map>
#include <string>
#include <vector>

#include "dsp.h"
#include "json.h"

namespace dris {

constexpr double kRadioSR = 8000;
int radioCount();
const std::vector<float>& radioLine(int i);   // decoded, 8 kHz
const char* radioText(int i);
const char* radioTag(int i);

class RadioVoice {
 public:
  void prepare(double sr) { sr_ = sr; }
  // which line does radio(arg) mean (walks each scene in order); -1 + err when unknown
  int pick(const Json& opts, std::string& err);
  int trigger(int64_t at, const Json& opts, std::string& err);   // → line index or -1
  void render(int64_t t0, int n, float* L, float* R);
  void reset() { for (auto& v : v_) v.on = false; cursors_.clear(); }

 private:
  struct V {
    bool on = false, clean = false; int line = 0; int64_t start = 0; double rate = 1, vol = 0.9, robot = 0;
    double h1 = 0, l1 = 0, l2 = 0, lfo = 0, lfoF = 3, nh = 0, nl = 0;
  };
  std::array<V, 4> v_{};
  std::map<std::string, int> cursors_;
  Rng rng_{9091};
  double sr_ = 44100;
};

}  // namespace dris
