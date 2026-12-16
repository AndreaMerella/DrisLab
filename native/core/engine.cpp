// Port of the scheduling, dispatch, mutation, macro and patch logic in src/main.js,
// src/mutate.js, src/graph.js and src/ui/simple.js.
#include "engine.h"

#include <cstring>
#include <map>

namespace dris {

Fast& rnd() { static thread_local Fast f; return f; }

const char* const kMacroNames[M_COUNT] = {"MOOD", "DENSITY", "SPACE", "CHAOS"};
static const char* const kNodeNames[N_COUNT] = {"HIT", "SUB", "BAND", "GRAIN", "PAD", "FOLD", "CRUSH", "STUT", "CHOP", "FILT", "DLY", "VERB", "OUT"};
const char* nodeName(int id) { return id >= 0 && id < N_COUNT ? kNodeNames[id] : "?"; }
int nodeIndex(const std::string& n) { for (int i = 0; i < N_COUNT; i++) if (n == kNodeNames[i]) return i; return -1; }
static bool hasInput(int id) { return id >= N_FX0; }
static bool hasOutput(int id) { return id != N_OUT; }

// SIMPLE macros: [key, log?, amount, lo, hi] (as src/ui/simple.js)
struct MacroMap { const char* key; bool log; float amt; float lo, hi; };
static const std::vector<MacroMap> kMap[M_COUNT] = {
    {{"PAD.CUT", true, 3, NAN, NAN}, {"FILT.CUT", true, 3, NAN, NAN}, {"HIT.TONE", true, 2, NAN, NAN}, {"VERB.DAMP", false, -0.35f, NAN, NAN}, {"BAND.Q", true, 1.6f, NAN, NAN}},
    {{"GRAIN.DENS", true, 2.2f, NAN, NAN}, {"CHOP.DUTY", false, 0.3f, NAN, NAN}},
    {{"VERB.MIX", false, 0.45f, 0, 0.8f}, {"VERB.SIZE", true, 2.2f, NAN, NAN}, {"DLY.WET", false, 0.35f, 0, 0.6f}, {"DLY.FB", false, 0.3f, 0, 0.72f}, {"PAD.RELEASE", true, 2.5f, NAN, NAN}},
    {{"CHOP.DEPTH", false, 0.9f, NAN, NAN}, {"CHOP.DROP", false, 0.45f, 0, 0.55f}, {"FOLD.AMT", false, 0.35f, 0, 0.45f}, {"CRUSH.MIX", false, 0.25f, 0, 0.45f}, {"STUT.LEN", true, -2.5f, NAN, NAN}},
};

static std::string lower(std::string s) { for (auto& c : s) c = char(tolower(c)); return s; }
static std::string upper(std::string s) { return Params::upper(std::move(s)); }

Engine::Engine(bool asyncSources) : async_(asyncSources) {
  fx_[FX_FOLD] = &fold_; fx_[FX_CRUSH] = &crush_; fx_[FX_STUT] = &stut_; fx_[FX_CHOP] = &chop_;
  fx_[FX_FILT] = &filt_; fx_[FX_DLY] = &dly_; fx_[FX_VERB] = &verb_;
  rnd().seed(uint64_t(reinterpret_cast<uintptr_t>(this)) ^ 0x5DEECE66Dull);

  arch_.define(params_);
  pad_.define(params_);
  auto& P = params_;
  P.define("FOLD.AMT", &fold_.fold, 0, 1, 0.25f, 0, false, [this](float v) { fold_.foldS.to(v, 0.01, sr_); });
  P.define("FOLD.MIX", &fold_.mix, 0, 1, 0.6f, 0, false, [this](float v) { fold_.mixS.to(v, 0.01, sr_); });
  P.define("CRUSH.BITS", &crush_.bits, 1, 16, 10, 0.5f);
  P.define("CRUSH.SR", &crush_.srDiv, 1, 64, 2, 1);
  P.define("CRUSH.MIX", &crush_.mix, 0, 1, 0.6f, 0, false, [this](float v) { crush_.mixS.to(v, 0.01, sr_); });
  P.define("STUT.LEN", &stut_.stutLen, 5, 500, 125, 0, true);
  P.define("STUT.HOLD", &stut_.hold, 0, 1, 0, 1);
  P.define("CHOP.DIV", &chop_.div, 0, 4, 3, 1);
  P.define("CHOP.DEPTH", &chop_.depth, 0, 1, 0);
  P.define("CHOP.DROP", &chop_.drop, 0, 1, 0.3f);
  P.define("CHOP.DUTY", &chop_.duty, 0.1f, 1, 0.65f);
  P.define("FILT.CUT", &filt_.cut, 40, 18000, 3200, 0, true, [this](float v) { filt_.cutS.to(v, 0.02, sr_); });
  P.define("FILT.RES", &filt_.res, 0.5f, 18, 3, 0, false, [this](float v) { filt_.resS.to(v, 0.02, sr_ / 32); });
  P.define("FILT.MODE", &filt_.mode, 0, 2, 0, 1);
  P.define("FILT.LFO", &filt_.lfo, 0, 1, 0.3f);
  P.define("FILT.RATE", &filt_.rate, 0, 8, 0, 1);
  P.define("DLY.DIV", &dly_.div, 0, 7, 1, 1, false, [this](float) { dly_.sync(); });
  P.define("DLY.FB", &dly_.fb, 0, 0.92f, 0.4f, 0, false, [this](float v) { dly_.fbS.to(v, 0.02, sr_); });
  P.define("DLY.WET", &dly_.wet, 0, 1, 0.35f, 0, false, [this](float v) { dly_.wetS.to(v, 0.02, sr_); });
  auto mixVerb = [this](float) { verb_.dryS.to(std::cos(verb_.mix * PI / 2), 0.02, sr_); verb_.wetS.to(std::sin(verb_.mix * PI / 2) * 1.2, 0.02, sr_); };
  P.define("VERB.MIX", &verb_.mix, 0, 1, 0.4f, 0, false, mixVerb);
  P.define("VERB.SIZE", &verb_.size, 0.4f, 8, 2.6f, 0, true, [this](float) { verb_.update(); });
  P.define("VERB.DAMP", &verb_.damp, 0, 1, 0.5f, 0, false, [this](float) { verb_.update(); });
  mix_.define(P);

  ScriptHost h;
  h.checkChord = [](const std::string& c) { try { Pad::check(c); return std::string(); } catch (const std::exception& e) { return std::string(e.what()); } };
  h.log = [this](const std::string& m) { log("» " + m); };
  h.setBpm = [this](double b) { if (!hostSync && std::abs(b - bpm.load()) > 0.01) setBpm(b); };
  h.set = [this](const std::string& k, double v) { if (!params_.set(k, v)) warnOnce("unknown param \"" + k + "\""); };
  h.dig = [this](const std::string& v) { return arch_.dig(v, params_); };
  h.rewire = [this]() { return rewireRandom(); };
  h.connect = [this](const std::string& a, const std::string& b, bool on) { const int x = nodeIndex(a), y = nodeIndex(b); if (x < 0 || y < 0) return; if (on) connect(x, y); else disconnect(x, y); };
  audioJs_ = std::make_unique<Script>(h);

  if (async_) worker_ = std::thread([this] {
    for (;;) {
      std::function<SampleRef()> job;
      { std::unique_lock<std::mutex> l(wMu_); wCv_.wait(l, [this] { return quit_ || !jobs_.empty(); }); if (quit_) return; job = std::move(jobs_.front()); jobs_.pop_front(); }
      SampleRef s = job();
      std::lock_guard<std::mutex> l(readyMu_); ready_ = s;
    }
  });
}

Engine::~Engine() {
  if (worker_.joinable()) { { std::lock_guard<std::mutex> l(wMu_); quit_ = true; } wCv_.notify_all(); worker_.join(); }
}

Script& Engine::ui() {
  if (!uiJs_) {
    ScriptHost h;
    h.checkChord = [](const std::string& c) { try { Pad::check(c); return std::string(); } catch (const std::exception& e) { return std::string(e.what()); } };
    uiJs_ = std::make_unique<Script>(h);
  }
  return *uiJs_;
}

void Engine::prepare(double sr, int maxBlock) {
  sr_ = sr; maxBlock_ = std::max(32, std::min(maxBlock, 1024));
  arch_.prepare(sr); pad_.prepare(sr);
  for (auto* f : fx_) f->prepare(sr, maxBlock_);
  master_.prepare(sr, maxBlock_);
  mix_.prepare(sr, maxBlock_);
  radio_.prepare(sr);
  for (int i = 0; i < N_COUNT; i++) { busL_[i].assign(maxBlock_, 0.f); busR_[i].assign(maxBlock_, 0.f); }
  for (int v = 0; v < V_COUNT; v++) voiceBus_[v] = busL_[v].data();
  for (auto& k : params_.keys()) params_.set(k, params_.get(k));  // re-arm smoothers at the new rate
  for (Smooth* s : {&fold_.foldS, &fold_.mixS, &crush_.mixS, &dly_.fbS, &dly_.wetS, &verb_.dryS, &verb_.wetS, &filt_.cutS, &filt_.resS}) s->cur = s->target;
  topo();
  if (!arch_.smp) {  // first run: the first preset
    const auto& ps = presets();
    if (!ps.empty()) applyPatchNow(ps[0]);
    else setSample(makeSource("hum", 7, {}));
  }
}

// ───────── commands / log ─────────
void Engine::post(std::function<void(Engine&)> fn) { std::lock_guard<std::mutex> l(cmdMu_); cmds_.push_back(std::move(fn)); }
void Engine::runCommands() {
  std::vector<std::function<void(Engine&)>> run;
  { std::unique_lock<std::mutex> l(cmdMu_, std::try_to_lock); if (!l.owns_lock() || cmds_.empty()) return; run.swap(cmds_); }
  for (auto& f : run) f(*this);
}
void Engine::log(const std::string& s, int kind) { std::lock_guard<std::mutex> l(logMu_); if (log_.size() < 400) log_.push_back({s, kind}); }
std::vector<LogLine> Engine::takeLog() { std::lock_guard<std::mutex> l(logMu_); std::vector<LogLine> o; o.swap(log_); return o; }
void Engine::warnOnce(const std::string& s) { if (warned_.insert(s).second) log("✗ " + s, 2); }

// ───────── transport ─────────
void Engine::setBpm(double b) {
  b = clampv(b, 20.0, 300.0);
  bpm = b; filt_.bpm = b; dly_.bpm = b; dly_.sync(); mix_.bpm = b;
}
void Engine::start() {
  if (running_) return;
  running_ = true; playing = true; cycle_.reset(); stepPos_ = 0; lastHostPos_ = -1;
  mix_.snap();
}
void Engine::halt() {
  running_ = false; playing = false; cycle_.reset();
  if (heldPatch_.type == Json::OBJ) { Json p = std::move(heldPatch_); heldPatch_ = Json(); SampleRef s = heldSmp_; heldSmp_ = nullptr; applyPatchNow(p, s); }
  sceneState_ = 0;   // stopped mid-change: the new preset is loaded and the level comes back
  stut_.gate(now_, now_); chop_.reset(); pad_.hush(now_); radio_.reset();
  audioJs_->stop();
}

void Engine::process(float* L, float* R, int n, const HostTime* host) {
  runCommands();
  { std::unique_lock<std::mutex> l(readyMu_, std::try_to_lock); if (l.owns_lock() && ready_) { SampleRef s = ready_; ready_ = nullptr; l.unlock(); setSample(s); } }

  if (host) {
    hostSync = true;
    if (std::abs(host->bpm - bpm.load()) > 1e-3) setBpm(host->bpm);
    if (host->playing && !running_) { running_ = true; playing = true; cycle_.reset(); }
    if (!host->playing && running_) halt();
    if (host->playing) {
      const double pos = host->ppq * 4;  // in 16th steps
      if (lastHostPos_ < 0 || std::abs(pos - stepPos_) > 0.5) cycle_.reset();  // jumped / looped
      stepPos_ = pos; lastHostPos_ = pos;
    }
  }

  int done = 0;
  while (done < n) {
    const int m = std::min(maxBlock_, n - done);
    const int64_t t0 = now_;
    if (t0 >= int64_t(driftNext_)) { master_.tick(double(t0) / sr_, drift_.wow); drift_.amount = master_.drift; driftNext_ = t0 + sr_ * 0.09; }
    if (running_) {
      const double sps = bpm.load() / 60 * 4 / sr_;
      const double end = stepPos_ + m * sps;
      for (int64_t k = int64_t(std::ceil(stepPos_ - 1e-9)); k < end; k++) {
        const int64_t at = t0 + int64_t(std::max(0.0, (k - stepPos_) / sps));
        onStep(k, at, 1 / sps);
      }
      stepPos_ = end; if (host) lastHostPos_ = end;
    }
    for (int i = 0; i < N_COUNT; i++) { std::memset(busL_[i].data(), 0, m * 4); std::memset(busR_[i].data(), 0, m * 4); }
    arch_.render(t0, m, voiceBus_);
    for (int v = 0; v < V_COUNT; v++) std::memcpy(busR_[v].data(), busL_[v].data(), m * 4);  // mono voices → both sides
    pad_.render(t0, m, busL_[N_PAD].data(), busR_[N_PAD].data());
    { float* l[kStrips]; float* r[kStrips]; for (int c = 0; c < kStrips; c++) { l[c] = busL_[c].data(); r[c] = busR_[c].data(); } mix_.strips(l, r, m); }
    // graph: in topological order, each node's input is the sum of its sources' outputs
      for (int id : order_) {
      if (id >= N_FX0 && id < N_OUT) fx_[id - N_FX0]->process(busL_[id].data(), busR_[id].data(), m, t0);
      if (id == N_OUT) continue;
      for (int to = N_FX0; to < N_COUNT; to++) if (edge_[id][to]) {
        float *dl = busL_[to].data(), *dr = busR_[to].data(); const float *sl = busL_[id].data(), *sr = busR_[id].data();
        for (int i = 0; i < m; i++) { dl[i] += sl[i]; dr[i] += sr[i]; }
      }
    }
    mix_.returns(busL_[N_OUT].data(), busR_[N_OUT].data(), m);
    radio_.render(t0, m, busL_[N_OUT].data(), busR_[N_OUT].data());
    std::memcpy(L + done, busL_[N_OUT].data(), m * 4);
    std::memcpy(R + done, busR_[N_OUT].data(), m * 4);
    if (sceneState_ || sceneG_ < 1) sceneFade(L + done, R + done, m, t0);
    master_.process(L + done, R + done, m);
    mix_.masterFader(L + done, R + done, m);
    { int w = scopeW.load(std::memory_order_relaxed);
      for (int i = 0; i < m; i++) { scope[w] = 0.5f * (L[done + i] + R[done + i]); w = (w + 1) & (kScope - 1); }
      scopeW.store(w, std::memory_order_relaxed); }
    meterL = std::max(meterL.load() * 0.9f, master_.peakL); meterR = std::max(meterR.load() * 0.9f, master_.peakR);
    now_ += m; done += m;
  }
  if (snapReq_.exchange(false)) { const std::string s = snapshot().dump(); std::lock_guard<std::mutex> l(infoMu_); state_ = s; }
}

// preset change while playing: ~0.1 s out, swap at silence, back in on the new downbeat (engine.js scene)
void Engine::sceneFade(float* L, float* R, int n, int64_t t0) {
  const double kOut = 1 - std::exp(-1.0 / (0.025 * sr_)), kIn = 1.0 / (0.03 * sr_);
  for (int i = 0; i < n; i++) {
    if (sceneState_ == 1) { sceneG_ -= sceneG_ * kOut; if (sceneG_ < 1e-3) { sceneG_ = 0; sceneState_ = 2; } }
    else if (sceneState_ == 2) sceneG_ = 0;
    else if (sceneState_ == 3) { if (t0 + i >= riseAt_) { sceneG_ = std::min(1.0, sceneG_ + kIn); if (sceneG_ >= 1) sceneState_ = 0; } }
    else sceneG_ = std::min(1.0, sceneG_ + kIn);
    L[i] *= float(sceneG_); R[i] *= float(sceneG_);
  }
  if (sceneState_ == 2 && heldPatch_.type == Json::OBJ) {   // silent now: swap, and start the new preset on a downbeat
    Json p = std::move(heldPatch_); heldPatch_ = Json(); SampleRef s = heldSmp_; heldSmp_ = nullptr;
    pad_.hush(now_); radio_.reset(); arch_.hush();
    applyPatchNow(p, s);
    if (!hostSync) stepPos_ = std::ceil(stepPos_ / 16 - 1e-9) * 16;
  }
}

// ───────── sequencer (as clock.onStep in main.js) ─────────
void Engine::onStep(int64_t step, int64_t at, double dur) {
  const int s16 = int(((step % 16) + 16) % 16);
  step16 = s16;
  if (s16 == 0 && sceneState_ == 2 && heldPatch_.type != Json::OBJ) { sceneState_ = 3; riseAt_ = at; }
  if (s16 == 0) {
    const int b = int(step / 16);
    bar = b;
    // scenes + CHAIN: switch on the bar line
    if (chain_ > 0 && sceneCur >= 0) {
      inScene_++;
      int filled = 0; for (auto& f : sceneFilled) filled += f;
      if (filled > 1) {
        if (inScene_ == chain_ - 4 && rnd()() < 0.45) { breathing_ = true; brk_ = true; }  // take a breath before the change
        if (inScene_ >= chain_) {
          for (int k = 1; k <= 4; k++) { const int n = (sceneCur + k) % 4; if (sceneFilled[n]) { sceneQueued = n; break; } }
          if (breathing_) { breathing_ = false; brk_ = false; }
        }
      }
    }
    if (sceneQueued >= 0) { const int q = sceneQueued.exchange(-1); applyScene(q); }
    if (brk_ != brkOn_) {  // BREAK: drums sit out, the room opens a little
      brkOn_ = brk_;
      master_.space = clampv(master_.space + (brkOn_ ? 0.15f : -0.15f), 0.f, 1.f);
      log(brkOn_ ? "▸ BREAK — drums out" : "▸ BREAK over", 1);
      breakOn = brkOn_;
    }
    if (pending_ || !cycle_ || step - cycle_->start >= cycle_->steps) newCycle(b, step);
    if (autoMutate) onBar(b);
  }
  if (step % 4 == 0) chop_.beat(at, dur * 4);
  if (Cycle* c = cycle_.get()) {
    const double rel = double(step - c->start);
    while (c->i < c->events.size() && c->events[c->i].pos < rel + 1) {
      const Event& ev = c->events[c->i++];
      if (ev.pos < rel) continue;
      const double jitter = drift_.amount * rnd()() * 0.012 * sr_;
      dispatch(ev, at + int64_t((ev.pos - rel) * dur + jitter), dur / sr_);
    }
  }
  filt_.step(at, dur, s16);
}

void Engine::newCycle(int b, int64_t step) {
  std::string rot = "{";
  for (auto& kv : rot_) { if (rot.size() > 1) rot += ","; rot += jsQuote(kv.first) + ":" + std::to_string(kv.second); }
  rot += "}";
  const std::string out = audioJs_->cycle(b, bpm.load(), density_, rot);
  pending_ = false;
  std::string err;
  Json r = Json::parse(out, &err);
  if (r.type != Json::OBJ) { log("✗ " + (err.empty() ? out : err), 2); cycle_ = std::make_unique<Cycle>(); cycle_->start = step; return; }
  if (r.truthy("error")) log("✗ " + r.str("error"), 2);
  if (r.truthy("swapped")) log("▸ swapped @ bar " + std::to_string(b), 1);
  auto c = std::make_unique<Cycle>();
  c->start = step; c->steps = std::max(1, int(r.num("steps", 16)));
  if (auto* evs = r.get("events")) for (auto& e : evs->a) {
    Event ev; ev.pos = e.num("pos", 0);
    const std::string kind = e.str("kind");
    if (kind == "set") { ev.kind = 1; ev.key = e.str("key"); if (!e.has("val")) continue; ev.val = e.num("val", 0); }
    else if (kind == "source") {
      ev.kind = 2; ev.src = lower(e.str("src")); ev.seed = int(e.num("seed", 1));
      if (auto* f = e.get("fx")) { if (f->type == Json::ARR) for (auto& x : f->a) ev.fx.push_back(lower(x.s)); else if (f->type == Json::STR) ev.fx.push_back(lower(f->s)); }
    } else if (kind == "mutate") { ev.kind = 3; if (auto* rr = e.get("rule")) ev.data = *rr; }
    else { ev.kind = 0; ev.target = e.str("target"); if (auto* o = e.get("opts")) ev.data = *o; }
    c->events.push_back(std::move(ev));
  }
  if (auto* rs = r.get("rules"); rs && rs->type == Json::ARR) {
    rules_.clear();
    for (auto& j : rs->a) {
      Rule u; u.kind = j.str("kind"); u.every = std::max(1, int(j.num("every", 4))); u.prob = j.num("prob", 1);
      u.target = j.str("target"); u.voice = j.str("voice"); u.fnId = int(j.num("fnId", -1));
      if (j.has("by")) { u.hasBy = true; u.by = j.num("by", 1); }
      if (auto* rg = j.get("range"); rg && rg->a.size() == 2) { u.hasRange = true; u.lo = float(rg->a[0].n); u.hi = float(rg->a[1].n); }
      rules_.push_back(u);
    }
  }
  cycle_ = std::move(c);
}

static bool breakMuted(const std::string& t) { return t == "SUB" || t == "HIT" || t == "KIT" || t == "STUT"; }

void Engine::dispatch(const Event& ev, int64_t at, double dur) {
  if (ev.kind == 1) { if (!params_.set(ev.key, ev.val)) warnOnce("unknown param \"" + ev.key + "\""); return; }
  if (ev.kind == 3) { Rule r; r.kind = ev.data.str("kind", "rewire"); r.target = ev.data.str("target"); r.voice = ev.data.str("voice");
    if (auto* rg = ev.data.get("range"); rg && rg->a.size() == 2) { r.hasRange = true; r.lo = float(rg->a[0].n); r.hi = float(rg->a[1].n); }
    applyRule(r, bar); return; }
  if (ev.kind == 2) {
    std::string key = ev.src + "|" + std::to_string(ev.seed) + "|";
    for (size_t i = 0; i < ev.fx.size(); i++) key += (i ? "," : "") + ev.fx[i];
    if (key == srcKey_) return;
    if (!isSource(ev.src)) { warnOnce("no source \"" + ev.src + "\" — try rain forest waves fan hum radio chord rhodes choir glass break jungle glitch metal"); return; }
    for (auto& t : ev.fx) if (!isTool(t)) { warnOnce("no sample tool \"" + t + "\" — try rev slow vapor warm shuf oct"); return; }
    srcKey_ = key;
    requestSource(ev.src, ev.seed, ev.fx);
    return;
  }
  const std::string& tg = ev.target;
  const Json& o = ev.data;
  const double d = o.num("steps", 1) * dur;
  if (brkOn_ && breakMuted(tg)) return;
  if (tg == "PAD") {
    Pad::Opts p; p.chord = o.str("chord"); p.style = o.str("style"); p.oct = o.has("oct") ? int(o.num("oct", 4)) : -999;
    p.dur = d; p.vel = float(o.num("vel", 0.8)); p.pitch = float(o.num("pitch", 0)); p.bass = o.truthy("bass");
    p.cut = float(o.num("cut", -1)); p.attack = float(o.num("attack", -1)); p.release = float(o.num("release", -1));
    try { pad_.trigger(at, p, drift_); flash[N_PAD]++; } catch (const std::exception& e) { warnOnce(e.what()); }
    return;
  }
  if (tg == "RADIO") {
    std::string err; const int i = radio_.trigger(at, o, err);
    if (i < 0) warnOnce(err); else log(std::string("\xF0\x9F\x93\xBB ") + radioText(i));
    return;
  }
  if (tg == "STUT") { stut_.gate(at, at + int64_t(std::max(0.02, d) * sr_)); flash[N_FX0 + FX_STUT]++; return; }
  const int v = voiceIndex(tg);
  if (v >= 0) {
    TrigOpts t; t.vel = o.has("vel") ? float(o.num("vel", 0.85)) : -1; t.pitch = float(o.num("pitch", 0)); t.dur = d;
    t.hz = o.num("hz", 0);
    if (o.has("wob")) { t.wobNote = true; t.wob = o.num("wob", 0); t.wshape = int(o.num("shape", 0)); if (o.has("from")) { t.slide = true; t.from = float(o.num("from", 0)); t.glide = o.num("glide", 0.06); } t.step16 = dur; t.wcut = float(o.num("cut", 160)); t.wres = float(o.num("res", 6)); t.wdepth = float(o.num("depth", 0.75)); t.wgrit = float(o.num("grit", 0.5)); }
    if (o.has("slice")) { t.slice = int(std::lround(o.num("slice", 0))); t.of = int(o.num("of", 0)); t.fit = !(o.has("fit") && !o.truthy("fit")); t.step16 = dur; }
    arch_.trigger(v, at, t, drift_); flash[v]++;
    return;
  }
  warnOnce("no voice \"" + tg + "\" — try HIT SUB BAND GRAIN PAD STUT RADIO");
}

void Engine::triggerNow(const std::string& target, int offset, float vel, float pitch) {
  Event ev; ev.kind = 0; ev.target = target; ev.data.type = Json::OBJ;
  Json v; v.type = Json::NUM; v.n = vel; ev.data.o.emplace_back("vel", v);
  Json p; p.type = Json::NUM; p.n = pitch; ev.data.o.emplace_back("pitch", p);
  Json st; st.type = Json::NUM; st.n = 4; ev.data.o.emplace_back("steps", st);
  dispatch(ev, now_ + offset, 60.0 / bpm.load() / 4);
}

// ───────── mutation (src/mutate.js) ─────────
void Engine::onBar(int b) {
  static const Rule defaults[4] = {{"rewire", "", "", 4, -1, 0.5}, {"nudge", "", "", 2, -1, 0.6}, {"dig", "", "", 4, -1, 0.4}, {"shift", "", "", 8, -1, 0.3}};
  if (rules_.empty()) { for (auto& r : defaults) if (b > 0 && b % r.every == 0 && rnd()() < r.prob * chaos_) applyRule(r, b); }
  else for (auto& r : rules_) if (b > 0 && b % r.every == 0 && rnd()() < r.prob * chaos_) applyRule(r, b);
}

void Engine::applyRule(const Rule& r, int b) {
  std::string msg;
  if (r.kind == "rewire") msg = rewireRandom();
  else if (r.kind == "nudge") {
    std::vector<std::string> keys;
    if (!r.target.empty()) keys.push_back(upper(r.target));
    else {
      static const char* skip[] = {".POS", ".PITCH", ".HOLD", ".DIV", ".PEAK", ".SR", ".MODE", ".SIZE", ".DAMP", ".REV", ".VOL", ".OCT", ".STYLE", ".ATTACK", ".RELEASE", ".BITS"};
      for (auto& k : params_.keys()) {
        bool ok = k.compare(0, 4, "MIX.") != 0;   // mutation never touches your mix
        for (auto* s : skip) { const size_t n = strlen(s); if (k.size() >= n && k.compare(k.size() - n, n, s) == 0) ok = false; }
        if (ok) keys.push_back(k);
      }
    }
    if (!keys.empty()) {
      const std::string k = keys[size_t(rnd()() * keys.size()) % keys.size()];
      if (auto* sp = params_.spec(k)) {
        float lo, hi;
        if (r.hasRange) { lo = r.lo; hi = r.hi; }
        else if (!r.target.empty()) { lo = sp->min; hi = sp->max; }
        else { lo = sp->min + (sp->max - sp->min) * 0.1f; hi = sp->min + (sp->max - sp->min) * 0.7f; }
        char buf[96]; snprintf(buf, sizeof buf, "nudge %s → %.2f", lower(k).c_str(), params_.nudge(k, lo, hi)); msg = buf;
      } else warnOnce("unknown param \"" + k + "\"");
    }
  } else if (r.kind == "dig") msg = arch_.dig(r.voice, params_);
  else if (r.kind == "shift") {
    std::string v = upper(r.voice.empty() ? voiceName(int(rnd()() * 4) % 4) : r.voice);
    const int by = r.hasBy ? int(r.by) : 1 + int(rnd()() * 3);
    rot_[v] += by;
    msg = "shift " + v + " pattern " + (by > 0 ? "+" : "") + std::to_string(by);
  } else if (r.kind == "fn") {
    const std::string e = audioJs_->rule(r.fnId, b);
    msg = e.empty() ? "custom rule" : "✗ rule: " + e;
  } else msg = "? unknown rule \"" + r.kind + "\"";
  if (!msg.empty()) log("⟁ " + msg, 3);
}

// ───────── patch graph ─────────
bool Engine::connect(int a, int b) {
  if (a < 0 || b < 0 || a >= N_COUNT || b >= N_COUNT || a == b || !hasOutput(a) || !hasInput(b) || edge_[a][b]) return false;
  // refuse cycles: does b already reach a?
  std::vector<int> st = {b}; bool seen[N_COUNT] = {};
  while (!st.empty()) { const int x = st.back(); st.pop_back(); if (x == a) return false; if (seen[x]) continue; seen[x] = true; for (int y = 0; y < N_COUNT; y++) if (edge_[x][y]) st.push_back(y); }
  edge_[a][b] = true; topo();
  return true;
}
void Engine::disconnect(int a, int b) { if (a >= 0 && b >= 0 && a < N_COUNT && b < N_COUNT && edge_[a][b]) { edge_[a][b] = false; topo(); } }

std::string Engine::rewireRandom() {
  std::vector<std::pair<int, int>> cs;
  for (int a = 0; a < N_COUNT; a++) for (int b = 0; b < N_COUNT; b++) if (edge_[a][b]) cs.push_back({a, b});
  for (size_t i = cs.size(); i > 1; i--) std::swap(cs[i - 1], cs[size_t(rnd()() * i) % i]);
  for (auto [from, to] : cs) {
    std::vector<int> dests;
    for (int d = N_FX0; d < N_COUNT; d++) if (d != to && d != from) dests.push_back(d);
    for (size_t i = dests.size(); i > 1; i--) std::swap(dests[i - 1], dests[size_t(rnd()() * i) % i]);
    for (int d : dests) {
      edge_[from][to] = false;
      if (connect(from, d)) return std::string(nodeName(from)) + " ⇢ " + nodeName(d);
      edge_[from][to] = true;
    }
  }
  topo();
  return "";
}

void Engine::topo() {
  order_.clear();
  int indeg[N_COUNT] = {};
  for (int a = 0; a < N_COUNT; a++) for (int b = 0; b < N_COUNT; b++) if (edge_[a][b]) indeg[b]++;
  std::vector<int> q;
  for (int i = 0; i < N_COUNT; i++) if (!indeg[i]) q.push_back(i);
  while (!q.empty()) {
    std::sort(q.begin(), q.end(), std::greater<int>());
    const int x = q.back(); q.pop_back(); order_.push_back(x);
    for (int y = 0; y < N_COUNT; y++) if (edge_[x][y] && --indeg[y] == 0) q.push_back(y);
  }
  publishInfo();
}

// ───────── sources ─────────
void Engine::setSample(SampleRef s) {
  if (!s) return;
  arch_.setSample(s, params_);
  log("◇ source " + s->name + (s->fx.empty() ? "" : " · fx"));
  publishInfo();
}
void Engine::requestSource(const std::string& kind, int seed, const std::vector<std::string>& fx) {
  if (!async_) { setSample(makeSource(kind, seed, fx)); return; }
  { std::lock_guard<std::mutex> l(wMu_); jobs_.clear(); jobs_.push_back([kind, seed, fx] { return makeSource(kind, seed, fx); }); }
  wCv_.notify_one();
}

// ───────── macros (src/ui/simple.js) ─────────
void Engine::captureMacros() {
  base_.clear();
  for (auto& list : kMap) for (auto& m : list) if (params_.has(m.key)) base_[m.key] = params_.get(m.key);
  baseSpace_ = master_.space; baseDrift_ = master_.drift;
  for (auto& m : macro) m = 0.5f;
  density_ = 0.5; chaos_ = 1;
  macroEpoch++;
}
void Engine::applyMacro(int name, float v) {
  if (name < 0 || name >= M_COUNT) return;
  macro[name] = clampv(v, 0.f, 1.f);
  const double m = (macro[name] - 0.5) * 2;
  for (auto& mm : kMap[name]) {
    auto it = base_.find(mm.key); if (it == base_.end()) continue;
    auto* sp = params_.spec(mm.key); if (!sp) continue;
    double x = mm.log ? it->second * std::pow(std::abs(mm.amt), (mm.amt < 0 ? -1 : 1) * m) : it->second + mm.amt * m;
    x = clampv(x, double(std::isnan(mm.lo) ? sp->min : mm.lo), double(std::isnan(mm.hi) ? sp->max : mm.hi));
    params_.set(mm.key, x);
  }
  if (name == M_SPACE) master_.space = clampv(float(baseSpace_ + m * 0.25), 0.f, 0.6f);
  if (name == M_CHAOS) master_.drift = clampv(float(baseDrift_ + m * 0.3), 0.f, 0.8f);
  density_ = macro[M_DENSITY]; chaos_ = macro[M_CHAOS] * 2;
}

// ───────── scenes ─────────
void Engine::storeScene(int i) {
  if (i < 0 || i > 3) return;
  scenes_[i] = snapshot(false); sceneSmp_[i] = arch_.smp; sceneFilled[i] = true; sceneCur = i; inScene_ = 0;
  log("▣ scene " + std::string(1, char('A' + i)) + " saved", 1);
}
void Engine::queueScene(int i) {
  if (i < 0 || i > 3 || !sceneFilled[i]) return;
  if (running_) { sceneQueued = i; log("▣ scene " + std::string(1, char('A' + i)) + " on the next bar"); }
  else applyScene(i);
}
void Engine::applyScene(int i) {
  if (i < 0 || i > 3 || scenes_[i].type != Json::OBJ) return;
  applyPatchNow(scenes_[i], sceneSmp_[i]);
  sceneCur = i; inScene_ = 0;  // the scene's sound is the new middle of the knobs
}
void Engine::loadScenes(const Json& arr) {  // also restores CHAIN when given a whole patch's "scenes" array
  std::vector<std::pair<Json, SampleRef>> list;
  for (size_t k = 0; k < 4; k++) {
    Json sc = k < arr.a.size() ? arr.a[k] : Json();
    SampleRef s;
    if (sc.type == Json::OBJ) {
      std::string kind; int seed; std::vector<std::string> fx;
      const Json* inst = sc.get("inst"); const Json* so = inst ? inst->get("source") : nullptr;
      kind = so ? lower(so->str("kind", "hum")) : "hum"; seed = so ? int(so->num("seed", 1)) : 1;
      if (so) if (auto* f = so->get("fx")) for (auto& x : f->a) fx.push_back(lower(x.s));
      s = makeSource(isSource(kind) ? kind : "hum", seed, fx);
    }
    list.push_back({sc, s});
  }
  post([list](Engine& e) {
    for (int k = 0; k < 4; k++) { e.scenes_[k] = list[k].first; e.sceneSmp_[k] = list[k].second; e.sceneFilled[k] = list[k].first.type == Json::OBJ; }
  });
}

// ───────── presets / patches ─────────
const std::vector<Json>& Engine::presets() {
  if (presets_.empty()) { Json j = Json::parse(ui().presets()); for (auto& p : j.a) if (p.str("instrument", "archaeology") == "archaeology") presets_.push_back(p); }
  return presets_;
}
std::vector<std::string> Engine::genres() {
  std::vector<std::string> g; Json j = Json::parse(ui().genres());
  for (auto& x : j.a) g.push_back(x.str("id"));
  return g;
}
std::string Engine::genreLabel(const std::string& id) {
  Json j = Json::parse(ui().genres());
  for (auto& x : j.a) if (x.str("id") == id) return x.str("label", id);
  return id;
}
std::string Engine::genreTip(const std::string& id) {
  Json j = Json::parse(ui().genres());
  for (auto& x : j.a) if (x.str("id") == id) return x.str("tip");
  return {};
}
Json Engine::randomPatch(const std::string& genre) { return Json::parse(ui().random(genre)); }

static void sourceOf(const Json& p, std::string& kind, int& seed, std::vector<std::string>& fx) {
  kind = "hum"; seed = 7;
  const Json* inst = p.get("inst"); const Json* s = inst ? inst->get("source") : nullptr;
  if (!s) return;
  kind = lower(s->str("kind", "hum")); seed = int(s->num("seed", 1));
  if (auto* f = s->get("fx")) for (auto& x : f->a) fx.push_back(lower(x.s));
}

void Engine::loadPatch(const Json& p) {
  std::string kind; int seed; std::vector<std::string> fx; sourceOf(p, kind, seed, fx);
  SampleRef s = async_ && isSource(kind) ? makeSource(kind, seed, fx) : nullptr;  // build here (UI thread), swap on the audio thread
  post([p, s](Engine& e) {
    if (!e.running_) { e.applyPatchNow(p, s); return; }
    e.heldPatch_ = p; e.heldSmp_ = s; e.sceneState_ = 1;   // fade out first; process() swaps it in at silence
  });
}

void Engine::applyPatchNow(const Json& p, SampleRef prebuilt) {
  params_.resetAll();
  std::string kind; int seed; std::vector<std::string> fx; sourceOf(p, kind, seed, fx);
  srcKey_ = kind + "|" + std::to_string(seed) + "|";
  for (size_t i = 0; i < fx.size(); i++) srcKey_ += (i ? "," : "") + fx[i];
  if (prebuilt) setSample(prebuilt);
  else if (isSource(kind)) setSample(makeSource(kind, seed, fx));
  if (auto* ps = p.get("params")) for (auto& kv : ps->o) if (kv.second.type == Json::NUM) params_.set(kv.first, kv.second.n);
  std::memset(edge_, 0, sizeof edge_);
  if (auto* g = p.get("graph")) for (auto& c : g->a) if (c.a.size() == 2) connect(nodeIndex(c.a[0].s), nodeIndex(c.a[1].s));
  bool padOut = false; for (int b = 0; b < N_COUNT; b++) padOut |= edge_[N_PAD][b];
  if (!padOut) connect(N_PAD, N_FX0 + FX_VERB);
  rot_.clear();
  if (auto* r = p.get("rot")) for (auto& kv : r->o) rot_[kv.first] = int(kv.second.n);
  if (!hostSync) setBpm(p.num("bpm", 138));
  master_.drift = float(p.num("drift", 0.2)); master_.space = float(p.num("space", 0.25)); drift_.amount = master_.drift;
  autoMutate = !(p.has("autoMutate") && p.get("autoMutate")->type == Json::BOOL && !p.get("autoMutate")->b);
  const std::string code = p.str("code");
  const std::string err = audioJs_->load(code, bar, bpm.load(), true, false);
  if (!err.empty()) log("✗ " + err, 2);
  pending_ = false; cycle_.reset(); rules_.clear(); warned_.clear();
  { std::lock_guard<std::mutex> l(infoMu_); presetName_ = p.str("name", "PATCH"); code_ = code; }
  captureMacros();
  log("▸ " + p.str("name", "patch"), 1);
  publishInfo();
}

std::string Engine::evaluate(const std::string& code) {
  const std::string err = ui().check(code, bar.load() + 1, bpm.load());
  if (!err.empty()) return err;
  post([code](Engine& e) {
    const bool now = !e.running_;
    const std::string er = e.audioJs_->load(code, e.bar.load() + 1, e.bpm.load(), now, true);
    if (!er.empty()) { e.log("✗ " + er, 2); return; }
    e.warned_.clear();
    if (now) { e.cycle_.reset(); e.log("▸ eval · ready", 1); }
    else { e.pending_ = true; e.log("▸ eval · swaps on next bar", 1); }
    std::lock_guard<std::mutex> l(e.infoMu_); e.code_ = code;
  });
  return "";
}

Json Engine::snapshot(bool withScenes) {
  auto num = [](double v) { Json j; j.type = Json::NUM; j.n = v; return j; };
  auto str = [](const std::string& v) { Json j; j.type = Json::STR; j.s = v; return j; };
  Json o; o.type = Json::OBJ;
  o.o.emplace_back("format", str("dris")); o.o.emplace_back("version", num(2));
  o.o.emplace_back("name", str(presetName())); o.o.emplace_back("instrument", str("archaeology"));
  o.o.emplace_back("bpm", num(bpm.load())); o.o.emplace_back("drift", num(master_.drift)); o.o.emplace_back("space", num(master_.space));
  Json am; am.type = Json::BOOL; am.b = autoMutate; o.o.emplace_back("autoMutate", am);
  Json src; src.type = Json::OBJ;
  if (arch_.smp && arch_.smp->kind != "file") {
    src.o.emplace_back("kind", str(arch_.smp->kind)); src.o.emplace_back("seed", num(arch_.smp->seed));
    Json fx; fx.type = Json::ARR; for (auto& t : arch_.smp->fx) fx.a.push_back(str(t)); src.o.emplace_back("fx", fx);
  }
  Json inst; inst.type = Json::OBJ; inst.o.emplace_back("source", src); o.o.emplace_back("inst", inst);
  Json ps; ps.type = Json::OBJ; for (auto& k : params_.keys()) ps.o.emplace_back(k, num(params_.get(k))); o.o.emplace_back("params", ps);
  Json g; g.type = Json::ARR;
  for (int a = 0; a < N_COUNT; a++) for (int b = 0; b < N_COUNT; b++) if (edge_[a][b]) { Json c; c.type = Json::ARR; c.a = {str(nodeName(a)), str(nodeName(b))}; g.a.push_back(c); }
  o.o.emplace_back("graph", g);
  Json rot; rot.type = Json::OBJ; for (auto& kv : rot_) rot.o.emplace_back(kv.first, num(kv.second)); o.o.emplace_back("rot", rot);
  o.o.emplace_back("code", str(code()));
  Json mc; mc.type = Json::OBJ; for (int m = 0; m < M_COUNT; m++) mc.o.emplace_back(kMacroNames[m], num(macro[m])); o.o.emplace_back("macros", mc);
  if (withScenes) {
    Json sc; sc.type = Json::ARR; for (auto& x : scenes_) sc.a.push_back(x); o.o.emplace_back("scenes", sc);
    o.o.emplace_back("chain", num(chain_));
  }
  return o;
}
std::string Engine::stateJson() { std::lock_guard<std::mutex> l(infoMu_); return state_; }

void Engine::publishInfo() {
  std::lock_guard<std::mutex> l(infoMu_);
  cablesCopy_.clear();
  for (int a = 0; a < N_COUNT; a++) for (int b = 0; b < N_COUNT; b++) if (edge_[a][b]) cablesCopy_.push_back({a, b});
  if (arch_.smp) srcName_ = arch_.smp->name;
}

}  // namespace dris
