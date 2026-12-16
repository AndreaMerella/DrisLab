<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="brand/nokt-logo-light.svg">
    <img src="brand/nokt-logo-dark.svg" alt="NOKT" height="64">
  </picture>
</p>

<p align="center">
  <b>An instrument and plugin built from a single sound.</b><br>
  VST3 · AU · Standalone (macOS, Windows, Linux) · runs in the browser
</p>

<p align="center">
  <a href="https://andreamerella.github.io/NOKT/"><b>Open in the browser</b></a> ·
  <a href="https://github.com/AndreaMerella/NOKT/releases/download/app-latest/NOKT-macOS.zip">macOS</a> ·
  <a href="https://github.com/AndreaMerella/NOKT/releases/download/app-latest/NOKT-Windows.zip">Windows</a> ·
  <a href="https://github.com/AndreaMerella/NOKT/releases/download/app-latest/NOKT-Linux.zip">Linux</a>
</p>

<p align="center"><sub>Built automatically from <code>main</code>. Not code-signed yet: macOS and Windows will warn the first time — <code>INSTALL.txt</code> in the zip shows how to open it.</sub></p>

---

NOKT takes one sound (rain, surf, a forest, an electric piano, a choir, a breakbeat, a radio, your own
file or your microphone) and carves it into four playable voices. Chords play on top, a patch of
effects reshapes it while it plays, intercepted radio voices drift through, and a few lines of live
code are the score. Styles: **ambient, IDM, jungle, drill'n'bass, breakcore, glitch, vaporwave**.

**What makes it different**

- **One source, a whole track.** No sample library to browse: every voice is cut from the sound you pick.
- **It moves by itself.** The patch mutates within limits you set, so a loop keeps evolving for hours.
- **Code is the score.** `seq('HIT', 'x . x .')`, `chords('Am9 Fmaj7')`, `radio('your own words')`, applied on the next bar.
- **Night radio.** Real spoken lines and live text-to-speech voices, cut up like intercepted transmissions.
- **Everywhere.** The same engine runs as a plugin in your DAW, as a desktop app, and in a browser tab.

```
┌ TOP BAR ── PLAY/STOP · BPM · DRIFT · SPACE · AUTO-MUTATE · SYNC · MIC/MIDI · EXPORT/BOUNCE · SAVE/OPEN ┐
├ STYLE ── AMBIENT · IDM · JUNGLE · DRILL'N'BASS · BREAKCORE · GLITCH · VAPORWAVE │ ⚄ RANDOM · presets   ┤
├ INSTRUMENT ── SPECTRAL ARCHAEOLOGY · NOISE · BYTES                                                     ┤
├ SOURCE ── places · music · rhythm · ↻ VARIATION · ⇪ FILE · ● TAKE                                     ┤
├ EDIT SAMPLE ── REV · SLOW · VAPOR · WARM · SHUF · OCT · RESET                                          ┤
├ waveform + spectrum │ HIT · SUB · BAND · GRAIN pads (every number draggable, ◀ REV, vol)               ┤
├ PATCH (left) ─────────────────────────────┬ CODE (right) · HOW TO CODE · THIS LINE explainer ──────────┤
└ STATUS ── bar · 16-step lamp · last mutation · sync state ──────────────────────────────────────────────┘
```

## Two views

**SIMPLE** is the default. It shows the style bar, the sound picker, four macro knobs, the patch and **⤓ EXPORT LOOP**.

| knob | turns | what it moves |
|---|---|---|
| **MOOD** | dark ↔ bright | chord tone, filter, hit tone, reverb damping |
| **DENSITY** | sparse ↔ busy | thins unaccented hits, or adds soft ghost notes to texture voices; grain density |
| **SPACE** | dry ↔ huge | reverb mix and size, echo amount and feedback, chord release, master room |
| **CHAOS** | calm ↔ broken | chop depth and drops, fold, crush (capped), stutter length, tape drift, how often mutations fire |

How the knobs behave:

- They bend the current preset. 50 means "as designed", and double-clicking a knob returns it to 50.
- They reset to 50 whenever you load a preset or switch back to SIMPLE.
- Every value they touch stays capped below harsh levels.

**⤓ RENDER LOOP** records 4 / 8 / 16 / 32 bars as a sample-accurate WAV that loops seamlessly:

- If playback is stopped, it plays one bar first, so reverb and echo tails are already inside the loop.
- The file is named after the preset, tempo and length, for example `lullaby-core-174bpm-16bars.wav`. It's ready for Sound Lab or any DAW.
- **⤓ RENDER** in the top bar does the same from either view.

**FULL** adds the instrument tabs, the sample tools, the four voice pads and the code editor. Press `V` to switch views.

## Four workflows (also under ? HELP)

1. **Make a loop for a track.** Pick a style and a preset or RANDOM, shape it with the knobs, then **⤓ RENDER LOOP** (8 or 16 bars). The WAV lands in **TAPES**; save it and drop it into Sound Lab or any DAW.
2. **Play it live.**
   - **Scenes:** save moments as scenes **A–D** (`+ A`…). Clicking a scene switches to it **on the next bar**.
   - **BREAK** (key `B`) drops the drums for a pause and opens up the room; press again to bring them back.
   - **CHAIN 8 / 16** walks through the scenes by itself, sometimes with a break before a change, so the set keeps going.
   - **BOUNCE WAV** records the whole performance.
   - **MIC IN** puts your voice live in the mix (echo cancellation on, so phone and laptop speakers don't feed back). While it records, the button turns red, fills with your level and counts the time (on a phone, **MORE** turns red too). Press **REC · STOP** and two WAVs land in TAPES: **MIC + MIX** (the music with you on it) and **VOICE** (just you). **RADIO VOICE** (shown while the mic is on, and on by default with the RADIO source) makes you sound like an intercepted transmission.
3. **Recycle.** Every render and bounce is kept in **TAPES** (the last 12, stored in IndexedDB). **⟲ SOURCE** loads a tape as the new source so the voices carve your own output again.
4. **Visuals in VNGRD.** Load the bounced WAV in VNGRD VJ with **♪ MUSIC**. To play live, route the browser audio through a virtual cable (BlackHole / VB-Cable) into VJ's **SOUND IN**.

## What happens when you open the page

- **First visit:** a welcome card explains the idea in three lines and offers three ways in:
  - **▶ PLAY SOMETHING** starts the ambient preset RAIN ON GLASS. The click also unlocks audio.
  - **TAKE THE 1-MINUTE TOUR** is an 8-step spotlight walk through every area.
  - **LET ME IN** closes the card.
- **Later visits:** your last session (sound, patch, code, tempo) is restored from `localStorage`. Press **Space** to play.
- **Help:** **? HELP** (or the `?` key) runs the tour again. **HOW TO CODE** opens the coding guide.

## Run

Static files, no build step. Serve the folder (ES modules don't load over `file://`):

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000. Hosting on GitHub Pages works as-is.

### Install it (PWA)

The site is a progressive web app: Chrome / Edge show **⤓ INSTALL** (on iPhone: Share → Add to Home
Screen). You get an icon, full screen, and it works offline after the first visit (`sw.js`).

### MIDI learn

**MIDI** in the top bar → click any knob, number or button → move a knob / fader or hit a pad on your
controller. Knobs follow a CC across their range; buttons fire on a note or a CC above 63. Right-click
a mapped control while learning to forget it. Mappings are kept in the browser.

### Native edition (optional): plugin + app

The browser version needs no install. If you want more, [`native/`](native/README.md) has
the same instrument as a **VST3 / AU plugin** (Ableton, Logic, Bitwig, Reaper …), a
**standalone app** and a **command-line renderer**. It follows your DAW's tempo, its knobs
can be automated, MIDI plays it, and RENDER drops WAVs straight into your project.
The plugin runs this repo's own `lang.js` and `presets.js`, so code and presets work the same
in both. Builds for macOS, Windows and Linux come from the **native** GitHub Actions workflow.
Install steps: [`native/INSTALL.txt`](native/INSTALL.txt).
**GET THE APP** on the site links to the public downloads: every push to `main` refreshes the
[`app-latest` release](https://github.com/AndreaMerella/NOKT/releases/tag/app-latest).

## Keys

| key | action |
|---|---|
| `Space` | play / stop |
| `Ctrl/Cmd + Enter` | evaluate code (swaps on the next bar, playback keeps running) |
| `Ctrl/Cmd + .` | stop |
| `Ctrl/Cmd + S` | save `.dris` |
| `1`–`4` | play voices |
| `M` | fire one mutation now |
| `Shift + A/B/C` | switch instrument |
| `R` | ⚄ RANDOM in the current style |
| `?` | tour |
| `V` | SIMPLE / FULL view |
| `B` | BREAK on / off (on the next bar) |
| `Esc` | cancel a half-made cable · close the code guide |

## Styles, presets, RANDOM

Pick a **STYLE**, then one of its presets or **⚄ RANDOM** (key `R`).

| style | what it is | presets |
|---|---|---|
| AMBIENT | slow and wide: places, pads, long reverbs | RAIN ON GLASS · TIDE CHOIR · DUST PLATE · INTERCEPT |
| IDM | cold metallic grids, euclidean rhythms that rotate and rewire (Autechre-leaning) | BIRD MACHINE · TRIPLET MACHINE · CLOCKWORK GARDEN · ROTOR |
| JUNGLE | a syncopated break re-cut every bar, ghost snares, rolls, a walking sub (160–175) | NIGHT BUS 170 · DUB SIREN · SUB PRESSURE |
| DRILL'N'BASS | hyper-edited breaks and machine-gun rolls under a sweet, naive melody (Aphex-style) | SUGAR DRILL · BEDROOM MACHINE |
| BREAKCORE | louder and messier: shuffled, shredded breaks under sad, huge chords (175–200) | LULLABY CORE · BREAK SURGERY · HYMN SHREDDER |
| GLITCH | clicks and cuts: microsound stutters and broken machines | GLITCH CHOIR · BROKEN TAPE · DATA RAIN · STATIC GARDEN |
| VAPORWAVE | slowed, warm, wobbling electric piano | MALL AT 3AM · SUNSET.EXE · POOL LOBBY |

The jungle styles play the `jungle` source with `slices()`: a two-bar break in the amen tradition at 136 bpm (tight kick, ringing snare with ghost notes, ride with bell, crash), synthesised from scratch, so there is no sampled recording in it. Sliced and re-pitched to 160–190 bpm it keeps the groove. To use a real break, drop your own loop onto the source and keep the same `slices()` line.

RANDOM writes a new piece in the current style, as commented code you can keep editing. It chooses:

- a matching source and sample tools;
- a chord progression and chord style;
- tempo, drums and a melody;
- effect ranges and mutation rules.

Each style's settings are limited so the result is never harsh:

- the bitcrusher stays at 8 bits or more, mixed at 45% or less;
- filter resonance stays low;
- the noise-based NOISE and BYTES instruments are never chosen.

The master bus also helps: a −4.5 dB shelf above 8.5 kHz, a 16 kHz low-pass and a darkened reverb return keep anything from turning into hiss.

## Instruments

**SPECTRAL ARCHAEOLOGY** (default) works from a single source:

| group | sources |
|---|---|
| PLACES | `rain` · `forest` (wind + birdsong) · `waves` · `fan` · `hum` |
| MUSIC | `chord` (minor-9 pad) · `rhodes` (electric piano) · `choir` (formant voices) · `glass` (music box) |
| RHYTHM | `break` (swung breakbeat) · `jungle` (syncopated jungle break, synthesised) · `glitch` · `metal` |
| yours | **⇪ FILE** (or drop audio on the strip) · **● MIC** (records 4 s; the room becomes the instrument) |
| radio | **RADIO**: intercepted transmissions — static, squelch and real spoken lines (a field unit and Control, a numbers station, a pilot and a tower), plus morse. Preset **INTERCEPT** (AMBIENT). In the code, `radio()` puts the next line on air: `radio('numbers')`, `radio(3)`, `radio('random')`, `{ vol, pitch, clean }`. The 22 lines were synthesized offline with Piper TTS (CC BY 4.0 / CC0 voices) — credits in [`audio/CREDITS.md`](audio/CREDITS.md) |
| live voices | Any words, spoken: `radio('Bravo six, hold position.', { as: 'bravo' })` on the radio, `say('…')` clean. Piper TTS runs in a worker in the browser (onnxruntime-web + piper-phonemize from jsDelivr, the LibriTTS-R voice from Hugging Face `rhasspy/piper-voices`, CC BY 4.0, 904 speakers). About 105 MB once, then cached for offline use. Browser only for now |

All sources are generated offline from a seed: **↻ VARIATION** re-rolls it, and code uses `source('rain', 3)`.

**EDIT SAMPLE** tools stack in the order you click them, and are always re-applied to the untouched original:

| tool | effect |
|---|---|
| `REV` | reverse |
| `SLOW` | half speed |
| `VAPOR` | 80% speed, warm, tape wow |
| `WARM` | low-pass + soft saturation |
| `SHUF` | re-cut into 8 shuffled slices |
| `OCT` | an octave up |

`RESET` returns to the original. From code: `source('rhodes', 2, ['vapor', 'rev'])`. The tools are saved in `.dris` files.

The source is analysed for onsets and spectral peaks, then carved into four voices.
Every voice also has `pitch`, `vol` and `◀ REV` (it plays its slice backwards from the same spot):

| voice | role | what it digs out |
|---|---|---|
| `HIT` | drum hit | transient slice, high-passed, snaps to detected onsets |
| `SUB` | kick / bass | clean sine tuned to the source's low fundamental, plus its low-passed texture |
| `BAND` | melody | slice through a resonant band at spectral peak `#0–7` (click the spectrum) |
| `GRAIN` | texture / hats | windowed grains sprayed around the dig point |

Drag on the waveform to move the selected voice's dig point. Drag any underlined value
(shift = fine, double-click = reset). Hover a value to see its name for `set()`.

### Chords (the PAD node)

```js
chords('Am9 Fmaj7 - G', { style: 'keys', bars: 1, rhythm: 'x . . x | . . x . | . . . . | . . . .', bass: true })
```

| part | meaning |
|---|---|
| chord names | `C` `Am` `Fmaj7` `Dm7` `G7` `Cmaj9` `Am9` `G9` `C6` `Dsus2` `Gsus4` `7sus4` `Cadd9` `m11` `dim` `m7b5` `aug` `/bass` |
| `-` | holds the previous chord for another slot |
| `style` | `pad` · `keys` (FM electric piano) · `stab` · `glass` · `choir` |
| `rhythm` | strikes each chord on a pattern instead of holding it |
| `bass: true` | adds the root note underneath |

Voicing is automatic: each chord picks the inversion closest to the last one.
`PAD.*` params (`style`, `cut`, `attack`, `release`, `width`, `oct`, `vol`) are on the PAD node in the patch.

**NOISE** is the original DrisLab noise instrument (white/pink/brown/crackle, cutoff/res/drive/motion
macros, XY pad), ported to the plugin contract.
**BYTES** is the reference plugin: any file's raw bytes as 8-bit PCM. Its default source is the page's own HTML.

## Patch graph

Every cable is a real Web Audio connection. Click an `OUT ●` jack, then an `IN ○` jack, to add
or remove a cable; you can also drag. Click a cable to cut it. Cycles are refused.

| module | |
|---|---|
| `FOLD` | sine wavefolder |
| `STUT` | 500 ms micro-stutter / freeze buffer (`hold` latches; `seq('STUT', …)` gates it) |
| `CRUSH` | bit depth + sample-rate degrader |
| `CHOP` | tempo-synced slicer: 1/8 · 1/8T · 1/16 · 1/16T · 1/32, random drops, duty |
| `FILT` | LP / HP / BP with a bar-synced sweep |
| `DLY` | ping-pong delay, straight / triplet / dotted times, filtered feedback |
| `VERB` | smooth stereo reverb (mix, size, damping) |
| `KIT` | the classic live-coding voices (`play`, `synth`, `tone`, `noise`) |

`FOLD`/`STUT`/`CRUSH` all run one AudioWorklet processor (`src/worklet.js`), loaded inline from a Blob URL.

## Code-to-music

**HOW TO CODE** (in the code pane) explains this in plain language, with the pattern alphabet and
16 recipes you can add with one click. The **THIS LINE** strip under the editor explains whichever
line the cursor is on.

The program is a **cycle**: it re-runs on every bar line, so `rand()`/`prob()` re-roll each bar.

```js
bpm(138)                                       // applied when the program is evaluated
seq('HIT',  'x . . x*2 | . . x?0.6 . | X . x*4? . | . x . .')
seq('BAND', '. . 7 . | . -5 . .', { bars: 2 })  // numbers = pitched hits (semitones)
seq('STUT', '. . . . . . . . . . . . . . x .') // freeze the stutter buffer for a step
hit('SUB', { pitch: -5 }); beat(2); hit('SUB') // cursor-timed hits
set('CRUSH.bits', bar % 8 < 4 ? 12 : 5)
every(4, () => set('BAND.peak', choose([0, 1, 2])))

rule('rewire', { every: 4, prob: 0.5 })                       // move a cable
rule('nudge',  { every: 2, target: 'FOLD.amt', range: [0, .8] })
rule('dig',    { every: 8, voice: 'GRAIN' })                  // instrument-specific
rule('shift',  { every: 8, voice: 'HIT' })                    // rotate a pattern
rule(({ bar, set, connect }) => connect('SUB', 'FOLD'), { every: 16 })
```

**Breaks:** `slices(pattern, { bars })` plays the source as a chopped break. Each number is one
16th of the sample, played on its step and re-pitched so it fits the tempo, as jungle producers did
with sped-up breaks. `'0 1 2 … 31'` with `{ bars: 2 }` is the break straight; repeat, reorder or
ratchet slices to edit it (`12*4` rolls the snare). It works on `break`, `jungle`, or your own
one- or two-bar loop dropped onto the source (`{ of: 16 }` for a one-bar loop; `fit: false` keeps
its original pitch).

```js
source('jungle', 3)
const straight = '0 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 | 16 17 18 19 20 21 22 23 24 25 26 27 28 29 30 31'
const edit     = '0 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 | 16 17 18 19 20 21 22 23 8 9 12 13 12 12*2 12*3 12*4'
slices(choose([straight, straight, edit]), { bars: 2 })
```

**Triplets:** a 12-token pattern is an 8th-note triplet grid (6 = quarter triplets, 24 = 16th triplets); `x*3` is a triplet roll inside one step.

**Pattern tokens:** `x` hit · `X` accent · `.` `-` `~` `_` rest · `x*4` ratchet · `x?0.75` chance
(`?` alone = 0.5) · `7` / `-12` pitch · `|` visual separator. A pattern spans one bar, or `{ bars: n }` bars.
`euclidean(16, 5)` arrays work as patterns too.

**Original verbs still work** (they play on `KIT`): `play('kick'|'snare'|'hihat'|'perc'|'clap'|'rim')`,
`synth('bass'|'lead'|'pad'|'pluck'|'stab', note)`, `tone(freq, dur)`,
`noise(type, { cutoff, res, drive, motion, attack, release })`, `beat(n)`, `wait(s)`, `loop(n, fn)`,
`rand`, `choose`, `prob`, `euclidean`. New: `sine(period, lo, hi)` (bar-synced LFO) and `log()`.

Evaluation compiles the code and dry-runs one cycle first. A syntax, pattern or runtime error is
reported and the running program keeps playing. Rules fire only while **AUTO-MUTATE** is on; with
no `rule()` in the code, a default set applies.

## Sync

- **MASTER** sends a 24 PPQN clock as Web MIDI `0xF8` (timestamped), with `0xFA` start and `0xFC` stop
  to every MIDI output, and posts on `BroadcastChannel('vngrd-clock')`.
- **FOLLOWER** advances one 16th step every 6 ticks, from MIDI clock or the channel, and estimates
  BPM from the last 4 beats of ticks. MIDI notes 36+ play voices 1…n once MIDI is open.

Channel messages: `{type:'clock', ppqn:24, tick, bpm, at}` (`at` = epoch ms:
`performance.timeOrigin + performance.now()`, posted ~100 ms ahead), `{type:'start', bpm, at}`,
`{type:'stop'}`, `{type:'bpm', bpm}`. As a follower it also accepts `tick`/`pulse` types and messages
without `at`.

## Files

`.dris` is JSON: tempo, DRIFT/SPACE, instrument + source (uploaded audio embedded as mono 22.05 kHz
PCM16), every parameter, the cable list, pattern rotations and the code. The last session also
autosaves to `localStorage` (without uploaded audio).
**BOUNCE WAV** records the master in real time (press again to stop) to a 16-bit stereo WAV.

## Layout

```
index.html            shell (no inline JS/CSS)
css/dris.css
src/main.js           wiring: clock → code cycles → voices → graph → master
src/engine.js         AudioContext, master DRIFT/SPACE, worklet load, recorder
src/worklet.js        inline AudioWorklet source (dris-fx, dris-rec)
src/clock.js          lookahead scheduler, MASTER/FOLLOWER, MIDI + BroadcastChannel
src/lang.js           code-to-music compiler, cycle runner, mini-notation
src/graph.js          patch graph model + SVG view
src/mutate.js         mutation rules
src/fx.js  kit.js     graph modules, classic voices
src/params.js         flat param registry shared by UI, code, rules, .dris
src/pad.js            chord engine (parsing, voice-leading, 5 styles) → PAD node
src/presets.js        styles, presets, style-aware randomizer
src/chains.js         per-voice effect chains → cable list
src/ui/help.js        welcome, tour, HOW TO CODE drawer, line explainer
src/ui/simple.js      SIMPLE view: macro knobs + loop render
src/ui/live.js        LIVE row: scenes, BREAK, CHAIN, TAPES shelf
src/instruments/      archaeology.js noise.js bytes.js + index.js (plugin contract)
```

## Adding instruments

An instrument is one file plus one line in `src/instruments/index.js`. The contract is documented
there: `voices`, `outputs`, default `cables`, default `code`, `trigger(voice, time, opts)`, `dig()`,
`mount()`/`dispose()`, `getState()`/`setState()`. The graph, code language, mutation rules, sync,
bounce and `.dris` work with any instrument automatically. Its UI stays inside the strip.

Next candidates, kept lean:

1. **SPECTRAL FREEZE / IMAGE→SOUND.** Drop an image (or freeze a live STFT frame). Rows map to log-spaced
   bins, columns to time; resynthesis runs in a worklet. Voices: `SCAN` (read head), `SMEAR` (frame
   blur), `FREEZE` (hold column), `INVERT`. `dig()` jumps the read head to the highest-contrast column.
2. **BYTES+ (data-as-instrument).** The shipped BYTES plugin grows: interpret bytes as wavetables,
   as `seq` patterns (`bits(n)` → token string), or as live JSON from a URL, so the data drives both sound and rhythm.
3. **RULE TAPE.** Three tape loops whose splice points, speed and direction are rewritten by a 1-D
   cellular automaton each bar. Voices: `TAPE1..3`, `SPLICE`. `dig()` steps the automaton rule
   (e.g. 30 → 110). `rule('ca', { every: 1 })` makes the rewriting itself patternable.

## NOKT and VNGRD Sound Lab

They complement each other. NOKT should stay a separate page, not become a Sound Lab mode.

| | Sound Lab (VNGRD) | NOKT |
|---|---|---|
| job | finishing a track: Break Forge drums, keys, Bass Forge 303, Break Core slicer, stems, arranger, mastering | inventing sound: atmospheres, textures, chord beds, mangled breaks |
| input | drum machines and synths | one sound (a place, an instrument, a file or the mic) |
| workflow | grid, arranger, mixer | live code + self-mutating patch |

**How they connect:**

- **Today:** **BOUNCE WAV** in NOKT, then load that WAV into Sound Lab's Break Core slicer or arranger.
- **Tempo:** NOKT speaks `BroadcastChannel('vngrd-clock')` and MIDI clock. Sound Lab currently listens to neither, so tempo sync needs one small listener added there.

**Why not merge them:**

- Sound Lab is already a ~4,600-line `window`-global script with a strict load order.
- NOKT is ES modules.
- Merging would mean rewriting one of the two for no gain to the user.

**Possible trims on the Sound Lab side:**

- Its Noize CHAOS engine overlaps NOKT's NOISE instrument and the GLITCH style. One of the two could go.
- A "→ NOKT" link in Sound Lab's mode switcher would make the pair feel like one product.
