#pragma once
#include <juce_audio_utils/juce_audio_utils.h>

#include "MixerPanel.h"
#include "PluginProcessor.h"

// The NOKT app window (also the plugin editor).
//   top bar   ▶ PLAY · ● REC · BPM + TAP · bar/steps · SIMPLE/FULL · OPEN · SAVE · AUDIO · ?
//   STYLE     five styles + RANDOM, then that style's presets
//   SOUND     MOOD DENSITY SPACE CHAOS
//   PERFORM   BREAK · scenes A–D · CHAIN · RENDER
//   SOURCE    what the voices are carved from
//   CODE      FULL view only: the score + the log
namespace drisui {
struct Look : juce::LookAndFeel_V4 {
  Look();
  juce::Typeface::Ptr regular, bold, uiRegular, uiBold;
  juce::Font mono(float h, bool b = false) const;  // code, log, numbers
  juce::Font ui(float h, bool b = false) const;    // labels and buttons
  juce::Typeface::Ptr getTypefaceForFont(const juce::Font&) override;
  juce::Font getTextButtonFont(juce::TextButton&, int h) override;
  juce::Font getComboBoxFont(juce::ComboBox&) override;
  juce::Font getPopupMenuFont() override;
  juce::Font getLabelFont(juce::Label&) override;
  void drawButtonBackground(juce::Graphics&, juce::Button&, const juce::Colour&, bool over, bool down) override;
  void drawRotarySlider(juce::Graphics&, int x, int y, int w, int h, float pos, float a0, float a1, juce::Slider&) override;
  void drawComboBox(juce::Graphics&, int w, int h, bool down, int bx, int by, int bw, int bh, juce::ComboBox&) override;
  void drawLinearSlider(juce::Graphics&, int x, int y, int w, int h, float pos, float, float, juce::Slider::SliderStyle, juce::Slider&) override;
};

// NOKT's code colouring (same as the web editor): comments, strings (patterns), verbs, numbers
struct NoktTokeniser : juce::CodeTokeniser {
  enum { Comment, String, Verb, Number, Other };
  int readNextToken(juce::CodeDocument::Iterator& it) override;
  juce::CodeEditorComponent::ColourScheme getDefaultColourScheme() override { return {}; }
};

struct SceneButton : juce::TextButton {
  int index = 0;
  std::function<void(int, bool shift)> onPress;
  std::function<void(int)> onClear;
  void clicked(const juce::ModifierKeys& m) override { if (onPress) onPress(index, m.isShiftDown()); }
  void mouseUp(const juce::MouseEvent& e) override {
    if (e.mods.isPopupMenu()) { if (onClear) onClear(index); return; }
    juce::TextButton::mouseUp(e);
  }
};

struct Overlay : juce::Component {  // welcome + help card
  juce::String title; juce::StringArray lines;
  std::function<void()> onClose;
  juce::TextButton close{"LET'S GO"};
  Overlay();
  void paint(juce::Graphics&) override;
  void resized() override;
  void mouseUp(const juce::MouseEvent&) override { if (onClose) onClose(); }
};
// MIDI LEARN: lies over the window while learning; outlines what can be mapped, shows each mapping,
// click a control to arm it (right-click forgets it). Clicks anywhere else go through to the app.
struct LearnLayer : juce::Component {
  std::vector<std::pair<juce::Component*, int>> targets;
  std::function<int()> armed;
  std::function<juce::String(int)> mapping;
  std::function<void(int)> onArm, onForget;
  juce::Font font;
  int targetAt(juce::Point<int> p) const;
  bool hitTest(int x, int y) override { return targetAt({x, y}) >= 0; }
  void paint(juce::Graphics&) override;
  void mouseDown(const juce::MouseEvent&) override;
};
}  // namespace drisui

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
  void setView(bool full);
  void setDesk(bool mixer);
  void toggleRec();
  void togglePlay();
  void openFile();
  void saveFile();
  void showOverlay(bool welcome);
  void sceneAction(int i, bool shift);
  void tap();
  void paintGraph(juce::Graphics&, juce::Rectangle<int>);
  void paintScope(juce::Graphics&, juce::Rectangle<int>);
  void section(juce::Graphics&, juce::Rectangle<int> r, const char* title, const char* sub);

  DrisProcessor& proc;
  drisui::Look look;
  juce::TooltipWindow tips{this, 600};
  juce::TextButton play{"PLAY"}, rec{"REC"}, micIn{"MIC IN"}, take{"TAKE"}, tapBtn{"TAP"}, view{"FULL"}, open{"OPEN"}, save{"SAVE"}, audio{"AUDIO"}, help{"?"}, midiBtn{"MIDI"};
  juce::TextButton patchTab{"PATCH"}, mixTab{"MIXER"};
  std::unique_ptr<MixerPanel> mixer;
  juce::TextButton random{"RANDOMIZE"}, eval{"RUN CODE  Ctrl+Enter"}, render{"EXPORT LOOP"}, brk{"BREAK"}, chain{"CHAIN OFF"}, variation{"VARIATION"}, loadFile{"OWN SOUND..."};
  juce::Slider bpm{juce::Slider::LinearBar, juce::Slider::TextBoxLeft};
  juce::OwnedArray<juce::TextButton> genreBtns, presetBtns, srcBtns;
  juce::OwnedArray<drisui::SceneButton> scenes;
  juce::OwnedArray<juce::Slider> knobs;
  juce::OwnedArray<juce::AudioProcessorValueTreeState::SliderAttachment> knobAtt;
  std::unique_ptr<juce::AudioProcessorValueTreeState::ButtonAttachment> brkAtt;
  juce::CodeDocument doc;
  drisui::NoktTokeniser tok;
  std::unique_ptr<juce::CodeEditorComponent> code;
  juce::TextEditor log;
  juce::ComboBox renderBars;
  std::unique_ptr<drisui::Overlay> overlay;
  drisui::LearnLayer learn;
  int learnedSeen_ = -1;
  void setLearning(bool on);
  std::unique_ptr<juce::FileChooser> chooser;
  juce::String genre = "AMBIENT", lastPreset, status;
  int statusKind = 0;
  bool edited_ = false, full_ = false, focused_ = false, desk_ = false;
  std::vector<double> taps_;
  float flashLvl_[dris::N_COUNT] = {};
  uint32_t lastFlash_[dris::N_COUNT] = {};
  juce::Rectangle<int> topArea, styleArea, soundArea, performArea, scopeArea, graphArea, deskArea, tabArea, sourceArea, codeArea, meterArea, stepsArea, statusArea, knobLabelArea;
  JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(DrisEditor)
};
