#include "PluginEditor.h"

using namespace dris;

namespace {
const juce::Colour BG(0xff0a0a0a), FG(0xffeaeaea), DIM(0xff6b6b6b), ACC(0xffff3b1f), LINE(0xff2a2a2a), OK(0xff7dff8a);
juce::Font mono(float h, bool bold = false) { return juce::Font(juce::FontOptions(juce::Font::getDefaultMonospacedFontName(), h, bold ? juce::Font::bold : juce::Font::plain)); }
const char* kTips[M_COUNT] = {"dark <> bright", "sparse <> busy", "dry <> huge", "calm <> broken"};
}  // namespace

DrisEditor::DrisEditor(DrisProcessor& p) : AudioProcessorEditor(p), proc(p) {
  lnf.setColour(juce::TextButton::buttonColourId, BG);
  lnf.setColour(juce::TextButton::buttonOnColourId, ACC);
  lnf.setColour(juce::TextButton::textColourOffId, FG);
  lnf.setColour(juce::TextButton::textColourOnId, BG);
  lnf.setColour(juce::ComboBox::outlineColourId, LINE);
  lnf.setColour(juce::Slider::rotarySliderFillColourId, ACC);
  lnf.setColour(juce::Slider::rotarySliderOutlineColourId, LINE);
  lnf.setColour(juce::Slider::thumbColourId, FG);
  lnf.setColour(juce::Slider::textBoxTextColourId, FG);
  lnf.setColour(juce::Slider::textBoxOutlineColourId, juce::Colours::transparentBlack);
  lnf.setColour(juce::TextEditor::backgroundColourId, BG);
  lnf.setColour(juce::TextEditor::textColourId, FG);
  lnf.setColour(juce::TextEditor::outlineColourId, LINE);
  lnf.setColour(juce::ComboBox::backgroundColourId, BG);
  lnf.setColour(juce::ComboBox::textColourId, FG);
  lnf.setColour(juce::PopupMenu::backgroundColourId, BG);
  lnf.setColour(juce::CodeEditorComponent::backgroundColourId, juce::Colour(0xff050505));
  lnf.setColour(juce::CodeEditorComponent::defaultTextColourId, FG);
  lnf.setColour(juce::CodeEditorComponent::lineNumberBackgroundId, BG);
  lnf.setColour(juce::CodeEditorComponent::lineNumberTextId, DIM);
  lnf.setColour(juce::CodeEditorComponent::highlightColourId, ACC.withAlpha(0.35f));
  lnf.setColour(juce::CaretComponent::caretColourId, ACC);
  lnf.setColour(juce::ScrollBar::thumbColourId, LINE);
  lnf.setColour(juce::ScrollBar::trackColourId, BG);
  lnf.setColour(juce::TooltipWindow::backgroundColourId, BG);
  lnf.setColour(juce::TooltipWindow::textColourId, FG);
  lnf.setDefaultSansSerifTypefaceName(juce::Font::getDefaultMonospacedFontName());
  setLookAndFeel(&lnf);

  for (auto* b : {&play, &random, &eval, &render, &brk, &variation, &loadFile, &help}) addAndMakeVisible(b);
  play.setVisible(proc.isStandalone());
  play.onClick = [this] {
    if (proc.engine.playing) proc.engine.stop(); else proc.engine.play();
  };
  random.setTooltip("a new patch in this style: source, chords, beat and melody written as code");
  random.onClick = [this] { loadPatch(proc.engine.randomPatch(genre.toStdString())); };
  eval.onClick = [this] { evaluate(); };
  brk.setClickingTogglesState(true);
  brk.setTooltip("BREAK: the drums drop out and the room opens — press again to bring them back (on the next bar)");
  brkAtt = std::make_unique<juce::AudioProcessorValueTreeState::ButtonAttachment>(proc.apvts, "BREAK", brk);
  render.onClick = [this] {
    const int bars = renderBars.getSelectedId();
    auto dir = juce::File::getSpecialLocation(juce::File::userMusicDirectory).getChildFile("DRIS LAB");
    dir.createDirectory();
    juce::String name = juce::String(proc.engine.presetName()).replaceCharacters(" ./#", "--_-") + "-" + juce::String(int(proc.engine.bpm.load())) + "bpm-" + juce::String(bars) + "bars";
    auto f = dir.getNonexistentChildFile(name, ".wav");
    render.setEnabled(false); render.setButtonText("RENDERING...");
    proc.renderToFile(bars, f, [this, f](bool ok, juce::String path) {
      render.setEnabled(true); render.setButtonText("RENDER");
      addLog(ok ? "⤓ rendered " + path : "✗ could not write " + path, ok ? 1 : 2);
      if (ok) f.revealToUser();
    });
  };
  renderBars.addItem("4 bars", 4); renderBars.addItem("8 bars", 8); renderBars.addItem("16 bars", 16); renderBars.addItem("32 bars", 32);
  renderBars.setSelectedId(8, juce::dontSendNotification);
  renderBars.onChange = [this] { render.setButtonText("RENDER"); };
  addAndMakeVisible(renderBars);
  render.setButtonText("RENDER");
  render.setTooltip("render the current patch offline to a 24-bit WAV in Music/DRIS LAB — drop it into your DAW or VNGRD");

  for (auto& g : proc.engine.genres()) {
    auto* b = genreBtns.add(new juce::TextButton(g));
    b->setClickingTogglesState(false);
    b->onClick = [this, g] { showGenre(g); };
    addAndMakeVisible(b);
  }
  for (int m = 0; m < M_COUNT; m++) {
    auto* s = knobs.add(new juce::Slider(juce::Slider::RotaryHorizontalVerticalDrag, juce::Slider::NoTextBox));
    s->setTooltip(kTips[m]);
    addAndMakeVisible(s);
    knobAtt.add(new juce::AudioProcessorValueTreeState::SliderAttachment(proc.apvts, kMacroNames[m], *s));
  }
  for (auto& k : sourceKinds()) {
    auto* b = srcBtns.add(new juce::TextButton(juce::String(k).toUpperCase()));
    b->onClick = [this, k] { seed_ = 1 + juce::Random::getSystemRandom().nextInt(9999); pickSource(k, seed_); };
    addAndMakeVisible(b);
  }
  variation.setTooltip("same kind of source, a new take of it");
  variation.onClick = [this] {
    juce::String cur = juce::String(proc.engine.sourceName()).upToFirstOccurrenceOf(" #", false, false).toLowerCase();
    if (!isSource(cur.toStdString())) cur = "rain";
    pickSource(cur, 1 + juce::Random::getSystemRandom().nextInt(9999));
  };
  loadFile.setTooltip("use your own sound (wav, aiff, flac, mp3 …) as the source");
  loadFile.onClick = [this] {
    chooser = std::make_unique<juce::FileChooser>("Pick a sound", juce::File(), "*.wav;*.aif;*.aiff;*.flac;*.mp3;*.ogg");
    chooser->launchAsync(juce::FileBrowserComponent::openMode | juce::FileBrowserComponent::canSelectFiles, [this](const juce::FileChooser& fc) {
      auto f = fc.getResult(); if (!f.existsAsFile()) return;
      juce::AudioFormatManager fm; fm.registerBasicFormats();
      std::unique_ptr<juce::AudioFormatReader> r(fm.createReaderFor(f));
      if (!r) { addLog("✗ can't read " + f.getFileName(), 2); return; }
      const int n = int(std::min<juce::int64>(r->lengthInSamples, juce::int64(r->sampleRate * 30)));
      juce::AudioBuffer<float> b(int(r->numChannels), n);
      r->read(&b, 0, n, 0, true, true);
      std::vector<float> mono(size_t(n), 0.f);
      for (int c = 0; c < b.getNumChannels(); c++) for (int i = 0; i < n; i++) mono[size_t(i)] += b.getSample(c, i) / b.getNumChannels();
      SampleRef s = makeFromAudio(mono, r->sampleRate, f.getFileNameWithoutExtension().toUpperCase().substring(0, 40).toStdString());
      proc.engine.post([s](Engine& e) { e.setSample(s); });
    });
  };
  help.onClick = [this] {
    addLog("HOW IT WORKS — one SOURCE is dug into four voices: HIT (the attacks), SUB (deep body), BAND (notes the source contains), GRAIN (tiny pieces).", 0);
    addLog("PAD plays the chords. The code below is the score: seq('HIT', 'x . x .') plays HIT on those steps; chords('Am9 Fmaj7') sets the harmony. EVAL swaps it on the next bar.", 0);
    addLog("In a DAW: press play in the host — DRIS follows its tempo. Automate MOOD DENSITY SPACE CHAOS BREAK. MIDI: C1 SUB · D1 HIT · E1 BAND · F#1 GRAIN · A#1 STUT · C3+ chord.", 0);
  };

  code = std::make_unique<juce::CodeEditorComponent>(doc, &tok);
  code->setFont(mono(14.f));
  code->setTabSize(2, true);
  juce::CodeEditorComponent::ColourScheme cs;
  for (auto [name, col] : std::initializer_list<std::pair<const char*, juce::Colour>>{
           {"Error", ACC}, {"Comment", DIM}, {"Keyword", ACC}, {"Operator", FG}, {"Identifier", FG}, {"Integer", OK},
           {"Float", OK}, {"String", juce::Colour(0xffffd27a)}, {"Bracket", FG}, {"Punctuation", FG}, {"Preprocessor Text", FG}})
    cs.set(name, col);
  code->setColourScheme(cs);
  addAndMakeVisible(*code);
  doc.replaceAllContent(juce::String::fromUTF8(proc.engine.code().c_str()));
  doc.addListener(this);
  edited_ = false;

  log.setMultiLine(true); log.setReadOnly(true); log.setFont(mono(12.f)); log.setScrollbarsShown(true);
  addAndMakeVisible(log);
  lastPreset = juce::String::fromUTF8(proc.engine.presetName().c_str());
  showGenre(genre);
  setResizable(true, true);
  setResizeLimits(900, 620, 2400, 1600);
  setSize(1180, 780);
  startTimerHz(30);
}

DrisEditor::~DrisEditor() { doc.removeListener(this); setLookAndFeel(nullptr); }

void DrisEditor::showGenre(const juce::String& g) {
  genre = g;
  for (auto* b : genreBtns) b->setToggleState(b->getButtonText() == g, juce::dontSendNotification);
  presetBtns.clear();
  const auto& ps = proc.engine.presets();
  for (size_t i = 0; i < ps.size(); i++) {
    if (juce::String(ps[i].str("genre")) != g) continue;
    auto* b = presetBtns.add(new juce::TextButton(juce::String::fromUTF8(ps[i].str("name").c_str())));
    b->onClick = [this, i] { loadPatch(proc.engine.presets()[i]); };
    addAndMakeVisible(b);
  }
  resized();
}

void DrisEditor::loadPatch(const Json& p) {
  proc.loadPatch(p);
  doc.replaceAllContent(juce::String::fromUTF8(p.str("code").c_str()));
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
  if (!err.empty()) addLog("✗ " + juce::String::fromUTF8(err.c_str()), 2);
  else { edited_ = false; if (proc.isStandalone() && !proc.engine.playing) proc.engine.play(); }
}

bool DrisEditor::keyPressed(const juce::KeyPress& k) {
  if (k.getKeyCode() == juce::KeyPress::returnKey && (k.getModifiers().isCommandDown() || k.getModifiers().isCtrlDown())) { evaluate(); return true; }
  return false;
}

void DrisEditor::addLog(const juce::String& s, int kind) {
  log.moveCaretToEnd();
  log.setColour(juce::TextEditor::textColourId, kind == 2 ? ACC : kind == 1 ? OK : kind == 3 ? DIM : FG);
  log.insertTextAtCaret(s + "\n");
  if (log.getTotalNumChars() > 20000) { log.setText(log.getText().getLastCharacters(12000)); log.moveCaretToEnd(); }
}

void DrisEditor::timerCallback() {
  for (auto& l : proc.engine.takeLog()) addLog(juce::String::fromUTF8(l.text.c_str()), l.kind);
  const juce::String pn = juce::String::fromUTF8(proc.engine.presetName().c_str());
  if (pn != lastPreset && !edited_) { lastPreset = pn; doc.replaceAllContent(juce::String::fromUTF8(proc.engine.code().c_str())); edited_ = false; }
  play.setButtonText(proc.engine.playing ? "STOP" : "PLAY");
  for (int i = 0; i < N_COUNT; i++) {
    const uint32_t f = proc.engine.flash[i];
    if (f != lastFlash_[i]) { lastFlash_[i] = f; flashLvl_[i] = 1; }
    else flashLvl_[i] *= 0.82f;
  }
  repaint();
}

void DrisEditor::paint(juce::Graphics& g) {
  g.fillAll(BG);
  auto r = getLocalBounds().reduced(14);
  g.setColour(FG); g.setFont(mono(22.f, true));
  g.drawText("DRIS LAB", r.removeFromTop(30).removeFromLeft(200), juce::Justification::centredLeft);
  g.setFont(mono(12.f));
  g.setColour(DIM);
  const auto& e = proc.engine;
  juce::String st = juce::String(e.bpm.load(), 1) + " BPM   BAR " + juce::String(e.bar.load() + 1).paddedLeft('0', 3) + "   " +
                    (proc.isStandalone() ? (e.playing ? "PLAYING" : "STOPPED") : (proc.hostPlaying ? "HOST ▶ SYNCED" : "HOST STOPPED — press play in your DAW"));
  g.drawText(st, 230, 14, 520, 30, juce::Justification::centredLeft);
  g.setColour(FG);
  g.drawText("NOW: " + juce::String::fromUTF8(proc.engine.presetName().c_str()) + "  ·  SOURCE " + juce::String::fromUTF8(proc.engine.sourceName().c_str()), 14, 48, 900, 18, juce::Justification::centredLeft);
  // 16 step cells
  const int s16 = e.step16.load();
  for (int i = 0; i < 16; i++) {
    juce::Rectangle<float> c(float(getWidth() - 14 - (16 - i) * 14), 22.f, 10.f, 14.f);
    g.setColour(e.playing && i == s16 ? ACC : (i % 4 == 0 ? DIM : LINE));
    g.fillRect(c);
  }
  // meters
  if (!meterArea.isEmpty()) {
    g.setColour(LINE); g.fillRect(meterArea);
    const float l = std::min(1.f, e.meterL.load()), rr = std::min(1.f, e.meterR.load());
    auto m = meterArea.toFloat();
    g.setColour(l > 0.95f ? ACC : OK); g.fillRect(m.withWidth(m.getWidth() * l).withHeight(m.getHeight() / 2 - 1));
    g.setColour(rr > 0.95f ? ACC : OK); g.fillRect(m.withWidth(m.getWidth() * rr).withTrimmedTop(m.getHeight() / 2 + 1));
  }
  // labels
  g.setColour(DIM); g.setFont(mono(11.f));
  if (!knobs.isEmpty())
    for (int m = 0; m < M_COUNT; m++) {
      auto kb = knobs[m]->getBounds();
      g.setColour(FG); g.setFont(mono(13.f, true));
      g.drawText(kMacroNames[m], kb.getX(), kb.getBottom(), kb.getWidth(), 16, juce::Justification::centred);
      g.setColour(DIM); g.setFont(mono(11.f));
      g.drawText(kTips[m], kb.getX(), kb.getBottom() + 15, kb.getWidth(), 14, juce::Justification::centred);
    }
  // the patch: nodes light up when they play
  if (!graphArea.isEmpty()) {
    g.setColour(LINE); g.drawRect(graphArea);
    const auto cables = proc.engine.cables();
    auto pos = [&](int id) {
      const int col = id < N_FX0 ? 0 : id < N_OUT ? 1 : 2;
      const int row = id < N_FX0 ? id : id < N_OUT ? id - N_FX0 : 3;
      const int rows = col == 0 ? N_FX0 : col == 1 ? FX_COUNT : 7;
      const float x = graphArea.getX() + 14 + col * (graphArea.getWidth() - 100) / 2.f;
      const float y = graphArea.getY() + 12 + (row + 0.5f) * (graphArea.getHeight() - 24) / float(rows);
      return juce::Point<float>(x, y);
    };
    for (auto [a, b] : cables) {
      auto p0 = pos(a).translated(70, 0), p1 = pos(b);
      juce::Path pth; pth.startNewSubPath(p0); pth.cubicTo(p0.translated(40, 0), p1.translated(-40, 0), p1);
      g.setColour(DIM.withAlpha(0.7f)); g.strokePath(pth, juce::PathStrokeType(1.2f));
    }
    g.setFont(mono(11.f, true));
    for (int id = 0; id < N_COUNT; id++) {
      auto p = pos(id); juce::Rectangle<float> box(p.x, p.y - 9, 70, 18);
      g.setColour(ACC.withAlpha(flashLvl_[id] * 0.9f)); g.fillRect(box);
      g.setColour(FG); g.drawRect(box, 1.f);
      g.drawText(nodeName(id), box, juce::Justification::centred);
    }
  }
}

void DrisEditor::resized() {
  auto r = getLocalBounds().reduced(14);
  auto top = r.removeFromTop(30);
  help.setBounds(top.removeFromRight(30));
  top.removeFromRight(16 * 14 + 10);
  play.setBounds(top.removeFromRight(80).reduced(2));
  r.removeFromTop(26);
  // style row
  auto row = r.removeFromTop(30);
  for (auto* b : genreBtns) b->setBounds(row.removeFromLeft(110).reduced(2));
  random.setBounds(row.removeFromLeft(110).reduced(2));
  row = r.removeFromTop(30);
  for (auto* b : presetBtns) b->setBounds(row.removeFromLeft(170).reduced(2));
  r.removeFromTop(8);
  // macros + render
  auto mac = r.removeFromTop(140);
  auto knobsArea = mac.removeFromLeft(4 * 120);
  for (int m = 0; m < knobs.size(); m++) knobs[m]->setBounds(knobsArea.removeFromLeft(120).withHeight(100).reduced(10, 4));
  auto side = mac.removeFromLeft(220).reduced(8, 4);
  brk.setBounds(side.removeFromTop(34));
  side.removeFromTop(8);
  auto rr = side.removeFromTop(34);
  renderBars.setBounds(rr.removeFromRight(86));
  render.setBounds(rr.reduced(0, 0).withTrimmedRight(4));
  side.removeFromTop(10);
  meterArea = side.removeFromTop(14);
  graphArea = mac.reduced(8, 0);
  // sources
  row = r.removeFromTop(28);
  const int w = std::max(60, (row.getWidth() - 220) / std::max(1, srcBtns.size()));
  for (auto* b : srcBtns) b->setBounds(row.removeFromLeft(w).reduced(1));
  variation.setBounds(row.removeFromLeft(110).reduced(1));
  loadFile.setBounds(row.removeFromLeft(100).reduced(1));
  r.removeFromTop(8);
  // code + log
  auto bottom = r;
  auto logArea = bottom.removeFromRight(std::max(280, bottom.getWidth() / 3));
  eval.setBounds(bottom.removeFromBottom(30).removeFromRight(220).reduced(2));
  code->setBounds(bottom.withTrimmedRight(8));
  log.setBounds(logArea);
}
