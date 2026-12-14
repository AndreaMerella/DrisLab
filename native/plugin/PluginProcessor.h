#pragma once
#include <juce_audio_processors/juce_audio_processors.h>

#include "engine.h"

// DRIS LAB as a plugin / standalone app.
//  · in a DAW it follows the host's tempo, position and play/stop
//  · MOOD DENSITY SPACE CHAOS + BREAK are automatable host parameters
//  · MIDI notes play the voices: C1 SUB · D1 HIT · E1 BAND · F#1 GRAIN · A#1 STUT · C3 and up: the current chord, transposed
class DrisProcessor : public juce::AudioProcessor, private juce::AudioProcessorValueTreeState::Listener {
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

  dris::Engine engine;
  juce::AudioProcessorValueTreeState apvts;
  std::atomic<bool> hostPlaying{false};

 private:
  void parameterChanged(const juce::String& id, float v) override;
  static juce::AudioProcessorValueTreeState::ParameterLayout layout();
  int program_ = 0;
  juce::ThreadPool renderPool_{1};
  JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(DrisProcessor)
};
