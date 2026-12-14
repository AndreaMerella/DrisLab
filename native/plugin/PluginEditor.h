#pragma once
#include <juce_audio_utils/juce_audio_utils.h>

#include "PluginProcessor.h"

// Brutalist editor: STYLE + presets + RANDOM · four macro knobs + BREAK · SOURCE ·
// the code (Ctrl/Cmd+Enter swaps it in on the next bar) · log · RENDER.
class DrisEditor : public juce::AudioProcessorEditor, private juce::Timer, private juce::CodeDocument::Listener {
 public:
  explicit DrisEditor(DrisProcessor&);
  ~DrisEditor() override;
  void paint(juce::Graphics&) override;
  void resized() override;
  bool keyPressed(const juce::KeyPress&) override;

 private:
  void timerCallback() override;
  void codeDocumentTextInserted(const juce::String&, int) override { edited_ = true; }
  void codeDocumentTextDeleted(int, int) override { edited_ = true; }
  void showGenre(const juce::String& g);
  void loadPatch(const dris::Json& p);
  void evaluate();
  void addLog(const juce::String& s, int kind);
  void pickSource(const juce::String& kind, int seed);

  DrisProcessor& proc;
  juce::LookAndFeel_V4 lnf;
  juce::TextButton play{"PLAY"}, random{"RANDOM"}, eval{"EVAL  (Ctrl+Enter)"}, render{"RENDER 8 BARS"}, brk{"BREAK"}, variation{"VARIATION"}, loadFile{"FILE..."}, help{"?"};
  juce::OwnedArray<juce::TextButton> genreBtns, presetBtns, srcBtns;
  juce::OwnedArray<juce::Slider> knobs;
  juce::OwnedArray<juce::AudioProcessorValueTreeState::SliderAttachment> knobAtt;
  std::unique_ptr<juce::AudioProcessorValueTreeState::ButtonAttachment> brkAtt;
  juce::CodeDocument doc;
  juce::CPlusPlusCodeTokeniser tok;  // close enough for JS highlighting
  std::unique_ptr<juce::CodeEditorComponent> code;
  juce::TextEditor log;
  juce::ComboBox renderBars;
  juce::String genre = "AMBIENT", status, lastPreset;
  std::unique_ptr<juce::FileChooser> chooser;
  bool edited_ = false;
  int seed_ = 1;
  float flashLvl_[dris::N_COUNT] = {};
  uint32_t lastFlash_[dris::N_COUNT] = {};
  juce::Rectangle<int> graphArea, meterArea;
  JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(DrisEditor)
};
