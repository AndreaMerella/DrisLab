#include "PluginProcessor.h"

#include "PluginEditor.h"
#include "wav.h"

using namespace dris;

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
    : AudioProcessor(BusesProperties().withOutput("Output", juce::AudioChannelSet::stereo(), true)),
      engine(true),
      apvts(*this, nullptr, "DRIS", layout()) {
  for (int m = 0; m < M_COUNT; m++) apvts.addParameterListener(kMacroNames[m], this);
  apvts.addParameterListener("BREAK", this);
  engine.prepare(48000, 512);  // loads the first preset now, so the editor has a patch even before audio starts
}

DrisProcessor::~DrisProcessor() {
  renderPool_.removeAllJobs(true, 4000);
  for (int m = 0; m < M_COUNT; m++) apvts.removeParameterListener(kMacroNames[m], this);
  apvts.removeParameterListener("BREAK", this);
}

void DrisProcessor::parameterChanged(const juce::String& id, float v) {
  if (id == "BREAK") { engine.setBreak(v >= 0.5f); return; }
  for (int m = 0; m < M_COUNT; m++) if (id == kMacroNames[m]) engine.setMacro(m, v);
}

bool DrisProcessor::isBusesLayoutSupported(const BusesLayout& l) const {
  return l.getMainOutputChannelSet() == juce::AudioChannelSet::stereo();
}

void DrisProcessor::prepareToPlay(double sr, int block) { engine.prepare(sr, std::max(32, std::min(block, 1024))); }

void DrisProcessor::processBlock(juce::AudioBuffer<float>& buf, juce::MidiBuffer& midi) {
  juce::ScopedNoDenormals noDenormals;
  const int n = buf.getNumSamples();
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
  engine.loadPatch(j);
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
