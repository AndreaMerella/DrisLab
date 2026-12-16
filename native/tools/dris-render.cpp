// dris-render — render NOKT patches offline, faster than real time.
//
//   dris-render --list
//   dris-render --preset "RAIN ON GLASS" --bars 16 -o rain.wav
//   dris-render --preset 3 --bars 8 --macro MOOD=0.8 --macro CHAOS=0.7
//   dris-render --random BREAKCORE --bars 16 -o random.wav
//   dris-render --patch my.dris --code score.js --sample field.wav
//   dris-render --all --bars 4 --stats            (every preset, prints level checks)
#include <chrono>
#include <cstdio>
#include <cstring>
#include <fstream>
#include <sstream>
#include <memory>
#include <string>

#include "engine.h"
#include "wav.h"

using namespace dris;

static void usage() {
  puts("dris-render [--list] [--preset NAME|N] [--random GENRE] [--patch FILE.dris] [--code FILE]\n"
       "            [--sample FILE.wav] [--bars N] [--sr RATE] [--bits 16|24|32] [--macro NAME=0..1] [--set PARAM=VALUE]\n"
       "            [--bpm N] [--seed N] [--all] [--stats] [--switch NAME] [-o OUT.wav]");
}
static std::string readFile(const std::string& p) { std::ifstream f(p); std::stringstream s; s << f.rdbuf(); return s.str(); }

struct Stats { float peak = 0; double rms = 0, hf = 0, rt = 0; int clipped = 0; };

static Stats analyse(const std::vector<float>& L, const std::vector<float>& R, double sr) {
  Stats s; Biquad h[4];
  for (int i = 0; i < 4; i++) h[i].set(Biquad::HP, 8000, 0, sr);
  double tot = 0, hf = 0;
  for (size_t i = 0; i < L.size(); i++) {
    const float m = 0.5f * (L[i] + R[i]);
    s.peak = std::max(s.peak, std::max(std::abs(L[i]), std::abs(R[i])));
    if (std::abs(L[i]) >= 0.999f || std::abs(R[i]) >= 0.999f) s.clipped++;
    tot += double(m) * m;
    const float y = h[3].process(h[2].process(h[1].process(h[0].process(m))));
    hf += double(y) * y;
  }
  s.rms = std::sqrt(tot / std::max<size_t>(1, L.size()));
  s.hf = tot > 0 ? hf / tot : 0;
  return s;
}

static std::vector<std::pair<std::string, double>> gSets;  // --set KEY=VALUE (any param, e.g. MIX.HIT.LEVEL=-6)
static Json gSwitch;   // --switch: load this preset 45% of the way in, while playing (tests the preset-change fade)
static Stats renderOne(Engine& e, const Json& patch, int bars, double sr, const std::vector<std::pair<int, float>>& macros, double bpmOverride,
                       const std::string& code, SampleRef sample, std::vector<float>& L, std::vector<float>& R) {
  e.applyPatchNow(patch);
  if (sample) e.setSample(sample);
  if (bpmOverride > 0) e.setBpm(bpmOverride);
  if (!code.empty()) { const std::string err = e.evaluate(code); if (!err.empty()) fprintf(stderr, "✗ %s\n", err.c_str()); }
  for (auto& [m, v] : macros) e.applyMacro(m, v);
  for (auto& [k, v] : gSets) if (!e.setParam(k, v)) fprintf(stderr, "unknown param %s\n", k.c_str());
  e.start();
  const double secs = bars * 16 * (60.0 / e.bpm.load() / 4);
  const size_t n = size_t(secs * sr);
  L.assign(n, 0.f); R.assign(n, 0.f);
  const auto t0 = std::chrono::steady_clock::now();
  const int B = 256;
  for (size_t i = 0; i < n; i += B) {
    const int m = int(std::min<size_t>(B, n - i));
    if (gSwitch.type == Json::OBJ && i <= n * 45 / 100 && i + B > n * 45 / 100) e.loadPatch(gSwitch);
    e.process(L.data() + i, R.data() + i, m);
  }
  const double el = std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count();
  e.halt();
  for (auto& l : e.takeLog()) if (l.kind == 2) fprintf(stderr, "  %s\n", l.text.c_str());
  Stats s = analyse(L, R, sr);
  s.rt = secs / std::max(1e-9, el);
  return s;
}

int main(int argc, char** argv) {
  std::string switchTo, preset, random, patchFile, codeFile, sampleFile, out;
  int bars = 8, bits = 24; double sr = 48000, bpm = 0; bool list = false, all = false, stats = false; uint64_t seed = 0;
  std::vector<std::pair<int, float>> macros;
  for (int i = 1; i < argc; i++) {
    const std::string a = argv[i];
    auto next = [&]() -> std::string { if (i + 1 >= argc) { usage(); exit(2); } return argv[++i]; };
    if (a == "--list") list = true;
    else if (a == "--preset") preset = next();
    else if (a == "--switch") switchTo = next();
    else if (a == "--random") random = next();
    else if (a == "--patch") patchFile = next();
    else if (a == "--code") codeFile = next();
    else if (a == "--sample") sampleFile = next();
    else if (a == "--bars") bars = std::max(1, atoi(next().c_str()));
    else if (a == "--sr") sr = atof(next().c_str());
    else if (a == "--bits") bits = atoi(next().c_str());
    else if (a == "--bpm") bpm = atof(next().c_str());
    else if (a == "--seed") seed = strtoull(next().c_str(), nullptr, 10);
    else if (a == "--all") all = true;
    else if (a == "--stats") stats = true;
    else if (a == "-o" || a == "--out") out = next();
    else if (a == "--set") { const std::string m = next(); const size_t eq = m.find('='); if (eq == std::string::npos) { fprintf(stderr, "bad --set %s\n", m.c_str()); return 2; } gSets.push_back({m.substr(0, eq), atof(m.c_str() + eq + 1)}); }
    else if (a == "--macro") {
      const std::string m = next(); const size_t eq = m.find('=');
      int id = -1; for (int k = 0; k < M_COUNT; k++) if (Params::upper(m.substr(0, eq)) == kMacroNames[k]) id = k;
      if (id < 0 || eq == std::string::npos) { fprintf(stderr, "bad --macro %s (MOOD DENSITY SPACE CHAOS)\n", m.c_str()); return 2; }
      macros.push_back({id, float(atof(m.c_str() + eq + 1))});
    } else { usage(); return a == "-h" || a == "--help" ? 0 : 2; }
  }
  if (seed) rnd().seed(seed);

  auto ep = std::make_unique<Engine>(false);  // on the heap: the voice pools are too big for a 1 MB Windows stack
  Engine& e = *ep;
  e.prepare(sr, 512);
  const auto& ps = e.presets();
  if (list) {
    for (size_t i = 0; i < ps.size(); i++) printf("%2zu  %-10s %-18s %3.0f bpm\n", i, ps[i].str("genre").c_str(), ps[i].str("name").c_str(), ps[i].num("bpm", 0));
    printf("styles for --random:"); for (auto& g : e.genres()) printf(" %s", g.c_str()); printf("\n");
    return 0;
  }
  if (!switchTo.empty()) { for (auto& q : ps) if (Params::upper(q.str("name")) == Params::upper(switchTo)) gSwitch = q;
    if (gSwitch.type != Json::OBJ) { fprintf(stderr, "no preset \"%s\" — see --list\n", switchTo.c_str()); return 1; } }
  const std::string code = codeFile.empty() ? "" : readFile(codeFile);

  std::vector<Json> jobs;
  if (all) jobs = ps;
  else if (!random.empty()) jobs.push_back(e.randomPatch(Params::upper(random)));
  else if (!patchFile.empty()) { std::string err; jobs.push_back(Json::parse(readFile(patchFile), &err)); if (!err.empty()) { fprintf(stderr, "%s\n", err.c_str()); return 1; } }
  else {
    int idx = 0;
    if (!preset.empty()) {
      idx = -1;
      if (isdigit((unsigned char)preset[0])) idx = atoi(preset.c_str());
      else for (size_t i = 0; i < ps.size(); i++) if (Params::upper(ps[i].str("name")) == Params::upper(preset)) idx = int(i);
    }
    if (idx < 0 || idx >= int(ps.size())) { fprintf(stderr, "no preset \"%s\" — see --list\n", preset.c_str()); return 1; }
    jobs.push_back(ps[idx]);
  }

  int fails = 0;
  for (auto& j : jobs) {
    std::vector<float> L, R;
    Json patch = j;
    SampleRef smp;
    if (!sampleFile.empty()) {
      std::vector<float> mono; double ssr;
      if (!readWavMono(sampleFile, mono, ssr)) { fprintf(stderr, "can't read %s\n", sampleFile.c_str()); return 1; }
      smp = makeFromAudio(mono, ssr, sampleFile);
    }
    Stats s = renderOne(e, patch, bars, sr, macros, bpm, code, smp, L, R);
    const std::string name = j.str("name", "patch");
    if (stats || all)
      printf("%-18s peak %.3f  rms %.3f  >8k %.2f%%  clip %d  %5.1fx realtime\n", name.c_str(), s.peak, s.rms, s.hf * 100, s.clipped, s.rt);
    if (s.peak < 0.02 || s.clipped > 0 || !std::isfinite(s.rms)) fails++;
    if (!out.empty() || !all) {
      std::string path = out;
      if (path.empty()) { path = name; for (auto& c : path) if (!isalnum((unsigned char)c)) c = '-'; path += "-" + std::to_string(int(e.bpm.load())) + "bpm-" + std::to_string(bars) + "bars.wav"; }
      if (jobs.size() > 1) path = std::to_string(&j - &jobs[0]) + "-" + path;
      if (!writeWav(path, L, R, int(sr), bits)) { fprintf(stderr, "can't write %s\n", path.c_str()); return 1; }
      printf("→ %s\n", path.c_str());
    }
  }
  return fails ? 3 : 0;
}
