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
  return {ps.begin(), ps.end()};
}

DrisProcessor::DrisProcessor()
    : AudioProcessor(busLayout()),
      engine(true),
      apvts(*this, nullptr, "DRIS", layout()) {
  for (int m = 0; m < M_COUNT; m++) apvts.addParameterListener(kMacroNames[m], this);
  apvts.addParameterListener("BREAK", this);
  engine.prepare(48000, 512);  // loads the first preset now, so the editor has a patch even before audio starts
  recThread_.startThread();
  startTimerHz(10);
}

DrisProcessor::~DrisProcessor() {
  stopTimer();
  stopRecording();
  recThread_.stopThread(2000);
  renderPool_.removeAllJobs(true, 4000);
  for (int m = 0; m < M_COUNT; m++) apvts.removeParameterListener(kMacroNames[m], this);
  apvts.removeParameterListener("BREAK", this);
}

void DrisProcessor::parameterChanged(const juce::String& id, float v) {
  if (id == "BREAK") { engine.setBreak(v >= 0.5f); return; }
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
    if (!msg.isNoteOn()) continue;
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
  const uint32_t ep = engine.macroEpoch.load();
  if (ep == epochSeen_) return;
  epochSeen_ = ep;
  for (int m = 0; m < M_COUNT; m++)
    if (auto* p = apvts.getParameter(kMacroNames[m]); p && std::abs(p->getValue() - 0.5f) > 1e-4f) p->setValueNotifyingHost(0.5f);
  if (auto* b = apvts.getParameter("BREAK")) if ((b->getValue() >= 0.5f) != engine.breakOn.load()) b->setValueNotifyingHost(engine.breakOn ? 1.f : 0.f);
}

juce::File DrisProcessor::userFolder() {
  auto d = juce::File::getSpecialLocation(juce::File::userMusicDirectory).getChildFile("DRIS LAB");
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
  const std::string s = engine.snapshot().dump();
  dest.append(s.data(), s.size());
}
void DrisProcessor::setStateInformation(const void* data, int size) {
  std::string err;
  Json j = Json::parse(std::string(static_cast<const char*>(data), size_t(size)), &err);
  if (j.type != Json::OBJ) return;
  applyWholeState(j);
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

juce::AudioProcessorEditor* DrisProcessor::createEditor() { return new DrisEditor(*this); }

juce::AudioProcessor* JUCE_CALLTYPE createPluginFilter() { return new DrisProcessor(); }
