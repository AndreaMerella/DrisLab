// DRIS LAB — boot + wiring. Everything audible goes:
//   code cycle ─▶ events ─▶ instrument voice ─▶ patch graph (FOLD/STUT/CRUSH/DLY) ─▶ OUT ─▶ master (DRIFT/SPACE)
import { Engine } from './engine.js';
import { Params } from './params.js';
import { Clock } from './clock.js';
import { PatchGraph } from './graph.js';
import { createFX, FX_ORDER } from './fx.js';
import { PRESETS, randomPatch } from './presets.js';
import { createKit } from './kit.js';
import { compile, runCycle } from './lang.js';
import { Mutator, DEFAULT_RULES } from './mutate.js';
import { Editor } from './ui/editor.js';
import { INSTRUMENTS, byId } from './instruments/index.js';
import { download } from './dsp.js';

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];

const engine = new Engine();
const params = new Params();
const clock = new Clock(engine);
const graph = new PatchGraph($('#graph'), params);
const fx = createFX(engine, params);
const kit = createKit(engine);
const rot = {};
const S = { fn: null, pending: null, cycle: null, rules: [], auto: true, warned: new Set() };
let inst = null, instDef = null, panners = [];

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
  flash: (voice, time) => engine.at(time, () => {
    graph.flashNode(voice);
    const pad = document.querySelector(`.pad[data-voice="${voice}"]`);
    if (pad) { pad.classList.add('hot'); clearTimeout(pad._t); pad._t = setTimeout(() => pad.classList.remove('hot'), 90); }
  }),
};
const mutator = new Mutator({ graph, params, instrument: () => inst, rot, log });

// ───────── patch graph base ─────────
for (const id of FX_ORDER) graph.addNode({ ...fx[id], label: id });
graph.addNode(fx.OUT);

// ───────── editor ─────────
const editor = new Editor($('#editor'), { onEval: evaluate });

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
  if (inst) { inst.voices.forEach((v) => graph.removeNode(v)); inst.dispose(); panners.forEach((p) => p.disconnect()); panners = []; }
  graph.removeNode('KIT');
  for (const k in rot) delete rot[k];
  instDef = byId(id);
  inst = instDef.create(host);
  // spread voices across the stereo field (low voices stay centred)
  inst.voices.forEach((v, i) => {
    const pan = engine.ctx.createStereoPanner();
    pan.pan.value = /SUB|BROWN|READ/.test(v) ? 0 : [-0.35, 0.3, -0.2, 0.45][i % 4];
    inst.outputs[v].connect(pan); panners.push(pan);
    graph.addNode({ id: v, kind: 'src', output: pan, label: v });
  });
  graph.addNode({ id: 'KIT', kind: 'src', output: kit.output, label: 'KIT · classic' });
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
}

// ───────── code → cycles ─────────
// bpm() inside code applies once, when a program is (re)evaluated — after that
// the BPM field / presets / sync own the tempo.
const env = (bar, dry, fresh) => ({
  bar, rot, fresh: !dry && fresh,
  bpm: () => clock.bpm,
  setBpm: dry || !fresh ? () => {} : (n) => { if (clock.mode !== 'FOLLOWER' && Math.abs(n - clock.bpm) > 0.01) clock.setBpm(n); },
  log: dry ? () => {} : (m) => log('» ' + m),
});

function evaluate(code) {
  engine.resume();
  S.warned.clear();
  let fn;
  try {
    fn = compile(code);
    runCycle(fn, env(Math.floor(clock.step / 16) + 1, true)); // dry run: catch runtime + pattern errors now
  } catch (e) {
    log('✗ ' + e.message, 'err'); editor.flash('err'); return;
  }
  if (!clock.playing) {
    S.fn = fn; S.pending = null; S.cycle = null; S.fresh = true;
    startTransport();
    editor.flash('ok'); log('▸ eval · running');
  } else {
    S.pending = fn; editor.flash('queued'); log('▸ eval · swaps on next bar');
  }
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
  S.cycle = { events: res ? res.events : [], steps: res ? res.steps : 16, start: step, i: 0 };
  S.rules = res ? res.rules : S.rules;
}

function dispatch(ev, t, dur) {
  if (ev.kind === 'set') return engine.at(t, () => { try { params.set(ev.key, ev.val); } catch (e) { warnOnce(e.message); } });
  if (ev.kind === 'mutate') return engine.at(t, () => mutator.apply(ev.rule));
  if (ev.kind === 'source') return engine.at(t, () => {
    if (!inst.setSource) return warnOnce(`${instDef.name} has no generated sources`);
    try { const m = inst.setSource(ev.src, ev.seed); if (m) log('◇ ' + m); } catch (e) { warnOnce(e.message); }
  });
  const tg = ev.target, opts = { ...ev.opts, dur: (ev.opts.steps || 1) * dur };
  if (tg === 'KIT') { kit.trigger(t, ev.opts); host.flash('KIT', t); return; }
  if (tg === 'STUT') { fx.STUT.gate(t, opts.dur); host.flash('STUT', t); return; }
  if (inst.voices.includes(tg)) return inst.trigger(tg, t, opts);
  warnOnce(`no voice "${tg}" on ${instDef.name} — try ${inst.voices.join(' ')} STUT KIT`);
}

clock.onStep = (step, time, dur) => {
  const s16 = step % 16;
  if (s16 === 0) {
    const bar = step / 16;
    if (S.pending || !S.cycle || step - S.cycle.start >= S.cycle.steps) newCycle(bar, step);
    if (S.auto) engine.at(time, () => mutator.onBar(bar, S.rules));
    engine.at(time, () => ($('#bar').textContent = String(bar + 1).padStart(3, '0')));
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
  engine.at(time, () => stepCells.forEach((cell, i) => cell.classList.toggle('on', i === s16)));
};

// ───────── transport + top bar ─────────
const stepCells = Array.from({ length: 16 }, (_, i) => {
  const d = document.createElement('i'); if (i % 4 === 0) d.className = 'q'; $('#steps').append(d); return d;
});
function startTransport() {
  engine.resume();
  if (!S.fn && !S.pending) { try { S.fn = compile(editor.value); S.fresh = true; } catch (e) { log('✗ ' + e.message, 'err'); } }
  S.cycle = null;
  clock.start();
}
function stopTransport() {
  clock.stop(); S.cycle = null;
  stepCells.forEach((c) => c.classList.remove('on'));
  fx.STUT.gate(engine.now, 0);
  fx.CHOP.reset();
}
$('#play').onclick = startTransport;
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
  fx.syncBpm(b);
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
  if (!engine.canRecord) return log('✗ bounce needs AudioWorklet support', 'err');
  if (!rec) {
    if (!clock.playing) startTransport();
    engine.startRecording(); rec = performance.now();
    bounceBtn.classList.add('rec'); log('● recording master — press again to stop');
  } else {
    const secs = ((performance.now() - rec) / 1000).toFixed(1); rec = null;
    bounceBtn.classList.remove('rec'); bounceBtn.textContent = 'BOUNCE WAV';
    const blob = await engine.stopRecording();
    download(blob, `dris-${instDef.id}-${Math.round(clock.bpm)}bpm-${stamp()}.wav`);
    log(`▾ bounced ${secs}s → WAV`, 'ok');
  }
};
const stamp = () => new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);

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
  params.restore(p.params);
  graph.load(p.graph);
  Object.assign(rot, p.rot || {});
  if (clock.mode !== 'FOLLOWER') clock.setBpm(p.bpm || 138);
  S.fresh = false; // the patch's saved tempo wins over bpm() in its code
  drift.value = Math.round((p.drift ?? 0.2) * 100); drift.oninput();
  space.value = Math.round((p.space ?? 0.25) * 100); space.oninput();
  setAuto(p.autoMutate !== false);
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

// ───────── presets + randomizer ─────────
const presetBar = $('#presets');
async function applyPreset(p, btn) {
  engine.resume();
  try {
    await restore(p);
    if (p.random) inst.voices.forEach((v) => Math.random() < 0.6 && inst.dig(v)); // dig somewhere new in the source
    $$('#presets .btn').forEach((b) => b.classList.toggle('on', b === btn));
    log(`▸ ${p.name}`, 'ok');
    if (!clock.playing) startTransport();
  } catch (e) { log('✗ ' + e.message, 'err'); }
}
PRESETS.forEach((p) => {
  const b = document.createElement('button');
  b.className = 'btn'; b.textContent = p.name;
  b.onclick = () => applyPreset(p, b);
  presetBar.append(b);
});
const randomBtn = document.createElement('button');
randomBtn.className = 'btn random'; randomBtn.textContent = '⚄ RANDOM'; randomBtn.title = 'R';
randomBtn.onclick = () => applyPreset(randomPatch(), randomBtn);
presetBar.insertBefore(randomBtn, presetBar.querySelector('.btn'));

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
  else if (/^[a-c]$/i.test(e.key) && e.shiftKey) { const d = INSTRUMENTS[e.key.toUpperCase().charCodeAt(0) - 65]; if (d) loadInstrument(d.id); }
});
document.addEventListener('pointerdown', () => engine.resume(), { capture: true });

// ───────── render loop (scope + instrument canvas + rec timer) ─────────
const cs = getComputedStyle(document.documentElement);
const v = (n) => cs.getPropertyValue(n).trim();
const css = { fg: v('--fg'), dim: v('--dim'), line: v('--line'), wave: v('--wave'), sig: v('--sig'), sigA: v('--sig-a'), selA: v('--sel-a'), dimA: v('--dim-a'), mono: v('--mono') };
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
  for (let i = 0; i < td.length; i += 4) { const x = (i / td.length) * W, y = (td[i] / 255) * H; i ? sg.lineTo(x, y) : sg.moveTo(x, y); }
  sg.stroke();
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
  log('DRIS LAB ready — pick a PRESET or press R for RANDOM · SPACE play · 1–4 voices · M mutate');
  frame();
})();
