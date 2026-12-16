// NOKT native engine — framework-free C++17.
//
// Owns: transport + step sequencer (free-running or locked to a host's ppq),
// the code runtime (QuickJS running lang.js), the SPECTRAL ARCHAEOLOGY voices,
// the PAD chord engine, the patch graph of effects, mutation rules, the four
// SIMPLE macros, presets and state.
//
// Threads: process() runs on the audio thread. Anything else (UI, host
// automation from other threads) goes through post(), which queues a command
// that the audio thread runs at the start of its next block.
#pragma once
#include <atomic>
#include <condition_variable>
#include <deque>
#include <functional>
#include <map>
#include <memory>
#include <mutex>
#include <set>
#include <string>
#include <thread>
#include <vector>

#include "fx.h"
#include "json.h"
#include "mixer.h"
#include "radio.h"
#include "params.h"
#include "script.h"
#include "sources.h"
#include "voices.h"

namespace dris {

// graph node ids: sources, effects (FX_ORDER), OUT
enum NodeId { N_HIT, N_SUB, N_BAND, N_GRAIN, N_PAD, N_FX0, N_OUT = N_FX0 + FX_COUNT, N_COUNT };
const char* nodeName(int id);
int nodeIndex(const std::string& upperName);

struct HostTime {      // from a DAW (plugin) — leave null when free-running
  bool playing = false;
  double bpm = 120;
  double ppq = 0;      // quarter notes since song start, at the first sample of the block
};

enum Macro { M_MOOD, M_DENSITY, M_SPACE, M_CHAOS, M_COUNT };
extern const char* const kMacroNames[M_COUNT];

struct LogLine { std::string text; int kind; };  // kind: 0 info, 1 ok, 2 err, 3 mut

class Engine {
 public:
  explicit Engine(bool asyncSources = true);
  ~Engine();

  void prepare(double sampleRate, int maxBlock);
  void process(float* L, float* R, int n, const HostTime* host = nullptr);

  // ── call from any thread (queued to the audio thread) ──
  void post(std::function<void(Engine&)> fn);
  // validate on the caller's thread, then swap on the next bar ("" = queued ok)
  std::string evaluate(const std::string& code);
  void play() { post([](Engine& e) { e.start(); }); }
  void stop() { post([](Engine& e) { e.halt(); }); }
  void setMacro(int m, float v) { post([m, v](Engine& e) { e.applyMacro(m, v); }); }
  void setBreak(bool on) { post([on](Engine& e) { e.brk_ = on; }); }

  // presets/random are read on the calling (UI) thread
  const std::vector<Json>& presets();
  std::vector<std::string> genres();
  std::string genreLabel(const std::string& id);
  std::string genreTip(const std::string& id);  // e.g. DRILLNBASS -> DRILL'N'BASS
  Json randomPatch(const std::string& genre);
  void loadPatch(const Json& patch);  // queued; builds the source off the audio thread

  // ── audio-thread API (also safe from the offline renderer) ──
  void start();
  void halt();
  void sceneFade(float* L, float* R, int n, int64_t t0);
  void applyPatchNow(const Json& patch, SampleRef prebuilt = nullptr);
  void applyMacro(int m, float v);
  void captureMacros();
  bool setParam(const std::string& key, double v) { return params_.set(key, v); }
  float getParam(const std::string& key) const { return params_.get(key); }
  bool connect(int a, int b);
  void disconnect(int a, int b);
  std::string rewireRandom();
  void setBpm(double b);
  void setSample(SampleRef s);
  // play a voice now (MIDI): target HIT SUB BAND GRAIN PAD STUT, offset in samples from the next block start
  void triggerNow(const std::string& target, int offset, float vel, float pitch = 0);

  // ── scenes A–D: a whole patch, launched on the next bar line ──
  void saveScene(int i) { post([i](Engine& e) { e.storeScene(i); }); }
  void launchScene(int i) { post([i](Engine& e) { e.queueScene(i); }); }
  void clearScene(int i) { post([i](Engine& e) { e.scenes_[i] = Json(); e.sceneSmp_[i] = nullptr; e.sceneFilled[i] = false; if (e.sceneCur == i) e.sceneCur = -1; }); }
  void setChain(int bars) { post([bars](Engine& e) { e.chain_ = bars; e.chainBars = bars; e.inScene_ = 0; }); }
  void loadScenes(const Json& arr);  // message thread: builds the sources, then hands over
  std::atomic<bool> sceneFilled[4] = {false, false, false, false};
  std::atomic<int> sceneCur{-1}, sceneQueued{-1}, chainBars{0};
  std::atomic<bool> breakOn{false};
  std::atomic<uint32_t> macroEpoch{0};  // bumps when a patch/scene resets the macros to the middle

  // ── scope: the last 2048 output samples (mono), for drawing ──
  static constexpr int kScope = 2048;
  float scope[kScope] = {};
  std::atomic<int> scopeW{0};

  // ── state (snapshots are written on the audio thread, read anywhere) ──
  Json snapshot(bool withScenes = true);  // .dris-compatible
  std::string stateJson();          // last snapshot taken by the audio thread
  void requestSnapshot() { snapReq_ = true; }

  // ── read-outs for a UI (atomics / copies, safe from any thread) ──
  std::atomic<double> bpm{138};
  std::atomic<bool> playing{false};
  std::atomic<int> bar{0}, step16{0};
  std::atomic<float> meterL{0}, meterR{0};
  std::atomic<float> macro[M_COUNT] = {0.5f, 0.5f, 0.5f, 0.5f};
  std::atomic<uint32_t> flash[N_COUNT] = {};  // increments when a node fires
  std::vector<LogLine> takeLog();
  std::string presetName() { std::lock_guard<std::mutex> l(infoMu_); return presetName_; }
  std::string code() { std::lock_guard<std::mutex> l(infoMu_); return code_; }
  std::string sourceName() { std::lock_guard<std::mutex> l(infoMu_); return srcName_; }
  std::vector<std::pair<int, int>> cables() { std::lock_guard<std::mutex> l(infoMu_); return cablesCopy_; }
  bool hostSync = false;            // a host drives the tempo (bpm() in code is ignored)
  bool autoMutate = true;
  Params& params() { return params_; }
  Mixer& mixer() { return mix_; }   // meters only from other threads; set its params through post()/setParam
  double sampleRate() const { return sr_; }

 private:
  struct Event {
    double pos = 0; int kind = 0;   // 0 trig, 1 set, 2 source, 3 mutate
    std::string target, key, src; double val = 0; int seed = 1; std::vector<std::string> fx; Json data;
  };
  struct Rule { std::string kind, target, voice; int every = 4, fnId = -1; double prob = 1, by = 0; bool hasBy = false, hasRange = false; float lo = 0, hi = 1; };
  struct Cycle { std::vector<Event> events; int steps = 16; int64_t start = 0; size_t i = 0; };

  void storeScene(int i);
  void queueScene(int i);
  void applyScene(int i);
  Json scenes_[4]; SampleRef sceneSmp_[4];
  int chain_ = 0, inScene_ = 0; bool breathing_ = false;
  void onStep(int64_t step, int64_t at, double dur);
  void newCycle(int barN, int64_t step);
  void dispatch(const Event& ev, int64_t at, double dur);
  void onBar(int barN);
  void applyRule(const Rule& r, int barN);
  void topo();
  void log(const std::string& s, int kind = 0);
  void warnOnce(const std::string& s);
  void requestSource(const std::string& kind, int seed, const std::vector<std::string>& fx);
  void publishInfo();
  void runCommands();
  Script& ui();

  double sr_ = 44100; int maxBlock_ = 512;
  int64_t now_ = 0;  // samples since prepare
  double stepPos_ = 0; double lastHostPos_ = -1;
  // preset change while playing (as engine.js sceneDip/sceneRise): 1 = fading out, 2 = loaded, waiting
  // for the downbeat, 3 = fading back in from riseAt_
  int sceneState_ = 0; double sceneG_ = 1; int64_t riseAt_ = 0; Json heldPatch_; SampleRef heldSmp_;
  bool running_ = false, pending_ = false, brk_ = false, brkOn_ = false;
  std::unique_ptr<Cycle> cycle_;
  std::vector<Rule> rules_;
  std::map<std::string, int> rot_;
  std::set<std::string> warned_;
  std::string srcKey_;
  double density_ = 0.5, chaos_ = 1;
  double driftNext_ = 0;

  Params params_;
  Archaeology arch_;
  Pad pad_;
  DrisFx fold_, crush_, stut_;
  Chop chop_; Filt filt_; Dly dly_; Verb verb_;
  Fx* fx_[FX_COUNT] = {};
  Master master_;
  RadioVoice radio_;
  Mixer mix_;
  Drift drift_;
  bool edge_[N_COUNT][N_COUNT] = {};
  std::vector<int> order_;
  std::vector<float> busL_[N_COUNT], busR_[N_COUNT];
  float* voiceBus_[V_COUNT] = {};

  // macros
  std::map<std::string, float> base_; float baseSpace_ = 0.25f, baseDrift_ = 0.2f;

  std::unique_ptr<Script> audioJs_, uiJs_;
  std::vector<Json> presets_;

  std::mutex cmdMu_; std::vector<std::function<void(Engine&)>> cmds_;
  std::mutex logMu_; std::vector<LogLine> log_;
  std::mutex infoMu_; std::string presetName_, code_, srcName_, state_; std::vector<std::pair<int, int>> cablesCopy_;
  std::atomic<bool> snapReq_{false};

  // background source builder
  bool async_;
  std::thread worker_; std::mutex wMu_; std::condition_variable wCv_; bool quit_ = false;
  std::deque<std::function<SampleRef()>> jobs_;
  std::mutex readyMu_; SampleRef ready_;
};

}  // namespace dris
