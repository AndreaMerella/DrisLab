// WAV read/write (16/24-bit PCM, 32-bit float) — for renders, bounces and loading your own samples.
#pragma once
#include <string>
#include <vector>

namespace dris {
bool writeWav(const std::string& path, const std::vector<float>& L, const std::vector<float>& R, int sampleRate, int bits = 24);
// mono mixdown; returns false if unreadable
bool readWavMono(const std::string& path, std::vector<float>& out, double& sampleRate);
}  // namespace dris
