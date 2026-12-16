// NOKT — boot + wiring. Everything audible goes:
//   code cycle ─▶ events ─▶ instrument voices + PAD chords ─▶ patch graph (FOLD … VERB) ─▶ OUT ─▶ master (DRIFT/SPACE)
import { Engine } from './engine.js';
import { Params } from './params.js';
import { Clock } from './clock.js';
import { PatchGraph } from './graph.js';
import { createFX, FX_ORDER } from './fx.js';
import { PRESETS, GENRES, randomPatch } from './presets.js';
import { createPad, STYLES } from './pad.js';
import { welcome, tour, codeGuide, explain, helpCard } from './ui/help.js';
import { createSimple } from './ui/simple.js';
import { createLive } from './ui/live.js';
import { foldHints } from './ui/tips.js';
import { createGuide } from './ui/guide.js';
import { createVideo } from './ui/video.js';
import { createKit } from './kit.js';
import { compile, runCycle } from './lang.js';
import { Mutator, DEFAULT_RULES } from './mutate.js';
import { Editor } from './ui/editor.js';
import { INSTRUMENTS, byId } from './instruments/index.js';
import { download, encodeWav } from './dsp.js';
import { RadioVoice, loadRadioBank } from './radio.js';
import { LiveVoices } from './tts.js';
import { Mixer } from './mixer.js';
import { createMidiMap } from './ui/midimap.js';
import { showGetApp, setupInstall } from './ui/getapp.js';

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];

const engine = new Engine();
const params = new Params();
const clock = new Clock(engine);
const graph = new PatchGraph($('#graph'), params);
const fx = createFX(engine, params);
const kit = createKit(engine);
const voices = new LiveVoices((m, k) => log(m, k));   // say('…') / radio('…'): any line, spoken (Piper, in a worker)
const radio = new RadioVoice(engine, voices);   // radio(): intercepted transmissions
const prepVoices = (evs) => { for (const e of evs) if (e.target === 'RADIO' && radio.isText(e.opts)) voices.prepare(radio.textOf(e.opts), radio.whoOf(e.opts)); };
loadRadioBank().then(() => { if (inst && inst.source && inst.source.kind === 'radio' && inst.refreshRadio) inst.refreshRadio(); }).catch(() => {});
const pad = createPad(engine, params);
const mixer = new Mixer(engine, params);   // channel strips + ROOM/ECHO returns + MASTER (mix() in the code)
const padOut = mixer.strip('PAD', pad.output, 0);
mixer.strip('RADIO', radio.out, 0).connect(engine.bus);   // radio() and say() voices: mix('RADIO', { level: -6 })
const rot = {};
const S = { fn: null, pending: null, cycle: null, rules: [], auto: true, warned: new Set(), density: 0.5, chaos: 1 };
let inst = null, instDef = null;

// ───────── console ─────────
const consoleEl = $('#console');
function log(msg, cls = '') {
  const line = document.createElement('div');
  line.className = cls; line.textContent = msg;
  consoleEl.append(line);
  while (consoleEl.childElementCount > 80) consoleEl.firstChild.remove();
  consoleEl.scrollTop = consoleEl.scrollHeight;
  if (cls === 'mut') { const m = $('#mutlog'); m.textContent = msg; m.classList.remove('blink'); void m.offsetWidth; m.classList.add('blink'); }
}
const warnOnce = (m) => { if (!S.warned.has(m)) { S.warned.add(m); log('! ' + m, 'warn'); } };

const host = {
  engine, params, log,
  addTape: (blob, name, secs) => live.add(blob, name, secs),
  flash: (voice, time) => engine.at(time, () => {
    graph.flashNode(voice);
    const pad = document.querySelector(`.pad[data-voice="${voice}"]`);
    if (pad) { pad.classList.add('hot'); clearTimeout(pad._t); pad._t = setTimeout(() => pad.classList.remove('hot'), 90); }
  }),
};
const mutator = new Mutator({ graph, params, instrument: () => inst, rot, log });

// ───────── patch graph base ─────────
const FX_TIPS = {
  FOLD: 'FOLD — wavefolder: adds warm-to-wild harmonics', CRUSH: 'CRUSH — bit and sample-rate reduction: lo-fi grit',
  STUT: 'STUT — stutter/freeze buffer: seq(\'STUT\', …) repeats what passes through', CHOP: 'CHOP — tempo-synced gate: chops the sound in 8ths, triplets, 16ths…',
  FILT: 'FILT — filter (LP/HP/BP); rate BAR sweeps slowly, 1/4 … 1/32 wobble it on the beat', DLY: 'DLY — ping-pong echo synced to the tempo', VERB: 'VERB — reverb: its own room for whatever is patched in',
};
const VOICE_TIPS = { HIT: 'HIT — the transient slice (drums)', SUB: 'SUB — the sub / kick', BAND: 'BAND — the resonant melody', GRAIN: 'GRAIN — the grain cloud (texture, hats)' };
for (const id of FX_ORDER) graph.addNode({ ...fx[id], label: id, tip: FX_TIPS[id] });
graph.addNode({ ...fx.OUT, tip: 'OUT — to the master (DRIFT · SPACE · glue · limiter)' });
const PAD_NODE = {
  id: 'PAD', kind: 'src', output: padOut, label: 'PAD · chords', tip: 'PAD — the chord engine, played by chords(…) in the code',
  params: [{ key: 'PAD.style', label: 'style', fmt: (v) => STYLES[Math.round(v)] }, { key: 'PAD.cut', label: 'tone', fmt: (v) => (v >= 1000 ? (v / 1000).toFixed(1) + 'k' : Math.round(v)) },
    { key: 'PAD.attack', label: 'fade', fmt: (v) => v.toFixed(2) + 's' }, { key: 'PAD.vol', label: 'vol', fmt: (v) => Math.round(v * 100) + '%' }],
};

// ───────── editor ─────────
const editor = new Editor($('#editor'), { onEval: evaluate });
editor.onBack = () => goBack();

// ───────── instruments ─────────
const tabs = $('#inst-tabs');
INSTRUMENTS.forEach((d, i) => {
  const b = document.createElement('button');
  b.className = 'tab'; b.dataset.inst = d.id;
  b.innerHTML = `<kbd>${String.fromCharCode(65 + i)}</kbd>${d.name}`;
  b.onclick = () => loadInstrument(d.id);
  tabs.append(b);
});

async function loadInstrument(id, { code } = {}) {
  const prevDefault = inst && inst.code;
  if (inst) { inst.voices.forEach((v) => { graph.removeNode(v); mixer.remove(v); }); inst.dispose(); }
  graph.removeNode('KIT'); graph.removeNode('PAD');
  for (const k in rot) delete rot[k];
  instDef = byId(id);
  inst = instDef.create(host);
  // each voice gets a channel strip; default pans spread them across the stereo field (low voices stay centred)
  inst.voices.forEach((v, i) => {
    const out = mixer.strip(v, inst.outputs[v], /SUB|BROWN|READ/.test(v) ? 0 : [-0.35, 0.3, -0.2, 0.45][i % 4]);
    graph.addNode({ id: v, kind: 'src', output: out, label: v, tip: VOICE_TIPS[v] || v });
  });
  graph.addNode(PAD_NODE);
  graph.addNode({ id: 'KIT', kind: 'src', output: kit.output, label: 'KIT · classic', tip: 'KIT — the classic DrisLab drums: play(\'kick\'), synth(…), noise(…)' });
  graph.load(inst.cables);
  const body = $('#inst-body'); body.innerHTML = '';
  inst.mount(body);
  $$('#inst-tabs .tab').forEach((t) => t.classList.toggle('on', t.dataset.inst === instDef.id));
  $('#voice-hint').textContent = inst.voices.map((v, i) => `${i + 1}:${v}`).join(' ');
  if (code != null) editor.value = code;
  else if (!editor.value.trim() || editor.value === prevDefault) editor.value = inst.code;
  S.warned.clear();
  // the program now targets this instrument: arm it for the next bar line
  S.pending = null; S.cycle = null;
  try { S.fn = compile(editor.value); S.fresh = true; } catch (e) { S.fn = null; log('✗ ' + e.message, 'err'); }
  radio.cursors = {};   // a new program starts its conversation from the top
}

// ───────── code → cycles ─────────
// bpm() inside code applies once, when a program is (re)evaluated — after that
// the BPM field / presets / sync own the tempo.
const env = (bar, dry, fresh) => ({
  bar, rot, fresh: !dry && fresh,
  density: S.density,
  bpm: () => clock.bpm,
  checkChord: (n) => pad.check(n),
  setBpm: dry || !fresh ? () => {} : (n) => { if (clock.mode !== 'FOLLOWER' && Math.abs(n - clock.bpm) > 0.01) clock.setBpm(n); },
  log: dry ? () => {} : (m) => log('» ' + m),
});

// which line an error points at: the stack for runtime errors, the pattern text for pattern errors,
// and for syntax errors the first line after which the code stops being merely unfinished
function errorLine(code, e) {
  const lines = code.split('\n');
  const st = /<anonymous>:(\d+):\d+/.exec(e.stack || '');
  if (st && !(e instanceof SyntaxError)) return Math.max(0, Math.min(lines.length - 1, +st[1] - 4));   // new Function adds 2 lines + "use strict"
  const pat = /in pattern '([^']*)'/.exec(e.message || '');
  if (pat) { const i = lines.findIndex((l) => l.includes(pat[1])); if (i >= 0) return i; }
  if (e instanceof SyntaxError) {
    const unfinished = /end of input|missing \) after|Unterminated|unterminated/i;
    let lastGood = 0;   // the longest prefix that compiles: the trouble starts right after it
    for (let k = 1; k <= lines.length; k++) {
      try { compile(lines.slice(0, k).join('\n')); lastGood = k; } catch (x) { if (!unfinished.test(x.message)) return k - 1; }
    }
    return Math.min(lastGood, lines.length - 1);
  }
  return -1;
}

// every program that played, newest last: BACK steps through them
const history = [];
function remember(code) { if (history[history.length - 1] !== code) { history.push(code); if (history.length > 40) history.shift(); } }

function evaluate(code, { quiet = false } = {}) {
  engine.resume();
  S.warned.clear();
  let fn;
  try {
    fn = compile(code);
    const dry = runCycle(fn, env(Math.floor(clock.step / 16) + 1, true)); // dry run: catch runtime + pattern errors now
    prepVoices(dry.events);  // live voices start speaking their lines now, before the bar comes
  } catch (e) {
    const ln = errorLine(code, e);
    editor.markError(ln);
    if (!quiet) { log('✗ ' + (ln >= 0 ? `line ${ln + 1}: ` : '') + e.message, 'err'); editor.flash('err'); }
    return;
  }
  editor.markError(-1);
  if (S.fn && S.code && S.code !== code) remember(S.code);
  S.code = code;
  if (!clock.playing) {
    S.fn = fn; S.pending = null; S.cycle = null; S.fresh = true;
    startTransport();
    editor.flash('ok'); if (!quiet) log('▸ eval · running');
  } else {
    S.pending = fn; editor.flash('queued'); if (!quiet) log('▸ eval · swaps on next bar');
  }
}
function goBack() {
  const prev = history.pop();
  if (prev == null) return log('nothing to go back to yet: BACK returns to the code that played before your last change');
  S.code = null;   // so this step back isn't itself remembered
  editor.value = prev; evaluate(prev);
  log('◂ back to the previous version' + (history.length ? ` (${history.length} more)` : ''), 'ok');
}

function newCycle(bar, step) {
  const swapping = !!S.pending;
  const fn = S.pending || S.fn;
  const fresh = swapping || S.fresh; S.fresh = false;
  let res = null;
  if (fn) {
    try { res = runCycle(fn, env(bar, false, fresh)); }
    catch (e) {
      log(`✗ bar ${bar}: ${e.message}`, 'err');
      if (swapping && S.fn) { try { res = runCycle(S.fn, env(bar)); } catch (_) {} }
      if (swapping) { S.pending = null; editor.flash('err'); }
    }
    if (swapping && res && S.pending) { S.fn = S.pending; S.pending = null; editor.flash('ok'); log(`▸ swapped @ bar ${bar}`, 'ok'); }
  }
  if (res) prepVoices(res.events);
  S.cycle = { events: res ? res.events : [], steps: res ? res.steps : 16, start: step, i: 0 };
  S.rules = res ? res.rules : S.rules;
}

function dispatch(ev, t, dur) {
  if (ev.hl && !S.brk) {
    // the screen lights up when you hear the step; a VIDEO clip takes its sound straight from the engine,
    // so its glow follows the engine's clock instead (no speaker delay inside the clip)
    engine.atHeard(t, () => editor.glow(ev.hl[0], ev.hl[1], ev.hl[2], { screenOnly: true }));
    if (video.active) engine.at(t, () => editor.glowClip(ev.hl[0], ev.hl[1], ev.hl[2]));
  }
  if (ev.kind === 'set') return engine.at(t, () => { try { params.set(ev.key, ev.val); } catch (e) { warnOnce(e.message); } });
  if (ev.kind === 'mutate') return engine.at(t, () => mutator.apply(ev.rule));
  if (ev.kind === 'source') return engine.at(t, () => {
    if (!inst.setSource) return warnOnce(`${instDef.name} has no generated sources`);
    // a source() line only acts when it changed — so a sound picked with the buttons survives re-evaluating
    const key = `${ev.src}|${ev.seed}|${[].concat(ev.fx || []).join()}`.toLowerCase();
    if (key === S.srcKey) return;
    S.srcKey = key;
    try { const m = inst.setSource(ev.src, ev.seed, ev.fx); if (m) log('◇ ' + m); } catch (e) { warnOnce(e.message); }
  });
  const tg = ev.target, opts = { ...ev.opts, dur: (ev.opts.steps || 1) * dur, step16: dur };
  if (S.brk && BREAK_MUTE.test(tg)) return;
  if (tg === 'KIT') { kit.trigger(t, ev.opts); host.flash('KIT', t); return; }
  if (tg === 'RADIO') { try { const l = radio.trigger(t, ev.opts); if (l) engine.at(t, () => log((l.pending ? '📻 tuning in… ' : '📻 ') + l.text, l.pending ? '' : undefined)); } catch (e) { warnOnce(e.message); } return; }
  if (tg === 'PAD') { try { pad.trigger(t, opts); host.flash('PAD', t); } catch (e) { warnOnce(e.message); } return; }
  if (tg === 'STUT') { fx.STUT.gate(t, opts.dur); host.flash('STUT', t); return; }
  if (S.brk && BREAK_MUTE.test(tg)) return; // BREAK: the drums sit out
  if (inst.voices.includes(tg)) return inst.trigger(tg, t, opts);
  warnOnce(`no voice "${tg}" on ${instDef.name} — try ${inst.voices.join(' ')} STUT KIT RADIO`);
}

// the eclipse in the logo is the instrument's heartbeat: still when stopped, one soft glow on the first
// beat of every bar while playing (decaying over one beat, so it shows the tempo), solid red while recording
const logoO = document.querySelector('.top .brand .logo path:last-child');
const stillMotion = matchMedia('(prefers-reduced-motion: reduce)');
// recording = anything is capturing: BOUNCE, the mic, VIDEO or EXPORT LOOP (one truth for the red logo and REC marks)
function syncRec() { document.body.classList.toggle('recording', !!rec || !!engine.micLive || !!video.active || !!rendering); }
function logoBeat() {
  if (!logoO || !clock.playing || stillMotion.matches || document.body.classList.contains('recording') || document.hidden) return;
  const beat = 60000 / clock.bpm;
  logoO.animate([
    { filter: 'drop-shadow(0 0 7px var(--glow-c)) brightness(1.22)' },
    { filter: 'drop-shadow(0 0 3px var(--glow-c)) brightness(1)' },
  ], { duration: Math.max(140, Math.min(520, beat * 0.9)), easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)' });
}

clock.onStep = (step, time, dur) => {
  const s16 = step % 16;
  if (s16 === 0) {
    const bar = step / 16;
    if (S.riseAtBar) { S.riseAtBar = false; engine.sceneRise(time - 0.004); }
    liveBar(bar, time);
    if (S.pending || !S.cycle || step - S.cycle.start >= S.cycle.steps) newCycle(bar, step);
    if (S.auto) engine.at(time, () => mutator.onBar(bar, S.rules, S.chaos));
    if (rendering && rendering.from == null) {
      if (rendering.skip > 0) rendering.skip--;
      else startRenderAt(time);
    }
    engine.atHeard(time, () => ($('#bar').textContent = String(bar + 1).padStart(3, '0')));
    engine.atHeard(time, logoBeat);
  }
  if (step % 4 === 0) fx.CHOP.beat(time, dur * 4);
  const c = S.cycle;
  if (c) {
    const rel = step - c.start;
    while (c.i < c.events.length && c.events[c.i].pos < rel + 1) {
      const ev = c.events[c.i++];
      if (ev.pos < rel) continue;
      const jitter = engine.drift * Math.random() * 0.012;
      dispatch(ev, Math.max(engine.now, time + (ev.pos - rel) * dur + jitter), dur);
    }
  }
  fx.FILT.step(time, dur, s16);
  engine.at(time, () => stepCells.forEach((cell, i) => cell.classList.toggle('on', i === s16)));
};

// ───────── transport + top bar ─────────
const stepCells = Array.from({ length: 16 }, (_, i) => {
  const d = document.createElement('i'); if (i % 4 === 0) d.className = 'q'; $('#steps').append(d); return d;
});
function startTransport() {
  engine.resume();
  if (!clock.playing) radio.cursors = {};
  if (!S.fn && !S.pending) { try { S.fn = compile(editor.value); S.fresh = true; } catch (e) { log('✗ ' + e.message, 'err'); } }
  S.cycle = null;
  clock.start();
}
function stopTransport() {
  clock.stop(); S.cycle = null;
  S.riseAtBar = false; engine.sceneRise(engine.now, 0.01);   // never left faded out by a preset change
  stepCells.forEach((c) => c.classList.remove('on'));
  fx.STUT.gate(engine.now, 0);
  fx.CHOP.reset();
  pad.hush();
  radio.stop();
}
$('#play').onclick = startTransport;
const nudges = createGuide({ isPlaying: () => clock.playing });
$('#stop').onclick = stopTransport;
clock.onState = () => {
  $('#play').classList.toggle('on', clock.playing);
  $('#sync-status').textContent = clock.status || '';
  $$('[data-sync]').forEach((b) => b.classList.toggle('on', b.dataset.sync === clock.mode));
  $('#bpm').disabled = clock.mode === 'FOLLOWER';
};
const bpmIn = $('#bpm');
clock.onBpm = (b) => {
  if (document.activeElement !== bpmIn) bpmIn.value = Math.round(b * 10) / 10;
  fx.syncBpm(b); mixer.setBpm(b);
  $$('[data-bpm]').forEach((x) => x.classList.toggle('on', +x.dataset.bpm === Math.round(b)));
};
bpmIn.addEventListener('change', () => clock.setBpm(+bpmIn.value));
bpmIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') bpmIn.blur(); });
$$('[data-bpm]').forEach((b) => (b.onclick = () => clock.setBpm(+b.dataset.bpm)));
$$('[data-sync]').forEach((b) => (b.onclick = () => clock.setMode(b.dataset.sync)));

const drift = $('#drift'), space = $('#space');
drift.oninput = () => { engine.setDrift(drift.value / 100); $('#drift-v').textContent = drift.value; };
space.oninput = () => { engine.setSpace(space.value / 100); $('#space-v').textContent = space.value; };
const auto = $('#auto');
const setAuto = (on) => { S.auto = on; auto.classList.toggle('on', on); auto.textContent = on ? 'AUTO-MUTATE ●' : 'AUTO-MUTATE ○'; };
auto.onclick = () => setAuto(!S.auto);
$('#back-code').onclick = () => goBack();
$('#reset-code').onclick = () => { editor.value = inst.code; if (clock.playing) evaluate(inst.code); };
$('#mutate-now').onclick = () => { engine.resume(); mutator.apply(DEFAULT_RULES[Math.floor(Math.random() * 3)]); };

// MIDI notes 36.. play voices (once SYNC has opened Web MIDI)
clock.onNote = (note, vel) => {
  const v = inst.voices[note - 36];
  if (v) inst.trigger(v, engine.now + 0.005, { vel });
};

// ───────── bounce ─────────
let rec = null;
const bounceBtn = $('#bounce');
bounceBtn.onclick = async () => {
  await engine.ready;
  if (rendering) return log('! a render is running — wait for it to finish', 'warn');
  if (!engine.canRecord) return log('✗ bounce needs AudioWorklet support', 'err');
  if (!rec) {
    if (!clock.playing) startTransport();
    engine.startRecording(); rec = performance.now(); document.body.classList.add('recording');
    bounceBtn.classList.add('rec'); log('● recording master — press again to stop');
  } else {
    const secs = ((performance.now() - rec) / 1000).toFixed(1); rec = null; syncRec();
    bounceBtn.classList.remove('rec'); bounceBtn.textContent = 'BOUNCE WAV';
    const blob = await engine.stopRecording();
    const bname = `${(($('#now-playing').textContent || '').replace(/[^\w.#-]+/g, '-').replace(/^-+|-+$/g, '') || 'nokt').toLowerCase()}-take-${stamp().slice(8)}.wav`;
    download(blob, bname);
    await live.add(blob, bname, +secs, 'bounce'); live.reveal();
    log(`▾ bounced ${secs}s → WAV`, 'ok');
  }
};
// ───────── MIC IN: your voice live over the music; the take lands in TAPES ─────────
const micBtn = $('#mic'), micRadio = $('#mic-radio');
const showRadio = () => { micRadio.hidden = !engine.micLive; micRadio.classList.toggle('on', engine.micRadio); };
let micTick = null;
const micIdle = () => { clearInterval(micTick); syncRec(); micBtn.classList.remove('on', 'rec'); micBtn.style.removeProperty('--lvl'); micBtn.textContent = 'AUDIO IN'; };
async function stopMic() {
  {
    micIdle(); micBtn.textContent = 'SAVING…';
    const take = await engine.micOff(); showRadio(); micIdle();
    if (!take) { log('AUDIO IN off (nothing kept: the take was under half a second)'); return; }
    try {
      const t = stamp().slice(8), secs = +take.secs.toFixed(1);
      // the voice-only take first, then the full mix on top, so the mix is the first card you see
      if (take.voice) {
        let v = take.voice;
        if (!/wav/.test(v.type)) { const dec = await engine.ctx.decodeAudioData(await v.arrayBuffer()); v = encodeWav([dec.getChannelData(0), dec.numberOfChannels > 1 ? dec.getChannelData(1) : dec.getChannelData(0)], dec.sampleRate); }
        await live.add(v, `mic-voice-${t}.wav`, secs, 'voice');
      }
      if (take.mix) await live.add(take.mix, `mic-mix-${t}.wav`, secs, 'mic');
      live.reveal();
      log(`■ MIC take saved: ${secs} s → TAPES${take.mix ? ' (MIX = music + you, VOICE = just you)' : ''}. ▶ to listen, ⤓ to save the WAV, ⟲ SOURCE to play it as an instrument`, 'ok');
    } catch (e) { log('AUDIO IN off (could not keep the take: ' + e.message + ')', 'warn'); }
  }
}
// AUDIO IN: pick the input (a mic, or any input of your audio interface: guitar, record player, mixer),
// VOICE (echo cancelled, for a mic near speakers) or LINE (untouched, stereo: use headphones),
// and where it goes: straight out, or into an effect of the patch and on through its cables
const IN_THRU = ['OUT', 'FOLD', 'CRUSH', 'CHOP', 'FILT', 'DLY', 'VERB'];
const inPrefs = () => { try { return JSON.parse(localStorage.getItem('dris:in') || '{}'); } catch (_) { return {}; } };
const setIn = (k, v) => { const p = inPrefs(); p[k] = v; localStorage.setItem('dris:in', JSON.stringify(p)); };
async function startMic() {
  const P = inPrefs(), thru = IN_THRU.includes(P.thru) ? P.thru : 'OUT';
  try {
    const radio = !P.line && inst && inst.source && inst.source.kind === 'radio';
    await engine.micOn({ radio, deviceId: P.dev || '', line: !!P.line, to: thru === 'OUT' ? null : fx[thru].input }); micBtn.classList.add('on', 'rec'); showRadio();
    const t0 = performance.now(), mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
    let k = 0;
    micTick = setInterval(() => {
      micBtn.style.setProperty('--lvl', Math.min(1, engine.micLevel() * 2.2).toFixed(2));   // the button fills with your level
      if (k++ % 5 === 0) micBtn.textContent = `REC ${mmss((performance.now() - t0) / 1000)} · STOP`;
    }, 100);
    micBtn.textContent = 'REC 0:00 · STOP'; document.body.classList.add('recording');
    log(`● AUDIO IN — ${engine.micInfo.label}${P.line ? ' · LINE' : ''}${thru !== 'OUT' ? ' → ' + thru : ''}${radio ? ' · RADIO VOICE' : ''} — live in the mix and recording. Press ● REC · STOP to finish: the take lands in TAPES.`, 'ok');
  } catch (e) {
    micIdle();
    log('✗ AUDIO IN: ' + (e.name === 'NotAllowedError' ? 'microphone blocked — allow it in the browser (lock icon in the address bar)' : e.name === 'NotFoundError' ? 'no input found' : e.message), 'err');
    micBtn.textContent = '✗ MIC BLOCKED'; setTimeout(() => (micBtn.textContent = 'AUDIO IN'), 2500);
  }
}
const closeInMenu = () => document.querySelector('.in-menu')?.remove();
micBtn.onclick = async (e) => {
  e.stopPropagation();
  await engine.resume();
  if (engine.micLive) return stopMic();
  if (document.querySelector('.in-menu')) return closeInMenu();
  const P = inPrefs(), r = micBtn.getBoundingClientRect();
  const menu = document.createElement('div'); menu.className = 'vid-menu in-menu';
  menu.onclick = (ev) => ev.stopPropagation();
  const el = (tag, cls, text) => { const x = document.createElement(tag); if (cls) x.className = cls; if (text) x.textContent = text; return x; };
  const seg = (label, items, cur, set) => {
    const l = el('div', 'vid-field', label), s = el('div', 'seg');
    for (const [v, t, tip] of items) { const b = el('button', 'btn mini' + (v === cur ? ' on' : ''), t); b.title = tip || ''; b.onclick = () => { set(v); [...s.children].forEach((x) => x.classList.toggle('on', x === b)); }; s.append(b); }
    l.append(s); return l;
  };
  // INPUT: the browser only names your inputs once you've allowed it to use one
  const dl = el('label', 'vid-field', 'INPUT'), sel = el('select');
  sel.append(new Option('default input', ''));
  try {
    const devs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'default');
    devs.forEach((d, i) => sel.append(new Option(d.label || `input ${i + 1}`, d.deviceId)));
    if (devs.length && !devs.some((d) => d.label)) dl.title = 'start once with the default input and allow it: then your inputs show up by name';
  } catch (_) { /* no device list: the default input still works */ }
  sel.value = [...sel.options].some((o) => o.value === P.dev) ? P.dev : '';
  sel.onchange = () => setIn('dev', sel.value);
  dl.append(sel);
  const go = el('button', 'btn sig', '● START'); go.onclick = () => { closeInMenu(); startMic(); };
  menu.append(dl,
    seg('TYPE', [[false, 'VOICE', 'a mic near your speakers: echo is cancelled so it does not feed back'], [true, 'LINE', 'a guitar, a record player, a mixer: the signal is left untouched and in stereo — use headphones']], !!P.line, (v) => setIn('line', v)),
    seg('THROUGH', IN_THRU.map((n) => [n, n, n === 'OUT' ? 'straight to the master' : `into ${n}, then on through its cables in the patch`]), IN_THRU.includes(P.thru) ? P.thru : 'OUT', (v) => setIn('thru', v)),
    go);
  menu.style.left = `${Math.max(8, Math.min(innerWidth - 300, r.left + scrollX))}px`; menu.style.top = `${r.bottom + scrollY + 6}px`;
  document.body.append(menu);
  setTimeout(() => addEventListener('click', closeInMenu, { once: true }), 0);
};
micRadio.onclick = () => { engine.setMicRadio(!engine.micRadio); showRadio(); log(engine.micRadio ? 'RADIO VOICE on — you are the intercepted transmission' : 'RADIO VOICE off — clean mic', 'ok'); };
const stamp = () => new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);

// ───────── ● VIDEO: a clip of the code playing, with the sound ─────────
// your own title and credit line on the clip (blank title = the preset's name), kept between sessions
const vidText = () => { try { return JSON.parse(localStorage.getItem('dris:vid') || '{}'); } catch (_) { return {}; } };
const video = createVideo({
  engine, editor,
  info: () => ({ name: (vidText().title || $('#now-playing').textContent || 'NOKT').toUpperCase(), by: vidText().by, bpm: Math.round(clock.bpm), bar: Math.floor(clock.step / 16) + 1, step: clock.step,
    url: location.protocol === 'https:' ? (location.host + location.pathname).replace(/\/(index\.html)?$/, '') : '' }),
});
const videoBtn = $('#video');
if (!video.supported) videoBtn.hidden = true;
let vidTimer = 0;
function closeVidMenu() { document.querySelector('.vid-menu')?.remove(); }
async function stopVideo() {
  const r = video.active; if (!r) return;
  clearInterval(vidTimer); videoBtn.classList.remove('rec'); videoBtn.textContent = 'VIDEO'; syncRec();
  const { blob, ext, secs } = await r.stop();
  if (secs < 1 || !blob.size) { vidPreview.close(); return log('✗ the clip is empty — try again', 'err'); }
  const name = `${((vidText().title || $('#now-playing').textContent || 'nokt').replace(/[^\w.#-]+/g, '-').replace(/^-+|-+$/g, '') || 'nokt').toLowerCase()}-${r.shape === '9:16' ? 'vertical' : 'wide'}-${stamp().slice(8)}.${ext}`;
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove();
  vidPreview.result(blob, name, r.shape, secs);
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  log(`● video saved: ${name} (${Math.round(secs)} s, ${(blob.size / 1048576).toFixed(1)} MB)`, 'ok');
}
// the preview stays out of the way: a slim bar on the status line while it records (hover the thumbnail
// to see the frame bigger), then WATCH · SHARE · SAVE for the finished clip. Only WATCH opens it large.
const vidPreview = (() => {
  let bar = null, url = '', file = null;
  const close = () => { if (url) URL.revokeObjectURL(url); url = ''; file = null; bar?.remove(); bar = null; document.querySelector('.vid-watch')?.remove(); };
  const btn = (cls, text, title, fn) => { const b = document.createElement('button'); b.className = `btn mini ${cls}`; b.textContent = text; b.title = title; b.onclick = fn; return b; };
  const make = (shape) => {
    close();
    bar = document.createElement('div'); bar.className = `vid-bar ${shape === '9:16' ? 'tall' : 'wide'}`;
    document.body.append(bar);
    return bar;
  };
  const watch = (shape) => {
    const o = document.createElement('div'); o.className = `overlay vid-watch ${shape === '9:16' ? 'tall' : 'wide'}`;
    const v = document.createElement('video'); v.src = url; v.controls = true; v.playsInline = true; v.autoplay = true; v.loop = true; v.muted = clock.playing;  // the music is still going: unmute to hear the clip
    o.append(v); o.onclick = (e) => { if (e.target === o) o.remove(); };
    document.body.append(o);
  };
  return {
    live(r) {
      const b = make(r.shape);
      const thumb = document.createElement('div'); thumb.className = 'vb-thumb'; thumb.title = 'what is being recorded'; thumb.append(r.canvas);
      const t = document.createElement('span'); t.className = 'vb-time'; t.textContent = '● REC 0:00';
      b.append(thumb, t, btn('rec-stop', '■ STOP', 'stop and save the clip', () => stopVideo()));
      this.tick = (secs) => { t.textContent = `● REC ${Math.floor(secs / 60)}:${String(Math.floor(secs % 60)).padStart(2, '0')}`; };
    },
    tick() {},
    result(blob, name, shape, secs) {
      const b = make(shape);
      url = URL.createObjectURL(blob);
      file = new File([blob], name, { type: blob.type });
      const t = document.createElement('span'); t.className = 'vb-time done'; t.textContent = `CLIP ${Math.floor(secs / 60)}:${String(Math.round(secs % 60)).padStart(2, '0')}`;
      b.append(t, btn('sig', '▶ WATCH', 'watch the clip', () => watch(shape)));
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        b.append(btn('', '↗ SHARE', 'send it to an app: TikTok, Instagram, messages…', async () => { try { await navigator.share({ files: [file], title: name }); } catch (_) { /* cancelled */ } }));
      }
      const save = document.createElement('a'); save.className = 'btn mini'; save.href = url; save.download = name; save.textContent = '⤓'; save.title = 'save again (it is already in your downloads)';
      b.append(save, btn('ghost', '✕', 'close', close));
    },
    close,
  };
})();
function startVideo(shape) {
  closeVidMenu(); engine.resume();
  if (!clock.playing) startTransport();
  const r = video.start(shape);
  videoBtn.classList.add('rec'); document.body.classList.add('recording');
  vidPreview.live(r);
  const tick = () => { vidPreview.tick(r.secs()); const t = Math.floor(r.secs()); videoBtn.textContent = `VIDEO ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')} · STOP`; };
  tick(); vidTimer = setInterval(() => { if (!video.active) return stopVideo(); tick(); }, 250);
  r.done.then(() => { if (videoBtn.classList.contains('rec')) stopVideo(); });
  log(`● recording a ${shape === '9:16' ? 'vertical' : 'wide'} video — open FULL to play with the code while it records. Press VIDEO again to stop (max 3 min).`, 'ok');
}
videoBtn.onclick = (e) => {
  e.stopPropagation();
  if (video.active) return stopVideo();
  if (document.querySelector('.vid-menu')) return closeVidMenu();
  const r = videoBtn.getBoundingClientRect();
  const menu = document.createElement('div'); menu.className = 'vid-menu';
  const opt = (shape, label, sub) => { const b = document.createElement('button'); b.className = 'btn'; b.innerHTML = `${label}<small>${sub}</small>`; b.onclick = () => startVideo(shape); return b; };
  const field = (key, label, ph) => {
    const l = document.createElement('label'); l.className = 'vid-field'; l.textContent = label;
    const i = document.createElement('input'); i.type = 'text'; i.maxLength = 40; i.placeholder = ph; i.value = vidText()[key] || ''; i.spellcheck = false;
    i.oninput = () => { const v = vidText(); v[key] = i.value.trim(); localStorage.setItem('dris:vid', JSON.stringify(v)); };
    l.append(i); return l;
  };
  menu.onclick = (ev) => ev.stopPropagation();   // typing in the fields keeps the menu open
  menu.append(field('title', 'TITLE', $('#now-playing').textContent || 'the preset name'), field('by', 'CREDIT', 'your name or @handle'),
    opt('9:16', 'VERTICAL 9:16', 'reels · stories · shorts'), opt('16:9', 'WIDE 16:9', 'YouTube · desktop'));
  menu.style.left = `${Math.max(8, Math.min(innerWidth - 240, r.left + scrollX))}px`; menu.style.top = `${r.bottom + scrollY + 6}px`;
  document.body.append(menu);
  setTimeout(() => addEventListener('click', closeVidMenu, { once: true }), 0);
};

// ───────── .DRIS patches ─────────
function snapshot() {
  return {
    format: 'dris', version: 1, saved: new Date().toISOString(),
    bpm: clock.bpm, drift: engine.drift, space: engine.space, autoMutate: S.auto,
    instrument: instDef.id, inst: inst.getState(), params: params.snapshot(),
    graph: graph.serialize(), rot: { ...rot }, code: editor.value,
  };
}
async function restore(p) {
  if (!p || p.format !== 'dris') throw new Error('not a .dris patch');
  await loadInstrument(p.instrument, { code: p.code || '' });
  params.reset();
  await inst.setState(p.inst);
  { const so = (p.inst && p.inst.source) || {}; S.srcKey = `${so.kind}|${so.seed || 1}|${(so.fx || []).join()}`.toLowerCase(); }
  params.restore(p.params);
  graph.load(p.graph);
  if (![...graph.cables.values()].some((c) => c.from === 'PAD')) graph.connect('PAD', 'VERB', { quiet: true }), graph.render(); // older patches: give the chords a way out
  Object.assign(rot, p.rot || {});
  if (clock.mode !== 'FOLLOWER') clock.setBpm(p.bpm || 138);
  S.fresh = false; // the patch's saved tempo wins over bpm() in its code
  drift.value = Math.round((p.drift ?? 0.2) * 100); drift.oninput();
  space.value = Math.round((p.space ?? 0.25) * 100); space.oninput();
  setAuto(p.autoMutate !== false);
  simple.capture(); // macro knobs start from this patch
}
$('#save').onclick = () => {
  download(new Blob([JSON.stringify(snapshot(), null, 1)], { type: 'application/json' }), `patch-${instDef.id}-${stamp()}.dris`);
  log('▾ saved .dris', 'ok');
};
const loadIn = $('#load-file');
$('#load').onclick = () => loadIn.click();
loadIn.onchange = async () => {
  const f = loadIn.files[0]; if (!f) return;
  try { await restore(JSON.parse(await f.text())); log(`▴ loaded ${f.name}`, 'ok'); }
  catch (e) { log('✗ ' + e.message, 'err'); }
  loadIn.value = '';
};
// local autosave (code, graph, params, synthesized source — uploaded audio is too big)
addEventListener('beforeunload', () => {
  try { const s = snapshot(); if (s.inst && s.inst.sample) s.inst = {}; localStorage.setItem('dris:last', JSON.stringify(s)); } catch (_) {}
});

// ───────── styles · presets · randomizer ─────────
const presetBar = $('#presets'), genreBar = $('#genres');
let genre = localStorage.getItem('dris:genre') || 'AMBIENT';
// While it plays, a preset change never cuts: the music dips out in ~0.1 s (old notes and pad tails are
// hushed under it), the new preset is loaded, and it comes back in on its own downbeat. With the internal
// clock the bar restarts right away; synced to a master, it waits for the master's next bar.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function applyPreset(p, btn) {
  engine.resume();
  const live = clock.playing;
  if (live) { engine.sceneDip(); await sleep(130); pad.hush(); radio.stop(); fx.STUT.gate(engine.now, 0); fx.CHOP.reset(); }
  try {
    await restore(p);
    if (p.random) inst.voices.forEach((v) => Math.random() < 0.5 && inst.dig(v)); // dig somewhere new in the source
    $$('#presets .btn').forEach((b) => b.classList.toggle('on', b === btn));
    $('#now-playing').textContent = p.name;
    log(`▸ ${p.name}${p.genre ? ' · ' + p.genre : ''}`, 'ok');
    if (!clock.playing) startTransport();
  } catch (e) { log('✗ ' + e.message, 'err'); }
  if (live) {
    if (clock.mode === 'OFF' && clock.playing) clock.step = Math.ceil(clock.step / 16) * 16;   // the next step is a downbeat
    S.riseAtBar = true;
  }
}
const randomBtn = document.createElement('button');
randomBtn.className = 'btn random';
randomBtn.onclick = () => applyPreset(randomPatch(genre), randomBtn);
function showGenre(g) {
  genre = g; localStorage.setItem('dris:genre', g);
  $$('#genres .btn').forEach((b) => b.classList.toggle('on', b.dataset.genre === g));
  presetBar.querySelectorAll('.btn').forEach((b) => b !== randomBtn && b.remove());
  const label = GENRES.find((x) => x.id === g)?.label || g;
  randomBtn.textContent = `⚄ RANDOM ${label}`; randomBtn.title = `write a brand-new ${label.toLowerCase()} piece (key R)`;
  presetBar.append(randomBtn);
  PRESETS.filter((p) => p.genre === g).forEach((p) => {
    const b = document.createElement('button');
    b.className = 'btn'; b.textContent = p.name; b.title = (p.code.split('\n')[0] || '').replace(/^\/\/\s*/, '');
    b.onclick = () => applyPreset(p, b);
    presetBar.append(b);
  });
}
GENRES.forEach((g) => {
  const b = document.createElement('button');
  b.className = 'btn'; b.dataset.genre = g.id; b.textContent = g.label || g.id; b.title = g.tip;
  b.onclick = () => showGenre(g.id);
  genreBar.append(b);
});
showGenre(GENRES.some((g) => g.id === genre) ? genre : 'AMBIENT');

// ───────── help: tour · code guide · line explainer ─────────
// add a line to the score and play it from the next bar (recipes, the + buttons)
function addLines(code, title) {
  editor.value = editor.value.replace(/\s*$/, '') + `\n\n// + ${title}\n${code}\n`;
  const ta = $('#editor textarea'); ta.scrollTop = ta.scrollHeight;
  if (!clock.playing) startTransport();
  evaluate(editor.value);
}
const guide = codeGuide({ insert: addLines });

// NEW: an empty score to build yourself, one + at a time. The sound (SOURCE) stays; BACK undoes it.
$('#new-code').onclick = () => {
  remember(editor.value);
  editor.value = `// a blank score: every voice is cut from the SOURCE above.
// Add lines with the + buttons under the code, or type your own,
// then Ctrl/Cmd+Enter: it plays from the next bar.
bpm(${Math.round(clock.bpm)})

seq('SUB', 'X . . . | . . . . | X . . . | . . . .')   // a kick to start from
`;
  if (!clock.playing) startTransport();
  evaluate(editor.value);
  $('#editor textarea').focus();
};
// + buttons: one line each, written the way you would type it
const ADD = [
  ['KICK', 'a kick on the beat', `seq('SUB', 'X . . . | X . . . | X . . . | X . . .')`],
  ['SNARE', 'a snare on 2 and 4', `seq('HIT', '. . . . | X . . . | . . . . | X . . .')`],
  ['HATS', 'running hats', `seq('GRAIN', 'x x x x | x x x x | x x x x | x x x x', { vel: 0.6 })`],
  ['BASS', 'a bassline in A, like the chords (numbers are semitones)', `seq('SUB', '0 . . 0 | . . 3 . | 0 . . . | 7 . 5 .', { key: 'A' })`],
  ['WOBBLE', 'a wobble bass in A (numbers are wobbles per bar)', `wob('4 - 8 - | 8t - 16 -', { notes: '0 0 -2 3', key: 'A' })`],
  ['CHORDS', 'four chords, one per bar', `chords('Am9 Fmaj7 C G', { style: 'pad' })`],
  ['MELODY', 'a melody sung from the sound', `seq('BAND', '0 . 3 . | 7 . . . | 5 . 3 . | 0 . . .')`],
  ['BREAK', 'the source cut into 16 slices, in order', `slices('0 1 2 3 | 4 5 6 7 | 8 9 10 11 | 12 13 14 15')`],
  ['VOICE', 'your own words, spoken on the radio (live voice)', `radio('This is NOKT. Do you copy?', { as: 'control' })`],
  ['SPREAD', '5 hits spread evenly over the bar', `seq('GRAIN', 'x(5,16)')`],
];
for (const [name, what, code] of ADD) {
  const b = document.createElement('button'); b.className = 'btn mini'; b.textContent = `+ ${name}`; b.title = `${what}:\n${code}`;
  b.onclick = () => addLines(code, what);
  $('#add-row').append(b);
}
$('.pane.code').append(guide.el);
$('#how').onclick = () => guide.toggle();
const openHelp = () => helpCard({ onTour: () => { nudges.reset(); tour(); }, onCode: () => { setView('FULL'); guide.open(); } });
$('#help').onclick = openHelp;
// phones: the secondary top-bar controls fold behind ☰ MORE
$('#more').onclick = () => {
  const open = document.body.classList.toggle('more-open');
  $('#more').classList.toggle('on', open);
  $('#more').setAttribute('aria-expanded', String(open));
};
const explainEl = $('#explain b'), explainBtn = $('#explain-btn');
const showExplain = (on) => { $('#explain').hidden = !on; explainBtn.classList.toggle('on', on); localStorage.setItem('dris:explain', on ? '1' : ''); };
explainBtn.onclick = () => showExplain($('#explain').hidden);
showExplain(localStorage.getItem('dris:explain') === '1');
foldHints();
const ta = $('#editor textarea');
const explainNow = () => {
  const v = ta.value, i = ta.selectionStart, s = v.lastIndexOf('\n', i - 1) + 1, e = v.indexOf('\n', i);
  explainEl.textContent = explain(v.slice(s, e < 0 ? v.length : e));
};
['keyup', 'click', 'input', 'focus'].forEach((ev) => ta.addEventListener(ev, explainNow));

// ───────── SIMPLE view: macros + loop render ─────────
const simple = createSimple({
  params,
  master: {
    get: () => ({ space: engine.space, drift: engine.drift }),
    set(o) {
      if (o.space != null) { space.value = Math.round(o.space * 100); space.oninput(); }
      if (o.drift != null) { drift.value = Math.round(o.drift * 100); drift.oninput(); }
    },
  },
  onMacro(v) { S.density = v.DENSITY; S.chaos = v.CHAOS * 2; },
  onRender: (bars) => render(bars),
});
$('#inst-body').after(simple.el);

// ───────── MIDI learn · INSTALL ─────────
const midimap = createMidiMap({ clock, params, setMacro: (n, v) => simple.setMacro(n, v), log, button: $('#midi') });
let markRaf = 0;  // controls come and go (presets, instruments): re-mark the mapped ones
new MutationObserver(() => { cancelAnimationFrame(markRaf); markRaf = requestAnimationFrame(midimap.mark); }).observe(document.body, { childList: true, subtree: true });
$('#getapp').onclick = showGetApp;
setupInstall($('#install'), log);

let rendering = null;
async function render(bars) {
  if (rendering) return;
  await engine.ready;
  if (!engine.canRecord) return log('✗ render needs AudioWorklet support', 'err');
  if (rec) return log('! stop the BOUNCE recording first', 'warn');
  engine.resume();
  // not playing: start now and let one bar play first, so reverb/echo tails are already in the loop
  rendering = { bars, skip: clock.playing ? 0 : 1, from: null };
  if (!clock.playing) startTransport();
  simple.progress(0.001, rendering.skip ? 'warming up one bar…' : 'waiting for the next bar…');
  $('#render-top').classList.add('rec'); document.body.classList.add('recording');
}
function startRenderAt(time) {
  const r = rendering, secs = r.bars * 16 * clock.stepDur;
  r.from = time;
  const name = ($('#now-playing').textContent || instDef.id).replace(/[^\w.#-]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'dris';
  const file = `${name}-${Math.round(clock.bpm)}bpm-${r.bars}bars.wav`;
  log(`● rendering ${r.bars} bars (${secs.toFixed(1)} s) → ${file}`);
  const tick = setInterval(() => {
    const p = clamp01((engine.now - time) / secs);
    simple.progress(Math.max(0.002, p), `recording bar ${Math.min(r.bars, Math.floor(p * r.bars) + 1)} / ${r.bars}`);
  }, 100);
  engine.recordWindow(time, secs).then((blob) => {
    clearInterval(tick);
    download(blob, file);
    live.add(blob, file, secs, 'loop').then(() => live.reveal());
    simple.progress(1, `${file} — in TAPES below (loops seamlessly)`);
    log(`▾ rendered ${file}`, 'ok');
    rendering = null; $('#render-top').classList.remove('rec'); syncRec();
  });
}
const clamp01 = (x) => Math.max(0, Math.min(1, x));
$('#render-top').onclick = () => render(simple.bars);

// ───────── LIVE: scenes · break · chain · tapes ─────────
const BREAK_MUTE = /^(SUB|HIT|KIT|STUT|BROWN|WHITE|READ)$/;
Object.assign(S, { sceneQ: null, scene: -1, brk: false, brkNext: false, chain: 0, chainBars: 0 });
const live = createLive({
  ctx: engine.ctx, log,
  onSceneSave: () => { const s = snapshot(); s.name = $('#now-playing').textContent || 'moment'; return s; },
  onSceneLaunch(sc, i) {
    engine.resume();
    if (!clock.playing) { applyScene(sc, i); startTransport(); return; }
    S.sceneQ = { sc, i }; live.setQueued(i);
  },
  onBreak() { engine.resume(); S.brkNext = !S.brkNext; live.setBreak(S.brk, S.brkNext); if (!clock.playing) liveBar(0); },
  onChain(n) { S.chain = n; S.chainBars = 0; log(n ? `▸ CHAIN: next scene every ${n} bars` + (live.filled().length < 2 ? ' — save at least 2 scenes (+ A, + B…)' : '') : '▸ CHAIN off'); },
  async onUseTape(t) {
    engine.resume();
    try {
      if (instDef.id !== 'archaeology') await loadInstrument('archaeology');
      await inst.loadFile({ arrayBuffer: () => t.blob.arrayBuffer(), name: t.name.replace(/\.wav$/, '') });
      S.srcKey = null;
      log('⟲ recycled: your recording is now the SOURCE — the voices are carving it', 'ok');
    } catch (e) { log('✗ ' + e.message, 'err'); }
  },
});
simple.el.after(live.el);

// runs on every bar line (and once when idle), before the bar's code cycle
function liveBar(bar, time) {
  if (S.chain && clock.playing) {
    S.chainBars++;
    const f = live.filled(), left = S.chain - (S.chainBars % S.chain);
    if (f.length >= 2) {
      if (left === 4 && !S.brk && !S.brkNext && Math.random() < 0.45) { S.brkNext = true; } // a breath before the change
      if (S.chainBars % S.chain === 0) { const nx = f[(f.indexOf(S.scene) + 1) % f.length]; S.sceneQ = { sc: live.scenes[nx], i: nx }; if (S.brk) S.brkNext = true; }
    }
  }
  if (S.sceneQ) { const q = S.sceneQ; S.sceneQ = null; applyScene(q.sc, q.i, time); }
  if (S.brkNext) {
    S.brkNext = false; S.brk = !S.brk;
    if (S.brk) { S.brkSpace = engine.space; space.value = Math.min(100, Math.round((engine.space + 0.15) * 100)); space.oninput(); log('▸ BREAK — drums out', 'mut'); }
    else { if (S.brkSpace != null) { space.value = Math.round(S.brkSpace * 100); space.oninput(); } log('▸ BACK IN', 'mut'); }
    live.setBreak(S.brk, false);
  }
}
// switch to a scene in place: no instrument rebuild when it's the same instrument
// the patch changes a little before the bar is heard, so the music ducks for that moment and is back on the downbeat
function applyScene(sc, i, time) {
  engine.sceneDip(0.008);
  if (sc.instrument !== instDef.id) {
    restore(sc).then(() => { $('#now-playing').textContent = sc.name; S.cycle = null; S.riseAtBar = true; });
  } else {
    if (time != null) engine.sceneRise(time - 0.004, 0.02); else S.riseAtBar = true;
    const so = sc.inst && sc.inst.source;
    if (so && so.kind !== 'file') { try { inst.setSource(so.kind, so.seed || 1, so.fx || []); } catch (_) {} }
    else if (so && so.kind === 'file' && sc.inst.sample && so.name !== inst.source.name) inst.setState(sc.inst);
    params.restore(sc.params);
    graph.load(sc.graph);
    if (![...graph.cables.values()].some((c) => c.from === 'PAD')) graph.connect('PAD', 'VERB', { quiet: true }), graph.render();
    for (const k in rot) delete rot[k]; Object.assign(rot, sc.rot || {});
    editor.value = sc.code || '';
    try { S.fn = compile(editor.value); } catch (e) { log('✗ ' + e.message, 'err'); }
    S.pending = null; S.fresh = false; S.cycle = null;
    S.srcKey = so ? `${so.kind}|${so.seed || 1}|${(so.fx || []).join()}`.toLowerCase() : null;
    if (clock.mode !== 'FOLLOWER' && sc.bpm && Math.abs(sc.bpm - clock.bpm) > 0.01) clock.setBpm(sc.bpm);
    if (!S.brk) { space.value = Math.round((sc.space ?? 0.25) * 100); space.oninput(); }
    drift.value = Math.round((sc.drift ?? 0.2) * 100); drift.oninput();
    $('#now-playing').textContent = sc.name;
    simple.capture();
  }
  S.scene = i; live.setCurrent(i);
  log(`◆ scene ${'ABCD'[i]} — ${sc.name}`, 'ok');
}

function setView(v) {
  const simpleOn = v === 'SIMPLE';
  document.body.classList.toggle('simple', simpleOn);
  $$('[data-view]').forEach((b) => b.classList.toggle('on', b.dataset.view === v));
  localStorage.setItem('dris:view', v);
  if (simpleOn) simple.capture();
  graph.render();
}
$$('[data-view]').forEach((b) => (b.onclick = () => setView(b.dataset.view)));
setView(localStorage.getItem('dris:view') || 'SIMPLE');

// ───────── keys ─────────
document.addEventListener('keydown', (e) => {
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); $('#save').click(); return; }
  if (mod && e.key === '.') { e.preventDefault(); stopTransport(); return; }
  if (e.target.matches('textarea, input, select') || mod || e.altKey) return;
  if (e.code === 'Space') { e.preventDefault(); clock.playing ? stopTransport() : startTransport(); }
  else if (/^[1-9]$/.test(e.key)) {
    const v = inst.voices[+e.key - 1];
    if (v) { engine.resume(); inst.select && inst.select(v); inst.trigger(v, engine.now + 0.005, { vel: 0.95 }); }
  } else if (e.key === 'm' || e.key === 'M') $('#mutate-now').click();
  else if ((e.key === 'r' || e.key === 'R') && !e.shiftKey) randomBtn.click();
  else if (e.key === '?') openHelp();
  else if (e.key === 'b' || e.key === 'B') live.el.querySelector('.brk').click();
  else if (e.key === 'v' || e.key === 'V') setView(document.body.classList.contains('simple') ? 'FULL' : 'SIMPLE');
  else if (e.key === 'Escape') guide.el.hidden = true;
  else if (/^[a-c]$/i.test(e.key) && e.shiftKey) { const d = INSTRUMENTS[e.key.toUpperCase().charCodeAt(0) - 65]; if (d) loadInstrument(d.id); }
});
document.addEventListener('pointerdown', () => engine.resume(), { capture: true });

// ───────── render loop (scope + instrument canvas + rec timer) ─────────
const readCss = () => {
  const cs = getComputedStyle(document.documentElement), v = (n) => cs.getPropertyValue(n).trim();
  return { fg: v('--fg'), dim: v('--dim'), line: v('--line'), wave: v('--wave'), sig: v('--sig'), sigA: v('--sig-a'), selA: v('--sel-a'), dimA: v('--dim-a'), mono: v('--mono'), glow: v('--glow-c') };
};
let css = readCss();
// colour scheme: lab console (default) · night receiver · tape room
const THEMES = ['console', 'receiver', 'tape'], THEME_NAMES = { console: 'lab console', receiver: 'night receiver', tape: 'tape room' };
$('#theme').addEventListener('click', () => {
  const cur = document.documentElement.dataset.theme || 'console', next = THEMES[(THEMES.indexOf(cur) + 1) % THEMES.length];
  document.documentElement.dataset.theme = next; localStorage.setItem('dris:theme', next);
  css = readCss(); log(`◐ ${THEME_NAMES[next]}`);
});
const scope = $('#scope'), sg = scope.getContext('2d'), td = new Uint8Array(engine.analyser.fftSize);
function frame() {
  requestAnimationFrame(frame);
  if (inst && inst.draw) inst.draw(css);
  const dpr = devicePixelRatio || 1, W = Math.round(scope.clientWidth * dpr), H = Math.round(scope.clientHeight * dpr);
  if (scope.width !== W || scope.height !== H) { scope.width = W; scope.height = H; }
  engine.analyser.getByteTimeDomainData(td);
  let peak = 0; for (const x of td) peak = Math.max(peak, Math.abs(x - 128));
  sg.clearRect(0, 0, W, H);
  sg.strokeStyle = peak > 4 ? css.sig : css.dim; sg.lineWidth = dpr; sg.beginPath();
  sg.shadowColor = css.glow || 'transparent'; sg.shadowBlur = peak > 4 ? 4 * dpr : 0;
  for (let i = 0; i < td.length; i += 4) { const x = (i / td.length) * W, y = (td[i] / 255) * H; i ? sg.lineTo(x, y) : sg.moveTo(x, y); }
  sg.stroke(); sg.shadowBlur = 0;
  if (rec) bounceBtn.textContent = `● REC ${((performance.now() - rec) / 1000).toFixed(1)}s`;
  $('#audio-state').textContent = engine.ctx.state === 'running' ? `${Math.round(engine.ctx.sampleRate / 100) / 10}kHz` : 'AUDIO ASLEEP · CLICK';
}

// ───────── boot ─────────
(async () => {
  await engine.ready;
  if (!engine.hasWorklet) log('! AudioWorklet unavailable — FOLD/STUT/CRUSH pass through', 'warn');
  let last = null;
  try { last = JSON.parse(localStorage.getItem('dris:last') || 'null'); } catch (_) {}
  try { if (last) await restore(last); else await loadInstrument('archaeology'); }
  catch (e) { console.warn(e); await loadInstrument('archaeology'); }
  clock.onBpm(clock.bpm); clock.onState(); setAuto(S.auto);
  explainNow();
  frame();
  if (!localStorage.getItem('dris:seen')) {
    localStorage.setItem('dris:seen', '1');
    log('NOKT — pick a STYLE above, then a preset or ⚄ RANDOM · ? = tour');
    welcome({
      onPlay: () => { showGenre('AMBIENT'); applyPreset(PRESETS[0], presetBar.querySelectorAll('.btn')[1]); },
      onTour: () => { engine.resume(); tour(); },
      onEnter: () => engine.resume(),
    });
  } else {
    log(last ? 'welcome back — your last session is restored · SPACE to play · ? for the tour' : 'NOKT ready — pick a STYLE, then a preset or ⚄ RANDOM · ? = tour');
  }
})();
