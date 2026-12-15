#pragma once
#include <juce_gui_basics/juce_gui_basics.h>

#include "engine.h"

// The mixing desk, as on any console:
//   HIT · SUB · BAND · GRAIN · PAD   channel strips: ROOM / ECHO sends (post-fader), PAN, MUTE, SOLO, fader + meter
//   ROOM · ECHO                      the two returns: SIZE / FEEDBACK, fader + meter
//   MASTER                           fader + meter, after the master bus (glue + limiter)
// The patch graph is the inserts: each channel goes through its strip, then its cables.
class MixerPanel : public juce::Component {
 public:
  explicit MixerPanel(dris::Engine& e);
  void paint(juce::Graphics&) override;
  void resized() override;
  void refresh();  // ~30 Hz from the editor: meters + values changed elsewhere (presets, code, scenes)
  std::function<juce::Font(float, bool)> font;

 private:
  struct Col {
    juce::String name, key;          // key: MIX.HIT. / MIX.ROOM. / MIX.MASTER
    std::unique_ptr<juce::Slider> fader, pan, sendA, sendB, extra;
    std::unique_ptr<juce::TextButton> mute, solo;
    int meter = 0;                   // index into Mixer::peak
    float shown = 0;                 // decaying meter level
    juce::Rectangle<int> area, meterR, faderR;
  };
  void bind(juce::Slider& s, const juce::String& key, double def);
  void bindToggle(juce::TextButton& b, const juce::String& key);
  void set(const juce::String& key, double v);
  dris::Engine& eng;
  std::vector<std::unique_ptr<Col>> cols;
  std::vector<std::pair<juce::Slider*, juce::String>> sliders;
  std::vector<std::pair<juce::TextButton*, juce::String>> toggles;
};
