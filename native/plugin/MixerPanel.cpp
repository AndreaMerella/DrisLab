#include "MixerPanel.h"

namespace {
// LAB CONSOLE palette (see PluginEditor.cpp)
const juce::Colour BG(0xffd8dbd6), PANEL(0xffe3e5e1), FG(0xff1f2327), DIM(0xff687076), FAINT(0xffa9afa9), LINE(0xffc1c5bf),
    ACC(0xffef5b1c), OK(0xff4cc27a), WARM(0xffe0a31a), STRIP(0xffeceeea), HDR(0xffcdd1cb), WELL(0xff1f2327);
juce::String dbText(double d) { return d <= -59.5 ? juce::String::fromUTF8("-\xe2\x88\x9e") : (d > 0 ? "+" : "") + juce::String(d, 1); }
}  // namespace

MixerPanel::MixerPanel(dris::Engine& e) : eng(e) {
  auto knob = [this](const juce::String& tip) {
    auto s = std::make_unique<juce::Slider>(juce::Slider::RotaryHorizontalVerticalDrag, juce::Slider::NoTextBox);
    s->setRotaryParameters(juce::MathConstants<float>::pi * 1.2f, juce::MathConstants<float>::pi * 2.8f, true);
    s->setTooltip(juce::String::fromUTF8(tip.toRawUTF8()));
    addAndMakeVisible(*s);
    return s;
  };
  auto fader = [this](const juce::String& tip) {
    auto s = std::make_unique<juce::Slider>(juce::Slider::LinearVertical, juce::Slider::NoTextBox);
    s->setTooltip(tip);
    s->setRange(-60, 6, 0.1);
    s->setSkewFactorFromMidPoint(-12.0);   // after the range: -12 dB sits in the middle of the travel
    addAndMakeVisible(*s);
    return s;
  };
  for (int i = 0; i < dris::kStrips; i++) {
    auto c = std::make_unique<Col>();
    c->name = dris::kStripNames[i];
    c->key = "MIX." + c->name + ".";
    c->meter = i;
    c->fader = fader(c->name + " level (dB) - double-click = 0 dB");
    bind(*c->fader, c->key + "LEVEL", 0);
    c->pan = knob(c->name + " pan - double-click = centre");
    c->pan->setRange(-1, 1, 0.01);
    bind(*c->pan, c->key + "PAN", 0);
    c->sendA = knob(c->name + " -> ROOM send (post-fader)");
    c->sendA->setRange(0, 1, 0.01);
    bind(*c->sendA, c->key + "ROOM", 0);
    c->sendB = knob(c->name + " -> ECHO send (post-fader, dotted 1/8 ping-pong)");
    c->sendB->setRange(0, 1, 0.01);
    bind(*c->sendB, c->key + "ECHO", 0);
    c->mute = std::make_unique<juce::TextButton>("M");
    c->mute->setColour(juce::TextButton::buttonOnColourId, ACC);
    c->mute->setTooltip("mute " + c->name);
    bindToggle(*c->mute, c->key + "MUTE");
    c->solo = std::make_unique<juce::TextButton>("S");
    c->solo->setColour(juce::TextButton::buttonOnColourId, WARM);
    c->solo->setTooltip("solo " + c->name + " (the returns stay on, so you hear its room and echo)");
    bindToggle(*c->solo, c->key + "SOLO");
    cols.push_back(std::move(c));
  }
  const char* rets[2][3] = {{"ROOM", "MIX.ROOM.SIZE", "ROOM size (reverb time)"}, {"ECHO", "MIX.ECHO.FB", "ECHO feedback (repeats)"}};
  for (int r = 0; r < 2; r++) {
    auto c = std::make_unique<Col>();
    c->name = rets[r][0]; c->key = "MIX." + c->name + "."; c->meter = dris::kStrips + r;
    c->fader = fader(c->name + " return level (dB)");
    bind(*c->fader, c->key + "LEVEL", 0);
    c->extra = knob(rets[r][2]);
    if (r == 0) { c->extra->setRange(0.6, 8, 0.01); c->extra->setSkewFactorFromMidPoint(2.8); bind(*c->extra, rets[r][1], 2.8); }
    else { c->extra->setRange(0, 0.85, 0.01); bind(*c->extra, rets[r][1], 0.38); }
    cols.push_back(std::move(c));
  }
  auto m = std::make_unique<Col>();
  m->name = "MASTER"; m->key = "MIX.MASTER"; m->meter = dris::kStrips + 2;
  m->fader = fader("MASTER (dB), after the glue compressor and limiter");
  bind(*m->fader, "MIX.MASTER", 0);
  cols.push_back(std::move(m));
  refresh();
}

void MixerPanel::set(const juce::String& key, double v) {
  const std::string k = key.toStdString();
  eng.post([k, v](dris::Engine& e) { e.setParam(k, v); });
}

void MixerPanel::bind(juce::Slider& s, const juce::String& key, double def) {
  if (auto* sp = eng.params().spec(key.toStdString())) def = sp->def;  // the param's own default (pans differ per voice)
  s.setDoubleClickReturnValue(true, def);
  s.onValueChange = [this, &s, key] { set(key, s.getValue()); };
  sliders.push_back({&s, key});
}

void MixerPanel::bindToggle(juce::TextButton& b, const juce::String& key) {
  b.setClickingTogglesState(true);
  b.onClick = [this, &b, key] { set(key, b.getToggleState() ? 1.0 : 0.0); };
  addAndMakeVisible(b);
  toggles.push_back({&b, key});
}

void MixerPanel::refresh() {
  // values: follow the engine (a preset, scene or code line may have changed them)
  for (auto& [s, k] : sliders)
    if (!s->isMouseButtonDown()) {
      const double v = eng.getParam(k.toStdString());
      if (std::abs(v - s->getValue()) > 1e-3) s->setValue(v, juce::dontSendNotification);
    }
  for (auto& [b, k] : toggles) {
    const bool on = eng.getParam(k.toStdString()) >= 0.5f;
    if (on != b->getToggleState()) b->setToggleState(on, juce::dontSendNotification);
  }
  // meters: take the audio thread's peak-hold, decay smoothly
  auto& mx = eng.mixer();
  for (auto& c : cols) {
    const float pk = mx.peak[c->meter].exchange(0.f);
    c->shown = std::max(pk, c->shown * 0.86f);
  }
  repaint();
}

void MixerPanel::resized() {
  auto r = getLocalBounds().reduced(10, 8);
  const int n = int(cols.size()), gap = 14;
  const int w = (r.getWidth() - gap * 2) / n;  // two gaps: before the returns, before MASTER
  int x = r.getX();
  for (int i = 0; i < n; i++) {
    if (i == dris::kStrips || i == dris::kStrips + 2) x += gap;
    auto& c = *cols[size_t(i)];
    c.area = juce::Rectangle<int>(x, r.getY(), w, r.getHeight()).reduced(4, 0);
    x += w;
    auto a = c.area;
    a.removeFromTop(40);                                  // name + inserts
    const int k = juce::jlimit(28, 46, (a.getWidth() - 10) / 2);
    auto knobRow = a.removeFromTop(k + 16);
    if (c.sendA) {
      c.sendA->setBounds(knobRow.removeFromLeft(knobRow.getWidth() / 2).withSizeKeepingCentre(k, k).withY(knobRow.getY()));
      c.sendB->setBounds(knobRow.withSizeKeepingCentre(k, k).withY(knobRow.getY()));
      auto panRow = a.removeFromTop(k + 16);
      c.pan->setBounds(panRow.withSizeKeepingCentre(k, k).withY(panRow.getY()));
    } else {
      if (c.extra) c.extra->setBounds(knobRow.withSizeKeepingCentre(k, k).withY(knobRow.getY()));
      a.removeFromTop(k + 16);
    }
    auto bottom = a.removeFromBottom(46);                // dB readout + M / S
    if (c.mute) {
      auto ms = bottom.removeFromBottom(24);
      c.mute->setBounds(ms.removeFromLeft(ms.getWidth() / 2).reduced(2, 0));
      c.solo->setBounds(ms.reduced(2, 0));
    }
    a.removeFromTop(6);
    auto fz = a.withSizeKeepingCentre(juce::jmin(a.getWidth(), 92), a.getHeight());
    fz.removeFromLeft(24);                                // dB scale
    c.meterR = fz.removeFromRight(8).reduced(0, 7);
    fz.removeFromRight(4);
    c.faderR = fz.reduced(0, 7);
    c.fader->setBounds(fz);
  }
}

void MixerPanel::paint(juce::Graphics& g) {
  g.fillAll(PANEL);
  g.setColour(LINE); g.drawRect(getLocalBounds());
  auto F = [this](float h, bool b) { return font ? font(h, b) : juce::Font(juce::FontOptions(h)); };
  const auto cables = eng.cables();
  for (size_t i = 0; i < cols.size(); i++) {
    auto& c = *cols[i];
    const bool ret = int(i) >= dris::kStrips, master = c.name == "MASTER";
    if (int(i) == dris::kStrips || int(i) == dris::kStrips + 2) {
      g.setColour(LINE);
      g.drawVerticalLine(c.area.getX() - 11, float(c.area.getY()), float(c.area.getBottom()));
    }
    g.setColour(STRIP); g.fillRoundedRectangle(c.area.toFloat(), 3.f);
    // header: name on a strip of colour, then what the channel is cabled into (its inserts)
    auto hdr = c.area.withHeight(20);
    g.setColour(master ? ACC : ret ? LINE : HDR); g.fillRect(hdr);
    g.setFont(F(12.f, true)); g.setColour(master ? juce::Colours::white : FG);
    g.drawText(c.name, hdr, juce::Justification::centred);
    juce::String ins;
    if (!ret) {
      for (auto [a, b] : cables) if (a == int(i)) ins << (ins.isEmpty() ? "" : " ") << dris::nodeName(b);
      if (ins.isEmpty()) ins = "(no cable)";
    } else ins = master ? "glue + limiter" : c.name == "ROOM" ? "reverb return" : "1/8. ping-pong";
    g.setFont(F(10.f, false)); g.setColour(DIM);
    g.drawFittedText(ins, c.area.withTrimmedTop(21).withHeight(16), juce::Justification::centred, 1, 0.8f);
    // knob captions + values
    g.setFont(F(10.f, false));
    auto cap = [&](juce::Slider* s, const juce::String& t, const juce::String& v) {
      if (!s) return;
      auto b = s->getBounds().withY(s->getBottom()).withHeight(12).expanded(14, 0);
      g.setColour(DIM); g.drawText(t + " " + v, b, juce::Justification::centred);
    };
    auto pct = [](juce::Slider* s) { return juce::String(juce::roundToInt(s->getValue() * 100)); };
    if (c.sendA) {
      cap(c.sendA.get(), "ROOM", pct(c.sendA.get()));
      cap(c.sendB.get(), "ECHO", pct(c.sendB.get()));
      const double p = c.pan->getValue();
      cap(c.pan.get(), "PAN", std::abs(p) < 0.01 ? juce::String("C") : (p < 0 ? "L" : "R") + juce::String(juce::roundToInt(std::abs(p) * 100)));
    }
    if (c.extra) cap(c.extra.get(), c.name == "ROOM" ? "SIZE" : "FDBK", c.name == "ROOM" ? juce::String(c.extra->getValue(), 1) + "s" : pct(c.extra.get()));
    // dB scale beside the fader
    g.setFont(F(9.f, false));
    for (double d : {6.0, 0.0, -6.0, -12.0, -24.0, -48.0}) {
      const float y = float(c.faderR.getBottom()) - float(c.fader->valueToProportionOfLength(d)) * c.faderR.getHeight();
      g.setColour(std::abs(d) < 0.5 ? DIM : FAINT);
      g.drawHorizontalLine(int(y), float(c.faderR.getX() - 4), float(c.faderR.getX() - 1));
      g.drawText(d > 0 ? "+6" : juce::String(int(d)), c.faderR.getX() - 26, int(y) - 6, 20, 12, juce::Justification::centredRight);
    }
    // meter, on the fader's scale
    auto m = c.meterR.toFloat();
    g.setColour(WELL); g.fillRoundedRectangle(m.toFloat(), 2.f);
    const float db = c.shown > 1e-6f ? 20.f * std::log10(c.shown) : -90.f;
    if (db > -59.f) {
      const float p = float(c.fader->valueToProportionOfLength(juce::jlimit(-60.0, 6.0, double(db))));
      g.setColour(db > -1.f ? ACC : db > -9.f ? WARM : OK.withAlpha(0.85f));
      g.fillRect(m.withTop(m.getBottom() - p * m.getHeight()));
    }
    // fader value
    g.setFont(F(11.f, true)); g.setColour(FG);
    g.drawText(dbText(c.fader->getValue()) + " dB", c.area.withTop(c.fader->getBottom() + 2).withHeight(16), juce::Justification::centred);
  }
}
