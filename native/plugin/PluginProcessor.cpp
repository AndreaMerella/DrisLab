#include "PluginProcessor.h"

#include "PluginEditor.h"
#include "wav.h"

using namespace dris;

// the app gets an audio input (MIC IN / TAKE); the plugin stays a plain instrument so every DAW treats it as one
juce::AudioProcessor::BusesProperties DrisProcessor::busLayout() {
  auto b = BusesProperties().withOutput("Output", juce::AudioChannelSet::stereo(), true);
  if (juce::PluginHostType::getPluginLoadedAs() == wrapperType_Standalone) b = b.withInput("Input", juce::AudioChannelSet::stereo(), true);
  return b;
}

juce::AudioProcessorValueTreeState::ParameterLayout DrisProcessor::layout() {
  std::vector<std::unique_ptr<juce::RangedAudioParameter>> ps;
  const char* tips[M_COUNT] = {"dark - bright", "sparse - busy", "dry - huge", "calm - broken"};
  for (int m = 0; m < M_COUNT; m++)
    ps.push_back(std::make_unique<juce::AudioParameterFloat>(juce::ParameterID{kMacroNames[m], 1}, juce::String(kMacroNames[m]) + " (" + tips[m] + ")",
                                                             juce::NormalisableRange<float>(0.f, 1.f), 0.5f));
  ps.push_back(std::make_unique<juce::AudioParameterBool>(juce::ParameterID{"BREAK", 1}, "BREAK (drums out)", false));
  ps.push_back(std::make_unique<juce::AudioParameterChoice>(juce::ParameterID{"SCENE", 1}, "SCENE (launch on the next bar)", juce::StringArray{"-", "A", "B", "C", "D"}, 0));
  ps.push_back(std::make_unique<juce::AudioParameterChoice>(juce::ParameterID{"CHAIN", 1}, "CHAIN (walk the scenes every N bars)", juce::StringArray{"OFF", "8 BARS", "16 BARS"}, 0));
  return {ps.begin(), ps.end()};
}

DrisProcessor::DrisProcessor()
    : AudioProcessor(busLayout()),
      engine(true),
      apvts(*this, nullptr, "DRIS", layout()) {
  for (int m = 0; m < M_COUNT; m++) apvts.addParameterListener(kMacroNames[m], this);
  apvts.addParameterListener("BREAK", this);
  apvts.addParameterListener("SCENE", this);
  apvts.addParameterListener("CHAIN", this);
  for (auto& a : ccMap_) a = -1;
  for (auto& a : noteMap_) a = -1;
  for (auto& a : pendMacro_) a = -1.f;
  { std::string e; Json j = Json::parse(userFolder().getChildFile("midi.json").loadFileAsString().toStdString(), &e); loadMidiMap(&j); }
  engine.prepare(48000, 512);  // loads the first preset now, so the editor has a patch even before audio starts
  recThread_.startThread();
  startTimerHz(30);
}

DrisProcessor::~DrisProcessor() {
  stopTimer();
  stopRecording();
  recThread_.stopThread(2000);
  renderPool_.removeAllJobs(true, 4000);
  for (int m = 0; m < M_COUNT; m++) apvts.removeParameterListener(kMacroNames[m], this);
  apvts.removeParameterListener("BREAK", this);
  apvts.removeParameterListener("SCENE", this);
  apvts.removeParameterListener("CHAIN", this);
}

void DrisProcessor::parameterChanged(const juce::String& id, float v) {
  if (id == "BREAK") { engine.setBreak(v >= 0.5f); return; }
  if (id == "SCENE") {  // v is the choice index here
    const int i = int(v + 0.5f) - 1;
    if (i >= 0 && i < 4 && i != engine.sceneCur.load() && i != engine.sceneQueued.load() && engine.sceneFilled[i].load()) engine.launchScene(i);
    return;
  }
  if (id == "CHAIN") { const int bars[3] = {0, 8, 16}, b = bars[juce::jlimit(0, 2, int(v + 0.5f))]; if (b != engine.chainBars.load()) engine.setChain(b); return; }
  for (int m = 0; m < M_COUNT; m++) if (id == kMacroNames[m]) engine.setMacro(m, v);
}

bool DrisProcessor::isBusesLayoutSupported(const BusesLayout& l) const {
  const auto in = l.getMainInputChannelSet();
  return l.getMainOutputChannelSet() == juce::AudioChannelSet::stereo() &&
         (in.isDisabled() || in == juce::AudioChannelSet::mono() || in == juce::AudioChannelSet::stereo());
}

void DrisProcessor::prepareToPlay(double sr, int block) {
  engine.prepare(sr, std::max(32, std::min(block, 1024)));
  if (!taking_) take_.assign(size_t(sr * 30.0), 0.f);
}

bool DrisProcessor::startTake() {
  if (!hasInput() || taking_) return false;
  if (take_.size() < size_t(getSampleRate() * 30.0)) take_.assign(size_t(std::max(44100.0, getSampleRate()) * 30.0), 0.f);
  takeW_ = 0;
  taking_ = true;
  return true;
}

juce::File DrisProcessor::stopTake(juce::String& err) {
  taking_ = false;
  const size_t n = takeW_.load();
  const double sr = getSampleRate() > 0 ? getSampleRate() : 48000.0;
  if (n < size_t(sr * 0.3)) { err = "the take is too short (or no input) — check AUDIO settings"; return {}; }
  std::vector<float> mono(take_.begin(), take_.begin() + long(n));
  float pk = 0; for (float v : mono) pk = std::max(pk, std::abs(v));
  if (pk < 1e-4f) { err = "the take is silent — pick your microphone in AUDIO"; return {}; }
  // keep a copy as a WAV, then carve it
  auto f = userFolder().getNonexistentChildFile("TAKE-" + juce::Time::getCurrentTime().formatted("%Y-%m-%d-%H%M%S"), ".wav");
  if (auto os = std::unique_ptr<juce::OutputStream>(f.createOutputStream())) {
    juce::WavAudioFormat wav;
    if (auto w = std::unique_ptr<juce::AudioFormatWriter>(wav.createWriterFor(os.get(), sr, 1, 24, {}, 0))) {
      os.release();
      const float* ch[1] = {mono.data()};
      w->writeFromFloatArrays(ch, 1, int(n));
    }
  }
  auto smp = dris::makeFromAudio(mono, sr, f.getFileNameWithoutExtension().toStdString());
  engine.post([smp](dris::Engine& e) { e.setSample(smp); });
  return f;
}

void DrisProcessor::processBlock(juce::AudioBuffer<float>& buf, juce::MidiBuffer& midi) {
  juce::ScopedNoDenormals noDenormals;
  const int n = buf.getNumSamples();
  // the input (standalone only): sum to mono for TAKE, keep it for MIC IN — it lives in the same buffer the engine writes
  const int nin = getTotalNumInputChannels();
  float inPk = 0.f;
  const bool live = micLive.load() && nin > 0, tk = taking_.load() && nin > 0;
  if (nin > 0) {
    const float k = 1.f / float(nin);
    for (int i = 0; i < n; i++) {
      float m = 0.f;
      for (int c = 0; c < nin; c++) m += buf.getSample(c, i);
      m *= k;
      inPk = std::max(inPk, std::abs(m));
      if (tk) { const size_t w = takeW_.load(std::memory_order_relaxed); if (w < take_.size()) { take_[w] = m; takeW_.store(w + 1, std::memory_order_relaxed); } }
      monoIn_[size_t(std::min(i, int(monoIn_.size()) - 1))] = m;
    }
    micLevel = std::max(inPk, micLevel.load() * 0.9f);
  }
  buf.clear();
  HostTime ht; bool haveHost = false;
  if (!isStandalone())
    if (auto* ph = getPlayHead())
      if (auto pos = ph->getPosition()) {
        if (auto b = pos->getBpm()) ht.bpm = *b;
        if (auto q = pos->getPpqPosition()) ht.ppq = *q;
        ht.playing = pos->getIsPlaying();
        haveHost = true;
      }
  hostPlaying = haveHost && ht.playing;
  for (const auto meta : midi) {
    const auto msg = meta.getMessage();
    bool used = false;
    handleMidi(msg, used);
    if (used || !msg.isNoteOn()) continue;
    const int note = msg.getNoteNumber(); const float vel = msg.getFloatVelocity();
    const char* tg = note == 36 ? "SUB" : note == 38 || note == 37 ? "HIT" : note == 40 || note == 39 ? "BAND" : note == 42 || note == 44 ? "GRAIN" : note == 46 ? "STUT" : note >= 48 ? "PAD" : nullptr;
    if (tg) engine.triggerNow(tg, meta.samplePosition, vel, note >= 48 ? float(note - 60) : 0.f);
  }
  midi.clear();
  float* L = buf.getWritePointer(0);
  float* R = buf.getNumChannels() > 1 ? buf.getWritePointer(1) : L;
  engine.process(L, R, n, haveHost ? &ht : nullptr);
  if (live) {
    const float g = micGain.load();
    auto soft = [](float x) { const float a = std::abs(x); return a <= 0.95f ? x : std::copysign(0.95f + 0.05f * std::tanh((a - 0.95f) / 0.05f), x); };
    for (int i = 0; i < n && i < int(monoIn_.size()); i++) {
      const float v = monoIn_[size_t(i)] * g;
      L[i] = soft(L[i] + v);
      if (R != L) R[i] = soft(R[i] + v);
    }
  }
  if (recording_) {
    const juce::ScopedTryLock sl(recLock_);
    if (sl.isLocked() && recWriter_) { const float* ch[2] = {L, R}; recWriter_->write(ch, n); recSamples_ += n; }
  }
}

// a patch or scene put the knobs back in the middle: show that on the host's parameters too
void DrisProcessor::timerCallback() {
  runMidiActions();
  if (auto* p = apvts.getParameter("CHAIN")) {
    const int c = engine.chainBars.load(), idx = c == 0 ? 0 : c <= 8 ? 1 : 2;
    if (int(p->convertFrom0to1(p->getValue()) + 0.5f) != idx) p->setValueNotifyingHost(p->convertTo0to1(float(idx)));
  }
  if (auto* p = apvts.getParameter("SCENE")) {
    const int q = engine.sceneQueued.load(), c = q >= 0 ? q : engine.sceneCur.load();
    if (int(p->convertFrom0to1(p->getValue()) + 0.5f) != c + 1) p->setValueNotifyingHost(p->convertTo0to1(float(c + 1)));
  }
  const uint32_t ep = engine.macroEpoch.load();
  if (ep == epochSeen_) return;
  epochSeen_ = ep;
  for (int m = 0; m < M_COUNT; m++)
    if (auto* p = apvts.getParameter(kMacroNames[m]); p && std::abs(p->getValue() - 0.5f) > 1e-4f) p->setValueNotifyingHost(0.5f);
  if (auto* b = apvts.getParameter("BREAK")) if ((b->getValue() >= 0.5f) != engine.breakOn.load()) b->setValueNotifyingHost(engine.breakOn ? 1.f : 0.f);
}

juce::File DrisProcessor::userFolder() {
  auto d = juce::File::getSpecialLocation(juce::File::userMusicDirectory).getChildFile("NOKT");
  d.createDirectory();
  return d;
}

bool DrisProcessor::startRecording(const juce::File& f) {
  stopRecording();
  f.deleteFile();
  auto stream = f.createOutputStream();
  if (!stream) return false;
  juce::WavAudioFormat wav;
  std::unique_ptr<juce::AudioFormatWriter> w(wav.createWriterFor(stream.get(), getSampleRate() > 0 ? getSampleRate() : 48000, 2, 24, {}, 0));
  if (!w) return false;
  stream.release();  // the writer owns it now
  const juce::ScopedLock sl(recLock_);
  recWriter_ = std::make_unique<juce::AudioFormatWriter::ThreadedWriter>(w.release(), recThread_, 1 << 16);
  recSamples_ = 0; recFile_ = f; recording_ = true;
  return true;
}

juce::File DrisProcessor::stopRecording() {
  recording_ = false;
  const juce::ScopedLock sl(recLock_);
  recWriter_.reset();  // flushes and closes the file
  return recFile_;
}

bool DrisProcessor::openPatchFile(const juce::File& f, juce::String& err) {
  std::string e;
  Json j = Json::parse(f.loadFileAsString().toStdString(), &e);
  if (j.type != Json::OBJ || j.str("format") != "dris") { err = e.empty() ? "not a .dris patch" : juce::String(e); return false; }
  if (j.str("instrument", "archaeology") != "archaeology") { err = "that patch uses the " + juce::String(j.str("instrument")) + " instrument, which the app doesn't have yet"; return false; }
  applyWholeState(j);
  return true;
}

bool DrisProcessor::savePatchFile(const juce::File& f) { return f.replaceWithText(juce::String::fromUTF8(engine.snapshot().dump().c_str())); }

void DrisProcessor::applyWholeState(const Json& j) {
  engine.loadPatch(j);
  if (auto* sc = j.get("scenes"); sc && sc->type == Json::ARR) engine.loadScenes(*sc);
  engine.setChain(int(j.num("chain", 0)));
}

int DrisProcessor::getNumPrograms() { return std::max(1, int(engine.presets().size())); }
const juce::String DrisProcessor::getProgramName(int i) {
  const auto& ps = engine.presets();
  return i >= 0 && i < int(ps.size()) ? juce::String(ps[i].str("name")) : juce::String("—");
}
void DrisProcessor::setCurrentProgram(int i) {
  const auto& ps = engine.presets();
  if (i < 0 || i >= int(ps.size())) return;
  program_ = i;
  loadPatch(ps[i]);
}

void DrisProcessor::resetMacros() {
  for (int m = 0; m < M_COUNT; m++)
    if (auto* p = apvts.getParameter(kMacroNames[m])) p->setValueNotifyingHost(0.5f);
}

void DrisProcessor::loadPatch(const Json& p) {
  engine.loadPatch(p);
  resetMacros();  // a patch starts from its own sound: knobs back to the middle
}

void DrisProcessor::getStateInformation(juce::MemoryBlock& dest) {
  Json snap = engine.snapshot();
  snap.o.emplace_back("midi", midiMapJson());
  const std::string s = snap.dump();
  dest.append(s.data(), s.size());
}
void DrisProcessor::setStateInformation(const void* data, int size) {
  std::string err;
  Json j = Json::parse(std::string(static_cast<const char*>(data), size_t(size)), &err);
  if (j.type != Json::OBJ) return;
  applyWholeState(j);
  if (auto* mm = j.get("midi")) loadMidiMap(mm);
  if (auto* m = j.get("macros"))
    for (int k = 0; k < M_COUNT; k++)
      if (auto* p = apvts.getParameter(kMacroNames[k])) p->setValueNotifyingHost(float(m->num(kMacroNames[k], 0.5)));
}

void DrisProcessor::renderToFile(int bars, const juce::File& out, std::function<void(bool, juce::String)> done) {
  Json snap = engine.snapshot();
  const double sr = getSampleRate() > 0 ? getSampleRate() : 48000;
  float mac[M_COUNT]; for (int m = 0; m < M_COUNT; m++) mac[m] = engine.macro[m];
  renderPool_.addJob([=] {
    auto ep = std::make_unique<Engine>(false);  // heap: worker threads have small stacks
    Engine& e = *ep;
    e.prepare(sr, 512);
    e.applyPatchNow(snap);
    for (int m = 0; m < M_COUNT; m++) e.applyMacro(m, mac[m]);
    e.start();
    // one bar of pre-roll so tails, delays and the room are already sounding, then exactly N bars
    const double bar = 16 * 60.0 / e.bpm.load() / 4;
    const size_t pre = size_t(bar * sr), len = size_t(bars * bar * sr);
    std::vector<float> L(pre + len), R(pre + len);
    for (size_t i = 0; i < L.size(); i += 512) e.process(L.data() + i, R.data() + i, int(std::min<size_t>(512, L.size() - i)));
    std::vector<float> oL(L.begin() + long(pre), L.end()), oR(R.begin() + long(pre), R.end());
    const bool ok = writeWav(out.getFullPathName().toStdString(), oL, oR, int(sr), 24);
    juce::MessageManager::callAsync([done, ok, out] { done(ok, out.getFullPathName()); });
  });
}

// ───────── MIDI control ─────────
juce::String DrisProcessor::targetName(int t) {
  if (t >= 0 && t < M_COUNT) return kMacroNames[t];
  if (t == T_BREAK) return "BREAK";
  if (t >= T_SCENE && t < T_SCENE + 4) return juce::String("SCENE ") + char('A' + t - T_SCENE);
  if (t == T_CHAIN) return "CHAIN";
  if (t == T_PLAY) return "PLAY";
  return {};
}

// works out of the box: the knob banks most controllers send, and the lowest octave for performance
int DrisProcessor::defaultTarget(bool cc, int n) const {
  if (cc) {
    if (n >= 21 && n <= 24) return n - 21;
    if (n >= 70 && n <= 73) return n - 70;
    return -1;
  }
  if (n >= 24 && n <= 27) return T_SCENE + (n - 24);
  if (n == 28) return T_BREAK;
  if (n == 29) return T_CHAIN;
  return -1;
}

// audio thread: map, or learn, and leave the work for the timer
void DrisProcessor::handleMidi(const juce::MidiMessage& m, bool& consumed) {
  if (m.isProgramChange()) { pendProgram_ = m.getProgramChangeNumber(); consumed = true; return; }
  const bool cc = m.isController(), on = m.isNoteOn();
  if (!cc && !on) return;
  const int n = cc ? m.getControllerNumber() : m.getNoteNumber();
  const int lt = learnTarget.load();
  if (lt >= 0 && (on || (cc && m.getControllerValue() > 0))) {
    for (auto& a : ccMap_) if (a.load() == lt) a = -1;
    for (auto& a : noteMap_) if (a.load() == lt) a = -1;
    (cc ? ccMap_ : noteMap_)[n] = int8_t(lt);
    learnedCode = cc ? n : 128 + n;
    learnTarget = -1;
    consumed = true;
    return;
  }
  int t = (cc ? ccMap_ : noteMap_)[n].load();
  if (t < 0) t = defaultTarget(cc, n);
  if (t < 0) return;
  consumed = true;
  if (cc) {
    const int v = m.getControllerValue(), was = ccLast_[n];
    ccLast_[n] = uint8_t(v);
    if (t < M_COUNT) { pendMacro_[t] = float(v) / 127.f; return; }
    if (!(v > 63 && was <= 63)) return;  // buttons fire as the CC crosses the middle going up
  }
  pendFire_.fetch_or(1u << t);
}

// message thread (timer): knobs go through the host parameters, so the DAW sees and records them
void DrisProcessor::runMidiActions() {
  const int pg = pendProgram_.exchange(-1);  // first: a new preset puts the knobs back in the middle
  if (pg >= 0 && pg < getNumPrograms()) { setCurrentProgram(pg); updateHostDisplay(ChangeDetails().withProgramChanged(true)); }
  for (int m = 0; m < M_COUNT; m++) {
    const float v = pendMacro_[m].exchange(-1.f);
    if (v >= 0.f) if (auto* p = apvts.getParameter(kMacroNames[m])) p->setValueNotifyingHost(v);
  }
  const uint32_t f = pendFire_.exchange(0);
  if (f & (1u << T_BREAK)) if (auto* b = apvts.getParameter("BREAK")) b->setValueNotifyingHost(b->getValue() >= 0.5f ? 0.f : 1.f);
  for (int i = 0; i < 4; i++)
    if (f & (1u << (T_SCENE + i))) {
      if (engine.sceneFilled[i].load()) engine.launchScene(i);
      else engine.saveScene(i);  // an empty scene pad stores the current sound, like clicking it
    }
  if (f & (1u << T_CHAIN)) engine.setChain(engine.chainBars.load() ? 0 : 8);
  if ((f & (1u << T_PLAY)) && isStandalone()) { if (engine.playing) engine.stop(); else engine.play(); }
  if (learnedCode.load() >= 0 && learnTarget.load() < 0) saveMidiMap();
}

void DrisProcessor::forget(int t) {
  for (auto& a : ccMap_) if (a.load() == t) a = -1;
  for (auto& a : noteMap_) if (a.load() == t) a = -1;
  saveMidiMap();
}

juce::String DrisProcessor::mappingOf(int t) const {
  for (int k = 0; k < 128; k++) if (ccMap_[k].load() == t) return "CC " + juce::String(k);
  for (int k = 0; k < 128; k++) if (noteMap_[k].load() == t) return juce::MidiMessage::getMidiNoteName(k, true, true, 3);
  for (int k = 0; k < 128; k++) if (ccMap_[k].load() < 0 && defaultTarget(true, k) == t) return "CC " + juce::String(k);
  for (int k = 0; k < 128; k++) if (noteMap_[k].load() < 0 && defaultTarget(false, k) == t) return juce::MidiMessage::getMidiNoteName(k, true, true, 3);
  return {};
}

Json DrisProcessor::midiMapJson() const {
  auto num = [](double v) { Json x; x.type = Json::NUM; x.n = v; return x; };
  Json cc, nt, j; cc.type = nt.type = j.type = Json::OBJ;
  for (int k = 0; k < 128; k++) {
    if (ccMap_[k].load() >= 0) cc.o.emplace_back(std::to_string(k), num(ccMap_[k].load()));
    if (noteMap_[k].load() >= 0) nt.o.emplace_back(std::to_string(k), num(noteMap_[k].load()));
  }
  j.o.emplace_back("cc", cc); j.o.emplace_back("note", nt);
  return j;
}

void DrisProcessor::loadMidiMap(const Json* j) {
  if (!j || j->type != Json::OBJ) return;
  for (auto& a : ccMap_) a = -1;
  for (auto& a : noteMap_) a = -1;
  for (int k = 0; k < 128; k++) {
    const double c = j->get("cc") ? j->get("cc")->num(std::to_string(k), -1) : -1, n = j->get("note") ? j->get("note")->num(std::to_string(k), -1) : -1;
    if (c >= 0 && c < T_COUNT) ccMap_[k] = int8_t(c);
    if (n >= 0 && n < T_COUNT) noteMap_[k] = int8_t(n);
  }
}

void DrisProcessor::saveMidiMap() const {
  userFolder().getChildFile("midi.json").replaceWithText(juce::String::fromUTF8(midiMapJson().dump().c_str()));
}

juce::AudioProcessorEditor* DrisProcessor::createEditor() { return new DrisEditor(*this); }

juce::AudioProcessor* JUCE_CALLTYPE createPluginFilter() { return new DrisProcessor(); }
