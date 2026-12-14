# DRIS LAB

An experimental audio platform: unconventional playable instruments, a self-mutating
patch graph, and live code-to-music. No landing page — it opens straight into the instrument.

```
┌ TOP BAR ── PLAY/STOP · BPM 84/138/172 · DRIFT · SPACE · AUTO-MUTATE · SYNC · BOUNCE WAV · .DRIS ┐
├ INSTRUMENT STRIP ── switcher + source + voices (tactile pads, drag values)                       ┤
├ PATCH GRAPH (left) ───────────────────────┬ CODE (right) ─────────────────────────────────────────┤
│ OUT ● → ○ IN jacks, real Web Audio cables │ Ctrl/Cmd+Enter → hot-swap on next bar                 │
└ STATUS ── bar · 16-step lamp · last mutation · sync state ──────────────────────────────────────┘
```

## Run

Static files, no build step. Serve the folder (ES modules don't load over `file://`):

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000. Hosting on GitHub Pages works as-is.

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
| `Esc` | cancel a half-made cable |

## Presets + RANDOM

The bar beside the instrument tabs loads complete patches in one click: DUST PLATE, TRIPLET MACHINE,
GLITCH CHOIR, SUB PRESSURE, RITUAL, BREAK SURGERY, CHORD DIGGER, RAIN ENGINE, STATIC GARDEN and DATA RAIN.
Each one sets the instrument, sample, tempo, effects, cables and code.
**⚄ RANDOM** (key `R`) generates a new musical patch: drum roles, a scale-based melody, triplet
grids, tasteful effect ranges. It writes the result as readable code, so you can keep what you like and edit it.

## Instruments

**SPECTRAL ARCHAEOLOGY** (default). One source, either an uploaded file (drop it on the strip)
or a generated `HUM` / `GLITCH` / `FAN` / `BREAK` (breakbeat) / `CHORD` (minor-9 pad) / `METAL` (FM bells) sample
(seeded, `↻ SEED` re-rolls; from code: `source('break', 12)`), is analysed
for onsets and spectral peaks, then carved into four voices:

| voice | what it digs out |
|---|---|
| `HIT` | transient slice, high-passed, snaps to detected onsets |
| `SUB` | looped low segment, pitched down, low-passed + driven |
| `BAND` | slice through a resonant band at spectral peak `#0–7` (click the spectrum) |
| `GRAIN` | windowed micro-grains sprayed around the dig point |

Drag on the waveform to move the selected voice's dig point. Drag any underlined value
(shift = fine, double-click = reset).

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
