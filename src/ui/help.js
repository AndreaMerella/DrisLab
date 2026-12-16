// Onboarding: first-visit welcome, a spotlight tour, the HOW TO CODE drawer
// (plain-language guide + one-click recipes) and a live "this line means…" explainer.
import { h } from './drag.js';

// ───────────── welcome ─────────────
export function welcome({ onPlay, onTour, onEnter }) {
  const close = () => box.remove();
  const box = h('div', { class: 'overlay welcome', role: 'dialog', 'aria-label': 'Welcome to NOKT' },
    h('div', { class: 'card' },
      h('div', { class: 'brand big' }, document.querySelector('.top .brand .logo').cloneNode(true)),
      h('p', { class: 'lead' }, 'An instrument for ambient, IDM, jungle, drill’n’bass, breakcore, glitch and vaporwave — built from one sound.'),
      h('ol', { class: 'how3' },
        h('li', {}, h('b', {}, 'One sound'), ' — rain, surf, a forest, an old piano, or your own microphone — is the raw material.'),
        h('li', {}, h('b', {}, 'Four voices'), ' carve it into a kick, a hit, a melody and a texture. Chords float on top.'),
        h('li', {}, h('b', {}, 'A few lines of code'), ' are the score. Change one while it plays — it lands on the next bar.')),
      h('div', { class: 'row' },
        h('button', { class: 'btn big sig', onclick: () => { close(); onPlay(); } }, '▶ PLAY SOMETHING'),
        h('button', { class: 'btn big', onclick: () => { close(); onTour(); } }, 'TAKE THE 1-MINUTE TOUR'),
        h('button', { class: 'btn big ghost', onclick: () => { close(); onEnter(); } }, 'LET ME IN')),
      h('p', { class: 'fine' }, 'Headphones recommended · everything runs in your browser, nothing is uploaded · press ? any time for help')));
  document.body.append(box);
  box.querySelector('.btn').focus();
}

// ───────────── tour ─────────────
const STEPS = [
  ['.grp.view', '1 · TWO VIEWS', '<b>SIMPLE</b> = style, sound, four knobs, the patch and EXPORT LOOP — everything you need to make a loop. <b>FULL</b> adds the four voices, sample tools and the code. Switch any time (key <kbd>V</kbd>).'],
  ['#soundbar', '2 · PICK A STYLE', 'Each style has hand-made presets. <b>⚄ RANDOM</b> writes a brand-new piece in that style — press it (or the <kbd>R</kbd> key) until you hear something you love.'],
  ['.srcbar.main', '3 · THE SOURCE', 'Everything you hear is carved from <b>one sound</b>: a place (rain, forest, waves…), an instrument (rhodes, choir…), a rhythm, <b>your own file</b> or <b>4 seconds of your microphone</b>. <b>↻ VARIATION</b> generates another take.'],
  ['.macros', '4 · FOUR KNOBS + EXPORT LOOP', '<b>MOOD</b> dark ↔ bright · <b>DENSITY</b> sparse ↔ busy · <b>SPACE</b> dry ↔ huge · <b>CHAOS</b> calm ↔ broken. 50 = the preset as designed; double-click a knob to go back. <b>⤓ EXPORT LOOP</b> records 4–32 bars as a WAV that loops seamlessly — ready for any DAW.'],
  ['.liverow', '5 · LIVE + TAPES', '<b>+ A … + D</b> save moments as scenes; click one and it takes over <b>on the next bar</b>. <b>BREAK</b> drops the drums for a pause, <b>CHAIN</b> walks through your scenes by itself. Every recording lands in <b>TAPES</b>: <b>MIC</b> (the mix with you on it) and <b>VOICE</b> (you alone), <b>BOUNCE</b>, <b>LOOP</b>. ▶ listens, <b>⤓ WAV</b> saves the file, <b>⟲ SOURCE</b> turns it into a new instrument.'],
  ['.srcbar.tools', '6 · EDIT THE SAMPLE', 'Tools stack in the order you click them: <b>REV</b> backwards, <b>SLOW</b> half speed, <b>VAPOR</b> slowed warm wobbly tape, <b>WARM</b> softer and rounder, <b>SHUF</b> re-cut, <b>OCT</b> up an octave. <b>RESET</b> brings back the original.'],
  ['.pads', '7 · FOUR VOICES', 'HIT, SUB, BAND and GRAIN play the same sample four ways. Click a pad (or keys <kbd>1</kbd>–<kbd>4</kbd>) to hear it. <b>Drag any number up/down</b>, double-click to reset. <b>◀ REV</b> plays that voice backwards. Drag on the waveform to choose <i>where</i> a voice digs.'],
  ['#graph', '8 · THE PATCH', 'Sound flows left → right through effects into OUT. Click a cable to cut it. Click a filled ● then an empty ○ to connect. Drag the numbers. A <span class="mut">red flash</span> is the patch mutating itself — AUTO-MUTATE in the top bar turns that off.'],
  ['#editor', '9 · THE CODE IS THE SCORE', 'Each line says <b>who plays, and when</b>. Change a number or a pattern and press <kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>Enter</kbd> — it switches on the next bar without stopping. The strip below explains whatever line your cursor is on.'],
  ['#how', '10 · HOW TO CODE', 'A plain-language guide, the pattern alphabet, and <b>recipes you can drop in with one click</b>. No programming experience needed.'],
  ['.top', '11 · PLAY · SHAPE · EXPORT', '<kbd>Space</kbd> plays/stops. <b>? HELP</b> shows the four workflows (loop, live, recycle, visuals). <b>DRIFT</b> = tape wobble, <b>SPACE</b> = the size of the room. <b>BOUNCE WAV</b> records exactly what you hear. <b>SAVE</b> keeps everything (sound, patch, code) in a .dris file; <b>OPEN</b> loads one back.'],
];

export function tour(start = 0) {
  let i = start;
  const hole = h('div', { class: 'tour-hole' });
  const title = h('b'), body = h('p'), count = h('span', { class: 'dim' });
  const back = h('button', { class: 'btn', onclick: () => go(i - 1) }, '← BACK');
  const next = h('button', { class: 'btn sig', onclick: () => go(i + 1) }, 'NEXT →');
  const card = h('div', { class: 'tour-card', role: 'dialog' }, h('div', { class: 'tour-top' }, title, count), body,
    h('div', { class: 'row' }, h('button', { class: 'btn ghost', onclick: () => end() }, 'SKIP'), h('span', { class: 'spacer' }), back, next));
  const wrap = h('div', { class: 'tour' }, hole, card);
  const key = (e) => { if (e.key === 'Escape') end(); else if (e.key === 'ArrowRight') go(i + 1); else if (e.key === 'ArrowLeft') go(i - 1); };
  const place = () => {
    const el = document.querySelector(STEPS[i][0]);
    const r = el ? el.getBoundingClientRect() : { left: innerWidth / 2, top: innerHeight / 2, width: 0, height: 0 };
    const pad = 4;
    Object.assign(hole.style, { left: r.left - pad + 'px', top: r.top - pad + 'px', width: r.width + pad * 2 + 'px', height: r.height + pad * 2 + 'px' });
    const cw = Math.min(380, innerWidth - 24), below = r.top + r.height + 14, ch = card.offsetHeight || 180;
    const top = below + ch < innerHeight ? below : r.top - ch - 14 > 0 ? r.top - ch - 14 : Math.max(12, innerHeight - ch - 12);
    Object.assign(card.style, { width: cw + 'px', left: Math.max(12, Math.min(innerWidth - cw - 12, r.left)) + 'px', top: top + 'px' });
  };
  function go(n) {
    if (n >= STEPS.length) return end();
    i = Math.max(0, n);
    const [, t, b] = STEPS[i];
    title.textContent = t; body.innerHTML = b; count.textContent = `${i + 1}/${STEPS.length}`;
    back.disabled = i === 0; next.textContent = i === STEPS.length - 1 ? 'DONE ✓' : 'NEXT →';
    const sel = STEPS[i][0], fullOnly = /tools|pads|editor|#how/.test(sel), simpleOnly = sel === '.macros';
    if (fullOnly && document.body.classList.contains('simple')) document.querySelector('[data-view="FULL"]').click();
    if (simpleOnly && !document.body.classList.contains('simple')) document.querySelector('[data-view="SIMPLE"]').click();
    const el = document.querySelector(sel);
    if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
    requestAnimationFrame(place);
  }
  function end() { wrap.remove(); removeEventListener('keydown', key, true); removeEventListener('resize', place); }
  addEventListener('keydown', key, true); addEventListener('resize', place);
  document.body.append(wrap);
  go(i);
}

// ───────────── HOW TO CODE drawer ─────────────
export const RECIPES = [
  ['A heartbeat kick on every beat', `seq('SUB', 'X . . . | X . . . | X . . . | X . . .')`],
  ['Triplet hats (12 steps = triplets)', `seq('GRAIN', 'x x x | x x x | x x x | x x*3 x')`],
  ['A jungle break, slice by slice (source: jungle, break, or your own 2-bar loop)', `source('jungle', 3)
slices('0 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 | 16 17 18 19 20 21 22 23 24 25 26 27 28 29 30 31', { bars: 2 })`],
  ['Edit the break: repeat the snare and roll it', `slices('0 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 | 16 17 18 19 20 21 22 23 8 9 12 13 12 12*2 12*3 12*4', { bars: 2 })`],
  ['A breakcore roll at the end of the bar', `seq('GRAIN', '. . . . | . . . . | . . . . | x*8 . x*4 .')`],
  ['Hits that only sometimes happen', `seq('HIT', 'x?0.3 . x?0.5 . | x?0.3 . . x?0.6 | . x?0.4 . . | x?0.5 . x?0.3 .')`],
  ['A sad chord progression with bass', `chords('Am Fmaj7 C G', { style: 'pad', bass: true })`],
  ['Vaporwave electric piano', `chords('Fmaj7 Em7 Dm7 Cmaj7', { style: 'keys', rhythm: 'x . . . | . . . x | . . x . | . . . .' })`],
  ['Glass bells, one chord per 2 bars', `chords('Cmaj9 Am9 Fmaj9 G6', { style: 'glass', bars: 2, rhythm: 'x . . x | . . x . | . . . . | . . . .' })`],
  ['A melody that changes every bar', `seq('BAND', choose(['0 . 3 . | 7 . . . | . . . . | . . . .', '7 . 5 . | 3 . . . | 0 . . . | . . . .', '12 . . 10 | . . 7 . | . . . . | . . . .']))`],
  ['Put the bass in the key of the chords', `key('E'); chords('Em - Fmaj7 -', { style: 'pad', bars: 2 })`],
  ['A deep sub that slides between notes (no wobble)', `wob('0 - - - | - - - . | . . 0 - | - - 0 -', { notes: '0 0 -2 0', glide: 0.12 })`],
  ['A halftime beat cut from the break: snare on 3', `slices('. . . . | . . . . | 4 . . . | . . . .')`],
  ['A slow, heavy wobble bass', `wob('2 - - - | 4 - 8 - | 2 - - - | 8t - 16 -', { notes: '0 0 0 0 -2 -2', cut: 120, res: 8 })`],
  ['Four kinds of wobble, one per bar', `wob('4 - 8 - | 8t - - - | 4 - 16 - | 2 - - -', { shape: ['sine', 'down', 'up', 'square'][bar % 4] })`],
  ['A growl that changes speed on every step', `wob('16 8t 32 . | 4t 16t 8 32 | 16 . 32 8t | 2 - 16t 32', { notes: '0 0 12 0 3 0 -2 12', grit: 0.9, res: 11, depth: 0.9 })`],
  ['Wobble whatever is patched into FILT, on the beat', `set('FILT.rate', 4)   // 0 BAR · 2 1/4 · 4 1/8 · 6 1/16 · 8 1/32
set('FILT.lfo', 0.6)    // how far it opens`],
  ['Five hits spread evenly over the bar', `seq('GRAIN', 'x(5,16)')`],
  ['A bassline that changes note every bar', `seq('SUB', '<0 7 -5 3> . . . | . . 0 . | . . . . | . . . .')`],
  ['A jungle edit with doubled hits', `slices('0 1 [2 2] 3 | 4 5 6 7 | 8 9 10 11 | 12 [13 13] 14 15')`],
  ['A stutter fill every 4th bar', `every(4, () => seq('STUT', '. . . . | . . . . | . . . . | x*4 . . .'))`],
  ['Swap the sound for a forest', `source('forest', 3)`],
  ['Slow the sound down, vaporwave style', `source('rhodes', 2, ['vapor'])`],
  ['Play the snare backwards', `set('HIT.rev', 1)`],
  ['Slowly sweep a filter forever', `rule('nudge', { every: 1, target: 'FILT.cut', range: [400, 6000] })`],
  ['Rotate the grain pattern every 2 bars', `rule('shift', { every: 2, voice: 'GRAIN' })`],
  ['Melt the melody into echoes over 4 bars', `mix('BAND', { echo: [0, 0.7] }, { over: 4 })`],
  ['Drop the drums every 8th bar', `every(8, () => mix('HIT', { mute: true }))`],
  ['Put the chords far away in a huge room', `mix('PAD', { level: -4, room: 0.6 }); mix('ROOM', { size: 6 })`],
  ['A slow auto-pan on the grains', `mix('GRAIN', { pan: sine(4, -0.8, 0.8) })`],
  ['Intercepted radio: the next line every 2 bars', `every(2, () => radio())`],
  ['A numbers station, quietly', `radio('numbers', { vol: 0.6 })`],
  ['Radio lines without the radio (clean voice, lower)', `radio('tower', { clean: true, pitch: -3 })`],
  ['Your own words on the radio (live voice)', `radio('Bravo six, the package is in the river. Over.', { as: 'bravo' })`],
  ['A conversation you write', `radio('Control, do you copy?', { as: 'bravo' }); beat(8); radio('Copy. Say your position.', { as: 'control' })`],
  ['A robot reads your words on the radio', `radio('Signal lost. Repeat: signal lost.', { as: 'unit', robot: true })`],
  ['A clean spoken line over the music', `every(4, () => say('we were never here', { as: 'narrator', vol: 0.7 }))`],
];

const GUIDE = `
<section><h3>The idea in one minute</h3>
<p>The code is a <b>score for one bar</b> (or a few). NOKT plays it in a loop, forever.
Every line says <b>who</b> plays and <b>when</b>. Change anything and press <kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>Enter</kbd>:
the new version starts on the next bar and the music never stops.</p>
<p>Made a typo? Nothing breaks. The old version keeps playing and the console (under the code) tells you what was wrong.
Lines starting with <code>//</code> are notes for humans; the computer ignores them. <kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>/</kbd> turns a line on or off.</p></section>

<section><h3>Reading a pattern</h3>
<pre class="ex">seq('SUB', 'X . . . | . . . . | X . . . | . . . .')
            1 . . .   2 . . .   3 . . .   4 . . .</pre>
<p><code>seq('WHO', 'PATTERN')</code> — the pattern is a bar cut into steps. 16 steps = 16th notes; the <code>|</code> are only there so you can see the 4 beats.
That line plays SUB on beat 1 and beat 3.</p>
<table class="alpha">
<tr><td><code>x</code></td><td>play</td><td><code>X</code></td><td>play louder (accent)</td></tr>
<tr><td><code>.</code></td><td>silence</td><td><code>x*3</code></td><td>a roll: 3 fast hits inside one step</td></tr>
<tr><td><code>x?0.5</code></td><td>50% chance to play</td><td><code>x?</code></td><td>same as ?0.5</td></tr>
<tr><td><code>7</code></td><td>play 7 semitones higher</td><td><code>-12</code></td><td>an octave lower</td></tr>
<tr><td><code>x(3,8)</code></td><td>3 hits spread over 8 steps</td><td><code>[x x]</code></td><td>two hits squeezed into one step</td></tr>
<tr><td><code>&lt;0 7 -5&gt;</code></td><td>one of them each bar, in turn</td><td><code>x(5,16,2)</code></td><td>the same spread, turned by 2</td></tr>
</table>
<p><b>12 steps = triplets</b> (swingy, rolling): <code>'x x x | x x x | x x x | x x x'</code>.
Any other count is stretched across the bar — 10 steps against 16 makes a polyrhythm.
<code>{ bars: 2 }</code> stretches a pattern over 2 bars. <code>euclidean(16, 5)</code> spreads 5 hits as evenly as possible over 16 steps.</p></section>

<section><h3>Who can play</h3>
<table class="alpha who">
<tr><td><code>SUB</code></td><td>kick / bass — a clean sub tuned to the source</td></tr>
<tr><td><code>HIT</code></td><td>snare / percussion — a short slice of the source</td></tr>
<tr><td><code>BAND</code></td><td>melody — the source sung through one resonant note</td></tr>
<tr><td><code>GRAIN</code></td><td>texture / hats — clouds of tiny pieces</td></tr>
<tr><td><code>STUT</code></td><td>freezes and repeats whatever passes through the STUT effect</td></tr>
<tr><td><code>chords()</code></td><td>the chord engine (the PAD node in the patch)</td></tr>
</table>
<p>Other instruments (tabs above the sample) have their own voices — the tab shows their names and keys 1–4 play them.</p></section>

<section><h3>Chords</h3>
<pre class="ex">chords('Am9 Fmaj7 C G', { style: 'keys', bars: 1, rhythm: 'x . . x | . . x . | . . . . | . . . .', bass: true })</pre>
<p>One chord per bar (<code>bars: 2</code> = two bars each). <code>-</code> holds the last chord one more slot: <code>'Am - F -'</code>.
Without <code>rhythm</code> each chord is held; with it the chord is struck on every <code>x</code>. <code>bass: true</code> adds the root underneath.
Chords move smoothly by themselves (automatic voice-leading).</p>
<p><b>Chord names:</b> <code>C</code> major · <code>Am</code> minor · <code>Fmaj7</code> <code>Dm7</code> <code>G7</code> · <code>Cmaj9</code> <code>Am9</code> · <code>Dsus2</code> <code>Gsus4</code> · <code>Cadd9</code> · <code>C6</code> · <code>Bdim</code> · sharps/flats: <code>F#m</code> <code>Bbmaj7</code> · bass note: <code>C/E</code></p>
<p><b>Styles:</b> <code>pad</code> warm and slow · <code>keys</code> electric piano · <code>stab</code> short and plucky · <code>glass</code> bells · <code>choir</code> voices</p></section>

<section><h3>Changing sounds from code</h3>
<p><code>set('HIT.len', 0.2)</code> sets any number you can drag on screen. <b>Hover a number to see its name.</b> Useful ones:</p>
<table class="alpha who">
<tr><td><code>HIT.pos</code> <code>BAND.pos</code>…</td><td>where in the sample a voice digs (0 = start, 1 = end)</td></tr>
<tr><td><code>HIT.rev</code></td><td>1 = play backwards</td></tr>
<tr><td><code>BAND.peak</code></td><td>which of the 8 notes found in the sample BAND sings</td></tr>
<tr><td><code>PAD.cut</code></td><td>how bright the chords are</td></tr>
<tr><td><code>VERB.mix</code> <code>DLY.fb</code></td><td>reverb amount · how long echoes repeat</td></tr>
</table>
<p><code>source('rain', 3)</code> swaps the whole sound (3 = which variation). Add tools: <code>source('rhodes', 2, ['vapor', 'rev'])</code>.
Sounds: rain forest waves fan hum radio · chord rhodes choir glass · break jungle glitch metal.</p></section>

<section><h3>Mixing from the code</h3>
<p><code>mix('BAND', { level: -6, pan: 0.3, room: 0.4, echo: 0.2 })</code> works the desk: level in dB (0 = as designed), pan −1…1, and how much goes to the <b>ROOM</b> reverb and the <b>ECHO</b>. <code>mute: true</code> · <code>solo: true</code>.</p>
<p>Write a value as <code>[from, to]</code> and it glides: <code>mix('PAD', { level: [-30, 0] }, { over: 8 })</code> fades the chords in over 8 bars. The returns: <code>mix('ROOM', { size: 6 })</code> · <code>mix('ECHO', { fb: 0.6 })</code> · <code>mix('MASTER', { level: -3 })</code>.</p>
<p>This is what makes the mix part of the piece: <code>every(8, () =&gt; mix('HIT', { mute: true }))</code> drops the drums on every 8th bar, by itself.</p></section>
<section><h3>Radio voices</h3>
<p><code>radio()</code> puts the next line of an intercepted conversation on air — squelch, static, a telephone-thin voice. It walks the conversation in order. <code>radio('numbers')</code> picks a scene: <b>nightjar</b> (lights over the water), <b>numbers</b> (a numbers station), <b>tower</b> (a pilot in trouble), <b>all</b> (the frequency closes). <code>radio(3)</code> is line 3 (0–21), <code>radio('random')</code> any line.</p>
<p>Options: <code>{ vol: 0.7 }</code> · <code>{ pitch: -3 }</code> in semitones · <code>{ clean: true }</code> without the radio. The <b>RADIO</b> source has the same voices in it, so GRAIN and BAND chop the words. Or record them: <b>AUDIO IN</b> + <b>RADIO VOICE</b>, or <b>● TAKE</b>.</p>
<p><b>Live voices</b> — write any words and they're spoken: <code>radio('Bravo six, hold position.', { as: 'bravo' })</code> on the radio, <code>say('we were never here')</code> clean. <code>{ robot: true }</code> makes any voice a robot (ring modulated; <code>robot: 90</code> sets how low or high it buzzes, in Hz). <code>as</code> names a character, and a name always gets the same voice (or pick one of 904 by number: <code>{ as: 212 }</code>). The first time, the voice downloads once (about 105 MB) and then works offline; a new line takes a second or two to make, so the first pass says <i>tuning in…</i> and it plays from the next time round. Live voices run in the browser; the app plays the 22 built-in lines.</p></section>

<section><h3>Making it move</h3>
<p><code>every(4, () => …)</code> — do something only every 4th bar. <code>choose([a, b, c])</code> picks one at random each bar. <code>rand(0.2, 0.8)</code> a random number.</p>
<p><b>Rules</b> slowly mutate the piece while AUTO-MUTATE is on:</p>
<table class="alpha who">
<tr><td><code>rule('nudge', { every: 2, target: 'FILT.cut', range: [400, 6000] })</code></td><td>wander a value inside a range</td></tr>
<tr><td><code>rule('dig', { every: 4, voice: 'GRAIN' })</code></td><td>move a voice to a new spot in the sample</td></tr>
<tr><td><code>rule('shift', { every: 4, voice: 'HIT' })</code></td><td>rotate a voice's pattern</td></tr>
<tr><td><code>rule('rewire', { every: 4 })</code></td><td>move one cable in the patch</td></tr>
</table></section>
`;

export function codeGuide({ insert }) {
  const list = h('div', { class: 'recipes' }, ...RECIPES.map(([t, code]) => h('div', { class: 'recipe' },
    h('div', { class: 'recipe-top' }, h('b', {}, t), h('button', { class: 'btn mini sig', title: 'add to the end of your code and play it', onclick: () => insert(code, t) }, '+ TRY IT')),
    h('code', {}, code))));
  const body = h('div', { class: 'guide-body' });
  body.innerHTML = GUIDE;
  const tabs = h('div', { class: 'seg' });
  const show = (which) => { body.hidden = which !== 'guide'; list.hidden = which !== 'recipes'; [...tabs.children].forEach((b) => b.classList.toggle('on', b.dataset.v === which)); };
  tabs.append(h('button', { class: 'btn', 'data-v': 'guide', onclick: () => show('guide') }, 'GUIDE'), h('button', { class: 'btn', 'data-v': 'recipes', onclick: () => show('recipes') }, 'RECIPES'));
  const panel = h('aside', { class: 'drawer', hidden: '' },
    h('div', { class: 'pane-head' }, h('span', {}, 'HOW TO CODE'), tabs, h('button', { class: 'btn mini', onclick: () => (panel.hidden = true) }, '✕ CLOSE')),
    h('div', { class: 'drawer-scroll' }, body, list));
  show('guide');
  return { el: panel, open(which = 'guide') { panel.hidden = false; show(which); }, toggle() { panel.hidden = !panel.hidden; } };
}

// ───────────── live line explainer ─────────────
const WHO = { SUB: 'the kick / sub', HIT: 'the hit (snare)', BAND: 'the melody voice', GRAIN: 'the grain texture', STUT: 'the stutter effect', KIT: 'the classic drum kit',
  BROWN: 'the low noise voice', WHITE: 'the bright noise voice', CRACK: 'the crackle voice', PINK: 'the pitched noise voice', READ: 'the byte reader', SCAN: 'the byte scanner', BIT: 'the bit voice', PAD: 'the chords' };
const str = (s) => { const m = /^\s*(['"`])([\s\S]*?)\1/.exec(s); return m ? m[2] : null; };
function describePattern(p) {
  const toks = p.replace(/\|/g, ' ').trim().split(/\s+/).filter(Boolean);
  const n = toks.length; let hits = 0, acc = 0, roll = 0, maybe = 0, notes = new Set();
  for (const t of toks) {
    if (/^[.\-~_]/.test(t)) continue;
    hits++; if (t[0] === 'X') acc++; if (t.includes('*')) roll++; if (t.includes('?')) maybe++;
    const m = /^([+-]?\d+)/.exec(t); if (m && +m[1] !== 0) notes.add(+m[1]);
  }
  const grid = n === 16 ? '16 steps (16th notes)' : n === 12 ? '12 steps (triplets — rolling swing)' : n === 8 ? '8 steps (8th notes)' : n === 4 ? '4 steps (one per beat)' : `${n} steps stretched over the bar (a polyrhythm)`;
  const bits = [`${hits} hit${hits === 1 ? '' : 's'} over ${grid}`];
  if (acc) bits.push(`${acc} accented`); if (roll) bits.push(`${roll} roll${roll > 1 ? 's' : ''}`); if (maybe) bits.push(`${maybe} that only sometimes play`);
  if (notes.size) bits.push(`notes ${[...notes].sort((a, b) => a - b).map((x) => (x > 0 ? '+' : '') + x).join(' ')} semitones`);
  return bits.join(', ');
}
export function explain(line) {
  const l = line.trim();
  if (!l) return 'an empty line — put your cursor on a line of code to see what it does';
  if (l.startsWith('//')) return 'a comment: a note for humans, the computer ignores it';
  let m;
  if ((m = /^bpm\(\s*([\d.]+)/.exec(l))) return `tempo: ${m[1]} beats per minute (applies when you press Ctrl/Cmd+Enter; the BPM box can override it)`;
  if ((m = /^source\(\s*['"](\w+)['"]\s*(?:,\s*(\d+))?\s*(?:,\s*\[([^\]]*)\])?/.exec(l))) {
    const tools = m[3] ? m[3].replace(/['"\s]/g, '').split(',').filter(Boolean) : [];
    return `swap the SOURCE for a generated "${m[1]}" sound (variation #${m[2] || 1})${tools.length ? ', then apply the sample tools ' + tools.join(' → ') : ''}. Every voice now plays this sound.`;
  }
  if ((m = /^chords\(\s*(['"])(.*?)\1(.*)$/.exec(l))) {
    const ch = m[2].replace(/\|/g, ' ').trim().split(/\s+/).filter(Boolean), rest = m[3];
    const style = /style:\s*['"](\w+)/.exec(rest), bars = /bars:\s*([\d.]+)/.exec(rest), rh = /rhythm:\s*['"]([^'"]+)/.exec(rest);
    return `play the chords ${ch.join(' → ')} with the "${style ? style[1] : 'pad'}" sound, ${bars ? bars[1] : 1} bar${bars && +bars[1] !== 1 ? 's' : ''} per chord` +
      (rh ? `, struck in a rhythm (${describePattern(rh[1])})` : ', each one held') + (/bass:\s*true/.test(rest) ? ', with a bass note underneath' : '');
  }
  if ((m = /^(?:seq|p)\(\s*['"](\w+)['"]\s*,\s*(.*)$/.exec(l))) {
    const who = WHO[m[1].toUpperCase()] || m[1].toUpperCase(), arg = m[2];
    const bars = /bars:\s*([\d.]+)/.exec(arg), stretch = bars ? ` — stretched over ${bars[1]} bars` : '';
    let e;
    if ((e = /^euclidean\(\s*(\d+)\s*,\s*(\d+)/.exec(arg))) return `${who}: ${e[2]} hits spread as evenly as possible over ${e[1]} steps${stretch}`;
    if (/^choose\(/.test(arg)) return `${who}: each bar picks one of several patterns at random${stretch}`;
    const p = str(arg); if (p != null) return `${who}: ${describePattern(p)}${stretch}`;
  }
  if ((m = /^set\(\s*['"]([\w.]+)['"]\s*,\s*(.+?)\)\s*;?\s*(\/\/.*)?$/.exec(l))) return `set ${m[1]} to ${m[2]} (the same number you can drag on screen)`;
  if ((m = /^every\(\s*(\d+)\s*,\s*\(\)\s*=>\s*(.*)$/.exec(l))) return `every ${m[1]} bar${m[1] === '1' ? '' : 's'}, do: ${explain(m[2].replace(/\)\s*$/, '')).replace(/^set /, 'set ')}`;
  if ((m = /^rule\(\s*['"](\w+)['"]\s*,\s*\{(.*)\}/.exec(l))) {
    const ev = /every:\s*(\d+)/.exec(m[2]), t = /target:\s*['"]([\w.]+)/.exec(m[2]), v = /voice:\s*['"](\w+)/.exec(m[2]), rg = /range:\s*\[([^\]]+)\]/.exec(m[2]);
    const when = `every ${ev ? ev[1] : 4} bars (while AUTO-MUTATE is on)`;
    if (m[1] === 'nudge') return `${when}: let ${t ? t[1] : 'a random value'} wander${rg ? ' between ' + rg[1].replace(',', ' and') : ''}`;
    if (m[1] === 'dig') return `${when}: move ${v ? v[1] : 'a voice'} to a new spot in the sample`;
    if (m[1] === 'shift') return `${when}: rotate ${v ? v[1] : 'a voice'}'s pattern so it lands differently`;
    if (m[1] === 'rewire') return `${when}: move one cable in the patch`;
  }
  if (/^wob\(/.test(l)) return 'wob: a wobble bass on SUB — each number is a held note whose filter opens and closes that many times per bar (8 = eighths, 4t = quarter triplets), restarting on every note (0 = a plain sub, no wobble); . is silence, - holds the note';
  if (/^key\(/.test(l)) return 'key: from here on the sub, the bass and the melody play in this key, so they agree with the chords';
  if (/^slices\(/.test(l)) return 'slices: plays the source as a chopped break — each number is one 16th of the sample, so 0 1 2 … 31 is the break straight and anything else is an edit (12*4 = roll slice 12)';
  if (/^const \w+\s*=/.test(l)) return 'names a value (a pattern, a helper) so the lines below can use it';
  if (/^say\(/.test(l)) return 'say: speaks your words with a live voice (as: a character name keeps the same voice)';
  if (/^radio\(/.test(l)) return 'radio: puts a spoken line on air — squelch, static, a voice through a radio band (radio() = the next line)';
  if ((m = /^mix\(\s*['"](\w+)['"]/.exec(l))) return /\[[^\]]*,[^\]]*\]/.test(l) ? `the mixer: ${m[1]} glides to a new setting (over: how many bars)` : `the mixer: sets ${m[1]}'s level / pan / sends — the same controls as the MIXER`;
  if (/^rule\(/.test(l)) return 'a mutation rule — changes the piece over time while AUTO-MUTATE is on';
  if (/^(play|synth|tone|noise)\(/.test(l)) return 'a classic KIT sound from the original DrisLab, played where the cursor is (beat()/wait() move the cursor)';
  if (/^(beat|wait)\(/.test(l)) return 'moves the time cursor forward — the next play()/synth()/hit() happens later in the bar';
  if (/^(loop)\(/.test(l)) return 'repeats what is inside a number of times';
  return 'JavaScript — anything goes, as long as it ends up calling seq(), chords(), mix(), radio(), set()…';
}

// ───────────── HELP card: workflows + entry points ─────────────
const FLOWS = [
  ['MAKE A LOOP FOR A TRACK', 'for any DAW', [
    'Pick a <b>STYLE</b>, then a preset or <b>⚄ RANDOM</b> until something grabs you.',
    'Shape it with the four knobs: <b>MOOD · DENSITY · SPACE · CHAOS</b>. Try other <b>SOURCE</b> sounds.',
    'Choose a length (8 or 16 bars) and press <b>⤓ EXPORT LOOP</b>. It records the next bars exactly, so the WAV loops without a click.',
    'The loop appears in <b>TAPES</b>: ▶ listen, ⤓ save, then drop the WAV into your DAW.']],
  ['PLAY IT LIVE', 'an endless set with pauses and moments', [
    'Find a sound you like and click <b>+ A</b> to save that moment as a scene. Change things (knobs, preset, source) and save <b>+ B</b>, <b>+ C</b>, <b>+ D</b>: e.g. intro, groove, peak, outro.',
    'Press <b>PLAY</b>. Click a scene: it switches <b>on the next bar</b>, never mid-beat.',
    '<b>BREAK</b> (key <kbd>B</kbd>) drops the drums on the next bar; the chords and textures keep breathing and the room opens. Press again: the beat comes back.',
    '<b>CHAIN 8 / 16</b> walks through your scenes by itself, with a breath before some changes, so it keeps going while you tweak, or while you are away.',
    '<b>BOUNCE WAV</b> records the whole performance; it lands in TAPES.']],
  ['RECYCLE (RESAMPLE)', 'feed the machine its own output', [
    'Render or bounce anything. It appears in <b>TAPES</b>.',
    'Press <b>⟲ SOURCE</b> on it: your recording becomes the new raw sound, and the four voices carve it again.',
    'Edit it (REV, SLOW, VAPOR, SHUF…), render again, recycle again. Each pass gets stranger.']],
  ['PLAY IT FROM A CONTROLLER', 'any MIDI keyboard, pad or fader box', [
    'Plug the controller in and press <b>MIDI</b>.',
    'Click a knob, a scene, <b>BREAK</b> or any button, then move a knob or hit a pad on the controller. It\'s mapped.',
    'Press <b>MIDI</b> again when you\'re done. The mappings are remembered. In the desktop app and the plugin, CC 21–24 already turn the four knobs, C0–D#0 launch the scenes, and program changes switch presets.']],
];

export function helpCard({ onTour, onCode }) {
  const close = () => { box.remove(); removeEventListener('keydown', esc, true); };
  const esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  const flows = FLOWS.map(([t, sub, steps]) => h('section', { class: 'flow' },
    h('div', { class: 'flow-top' }, h('b', {}, t), h('span', { class: 'dim' }, sub)),
    (() => { const ol = h('ol'); steps.forEach((s) => { const li = h('li'); li.innerHTML = s; ol.append(li); }); return ol; })()));
  const box = h('div', { class: 'overlay help', role: 'dialog', 'aria-label': 'Help' },
    h('div', { class: 'card wide' },
      h('div', { class: 'row' }, h('div', { class: 'brand' }, 'HOW TO USE NOKT'), h('span', { class: 'spacer' }),
        h('button', { class: 'btn sig', onclick: () => { close(); onTour(); } }, 'TAKE THE TOUR'),
        h('button', { class: 'btn', onclick: () => { close(); onCode(); } }, 'HOW TO CODE'),
        h('a', { class: 'btn', href: 'manual/', target: '_blank', rel: 'noopener', title: 'the full manual: every control, the code, MIDI, the plugin' }, 'MANUAL'),
        h('button', { class: 'btn ghost', onclick: close }, '✕')),
      h('p', { class: 'lead' }, 'A live instrument: it never stops, and every change lands on the next bar. Four ways to use it:'),
      h('div', { class: 'flows' }, ...flows)));
  box.addEventListener('pointerdown', (e) => { if (e.target === box) close(); });
  addEventListener('keydown', esc, true);
  document.body.append(box);
}
