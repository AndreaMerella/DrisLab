#pragma once
#include <juce_audio_formats/juce_audio_formats.h>
#include <juce_audio_processors/juce_audio_processors.h>

#include "engine.h"

// DRIS LAB as a plugin / standalone app.
//  · in a DAW it follows the host's tempo, position and play/stop
//  · MOOD DENSITY SPACE CHAOS + BREAK are automatable host parameters
//  · MIDI notes play the voices: C1 SUB · D1 HIT · E1 BAND · F#1 GRAIN · A#1 STUT · C3 and up: the current chord, transposed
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
  const juce::String getName() const override { return "DRIS LAB"; }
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
  static juce::File userFolder();   // Music/DRIS LAB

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
  juce::ThreadPool renderPool_{1};
  JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(DrisProcessor)
};
