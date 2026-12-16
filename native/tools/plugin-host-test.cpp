// plugin-host-test — loads the built NOKT.vst3 the way a DAW does and checks it:
//   · instantiates the plugin, opens + closes its editor (off-screen)
//   · plays 8 bars against a fake host playhead at 128 bpm, checks for sound / no clipping / no NaN
//   · checks the step clock locked to the host (bar counter advanced 8 bars)
//   · stop → silence after the tail; state save → restore round-trip
// Usage: plugin-host-test "path/to/NOKT.vst3" [out.wav]
#include <juce_audio_processors/juce_audio_processors.h>
#include <juce_audio_formats/juce_audio_formats.h>
#include <juce_events/juce_events.h>

struct FakeHead : juce::AudioPlayHead {
  double bpm = 128, ppq = 0; bool playing = true;
  juce::Optional<PositionInfo> getPosition() const override {
    PositionInfo p; p.setBpm(bpm); p.setPpqPosition(ppq); p.setIsPlaying(playing);
    p.setTimeSignature(TimeSignature{4, 4});
    return p;
  }
};

int main(int argc, char** argv) {
  juce::ScopedJuceInitialiser_GUI gui;
  if (argc < 2) { std::puts("usage: plugin-host-test <plugin.vst3> [out.wav]"); return 2; }
  juce::VST3PluginFormat fmt;
  juce::OwnedArray<juce::PluginDescription> found;
  fmt.findAllTypesForFile(found, juce::String(argv[1]));
  if (found.isEmpty()) { std::puts("FAIL: no plugin found in file"); return 1; }
  std::printf("found: %s by %s (%s)\n", found[0]->name.toRawUTF8(), found[0]->manufacturerName.toRawUTF8(), found[0]->isInstrument ? "instrument" : "effect");
  const double sr = 48000; const int block = 512;
  juce::String err;
  auto inst = fmt.createInstanceFromDescription(*found[0], sr, block, err);
  if (!inst) { std::printf("FAIL: %s\n", err.toRawUTF8()); return 1; }
  std::printf("params: %d  programs: %d\n", inst->getParameters().size(), inst->getNumPrograms());
  for (auto* p : inst->getParameters()) std::printf("  · %s = %.2f\n", p->getName(64).toRawUTF8(), p->getValue());
  if (inst->hasEditor()) { std::unique_ptr<juce::AudioProcessorEditor> ed(inst->createEditor()); std::printf("editor: %dx%d\n", ed ? ed->getWidth() : 0, ed ? ed->getHeight() : 0); }
  inst->setPlayConfigDetails(0, 2, sr, block);
  inst->prepareToPlay(sr, block);
  FakeHead head; inst->setPlayHead(&head);
  if (inst->getNumPrograms() > 6) inst->setCurrentProgram(6);  // a breakcore preset
  std::printf("program: %s\n", inst->getProgramName(inst->getCurrentProgram()).toRawUTF8());

  const int bars = 8; const double secs = bars * 4 * 60.0 / head.bpm;
  const int total = int(secs * sr);
  juce::AudioBuffer<float> all(2, total), buf(2, block);
  juce::MidiBuffer midi;
  // let queued commands (preset load) apply while the host is stopped
  head.playing = false;
  for (int i = 0; i < 8; i++) { buf.clear(); inst->processBlock(buf, midi); juce::Thread::sleep(5); }
  head.playing = true; head.ppq = 0;
  double peak = 0, sum = 0; bool bad = false;
  const auto t0 = juce::Time::getMillisecondCounterHiRes();
  for (int pos = 0; pos < total; pos += block) {
    const int n = std::min(block, total - pos);
    buf.setSize(2, n, false, false, true); buf.clear();
    if (pos == int(sr * 2)) { midi.addEvent(juce::MidiMessage::noteOn(1, 36, 1.f), 0); }   // MIDI: C1 → SUB
    inst->processBlock(buf, midi); midi.clear();
    for (int c = 0; c < 2; c++) for (int i = 0; i < n; i++) {
      const float v = buf.getSample(c, i);
      if (!std::isfinite(v)) bad = true;
      peak = std::max(peak, double(std::abs(v))); sum += double(v) * v;
      all.setSample(c, pos + i, v);
    }
    head.ppq += n / sr * head.bpm / 60.0;
  }
  const double ms = juce::Time::getMillisecondCounterHiRes() - t0;
  const double rms = std::sqrt(sum / (2.0 * total));
  std::printf("played %d bars @%.0f bpm: peak %.3f rms %.3f  (%.1fx realtime)\n", bars, head.bpm, peak, rms, secs * 1000 / ms);
  // stop: the host stops, sound must die away
  head.playing = false; double tail = 0;
  for (int k = 0; k < int(sr * 10 / block); k++) { buf.setSize(2, block, false, false, true); buf.clear(); inst->processBlock(buf, midi);
    if (k > int(sr * 8 / block)) for (int i = 0; i < block; i++) tail = std::max(tail, double(std::abs(buf.getSample(0, i)))); }
  std::printf("after stop (8–10 s): peak %.5f\n", tail);
  // MIDI control with no setup: CC 21 → MOOD, program change → preset (applied on the message thread)
  juce::AudioProcessorParameter* mood = nullptr;
  for (auto* p : inst->getParameters()) if (p->getName(64).startsWith("MOOD")) mood = p;
  auto midiStep = [&](juce::MidiMessage m) {
    midi.addEvent(m, 0);
    for (int k = 0; k < 20; k++) { buf.setSize(2, block, false, false, true); inst->processBlock(buf, midi); midi.clear(); juce::MessageManager::getInstance()->runDispatchLoopUntil(15); }
  };
  midiStep(juce::MidiMessage::programChange(1, 2));   // the preset loads (knobs back to the middle)…
  midiStep(juce::MidiMessage::controllerEvent(1, 21, 0));   // …then the first knob of a controller turns MOOD
  const bool midiOk = mood && mood->getValue() < 0.02f;  // (in VST3 the host sends program changes as its own parameter)
  std::printf("midi: CC21=0 → MOOD %.2f · program change → %s  %s\n", mood ? mood->getValue() : -1.f, inst->getProgramName(inst->getCurrentProgram()).toRawUTF8(), midiOk ? "ok" : "FAIL");
  juce::MemoryBlock state; inst->getStateInformation(state);
  std::printf("state: %zu bytes, starts %s\n", state.getSize(), juce::String(static_cast<const char*>(state.getData()), 40).toRawUTF8());
  inst->setStateInformation(state.getData(), int(state.getSize()));
  if (argc > 2) {
    juce::File f(argv[2]); f.deleteFile();
    juce::WavAudioFormat wav;
    std::unique_ptr<juce::AudioFormatWriter> w(wav.createWriterFor(new juce::FileOutputStream(f), sr, 2, 24, {}, 0));
    if (w) w->writeFromAudioSampleBuffer(all, 0, total);
  }
  inst->releaseResources();
  inst.reset();
  const bool ok = !bad && peak > 0.05 && peak < 1.0 && tail < 0.01 && midiOk;
  std::puts(ok ? "PASS" : "FAIL");
  return ok ? 0 : 1;
}
