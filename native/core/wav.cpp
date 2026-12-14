#include "wav.h"

#include <cmath>
#include <cstdint>
#include <cstring>
#include <algorithm>
#include <fstream>

namespace dris {

namespace {
void u32(std::ofstream& f, uint32_t v) { f.put(char(v)); f.put(char(v >> 8)); f.put(char(v >> 16)); f.put(char(v >> 24)); }
void u16(std::ofstream& f, uint16_t v) { f.put(char(v)); f.put(char(v >> 8)); }
}  // namespace

bool writeWav(const std::string& path, const std::vector<float>& L, const std::vector<float>& R, int sr, int bits) {
  std::ofstream f(path, std::ios::binary);
  if (!f) return false;
  const uint32_t n = uint32_t(L.size()), bps = bits / 8, data = n * 2 * bps;
  const uint16_t fmt = bits == 32 ? 3 : 1;
  f.write("RIFF", 4); u32(f, 36 + data); f.write("WAVE", 4);
  f.write("fmt ", 4); u32(f, 16); u16(f, fmt); u16(f, 2); u32(f, sr); u32(f, sr * 2 * bps); u16(f, uint16_t(2 * bps)); u16(f, uint16_t(bits));
  f.write("data", 4); u32(f, data);
  for (uint32_t i = 0; i < n; i++) {
    for (const auto* ch : {&L, &R}) {
      float s = std::max(-1.f, std::min(1.f, (*ch)[i]));
      if (bits == 32) { char b[4]; std::memcpy(b, &s, 4); f.write(b, 4); }
      else if (bits == 24) { const int32_t v = int32_t(std::lround(s * 8388607.0)); f.put(char(v)); f.put(char(v >> 8)); f.put(char(v >> 16)); }
      else { const int16_t v = int16_t(std::lround(s * 32767.0)); u16(f, uint16_t(v)); }
    }
  }
  return bool(f);
}

bool readWavMono(const std::string& path, std::vector<float>& out, double& sr) {
  std::ifstream f(path, std::ios::binary);
  if (!f) return false;
  std::vector<char> b((std::istreambuf_iterator<char>(f)), std::istreambuf_iterator<char>());
  if (b.size() < 44 || std::memcmp(b.data(), "RIFF", 4) || std::memcmp(b.data() + 8, "WAVE", 4)) return false;
  auto rd16 = [&](size_t o) { return uint16_t(uint8_t(b[o]) | uint8_t(b[o + 1]) << 8); };
  auto rd32 = [&](size_t o) { return uint32_t(rd16(o) | uint32_t(rd16(o + 2)) << 16); };
  size_t p = 12; int fmt = 0, ch = 0, bits = 0; const char* data = nullptr; size_t dlen = 0;
  while (p + 8 <= b.size()) {
    const uint32_t len = rd32(p + 4);
    if (!std::memcmp(b.data() + p, "fmt ", 4)) { fmt = rd16(p + 8); ch = rd16(p + 10); sr = rd32(p + 12); bits = rd16(p + 22); if (fmt == 0xFFFE) fmt = rd16(p + 32); }
    else if (!std::memcmp(b.data() + p, "data", 4)) { data = b.data() + p + 8; dlen = std::min<size_t>(len, b.size() - p - 8); }
    p += 8 + len + (len & 1);
  }
  if (!data || ch < 1 || (fmt != 1 && fmt != 3)) return false;
  const int bps = bits / 8; const size_t frames = dlen / (bps * ch);
  out.assign(frames, 0.f);
  for (size_t i = 0; i < frames; i++) {
    double s = 0;
    for (int c = 0; c < ch; c++) {
      const unsigned char* q = reinterpret_cast<const unsigned char*>(data + (i * ch + c) * bps);
      if (fmt == 3 && bits == 32) { float v; std::memcpy(&v, q, 4); s += v; }
      else if (bits == 16) s += int16_t(q[0] | q[1] << 8) / 32768.0;
      else if (bits == 24) s += (int32_t(uint32_t(q[0]) << 8 | uint32_t(q[1]) << 16 | uint32_t(q[2]) << 24) >> 8) / 8388608.0;
      else if (bits == 32) s += int32_t(q[0] | q[1] << 8 | q[2] << 16 | uint32_t(q[3]) << 24) / 2147483648.0;
      else if (bits == 8) s += (q[0] - 128) / 128.0;
    }
    out[i] = float(s / ch);
  }
  return true;
}

}  // namespace dris
