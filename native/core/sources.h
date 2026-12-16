// The SOURCE a patch is carved from: a generated place / instrument / rhythm,
// or a file, optionally edited with the sample tools, then analysed.
#pragma once
#include <memory>
#include <string>
#include <vector>

namespace dris {

struct Analysis {
  std::vector<float> onsets;  // 0..1 positions of the strongest attacks
  std::vector<float> loud;    // 0..1 positions louder than the median
  float peaks[8] = {};        // spectral peak frequencies (Hz)
  float spec[160] = {};       // log-binned spectrum in dB, 40 Hz..16 kHz (for display)
};

struct Sample {
  std::vector<float> d, rev;  // playable buffer + reversed copy
  double sr = 44100;
  Analysis an;
  float subF = 55;            // the source's own low fundamental (SUB voice)
  double sliceFrac = 0;       // a rhythm source's 16th as a fraction of the buffer (0 = cut into 32), for slices()
  std::string kind, name;
  int seed = 1;
  std::vector<std::string> fx;
  double seconds() const { return d.size() / sr; }
};
using SampleRef = std::shared_ptr<const Sample>;

const std::vector<std::string>& sourceKinds();  // rain forest waves fan hum chord rhodes choir glass break glitch metal
const std::vector<std::string>& toolNames();    // rev slow vapor warm shuf oct
bool isSource(const std::string& kind);
bool isTool(const std::string& name);

// Build a generated source (4 s at 44.1 kHz, deterministic from the seed).
SampleRef makeSource(const std::string& kind, int seed, const std::vector<std::string>& fx);
// Build from your own audio (mono, any rate, up to 30 s are kept).
SampleRef makeFromAudio(const std::vector<float>& mono, double sr, const std::string& name, const std::vector<std::string>& fx = {});

}  // namespace dris
