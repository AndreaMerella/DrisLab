#include "PluginEditor.h"

#include "BinaryData.h"

#if JucePlugin_Build_Standalone
#include <juce_audio_plugin_client/Standalone/juce_StandaloneFilterWindow.h>
#endif

using namespace dris;
using namespace drisui;

namespace {
// LAB CONSOLE palette — same as the browser version (css/themes.css)
const juce::Colour BG(0xffd8dbd6), PANEL(0xffe3e5e1), FG(0xff1f2327), DIM(0xff687076), FAINT(0xffa9afa9), LINE(0xffc1c5bf),
    ACC(0xffef5b1c), OK(0xff2f9e5b), WARM(0xffd79a12), BTN(0xffeceeea), BTNH(0xfff7f8f5), BTNLINE(0xffb4bab4), WELL(0xffcdd1cb), ON_ACC(0xffffffff);
// a soft lamp: wide translucent strokes under the real one
void glowStroke(juce::Graphics& g, const juce::Path& p, juce::Colour c, float w) {
  for (float k : {4.f, 2.4f}) { g.setColour(c.withAlpha(0.13f)); g.strokePath(p, juce::PathStrokeType(w * k, juce::PathStrokeType::curved, juce::PathStrokeType::rounded)); }
}
const char* kRanges[M_COUNT] = {"dark  ·  bright", "sparse  ·  busy", "dry  ·  huge", "calm  ·  broken"};
const char* kKnobTips[M_COUNT] = {
    "MOOD — how dark or bright the chords, filters and hits are",
    "DENSITY — how many notes play: low thins the pattern, high adds ghost notes",
    "SPACE — reverb, echoes and how long the chords ring",
    "CHAOS — chops, glitches, tape wobble and how often the patch changes itself"};
juce::String U(const char* s) { return juce::String::fromUTF8(s); }
juce::File appData() { auto d = juce::File::getSpecialLocation(juce::File::userApplicationDataDirectory).getChildFile("NOKT"); d.createDirectory(); return d; }
}  // namespace

// ───────────────────────── look ─────────────────────────
Look::Look() {
  regular = juce::Typeface::createSystemTypefaceFor(BinaryData::JetBrainsMonoRegular_ttf, BinaryData::JetBrainsMonoRegular_ttfSize);
  uiRegular = juce::Typeface::createSystemTypefaceFor(BinaryData::BarlowMedium_ttf, BinaryData::BarlowMedium_ttfSize);
  uiBold = juce::Typeface::createSystemTypefaceFor(BinaryData::BarlowSemiBold_ttf, BinaryData::BarlowSemiBold_ttfSize);
  bold = juce::Typeface::createSystemTypefaceFor(BinaryData::JetBrainsMonoBold_ttf, BinaryData::JetBrainsMonoBold_ttfSize);
  setColour(juce::ResizableWindow::backgroundColourId, BG);
  setColour(juce::TextButton::buttonColourId, BTN);
  setColour(juce::TextButton::buttonOnColourId, ACC);
  setColour(juce::TextButton::textColourOffId, FG);
  setColour(juce::TextButton::textColourOnId, ON_ACC);
  setColour(juce::ComboBox::backgroundColourId, BTN);
  setColour(juce::ComboBox::textColourId, FG);
  setColour(juce::ComboBox::outlineColourId, FAINT);
  setColour(juce::ComboBox::arrowColourId, DIM);
  setColour(juce::PopupMenu::backgroundColourId, BTNH);
  setColour(juce::PopupMenu::textColourId, FG);
  setColour(juce::PopupMenu::highlightedBackgroundColourId, ACC);
  setColour(juce::PopupMenu::highlightedTextColourId, ON_ACC);
  setColour(juce::Slider::textBoxTextColourId, FG);
  setColour(juce::Slider::textBoxOutlineColourId, juce::Colours::transparentBlack);
  setColour(juce::Slider::textBoxBackgroundColourId, juce::Colours::transparentBlack);
  setColour(juce::Slider::trackColourId, FAINT);
  setColour(juce::TextEditor::backgroundColourId, BTN);
  setColour(juce::TextEditor::textColourId, FG);
  setColour(juce::TextEditor::outlineColourId, LINE);
  setColour(juce::TextEditor::focusedOutlineColourId, FAINT);
  setColour(juce::TextEditor::highlightColourId, ACC.withAlpha(0.4f));
  setColour(juce::CodeEditorComponent::backgroundColourId, BTN);
  setColour(juce::CodeEditorComponent::defaultTextColourId, FG);
  setColour(juce::CodeEditorComponent::lineNumberBackgroundId, WELL);
  setColour(juce::CodeEditorComponent::lineNumberTextId, DIM);
  setColour(juce::CodeEditorComponent::highlightColourId, ACC.withAlpha(0.35f));
  setColour(juce::CaretComponent::caretColourId, ACC);
  setColour(juce::ScrollBar::thumbColourId, FAINT);
  setColour(juce::ScrollBar::trackColourId, PANEL);
  setColour(juce::TooltipWindow::backgroundColourId, PANEL);
  setColour(juce::TooltipWindow::textColourId, FG);
  setColour(juce::TooltipWindow::outlineColourId, FAINT);
  setColour(juce::Label::textColourId, FG);
  setColour(juce::AlertWindow::backgroundColourId, PANEL);
  setColour(juce::AlertWindow::textColourId, FG);
  setColour(juce::DocumentWindow::textColourId, FG);
}
juce::Font Look::mono(float h, bool b) const { return juce::Font(juce::FontOptions(b ? bold : regular).withHeight(h)); }
juce::Typeface::Ptr Look::getTypefaceForFont(const juce::Font& f) { return f.isBold() ? uiBold : uiRegular; }
juce::Font Look::ui(float h, bool b) const { return juce::Font(juce::FontOptions(b ? uiBold : uiRegular).withHeight(h)); }
juce::Font Look::getTextButtonFont(juce::TextButton&, int h) { return ui(juce::jmin(15.f, h * 0.46f), true).withExtraKerningFactor(0.04f); }
juce::Font Look::getComboBoxFont(juce::ComboBox&) { return ui(14.f); }
juce::Font Look::getPopupMenuFont() { return ui(15.f); }
juce::Font Look::getLabelFont(juce::Label&) { return ui(14.f); }

void Look::drawButtonBackground(juce::Graphics& g, juce::Button& b, const juce::Colour&, bool over, bool down) {
  auto r = b.getLocalBounds().toFloat().reduced(0.5f);
  const bool on = b.getToggleState();
  const auto custom = b.findColour(juce::TextButton::buttonOnColourId);
  if (on) {  // a lit button glows a little, like a lamp behind the cap
    for (float k : {3.f, 1.6f}) { g.setColour(custom.withAlpha(0.12f)); g.fillRoundedRectangle(r.expanded(k), 4.f + k); }
  }
  g.setColour(on ? custom : down ? LINE : over ? BTNH : BTN);
  g.fillRoundedRectangle(r, 4.f);
  g.setColour(on ? custom : over ? DIM : BTNLINE);
  g.drawRoundedRectangle(r, 4.f, 1.f);
}

void Look::drawComboBox(juce::Graphics& g, int w, int h, bool, int, int, int, int, juce::ComboBox&) {
  g.setColour(BTN); g.fillRoundedRectangle(0.5f, 0.5f, w - 1.f, h - 1.f, 4.f);
  g.setColour(BTNLINE); g.drawRoundedRectangle(0.5f, 0.5f, w - 1.f, h - 1.f, 4.f, 1.f);
  juce::Path p; const float cx = w - 12.f, cy = h * 0.5f;
  p.addTriangle(cx - 4, cy - 2, cx + 4, cy - 2, cx, cy + 3);
  g.setColour(DIM); g.fillPath(p);
}

void Look::drawLinearSlider(juce::Graphics& g, int x, int y, int w, int h, float pos, float, float, juce::Slider::SliderStyle st, juce::Slider& s) {
  if (st == juce::Slider::LinearVertical) {  // console fader: thin slot + flat cap
    const float cx = x + w * 0.5f;
    g.setColour(LINE); g.fillRoundedRectangle(cx - 2.f, float(y), 4.f, float(h), 2.f);
    g.setColour(ACC); g.fillRect(cx - 1.f, pos, 2.f, float(y + h) - pos);
    const float cw = juce::jmin(float(w) - 4.f, 34.f), ch = 14.f;
    auto cap = juce::Rectangle<float>(cx - cw / 2, pos - ch / 2, cw, ch);
    g.setColour(s.isMouseOverOrDragging() ? FG : juce::Colour(0xff3b4147)); g.fillRoundedRectangle(cap, 3.f);
    g.setColour(BTNH); g.drawHorizontalLine(int(pos), cap.getX() + 3, cap.getRight() - 3);
    return;
  }
  g.setColour(BTN); g.fillRect(x, y, w, h);
  g.setColour(LINE); g.fillRect(float(x), float(y), pos - x, float(h));
  g.setColour(s.isMouseOverOrDragging() ? DIM : BTNLINE); g.drawRect(x, y, w, h);
}

void Look::drawRotarySlider(juce::Graphics& g, int x, int y, int w, int h, float pos, float a0, float a1, juce::Slider& s) {
  const float size = float(juce::jmin(w, h)) - 8, rad = size / 2, cx = x + w * 0.5f, cy = y + h * 0.5f;
  const float ang = a0 + pos * (a1 - a0), mid = (a0 + a1) / 2;
  if (juce::jmin(w, h) < 64) {  // small mixer knob: arc + pointer only (pan from the centre, sends from zero)
    const float r0 = juce::jmax(6.f, float(juce::jmin(w, h)) / 2 - 3);
    const bool bip = s.getMinimum() < 0;
    juce::Path tr; tr.addCentredArc(cx, cy, r0, r0, 0, a0, a1, true);
    g.setColour(LINE); g.strokePath(tr, juce::PathStrokeType(3.f));
    juce::Path v; const float from = bip ? mid : a0;
    v.addCentredArc(cx, cy, r0, r0, 0, juce::jmin(from, ang), juce::jmax(from, ang), true);
    if (std::abs(ang - from) > 0.02f) glowStroke(g, v, ACC, 3.f);
    g.setColour(ACC); g.strokePath(v, juce::PathStrokeType(3.f));
    g.setColour(s.isMouseOverOrDragging() ? FG : DIM);
    g.drawLine(cx, cy, cx + (r0 - 2) * std::sin(ang), cy - (r0 - 2) * std::cos(ang), 2.f);
    return;
  }
  // ticks
  // ticks between the middle and the pointer light up; turning the knob makes them glow
  const bool active = s.isMouseButtonDown() || s.isMouseOverOrDragging();
  const float at = pos * 20.f, lo = juce::jmin(10.f, at), hi = juce::jmax(10.f, at);
  const bool off = std::abs(pos - 0.5f) < 0.01f;
  for (int i = 0; i <= 20; i++) {
    const float a = a0 + (a1 - a0) * i / 20.f, r0 = rad + 3, r1 = rad + (i % 5 == 0 ? 9 : 6);
    const bool lit = !off && i >= int(std::floor(lo + 1e-4f)) && i <= int(std::ceil(hi - 1e-4f));
    const float th = i % 5 == 0 ? 1.6f : 1.f;
    const juce::Line<float> ln(cx + r0 * std::sin(a), cy - r0 * std::cos(a), cx + r1 * std::sin(a), cy - r1 * std::cos(a));
    if (lit) { g.setColour(ACC.withAlpha(active ? 0.3f : 0.15f)); g.drawLine(ln, th + (active ? 3.5f : 2.f)); }
    g.setColour(lit ? ACC : i == 10 ? DIM : FAINT);
    g.drawLine(ln, th);
  }
  juce::Path track; track.addCentredArc(cx, cy, rad - 6, rad - 6, 0, a0, a1, true);
  g.setColour(LINE); g.strokePath(track, juce::PathStrokeType(7.f));
  juce::Path val; val.addCentredArc(cx, cy, rad - 6, rad - 6, 0, juce::jmin(mid, ang), juce::jmax(mid, ang), true);  // from the middle: "as designed"
  if (!off) glowStroke(g, val, ACC, active ? 9.f : 7.f);
  g.setColour(ACC); g.strokePath(val, juce::PathStrokeType(7.f));
  g.setColour(s.isMouseOverOrDragging() ? BTNH : BTN); g.fillEllipse(cx - rad + 16, cy - rad + 16, (rad - 16) * 2, (rad - 16) * 2);
  g.setColour(s.isMouseButtonDown() ? ACC : FG);
  const float r2 = rad - 20;
  g.drawLine(cx + 6 * std::sin(ang), cy - 6 * std::cos(ang), cx + r2 * std::sin(ang), cy - r2 * std::cos(ang), 3.f);
  g.setFont(mono(13.f, true)); g.setColour(DIM);
  g.drawText(juce::String(juce::roundToInt(pos * 100)), juce::Rectangle<float>(cx - 30, cy + rad * 0.32f, 60, 16), juce::Justification::centred);
}

Overlay::Overlay() {
  setWantsKeyboardFocus(true);
  addAndMakeVisible(close);
  close.onClick = [this] { if (onClose) onClose(); };
  close.setColour(juce::TextButton::buttonOnColourId, ACC);
}
void Overlay::paint(juce::Graphics& g) {
  g.fillAll(juce::Colour(0x803c403c));
  auto card = getLocalBounds().withSizeKeepingCentre(juce::jmin(820, getWidth() - 40), juce::jmin(560, getHeight() - 40));
  g.setColour(PANEL); g.fillRect(card);
  g.setColour(ACC); g.drawRect(card, 2);
  auto* lk = dynamic_cast<Look*>(&getLookAndFeel());
  auto r = card.reduced(36, 30);
  g.setColour(FG); if (lk) g.setFont(lk->ui(26.f, true));
  g.drawText(title, r.removeFromTop(40), juce::Justification::centredLeft);
  r.removeFromTop(10);
  for (auto& l : lines) {
    const bool head = l.startsWith("#"), key = l.startsWith("~");
    const juce::String t = (head || key) ? l.substring(1) : l;
    if (lk) g.setFont(lk->ui(head ? 13.f : 15.f, head));
    g.setColour(head ? ACC : key ? DIM : FG);
    juce::AttributedString as; as.append(t, lk ? lk->ui(head ? 13.f : 15.f, head) : juce::Font(juce::FontOptions(15.f)), head ? ACC : key ? DIM : FG);
    as.setWordWrap(juce::AttributedString::byWord);
    juce::TextLayout tl; tl.createLayout(as, float(r.getWidth()));
    tl.draw(g, r.removeFromTop(int(tl.getHeight()) + (head ? 4 : 9)).toFloat());
  }
}
void Overlay::resized() {
  auto card = getLocalBounds().withSizeKeepingCentre(juce::jmin(820, getWidth() - 40), juce::jmin(560, getHeight() - 40));
  close.setBounds(card.getRight() - 36 - 160, card.getBottom() - 30 - 40, 160, 40);
}

// ───────────────────────── editor ─────────────────────────
DrisEditor::DrisEditor(DrisProcessor& p) : AudioProcessorEditor(p), proc(p) {
  setLookAndFeel(&look);
  const bool standalone = proc.isStandalone();

  // top bar
  for (auto* b : {&play, &rec, &micIn, &tapBtn, &view, &open, &save, &audio, &help}) addAndMakeVisible(b);
  micIn.setVisible(proc.hasInput()); take.setVisible(proc.hasInput());
#if JucePlugin_Build_Standalone
  // our own MIC IN button decides when the input is heard, so JUCE's "input muted" bar isn't needed
  if (auto* h = juce::StandalonePluginHolder::getInstance()) h->getMuteInputValue().setValue(false);
#endif
  micIn.setTooltip(U("MIC IN — your microphone or instrument plays live over the music, and ● REC records both. Use headphones (speakers + mic = feedback). Pick the input in AUDIO."));
  micIn.setColour(juce::TextButton::buttonOnColourId, OK);
  micIn.onClick = [this] {
    const bool on = !proc.micLive.load();
    proc.micLive = on;
    addLog(on ? U("MIC IN on — you're in the mix (headphones!). REC records you over the music.") : U("MIC IN off"), on ? 1 : 3);
  };
  take.setTooltip(U("TAKE — record from the input (press again to stop, max 30 s). The take becomes the SOURCE: your voice gets carved into the four voices. A WAV copy lands in Music/NOKT."));
  take.setColour(juce::TextButton::buttonOnColourId, ACC);
  take.onClick = [this] {
    if (proc.isTaking()) {
      juce::String err;
      const auto f = proc.stopTake(err);
      addLog(f == juce::File() ? U("✗ ") + err : U("● take saved as ") + f.getFileName() + U(" — it's now the SOURCE"), f == juce::File() ? 2 : 1);
    } else if (proc.startTake()) {
      addLog(U("● TAKE: recording the input — press TAKE again to stop"), 2);
    }
  };
  addAndMakeVisible(take);
  play.setVisible(standalone); tapBtn.setVisible(standalone);
#if JucePlugin_Build_Standalone
  audio.setVisible(standalone);
#else
  audio.setVisible(false);
#endif
  play.setTooltip("play / stop  (Space)");
  play.onClick = [this] { togglePlay(); };
  rec.setTooltip(U("record everything you hear to a WAV in Music/NOKT — press again to stop"));
  rec.setColour(juce::TextButton::buttonOnColourId, ACC);
  rec.onClick = [this] { toggleRec(); };
  tapBtn.setTooltip("tap the tempo: click 4 times on the beat");
  tapBtn.onClick = [this] { tap(); };
  view.setTooltip(U("SIMPLE: knobs and scenes · FULL: also the code (V)"));
  view.onClick = [this] { setView(!full_); };
  open.setTooltip("open a .dris patch (also the ones saved from the web app)  Ctrl+O");
  open.onClick = [this] { openFile(); };
  save.setTooltip(U("save everything — sound, scenes, code — as a .dris file  Ctrl+S"));
  save.onClick = [this] { saveFile(); };
  audio.setTooltip("choose your speakers / headphones / audio interface and MIDI keyboard");
  audio.onClick = [] {
#if JucePlugin_Build_Standalone
    if (auto* h = juce::StandalonePluginHolder::getInstance()) h->showAudioSettingsDialog();
#endif
  };
  addAndMakeVisible(midiBtn);
  midiBtn.setClickingTogglesState(false);
  midiBtn.setColour(juce::TextButton::buttonOnColourId, ACC);
  midiBtn.setTooltip(U("MIDI LEARN — click a knob, scene or button, then move a knob or hit a pad on your controller. Right-click forgets. Works with no setup too: CC 21–24 turn the knobs, C0–D#0 launch scenes, program change picks a preset."));
  midiBtn.onClick = [this] { setLearning(!learn.isVisible()); };
  learn.armed = [this] { return proc.learnTarget.load(); };
  learn.mapping = [this](int t) { return proc.mappingOf(t); };
  learn.onArm = [this](int t) { proc.learnTarget = t; proc.learnedCode = -1; learnedSeen_ = -1; addLog(U("MIDI: move a knob or hit a pad for ") + DrisProcessor::targetName(t), 0); };
  learn.onForget = [this](int t) { proc.forget(t); addLog(U("MIDI: ") + DrisProcessor::targetName(t) + U(" forgotten"), 3); };
  addChildComponent(learn);
  help.setTooltip("how it works  (?)");
  help.onClick = [this] { showOverlay(false); };
  addAndMakeVisible(bpm);
  bpm.setRange(40, 240, 1);
  bpm.setVisible(true);
  bpm.setEnabled(standalone);
  bpm.setTextBoxStyle(juce::Slider::TextBoxLeft, false, 0, 0);
  bpm.setTextValueSuffix(" BPM");
  bpm.setTooltip(standalone ? U("tempo — drag left/right, or double-click to type") : "tempo comes from your DAW");
  bpm.setValue(proc.engine.bpm.load(), juce::dontSendNotification);
  bpm.onValueChange = [this] { const double b = bpm.getValue(); proc.engine.post([b](Engine& e) { e.setBpm(b); }); };

  // style
  random.setTooltip("a brand-new patch in this style: sound, chords, beat and melody  (R)");
  random.setColour(juce::TextButton::buttonOnColourId, ACC);
  random.onClick = [this] { loadPatch(proc.engine.randomPatch(genre.toStdString())); };
  addAndMakeVisible(random);
  for (auto& g : proc.engine.genres()) {
    auto* b = genreBtns.add(new juce::TextButton(juce::String::fromUTF8(proc.engine.genreLabel(g).c_str())));
    b->setComponentID(g);
    b->setTooltip(juce::String::fromUTF8(proc.engine.genreTip(g).c_str()));
    b->onClick = [this, g] { showGenre(g); };
    addAndMakeVisible(b);
  }

  // sound: the four macros
  for (int m = 0; m < M_COUNT; m++) {
    auto* s = knobs.add(new juce::Slider(juce::Slider::RotaryHorizontalVerticalDrag, juce::Slider::NoTextBox));
    s->setTooltip(U(kKnobTips[m]));
    s->setRotaryParameters(juce::MathConstants<float>::pi * 1.2f, juce::MathConstants<float>::pi * 2.8f, true);
    s->setDoubleClickReturnValue(true, 0.5);
    addAndMakeVisible(s);
    knobAtt.add(new juce::AudioProcessorValueTreeState::SliderAttachment(proc.apvts, kMacroNames[m], *s));
  }

  // perform
  brk.setClickingTogglesState(true);
  brk.setTooltip(U("BREAK — the drums drop out and the room opens; press again to bring them back. Switches on the next bar  (B)"));
  brkAtt = std::make_unique<juce::AudioProcessorValueTreeState::ButtonAttachment>(proc.apvts, "BREAK", brk);
  addAndMakeVisible(brk);
  for (int i = 0; i < 4; i++) {
    auto* b = scenes.add(new SceneButton());
    b->index = i; b->setButtonText(juce::String::charToString(juce::juce_wchar('A' + i)));
    b->setTooltip("scene " + b->getButtonText() + U(" — empty: click to save this moment · saved: click to switch to it on the next bar · shift-click: save over · right-click: clear  (") + juce::String(i + 1) + ")");
    b->onPress = [this](int k, bool shift) { sceneAction(k, shift); };
    b->onClear = [this](int k) { proc.engine.clearScene(k); addLog("scene " + juce::String::charToString(juce::juce_wchar('A' + k)) + " cleared", 3); };
    addAndMakeVisible(b);
  }
  chain.setTooltip(U("CHAIN — plays your scenes in turn every 8 or 16 bars, sometimes taking a breath (BREAK) before a change"));
  chain.onClick = [this] {
    const int c = proc.engine.chainBars.load(), n = c == 0 ? 8 : c == 8 ? 16 : 0;
    proc.engine.setChain(n);
    if (n && proc.engine.sceneCur.load() < 0) addLog(U("CHAIN needs at least two saved scenes: click A, change the sound, click B…"), 0);
  };
  addAndMakeVisible(chain);
  renderBars.addItem("4 bars", 4); renderBars.addItem("8 bars", 8); renderBars.addItem("16 bars", 16); renderBars.addItem("32 bars", 32);
  renderBars.setSelectedId(8, juce::dontSendNotification);
  addAndMakeVisible(renderBars);
  render.setTooltip(U("EXPORT LOOP — a seamless loop of exactly N bars of the current sound, as a 24-bit WAV in Music/NOKT. Doesn't stop the music."));
  render.onClick = [this] {
    const int bars = renderBars.getSelectedId();
    juce::String name = juce::String::fromUTF8(proc.engine.presetName().c_str()).replaceCharacters(" ./#", "--_-") + "-" + juce::String(int(proc.engine.bpm.load())) + "bpm-" + juce::String(bars) + "bars";
    auto f = DrisProcessor::userFolder().getNonexistentChildFile(name, ".wav");
    render.setEnabled(false); render.setButtonText(U("EXPORTING…"));
    proc.renderToFile(bars, f, [this, f](bool ok, juce::String) {
      render.setEnabled(true); render.setButtonText("EXPORT LOOP");
      addLog(ok ? "rendered " + f.getFileName() + U(" — click here to show it") : U("✗ could not write ") + f.getFullPathName(), ok ? 1 : 2);
    });
  };
  addAndMakeVisible(render);

  // source
  for (auto& k : sourceKinds()) {
    auto* b = srcBtns.add(new juce::TextButton(juce::String(k).toUpperCase()));
    b->setTooltip("make the voices out of: " + juce::String(k));
    b->onClick = [this, k] { pickSource(k, 1 + juce::Random::getSystemRandom().nextInt(9999)); };
    addAndMakeVisible(b);
  }
  variation.setTooltip("same kind of sound, a new take of it");
  variation.onClick = [this] {
    juce::String cur = juce::String(proc.engine.sourceName()).upToFirstOccurrenceOf(" #", false, false).toLowerCase();
    if (!isSource(cur.toStdString())) cur = "rain";
    pickSource(cur, 1 + juce::Random::getSystemRandom().nextInt(9999));
  };
  loadFile.setTooltip(U("use your own recording (wav, aiff, flac, mp3, ogg — up to 30 s) — field recordings, voice, a loop…"));
  loadFile.onClick = [this] {
    chooser = std::make_unique<juce::FileChooser>("Pick a sound", DrisProcessor::userFolder(), "*.wav;*.aif;*.aiff;*.flac;*.mp3;*.ogg");
    chooser->launchAsync(juce::FileBrowserComponent::openMode | juce::FileBrowserComponent::canSelectFiles, [this](const juce::FileChooser& fc) {
      auto f = fc.getResult(); if (!f.existsAsFile()) return;
      juce::AudioFormatManager fm; fm.registerBasicFormats();
      std::unique_ptr<juce::AudioFormatReader> r(fm.createReaderFor(f));
      if (!r) { addLog(U("✗ can't read ") + f.getFileName(), 2); return; }
      const int n = int(std::min<juce::int64>(r->lengthInSamples, juce::int64(r->sampleRate * 30)));
      juce::AudioBuffer<float> b(int(r->numChannels), n);
      r->read(&b, 0, n, 0, true, true);
      std::vector<float> mono(size_t(n), 0.f);
      for (int c = 0; c < b.getNumChannels(); c++) for (int i = 0; i < n; i++) mono[size_t(i)] += b.getSample(c, i) / b.getNumChannels();
      SampleRef s = makeFromAudio(mono, r->sampleRate, f.getFileNameWithoutExtension().toUpperCase().substring(0, 40).toStdString());
      proc.engine.post([s](Engine& e) { e.setSample(s); });
    });
  };
  for (auto* b : {&variation, &loadFile}) addAndMakeVisible(b);

  // code
  code = std::make_unique<juce::CodeEditorComponent>(doc, &tok);
  code->setFont(look.mono(14.f));
  code->setTabSize(2, true);
  code->setLineNumbersShown(true);
  juce::CodeEditorComponent::ColourScheme cs;   // order = NoktTokeniser's token types
  for (auto [name, col] : std::initializer_list<std::pair<const char*, juce::Colour>>{
           {"Comment", DIM}, {"String", juce::Colour(0xff4a5157)}, {"Verb", FG}, {"Number", juce::Colour(0xff4a5157)}, {"Other", juce::Colour(0xff30353a)}})
    cs.set(name, col);
  code->setColourScheme(cs);
  addChildComponent(*code);
  doc.replaceAllContent(juce::String::fromUTF8(proc.engine.code().c_str()));
  doc.clearUndoHistory();
  doc.addListener(this);
  eval.setTooltip(U("swap in your code on the next bar (Ctrl/Cmd+Enter) — mistakes are reported and the old code keeps playing"));
  eval.setColour(juce::TextButton::buttonOnColourId, ACC);
  eval.onClick = [this] { evaluate(); };
  addChildComponent(eval);
  log.setMultiLine(true); log.setReadOnly(true); log.setFont(look.mono(12.f)); log.setScrollbarsShown(true); log.setCaretVisible(false);
  addChildComponent(log);

  lastPreset = juce::String::fromUTF8(proc.engine.presetName().c_str());
  showGenre(genre);
  setResizable(true, true);
  setResizeLimits(1000, 640, 2600, 1800);
  setSize(1240, 820);
  // PATCH / MIXER: the right-hand panel shows the cables (the inserts) or the mixing desk
  mixer = std::make_unique<MixerPanel>(proc.engine);
  mixer->font = [this](float h, bool b) { return look.ui(h, b); };
  addChildComponent(*mixer);
  for (auto* b : {&patchTab, &mixTab}) { b->setColour(juce::TextButton::buttonOnColourId, FG); addAndMakeVisible(b); }
  patchTab.setTooltip(U("PATCH — the cables: which voice goes through which effect (the inserts)"));
  mixTab.setTooltip(U("MIXER — a channel strip per voice: level, pan, mute, solo, sends to ROOM and ECHO, and the master fader  (M)"));
  patchTab.onClick = [this] { setDesk(false); };
  mixTab.onClick = [this] { setDesk(true); };
  setDesk(appData().getChildFile("mixer").existsAsFile());
  setView(juce::File(appData().getChildFile("full")).existsAsFile());
  setWantsKeyboardFocus(true);
  learn.font = look.ui(10.5f, true);
  for (int m = 0; m < knobs.size(); m++) learn.targets.push_back({knobs[m], m});
  learn.targets.push_back({&brk, DrisProcessor::T_BREAK});
  for (int i = 0; i < scenes.size(); i++) learn.targets.push_back({scenes[i], DrisProcessor::T_SCENE + i});
  learn.targets.push_back({&chain, DrisProcessor::T_CHAIN});
  if (proc.isStandalone()) learn.targets.push_back({&play, DrisProcessor::T_PLAY});
  startTimerHz(30);
  if (standalone && !appData().getChildFile("seen").existsAsFile()) { appData().getChildFile("seen").create(); showOverlay(true); }
}

DrisEditor::~DrisEditor() { doc.removeListener(this); setLookAndFeel(nullptr); }

// ───────── actions ─────────
void DrisEditor::showGenre(const juce::String& g) {
  genre = g;
  for (auto* b : genreBtns) b->setToggleState(b->getComponentID() == g, juce::dontSendNotification);
  presetBtns.clear();
  const auto& ps = proc.engine.presets();
  for (size_t i = 0; i < ps.size(); i++) {
    if (juce::String(ps[i].str("genre")) != g) continue;
    auto* b = presetBtns.add(new juce::TextButton(juce::String::fromUTF8(ps[i].str("name").c_str())));
    b->setColour(juce::TextButton::buttonOnColourId, FG);
    b->onClick = [this, i] { loadPatch(proc.engine.presets()[i]); };
    b->setToggleState(b->getButtonText() == lastPreset, juce::dontSendNotification);
    addAndMakeVisible(b);
  }
  resized();
}

void DrisEditor::loadPatch(const Json& p) {
  proc.loadPatch(p);
  doc.replaceAllContent(juce::String::fromUTF8(p.str("code").c_str()));
  doc.clearUndoHistory();
  edited_ = false;
  lastPreset = juce::String::fromUTF8(p.str("name").c_str());
  if (proc.isStandalone() && !proc.engine.playing) proc.engine.play();
}

void DrisEditor::pickSource(const juce::String& kind, int seed) {
  SampleRef s = makeSource(kind.toStdString(), seed, {});
  proc.engine.post([s](Engine& e) { e.setSample(s); });
}

void DrisEditor::evaluate() {
  const std::string err = proc.engine.evaluate(doc.getAllContent().toStdString());
  if (!err.empty()) addLog(U("✗ ") + juce::String::fromUTF8(err.c_str()) + U("  — the old code keeps playing"), 2);
  else { edited_ = false; if (proc.isStandalone() && !proc.engine.playing) proc.engine.play(); }
}

void DrisEditor::setLearning(bool on) {
  learn.setVisible(on);
  if (on) learn.toFront(false);
  midiBtn.setToggleState(on, juce::dontSendNotification);
  if (!on) proc.learnTarget = -1;
  addLog(on ? U("MIDI LEARN: click a knob, scene or button, then move a control on your controller. Right-click forgets.") : U("MIDI LEARN off. Mappings saved."), on ? 0 : 3);
}

namespace drisui {
int LearnLayer::targetAt(juce::Point<int> p) const {
  for (auto& [c, t] : targets)
    if (c->isShowing() && getLocalArea(c->getParentComponent(), c->getBounds()).expanded(3).contains(p)) return t;
  return -1;
}
void LearnLayer::paint(juce::Graphics& g) {
  const int a = armed ? armed() : -1;
  g.setFont(font);
  for (auto& [c, t] : targets) {
    if (!c->isShowing()) continue;
    auto r = getLocalArea(c->getParentComponent(), c->getBounds()).toFloat().expanded(3.f);
    const bool on = t == a;
    if (on) {  // armed: breathes, like the web's next-step hint
      const float k = 0.5f + 0.5f * std::sin(float(juce::Time::getMillisecondCounter()) * 0.0024f);
      g.setColour(ACC.withAlpha(0.10f + 0.12f * k)); g.fillRoundedRectangle(r, 5.f);
    }
    g.setColour(ACC.withAlpha(on ? 0.95f : 0.45f)); g.drawRoundedRectangle(r, 5.f, on ? 1.6f : 1.f);
    const auto m = mapping ? mapping(t) : juce::String();
    if (m.isNotEmpty()) {
      auto tag = r.withHeight(14.f).withY(r.getY() - 7.f).withTrimmedLeft(r.getWidth() - float(font.getStringWidth(m)) - 14.f).withTrimmedRight(4.f);
      g.setColour(ACC); g.fillRoundedRectangle(tag, 3.f);
      g.setColour(ON_ACC); g.drawText(m, tag, juce::Justification::centred);
    }
  }
}
void LearnLayer::mouseDown(const juce::MouseEvent& e) {
  const int t = targetAt(e.getPosition());
  if (t < 0) return;
  if (e.mods.isPopupMenu()) { if (onForget) onForget(t); } else if (onArm) onArm(t);
  repaint();
}
}  // namespace drisui

namespace drisui {
// the verbs of src/lang.js (VERBS)
static bool isVerb(const juce::String& w) {
  static const juce::StringArray v{"seq", "p", "hit", "chords", "slices", "set", "mix", "source", "rule", "mutate", "every", "bar",
                                   "noise", "play", "synth", "tone", "radio", "say", "bpm", "tempo", "beat", "wait", "loop",
                                   "rand", "choose", "prob", "euclidean", "sine", "log"};
  return v.contains(w);
}
int NoktTokeniser::readNextToken(juce::CodeDocument::Iterator& it) {
  it.skipWhitespace();
  const auto c = it.peekNextChar();
  if (c == 0) return Other;
  if (c == '/') {
    it.skip();
    if (it.peekNextChar() == '/') { it.skipToEndOfLine(); return Comment; }
    return Other;
  }
  if (c == '\'' || c == '"' || c == '`') {
    it.skip();
    for (juce::juce_wchar d; (d = it.peekNextChar()) != 0;) { it.skip(); if (d == '\\') { it.skip(); continue; } if (d == c || d == '\n') break; }
    return String;
  }
  if (juce::CharacterFunctions::isDigit(c)) { while (juce::CharacterFunctions::isDigit(it.peekNextChar()) || it.peekNextChar() == '.') it.skip(); return Number; }
  if (juce::CharacterFunctions::isLetter(c) || c == '_') {
    juce::String w;
    while (juce::CharacterFunctions::isLetterOrDigit(it.peekNextChar()) || it.peekNextChar() == '_') w += juce::String::charToString(it.nextChar());
    return isVerb(w) ? Verb : Other;
  }
  it.skip();
  return Other;
}
}  // namespace drisui

void DrisEditor::togglePlay() { if (proc.engine.playing) proc.engine.stop(); else proc.engine.play(); }

void DrisEditor::toggleRec() {
  if (proc.isRecording()) {
    const auto f = proc.stopRecording();
    addLog(U("● saved ") + f.getFileName() + " (" + juce::String(f.getSize() / 1048576.0, 1) + U(" MB) — click here to show it"), 1);
  } else {
    auto f = DrisProcessor::userFolder().getNonexistentChildFile("NOKT-" + juce::Time::getCurrentTime().formatted("%Y-%m-%d-%H%M"), ".wav");
    if (proc.startRecording(f)) { addLog(U("● recording to ") + f.getFileName(), 2); if (proc.isStandalone() && !proc.engine.playing) proc.engine.play(); }
    else addLog(U("✗ can't record to ") + f.getFullPathName(), 2);
  }
}

void DrisEditor::tap() {
  const double now = juce::Time::getMillisecondCounterHiRes() / 1000.0;
  if (!taps_.empty() && now - taps_.back() > 2.0) taps_.clear();
  taps_.push_back(now);
  if (taps_.size() > 5) taps_.erase(taps_.begin());
  if (taps_.size() >= 3) {
    const double avg = (taps_.back() - taps_.front()) / double(taps_.size() - 1);
    bpm.setValue(juce::jlimit(40.0, 240.0, std::round(60.0 / avg)), juce::sendNotificationSync);
  }
}

void DrisEditor::sceneAction(int i, bool shift) {
  auto& e = proc.engine;
  if (shift || !e.sceneFilled[i]) e.saveScene(i);
  else e.launchScene(i);
}

void DrisEditor::openFile() {
  chooser = std::make_unique<juce::FileChooser>("Open a patch", DrisProcessor::userFolder(), "*.dris;*.json");
  chooser->launchAsync(juce::FileBrowserComponent::openMode | juce::FileBrowserComponent::canSelectFiles, [this](const juce::FileChooser& fc) {
    auto f = fc.getResult(); if (!f.existsAsFile()) return;
    juce::String err;
    if (!proc.openPatchFile(f, err)) addLog(U("✗ ") + err, 2);
    else { lastPreset = {}; edited_ = false; addLog("opened " + f.getFileName(), 1); }
  });
}

void DrisEditor::saveFile() {
  const juce::String name = juce::String::fromUTF8(proc.engine.presetName().c_str()).replaceCharacters(" ./#", "--_-");
  chooser = std::make_unique<juce::FileChooser>("Save the patch", DrisProcessor::userFolder().getChildFile(name + ".dris"), "*.dris");
  chooser->launchAsync(juce::FileBrowserComponent::saveMode | juce::FileBrowserComponent::warnAboutOverwriting, [this](const juce::FileChooser& fc) {
    auto f = fc.getResult(); if (f == juce::File()) return;
    if (!f.hasFileExtension("dris")) f = f.withFileExtension("dris");
    addLog(proc.savePatchFile(f) ? "saved " + f.getFileName() : U("✗ couldn't save ") + f.getFullPathName(), 1);
  });
}

void DrisEditor::setView(bool full) {
  full_ = full;
  view.setButtonText(full ? "SIMPLE" : "FULL");
  code->setVisible(full); eval.setVisible(full); log.setVisible(full);
  auto flag = appData().getChildFile("full");
  if (full) flag.create(); else flag.deleteFile();
  resized(); repaint();
}

void DrisEditor::setDesk(bool m) {
  desk_ = m;
  mixer->setVisible(m);
  resized();
  patchTab.setToggleState(!m, juce::dontSendNotification);
  mixTab.setToggleState(m, juce::dontSendNotification);
  auto flag = appData().getChildFile("mixer");
  if (m) flag.create(); else flag.deleteFile();
  repaint();
}

void DrisEditor::showOverlay(bool welcome) {
  overlay = std::make_unique<Overlay>();
  overlay->title = welcome ? "WELCOME TO NOKT" : "HOW NOKT WORKS";
  overlay->lines = {
      "NOKT turns one sound (rain, birds, surf, a piano, your own recording) into a whole piece of music that keeps moving.",
      "#1  CHOOSE",
      "Pick a STYLE, then a preset. Or press RANDOMIZE for something nobody has heard before.",
      "#2  SHAPE",
      U("Turn MOOD · DENSITY · SPACE · CHAOS. The middle is the sound as designed; double-click a knob to go back."),
      "#3  PERFORM",
      U("Click an empty scene (A–D) to save the moment, click it again later to return on the next bar. CHAIN plays your scenes for you. BREAK drops the drums."),
      "#4  KEEP IT",
      U("● REC records everything you hear (with MIC IN: your voice too). EXPORT LOOP makes a perfect loop of 4–32 bars. TAKE turns your voice into the sound. All land in Music/NOKT. SAVE keeps the whole thing as a .dris file."),
      "#5  GO DEEPER",
      "FULL shows the code: the score of the piece, in plain lines like seq('HIT', 'x . x .'). Change a line and press Ctrl/Cmd+Enter.",
      U("~Keys: Space play · R random · B break · 1–4 scenes · V simple/full · M mixer · Ctrl+S save · Ctrl+O open · ? this card"),
  };
  overlay->close.setButtonText(welcome ? "LET'S GO" : "CLOSE");
  overlay->onClose = [this] { overlay.reset(); grabKeyboardFocus(); };
  addAndMakeVisible(*overlay);
  overlay->setBounds(getLocalBounds());
  overlay->grabKeyboardFocus();
}

bool DrisEditor::keyPressed(const juce::KeyPress& k) {
  const auto mods = k.getModifiers();
  const bool cmd = mods.isCommandDown() || mods.isCtrlDown();
  if (k.getKeyCode() == juce::KeyPress::returnKey && cmd) { evaluate(); return true; }
  if (overlay && (k.getKeyCode() == juce::KeyPress::escapeKey || k.getKeyCode() == juce::KeyPress::returnKey)) { overlay.reset(); return true; }
  if (cmd && k.getKeyCode() == 'S') { saveFile(); return true; }
  if (cmd && k.getKeyCode() == 'O') { openFile(); return true; }
  if (cmd || (code->hasKeyboardFocus(true) && code->isVisible())) return false;
  const auto c = k.getTextCharacter();
  if (k.getKeyCode() == juce::KeyPress::spaceKey && proc.isStandalone()) { togglePlay(); return true; }
  if (c == 'r' || c == 'R') { random.triggerClick(); return true; }
  if (c == 'b' || c == 'B') { brk.triggerClick(); return true; }
  if (c == 'v' || c == 'V') { setView(!full_); return true; }
  if (c == 'm' || c == 'M') { setDesk(!desk_); return true; }
  if (c == '?' || c == '/') { showOverlay(false); return true; }
  if (c >= '1' && c <= '4') { sceneAction(c - '1', mods.isShiftDown()); return true; }
  return false;
}

void DrisEditor::addLog(const juce::String& s, int kind) {
  status = s; statusKind = kind;
  log.moveCaretToEnd();
  log.setColour(juce::TextEditor::textColourId, kind == 2 ? ACC : kind == 1 ? OK : kind == 3 ? DIM : FG);
  log.insertTextAtCaret(s + "\n");
  if (log.getTotalNumChars() > 30000) { log.setText(log.getText().getLastCharacters(15000)); log.moveCaretToEnd(); }
}

void DrisEditor::timerCallback() {
  auto& e = proc.engine;
  if (!focused_ && isShowing()) { focused_ = true; if (overlay) overlay->grabKeyboardFocus(); else grabKeyboardFocus(); }
  for (auto& l : e.takeLog()) addLog(juce::String::fromUTF8(l.text.c_str()), l.kind);
  if (learn.isVisible()) {
    const int lc = proc.learnedCode.load();
    if (lc >= 0 && lc != learnedSeen_) {
      learnedSeen_ = lc;
      addLog(U("MIDI: ") + (lc < 128 ? "CC " + juce::String(lc) : juce::MidiMessage::getMidiNoteName(lc - 128, true, true, 3)) + U(" mapped. Click another control, or MIDI to finish"), 1);
    }
    learn.repaint();
  }
  const juce::String pn = juce::String::fromUTF8(e.presetName().c_str());
  if (pn != lastPreset) {
    lastPreset = pn;
    if (!edited_) { doc.replaceAllContent(juce::String::fromUTF8(e.code().c_str())); doc.clearUndoHistory(); edited_ = false; }
    for (auto* b : presetBtns) b->setToggleState(b->getButtonText() == pn, juce::dontSendNotification);
  }
  play.setButtonText(e.playing ? "STOP" : "PLAY");
  play.setToggleState(e.playing, juce::dontSendNotification);
  play.setColour(juce::TextButton::buttonOnColourId, FG);
  const bool r = proc.isRecording();
  rec.setToggleState(r, juce::dontSendNotification);
  if (r) { const int s = int(proc.recordedSeconds()); rec.setButtonText("REC " + juce::String(s / 60) + ":" + juce::String(s % 60).paddedLeft('0', 2)); }
  else rec.setButtonText("REC");
  micIn.setToggleState(proc.micLive.load(), juce::dontSendNotification);
  {
    const float lv = proc.micLevel.load();
    micIn.setButtonText(proc.micLive.load() ? (lv > 0.9f ? "MIC IN !" : "MIC IN") : "MIC IN");
  }
  if (proc.isTaking()) {
    const double s = proc.takeSeconds();
    take.setToggleState(true, juce::dontSendNotification);
    take.setButtonText("TAKE " + juce::String(s, 1) + "s");
    if (s >= 29.9) take.triggerClick();
  } else { take.setToggleState(false, juce::dontSendNotification); take.setButtonText("TAKE"); }
  if (!bpm.isMouseButtonDown()) bpm.setValue(e.bpm.load(), juce::dontSendNotification);
  const int ch = e.chainBars.load();
  chain.setButtonText(ch ? "CHAIN " + juce::String(ch) : "CHAIN OFF");
  chain.setToggleState(ch > 0, juce::dontSendNotification);
  const int cur = e.sceneCur.load(), q = e.sceneQueued.load();
  const bool blink = (juce::Time::getMillisecondCounter() / 250) % 2;
  for (int i = 0; i < 4; i++) {
    auto* b = scenes[i];
    const bool filled = e.sceneFilled[i];
    b->setColour(juce::TextButton::buttonOnColourId, i == cur ? ACC : FAINT);
    b->setToggleState(filled && (i == cur || (i == q && blink)) , juce::dontSendNotification);
    b->setColour(juce::TextButton::textColourOffId, filled ? FG : FAINT);
  }
  for (int i = 0; i < N_COUNT; i++) {
    const uint32_t f = e.flash[i];
    if (f != lastFlash_[i]) { lastFlash_[i] = f; flashLvl_[i] = 1; } else flashLvl_[i] *= 0.8f;
  }
  if (desk_) mixer->refresh();
  repaint(topArea); repaint(scopeArea); repaint(graphArea); repaint(statusArea); repaint(performArea); repaint(soundArea);
}

// ───────── drawing ─────────
void DrisEditor::section(juce::Graphics& g, juce::Rectangle<int> r, const char* title, const char* sub) {
  g.setColour(LINE); g.drawHorizontalLine(r.getY(), float(r.getX()), float(r.getRight()));
  g.setColour(ACC); g.setFont(look.ui(11.f, true));
  const int w = int(juce::GlyphArrangement::getStringWidth(look.ui(11.f, true), title)) + 12;
  g.drawText(title, r.getX(), r.getY() + 4, w, 14, juce::Justification::centredLeft);
  g.setColour(DIM); g.setFont(look.ui(11.f));
  g.drawText(U(sub), r.getX() + w, r.getY() + 4, r.getWidth() - w, 14, juce::Justification::centredLeft);
}

void DrisEditor::paintScope(juce::Graphics& g, juce::Rectangle<int> r) {
  g.setColour(FG); g.fillRect(r);
  g.setColour(LINE); g.drawRect(r);
  g.setColour(juce::Colour(0xff3b4147)); g.drawHorizontalLine(r.getCentreY(), float(r.getX()), float(r.getRight()));
  auto& e = proc.engine;
  const int w = e.scopeW.load(std::memory_order_relaxed), N = Engine::kScope, span = 1024;
  int start = (w - span - 512 + N) & (N - 1);
  for (int k = 0; k < 512; k++) {  // find a rising zero crossing so the picture holds still
    const int i = (start + k) & (N - 1), j = (i + 1) & (N - 1);
    if (e.scope[i] <= 0 && e.scope[j] > 0) { start = i; break; }
  }
  juce::Path p;
  const float h = r.getHeight() * 0.45f;
  for (int k = 0; k < span; k += 2) {
    const float x = r.getX() + float(k) / span * r.getWidth(), y = r.getCentreY() - juce::jlimit(-1.f, 1.f, e.scope[(start + k) & (N - 1)]) * h;
    if (k == 0) p.startNewSubPath(x, y); else p.lineTo(x, y);
  }
  glowStroke(g, p, ACC, 1.6f);
  g.setColour(ACC); g.strokePath(p, juce::PathStrokeType(1.4f));
  // level meter along the bottom
  const float l = juce::jmin(1.f, e.meterL.load()), rr = juce::jmin(1.f, e.meterR.load());
  auto m = r.removeFromBottom(6).reduced(1, 1).toFloat();
  g.setColour(l > 0.96f ? ACC : OK.withAlpha(0.8f)); g.fillRect(m.withWidth(m.getWidth() * l).removeFromTop(2));
  g.setColour(rr > 0.96f ? ACC : OK.withAlpha(0.8f)); g.fillRect(m.withWidth(m.getWidth() * rr).removeFromBottom(2));
}

void DrisEditor::paintGraph(juce::Graphics& g, juce::Rectangle<int> r) {
  g.setColour(BTN); g.fillRect(r);
  g.setColour(LINE); g.drawRect(r);
  const float bw = 78, bh = 22;
  auto pos = [&](int id) {
    const int col = id < N_FX0 ? 0 : id < N_OUT ? 1 : 2;
    const int row = id < N_FX0 ? id : id < N_OUT ? id - N_FX0 : 0;
    const int rows = col == 0 ? N_FX0 : col == 1 ? FX_COUNT : 1;
    const float x = r.getX() + 16 + col * (r.getWidth() - 32 - bw) / 2.f;
    const float y = r.getY() + (row + 0.5f) * r.getHeight() / float(rows);
    return juce::Rectangle<float>(x, y - bh / 2, bw, bh);
  };
  for (auto [a, b] : proc.engine.cables()) {
    auto A = pos(a), B = pos(b);
    juce::Path pth;
    const bool sameCol = (a >= N_FX0 && a < N_OUT && b >= N_FX0 && b < N_OUT);
    if (sameCol) { auto p0 = A.getCentre().withX(A.getRight()), p1 = B.getCentre().withX(B.getRight()); pth.startNewSubPath(p0); pth.cubicTo(p0.translated(34, 0), p1.translated(34, 0), p1); }
    else { auto p0 = A.getCentre().withX(A.getRight()), p1 = B.getCentre().withX(B.getX()); const float dx = (p1.x - p0.x) * 0.5f; pth.startNewSubPath(p0); pth.cubicTo(p0.translated(dx, 0), p1.translated(-dx, 0), p1); }
    const float lit = juce::jmax(flashLvl_[a], 0.f);
    g.setColour(FAINT.interpolatedWith(ACC, lit)); g.strokePath(pth, juce::PathStrokeType(1.3f + lit));
  }
  for (int id = 0; id < N_COUNT; id++) {
    auto box = pos(id);
    g.setColour(PANEL); g.fillRoundedRectangle(box, 3.f);
    g.setColour(ACC.withAlpha(flashLvl_[id] * 0.85f)); g.fillRoundedRectangle(box, 3.f);
    g.setColour(id == N_OUT ? FG : id < N_FX0 ? FG : DIM); g.drawRect(box, 1.f);
    g.setFont(look.ui(11.f, true)); g.setColour(FG);
    g.drawText(nodeName(id), box, juce::Justification::centred);
  }
}

void DrisEditor::paint(juce::Graphics& g) {
  g.fillAll(BG);
  auto& e = proc.engine;
  // top bar
  g.setColour(PANEL); g.fillRect(topArea);
  g.setColour(LINE); g.drawHorizontalLine(topArea.getBottom(), 0, float(getWidth()));
  {  // logo: the NOKT wordmark (brand/build.cjs renders it at 4× for a crisp downscale)
    static const juce::Image logo = juce::ImageCache::getFromMemory(BinaryData::logo_png, BinaryData::logo_pngSize);
    const float h = 17.f * 1.16f, w = h * logo.getWidth() / juce::jmax(1, logo.getHeight());
    g.setImageResamplingQuality(juce::Graphics::highResamplingQuality);
    g.drawImage(logo, juce::Rectangle<float>(topArea.getX() + 16.f, topArea.getCentreY() - h / 2, w, h), juce::RectanglePlacement::centred);
  }
  // steps + bar
  if (!stepsArea.isEmpty()) {
    const int s16 = e.step16.load();
    const float cw = stepsArea.getWidth() / 16.f;
    for (int i = 0; i < 16; i++) {
      auto c = juce::Rectangle<float>(stepsArea.getX() + i * cw + 1, float(stepsArea.getY() + 8), cw - 3, float(stepsArea.getHeight() - 16));
      const bool lit = e.playing && i == s16;
      if (lit) { g.setColour(ACC.withAlpha(0.18f)); g.fillRoundedRectangle(c.expanded(3.f), 4.f); }
      g.setColour(lit ? ACC : i % 4 == 0 ? FAINT : LINE);
      g.fillRoundedRectangle(c, 2.f);
    }
    g.setFont(look.ui(12.f, true)); g.setColour(DIM);
    juce::String st = "BAR " + juce::String(e.bar.load() + 1).paddedLeft('0', 3);
    if (!proc.isStandalone()) st << (proc.hostPlaying ? U("  · HOST SYNC") : U("  · press play in your DAW"));
    g.drawText(st, stepsArea.getRight() + 10, stepsArea.getY(), 220, stepsArea.getHeight(), juce::Justification::centredLeft);
  }
  // sections
  section(g, styleArea, "STYLE", "pick a style, then a preset — or RANDOMIZE");
  if (desk_) section(g, soundArea.withHeight(20), "MIXER", "level · pan · mute/solo · sends to ROOM and ECHO · the cables are the inserts");
  else {
    section(g, soundArea, "SOUND", "the middle is the sound as designed · double-click to reset");
    section(g, performArea, "PERFORM", "scenes switch on the next bar · right-click clears");
  }
  section(g, sourceArea, "SOURCE", "the one sound every voice is carved from");
  {
    auto nowR = styleArea.withHeight(18).withTrimmedLeft(styleArea.getWidth() / 2);
    g.setFont(look.ui(11.f, true)); g.setColour(FG);
    g.drawText("NOW  " + juce::String::fromUTF8(e.presetName().c_str()) + U("   ·   ") + juce::String::fromUTF8(e.sourceName().c_str()), nowR.translated(0, 2), juce::Justification::centredRight);
  }
  // knob names
  for (int m = 0; m < knobs.size(); m++) {
    auto kb = knobs[m]->getBounds();
    g.setColour(FG); g.setFont(look.ui(14.f, true));
    g.drawText(kMacroNames[m], kb.getX(), kb.getBottom() - 4, kb.getWidth(), 18, juce::Justification::centred);
    g.setColour(DIM); g.setFont(look.ui(11.f));
    g.drawText(U(kRanges[m]), kb.getX(), kb.getBottom() + 13, kb.getWidth(), 14, juce::Justification::centred);
  }
  {  // a short how-to in the free space under EXPORT LOOP
    auto h = performArea.withTrimmedTop(26 + 50 + 10 + 34 + 18);
    if (h.getHeight() > 60) {
      g.setFont(look.ui(12.f));
      const char* hints[] = {"click an empty scene to save the moment", "click a saved one: it comes back on the next bar",
                            "CHAIN plays your scenes for you, with breaths", "EXPORT LOOP: a perfect loop  ·  REC: everything you play"};
      for (auto* t : hints) {
        if (h.getHeight() < 18) break;
        g.setColour(DIM); g.drawText(U(t), h.removeFromTop(20), juce::Justification::centredLeft);
      }
    }
  }
  if (!desk_) { paintScope(g, scopeArea); paintGraph(g, graphArea); }
  if (full_) section(g, codeArea, "CODE", "the score — change a line, then Ctrl/Cmd+Enter · it swaps on the next bar");
  // status line
  g.setColour(PANEL); g.fillRect(statusArea);
  g.setColour(LINE); g.drawHorizontalLine(statusArea.getY(), 0, float(getWidth()));
  g.setFont(look.ui(12.f)); g.setColour(statusKind == 2 ? ACC : statusKind == 1 ? OK : statusKind == 3 ? DIM : FG);
  g.drawText(status, statusArea.reduced(14, 0), juce::Justification::centredLeft);
}

void DrisEditor::resized() {
  auto r = getLocalBounds();
  topArea = r.removeFromTop(54);
  statusArea = r.removeFromBottom(26);
  if (overlay) overlay->setBounds(getLocalBounds());
  learn.setBounds(getLocalBounds());
  {
    auto t = topArea.reduced(14, 10);
    t.removeFromLeft(150);
    play.setBounds(t.removeFromLeft(play.isVisible() ? 96 : 0)); if (play.isVisible()) t.removeFromLeft(6);
    rec.setBounds(t.removeFromLeft(104)); t.removeFromLeft(6);
    if (micIn.isVisible()) { micIn.setBounds(t.removeFromLeft(86)); } t.removeFromLeft(14);
    bpm.setBounds(t.removeFromLeft(120)); t.removeFromLeft(4);
    tapBtn.setBounds(t.removeFromLeft(tapBtn.isVisible() ? 54 : 0)); t.removeFromLeft(18);
    help.setBounds(t.removeFromRight(34)); t.removeFromRight(6);
    if (audio.isVisible()) { audio.setBounds(t.removeFromRight(76)); t.removeFromRight(6); }
    midiBtn.setBounds(t.removeFromRight(62)); t.removeFromRight(6);
    save.setBounds(t.removeFromRight(70)); t.removeFromRight(6);
    open.setBounds(t.removeFromRight(70)); t.removeFromRight(14);
    view.setBounds(t.removeFromRight(86)); t.removeFromRight(14);
    stepsArea = t.removeFromLeft(juce::jmin(260, juce::jmax(0, t.getWidth() - 230)));
  }
  r.reduce(14, 0);
  // style
  styleArea = r.removeFromTop(96);
  {
    auto s = styleArea.withTrimmedTop(24);
    auto row = s.removeFromTop(34);
    const int n = juce::jmax(1, genreBtns.size()), gw = juce::jlimit(84, 128, (row.getWidth() - 138 - 6 * n) / n);
    for (auto* b : genreBtns) { b->setBounds(row.removeFromLeft(gw)); row.removeFromLeft(6); }
    row.removeFromLeft(10);
    random.setBounds(row.removeFromLeft(128));
    s.removeFromTop(6);
    row = s.removeFromTop(30);
    for (auto* b : presetBtns) { b->setBounds(row.removeFromLeft(186)); row.removeFromLeft(6); }
  }
  r.removeFromTop(8);
  // body: left = sound + perform, right = scope + patch
  const int bodyH = full_ ? 330 : juce::jmax(330, r.getHeight() - 90);
  auto body = r.removeFromTop(bodyH);
  const auto fullBody = body;
  auto left = body.removeFromLeft(juce::jmin(620, body.getWidth() / 2 + 40));
  body.removeFromLeft(16);
  const int knobH = full_ ? 150 : juce::jlimit(150, 240, bodyH - 190);
  soundArea = left.removeFromTop(24 + knobH + 30);
  {
    auto k = soundArea.withTrimmedTop(24).withTrimmedBottom(30);
    const int w = k.getWidth() / 4;
    for (auto* s : knobs) s->setBounds(k.removeFromLeft(w).reduced(6, 0));
  }
  left.removeFromTop(6);
  performArea = left;
  {
    auto p = performArea.withTrimmedTop(26);
    auto row = p.removeFromTop(50);
    brk.setBounds(row.removeFromLeft(150)); row.removeFromLeft(12);
    for (auto* s : scenes) { s->setBounds(row.removeFromLeft(62)); row.removeFromLeft(6); }
    row.removeFromLeft(6);
    chain.setBounds(row.removeFromLeft(juce::jmax(100, row.getWidth())));
    p.removeFromTop(10);
    row = p.removeFromTop(34);
    render.setBounds(row.removeFromLeft(150)); row.removeFromLeft(6);
    renderBars.setBounds(row.removeFromLeft(110));
  }
  tabArea = body.removeFromTop(28);
  {
    auto t = tabArea.withTrimmedBottom(4);
    patchTab.setBounds(t.removeFromLeft(96)); t.removeFromLeft(4);
    mixTab.setBounds(t.removeFromLeft(96));
  }
  deskArea = body;
  if (mixer) mixer->setBounds(fullBody.withTrimmedTop(28));  // the console takes the whole width
  scopeArea = body.removeFromTop(juce::jmin(150, body.getHeight() / 3));
  body.removeFromTop(10);
  graphArea = body;
  r.removeFromTop(10);
  // source
  sourceArea = r.removeFromTop(64);
  {
    auto s = sourceArea.withTrimmedTop(24).removeFromTop(32);
    auto tail = s.removeFromRight(take.isVisible() ? 362 : 276);
    variation.setBounds(tail.removeFromLeft(120)); tail.removeFromLeft(6);
    if (take.isVisible()) { take.setBounds(tail.removeFromLeft(80)); tail.removeFromLeft(6); }
    loadFile.setBounds(tail);
    s.removeFromRight(10);
    const float w = s.getWidth() / float(juce::jmax(1, srcBtns.size()));
    for (int i = 0; i < srcBtns.size(); i++) srcBtns[i]->setBounds(s.getX() + int(i * w), s.getY(), int(w) - 4, s.getHeight());
  }
  // code (FULL)
  codeArea = full_ ? r.withTrimmedTop(6) : juce::Rectangle<int>();
  if (full_) {
    auto c = codeArea.withTrimmedTop(24).withTrimmedBottom(8);
    auto lg = c.removeFromRight(juce::jmax(300, c.getWidth() / 3));
    auto bar = c.removeFromBottom(36);
    eval.setBounds(bar.removeFromRight(240).withTrimmedTop(6));
    code->setBounds(c.withTrimmedRight(10));
    log.setBounds(lg);
  }
}
