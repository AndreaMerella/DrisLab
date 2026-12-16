#pragma once
#include <juce_audio_formats/juce_audio_formats.h>
#include <juce_audio_processors/juce_audio_processors.h>

#include "engine.h"

// NOKT as a plugin / standalone app.
//  · in a DAW it follows the host's tempo, position and play/stop
//  · MOOD DENSITY SPACE CHAOS, BREAK, SCENE and CHAIN are automatable host parameters
//  · MIDI notes play the voices: C1 SUB · D1 HIT · E1 BAND · F#1 GRAIN · A#1 STUT · C3 and up: the current chord, transposed
//  · MIDI control, with no setup: CC 21–24 or 70–73 turn the four knobs · C0–D#0 launch scenes A–D · E0 BREAK · F0 CHAIN
//    · program change picks a preset. MIDI LEARN maps anything else (a CC or a note) to any of the controls below.
class DrisProcessor : public juce::AudioProcessor, private juce::AudioProcessorValueTreeState::Listener, private juce::Timer {
 public:
  DrisProcessor();
  ~DrisProcessor() override;

  void prepareToPlay(double sampleRate, int samplesPerBlock) override;
  void releaseResources() override {}
  bool isBusesLayoutSupported(const BusesLayout& layouts) const override;
  void processBlock(juce::AudioBuffer<float>&, juce::MidiBuffer&) override;

  juce::AudioProcessorEditor* createEditor() override;
  bool hasEditor() const override { return true; }
  const juce::String getName() const override { return "NOKT"; }
  bool acceptsMidi() const override { return true; }
  bool producesMidi() const override { return false; }
  double getTailLengthSeconds() const override { return 8.0; }
  int getNumPrograms() override;
  int getCurrentProgram() override { return program_; }
  void setCurrentProgram(int index) override;
  const juce::String getProgramName(int index) override;
  void changeProgramName(int, const juce::String&) override {}
  void getStateInformation(juce::MemoryBlock& destData) override;
  void setStateInformation(const void* data, int sizeInBytes) override;

  // UI helpers (message thread)
  void loadPatch(const dris::Json& p);
  void resetMacros();
  bool isStandalone() const { return wrapperType == wrapperType_Standalone; }
  // render N bars of the current patch offline to a WAV file (background thread)
  void renderToFile(int bars, const juce::File& out, std::function<void(bool, juce::String)> done);
  // ● REC: everything you hear, to a 24-bit WAV (written on a background thread)
  bool startRecording(const juce::File& f);
  juce::File stopRecording();
  bool isRecording() const { return recording_.load(); }
  // MIC IN (standalone): the audio input goes straight into the mix, so REC captures your voice over the music
  bool hasInput() const { return getTotalNumInputChannels() > 0; }
  std::atomic<bool> micLive{false};
  std::atomic<float> micGain{0.9f}, micLevel{0.f};
  // ● TAKE: record the input (up to 30 s); stopTake() turns it into the SOURCE and saves a WAV
  bool startTake();
  bool isTaking() const { return taking_.load(); }
  double takeSeconds() const { return takeW_.load() / std::max(1.0, getSampleRate()); }
  juce::File stopTake(juce::String& err);
  double recordedSeconds() const { return recSamples_.load() / std::max(1.0, getSampleRate()); }
  // .dris files (same format as the web app)
  bool openPatchFile(const juce::File& f, juce::String& err);
  bool savePatchFile(const juce::File& f);
  static juce::File userFolder();   // Music/NOKT

  // MIDI control: what a CC / note drives. Targets: 0–3 knobs · 4 BREAK · 5–8 scenes A–D · 9 CHAIN · 10 PLAY
  enum { T_BREAK = 4, T_SCENE = 5, T_CHAIN = 9, T_PLAY = 10, T_COUNT = 11 };
  static juce::String targetName(int t);
  std::atomic<int> learnTarget{-1};          // MIDI LEARN: the control waiting for a CC or note
  std::atomic<int> learnedCode{-1};          // last learned: cc (0–127) or 128 + note, for the editor to show
  void forget(int target);                    // drop every mapping to this control
  juce::String mappingOf(int target) const;  // "CC 21" · "C0" · "" (shows defaults too)
  void saveMidiMap() const;                  // also kept in Music/NOKT/midi.json, so the app remembers it

  dris::Engine engine;
  juce::AudioProcessorValueTreeState apvts;
  std::atomic<bool> hostPlaying{false};

 private:
  void parameterChanged(const juce::String& id, float v) override;
  void timerCallback() override;
  void applyWholeState(const dris::Json& j);
  uint32_t epochSeen_ = 0;
  juce::TimeSliceThread recThread_{"DRIS rec"};
  std::unique_ptr<juce::AudioFormatWriter::ThreadedWriter> recWriter_;
  juce::CriticalSection recLock_;
  std::atomic<bool> recording_{false};
  std::atomic<juce::int64> recSamples_{0};
  juce::File recFile_;
  std::vector<float> take_;                 // preallocated: 30 s at the current rate
  std::atomic<size_t> takeW_{0};
  std::atomic<bool> taking_{false};
  static juce::AudioProcessorValueTreeState::ParameterLayout layout();
  static BusesProperties busLayout();
  std::vector<float> monoIn_ = std::vector<float>(16384, 0.f);
  int program_ = 0;
  // MIDI: written on the audio thread, acted on by the timer (no locks or allocation on the audio thread)
  std::atomic<int8_t> ccMap_[128], noteMap_[128];  // -1 = not learned (defaults apply)
  uint8_t ccLast_[128] = {};
  std::atomic<float> pendMacro_[dris::M_COUNT];
  std::atomic<uint32_t> pendFire_{0};             // bit per target to fire (BREAK, scenes, CHAIN, PLAY)
  std::atomic<int> pendProgram_{-1};
  int defaultTarget(bool cc, int num) const;
  void handleMidi(const juce::MidiMessage& m, bool& consumed);
  void runMidiActions();
  void loadMidiMap(const dris::Json* j);
  dris::Json midiMapJson() const;
  juce::ThreadPool renderPool_{1};
  JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(DrisProcessor)
};
