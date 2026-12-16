// Styles, one-click presets and a style-aware randomizer that writes readable code.
// A preset is a partial .dris: instrument, source (+ sample tools), tempo, master,
// params, effect chains, code. Params not named fall back to defaults, so every
// preset starts clean.
//
// Index cheat-sheet for stepped params:
//   DLY.div   0 1/16 · 1 1/8T · 2 1/8 · 3 1/4T · 4 3/16 · 5 1/4 · 6 3/8 · 7 1/2
//   CHOP.div  0 1/8 · 1 1/8T · 2 1/16 · 3 1/16T · 4 1/32
//   FILT.mode 0 LP · 1 HP · 2 BP          PAD.style 0 pad · 1 keys · 2 stab · 3 glass · 4 choir
import { chains } from './chains.js';

const P = (o) => ({ format: 'dris', version: 2, autoMutate: true, drift: 0.15, space: 0.2, ...o, graph: chains(o.chains) });

export const GENRES = [
  { id: 'AMBIENT', tip: 'slow and wide: places, pads, long reverbs (70–85 bpm)' },
  { id: 'IDM', tip: 'Autechre-leaning: cold metallic grids, euclidean rhythms that rotate and rewire themselves (95–140 bpm)' },
  { id: 'JUNGLE', tip: 'jungle / drum & bass: a syncopated break re-cut every bar, ghost snares, rolls, deep sub (160–175 bpm)' },
  { id: 'DUBSTEP', label: 'DEEP 140', tip: 'halftime at 140: sub pressure, space between the hits, the snare on 3 in a big room, dub echoes; the bass holds, slides or wobbles (138–142 bpm)' },
  { id: 'DRILLNBASS', label: "DRILL'N'BASS", tip: 'Aphex-style: hyper-edited breaks, machine-gun rolls and stutters under a sweet, naive melody (165–190 bpm)' },
  { id: 'BREAKCORE', tip: 'louder and messier than jungle: shuffled, shredded breaks under sad, huge chords (175–200 bpm)' },
  { id: 'GLITCH', tip: 'clicks and cuts: microsound stutters and broken machines, clean and never harsh' },
  { id: 'VAPORWAVE', tip: 'slowed, warm, wobbling electric piano in an empty mall (72–85 bpm)' },
];

export const PRESETS = [
  // ───────────── AMBIENT ─────────────
  P({
    name: 'RAIN ON GLASS', genre: 'AMBIENT', instrument: 'archaeology', inst: { source: { kind: 'rain', seed: 4 } }, bpm: 76, space: 0.3, drift: 0.25,
    chains: { SUB: [], HIT: ['VERB'], BAND: ['DLY', 'VERB'], GRAIN: ['FILT', 'VERB'], PAD: ['DLY', 'VERB'] },
    params: { 'VERB.mix': 0.6, 'VERB.size': 6.5, 'VERB.damp': 0.7, 'DLY.div': 3, 'DLY.fb': 0.45, 'DLY.wet': 0.3, 'FILT.cut': 3200, 'FILT.lfo': 0.3,
      'GRAIN.size': 0.16, 'GRAIN.dens': 3, 'GRAIN.spray': 0.9, 'GRAIN.vol': 0.8, 'BAND.q': 34, 'BAND.len': 1.1, 'SUB.len': 1.8, 'SUB.vol': 0.7, 'PAD.cut': 1900, 'PAD.attack': 1.6, 'PAD.release': 3 },
    code: `// RAIN ON GLASS — a rain recording becomes the room, chords drift through it
bpm(76)

// the harmony: each chord lasts 2 bars, played by the soft 'pad' synth
chords('Cmaj9 Am9 Fmaj9 G6', { style: 'pad', bars: 2 })

// GRAIN = a constant wash of tiny pieces of the rain
seq('GRAIN', 'x x x x | x x x x | x x x x | x x x x', { vel: 0.7 })

// BAND sings single notes it finds inside the rain (numbers = semitones)
seq('BAND',  '. . . . | 7 . . . | . . . . | . . 12 .', { bars: 2 })

// SUB = a deep heartbeat once every two bars
seq('SUB',   'X . . . | . . . . | . . . . | . . . .', { bars: 2 })

rule('dig',   { every: 4, voice: 'GRAIN' })                       // move the grains somewhere new
rule('nudge', { every: 2, target: 'PAD.cut', range: [1200, 3200] }) // slowly open/close the chords
`,
  }),
  P({
    name: 'TIDE CHOIR', genre: 'AMBIENT', instrument: 'archaeology', inst: { source: { kind: 'waves', seed: 9 } }, bpm: 70, space: 0.35, drift: 0.3,
    chains: { SUB: [], HIT: ['VERB'], BAND: ['DLY', 'VERB'], GRAIN: ['VERB'], PAD: ['CHOP', 'VERB'] },
    params: { 'VERB.mix': 0.55, 'VERB.size': 7.5, 'VERB.damp': 0.75, 'DLY.div': 6, 'DLY.fb': 0.5, 'DLY.wet': 0.35, 'CHOP.div': 1, 'CHOP.depth': 0.35, 'CHOP.drop': 0.1, 'CHOP.duty': 0.9,
      'GRAIN.size': 0.22, 'GRAIN.dens': 2, 'GRAIN.spray': 1, 'BAND.q': 40, 'BAND.len': 1.4, 'BAND.vol': 0.8, 'SUB.len': 2.2, 'SUB.vol': 0.6, 'PAD.style': 4, 'PAD.attack': 2.2, 'PAD.release': 4, 'PAD.cut': 2400 },
    code: `// TIDE CHOIR — surf breathing under a slow vowel choir
bpm(70)
chords('Dmaj9 Bm9 Gmaj9 Aadd9', { style: 'choir', bars: 2 })
seq('GRAIN', 'x . x . | x . x . | x . x . | x . x .')
seq('BAND',  '. . . . | . . . . | 0 . . . | . . 7 .', { bars: 2 })
seq('SUB',   'X . . . | . . . . | . . . . | . . . .', { bars: 2 })
rule('dig',   { every: 4, voice: 'BAND' })
rule('nudge', { every: 4, target: 'CHOP.depth', range: [0.1, 0.5] })
`,
  }),
  P({
    name: 'DUST PLATE', genre: 'AMBIENT', instrument: 'archaeology', inst: { source: { kind: 'hum', seed: 7, fx: ['warm'] } }, bpm: 84, space: 0.3, drift: 0.3,
    chains: { SUB: [], HIT: ['FILT', 'VERB'], BAND: ['DLY', 'VERB'], GRAIN: ['STUT', 'VERB'], PAD: ['VERB'] },
    params: { 'VERB.mix': 0.55, 'VERB.size': 4.8, 'VERB.damp': 0.65, 'DLY.div': 1, 'DLY.fb': 0.5, 'DLY.wet': 0.45, 'FILT.cut': 2400, 'FILT.lfo': 0.4, 'BAND.q': 24, 'GRAIN.spray': 0.5, 'SUB.len': 1.4,
      'PAD.style': 3, 'PAD.release': 2.5, 'PAD.vol': 0.6 },
    code: `// DUST PLATE — halftime hum, triplet echoes, glass bells, long plate
bpm(84)
chords('Ebmaj9 Cm9 Abmaj9 Bbsus2', { style: 'glass', rhythm: 'x . . . | . . . . | . . x . | . . . .' })
seq('SUB',   'X . . . | . . . . | . . X . | . . . .')
seq('HIT',   '. . . . | . . . . | X . . . | . . . .')
seq('BAND',  '0 . . 7 . . | 3 . . . . 5 ')
seq('GRAIN', '. . x?0.4 . | . x*3?0.5 . . | . . . . | x?0.3 . . .')
every(4, () => set('BAND.peak', choose([0, 1, 2])))
rule('dig',   { every: 8, voice: 'GRAIN' })
rule('nudge', { every: 4, target: 'FILT.cut', range: [900, 5000] })
`,
  }),
  P({
    name: 'INTERCEPT', genre: 'AMBIENT', instrument: 'archaeology', inst: { source: { kind: 'radio', seed: 7 } }, bpm: 88, space: 0.3, drift: 0.3,
    chains: { SUB: ['FILT'], HIT: ['CRUSH', 'VERB'], BAND: ['DLY', 'VERB'], GRAIN: ['DLY', 'VERB'], PAD: ['CHOP', 'VERB'] },
    params: { 'VERB.mix': 0.5, 'VERB.size': 5.5, 'VERB.damp': 0.7, 'DLY.div': 3, 'DLY.fb': 0.55, 'DLY.wet': 0.4, 'CRUSH.bits': 8, 'CRUSH.sr': 3, 'CRUSH.mix': 0.5,
      'FILT.cut': 420, 'CHOP.div': 2, 'CHOP.depth': 0.25, 'CHOP.drop': 0.15, 'CHOP.duty': 0.8,
      'GRAIN.size': 0.24, 'GRAIN.dens': 2, 'GRAIN.spray': 0.6, 'GRAIN.vol': 0.9, 'BAND.q': 30, 'BAND.len': 0.9, 'BAND.vol': 0.7, 'SUB.len': 1.6, 'SUB.vol': 0.6,
      'PAD.style': 4, 'PAD.cut': 1400, 'PAD.attack': 1.8, 'PAD.release': 3.5, 'PAD.vol': 0.45 },
    code: `// INTERCEPT — a scanner at night: two voices over the water, a numbers station, static
// radio() puts the next line of the conversation on air. radio('numbers') switches
// to the numbers station · radio(3) plays line 3 · radio('random') any line.
// Turn on AUDIO IN and you go out on the same radio (RADIO VOICE).
bpm(88)

// a slow, low choir far behind the static, chopped like a fading signal
chords('Dm9 Bbmaj7 Gm9 A7sus4', { style: 'choir', bars: 2, vel: 0.55 })

// the SOURCE is RADIO too: GRAIN sprays fragments of words, echoed and lost again
seq('GRAIN', 'x . . . | . . x?0.5 . | . x . . | . . . x?0.4', { bars: 2 })
seq('HIT',   '. . . . | x . . . | . . . . | . . x?0.5 .')   // the squelch clicks, crushed
seq('BAND',  '. . . . | . . . . | 0 . . . | . . . .', { bars: 2 })
seq('SUB',   'X . . . | . . . . | . . . . | . . . .', { bars: 2 })

rule('dig',   { every: 2, voice: 'GRAIN' })                       // tune into another word
rule('nudge', { every: 4, target: 'DLY.fb', range: [0.35, 0.65] })

// on air: a line every 2 bars (beat(8) = 2 bars on); the numbers station takes the last slot
loop(4, (i) => { radio(i === 3 ? 'numbers' : 'nightjar'); beat(8) })
`,
  }),
  // ───────────── IDM ─────────────
  P({
    name: 'BIRD MACHINE', genre: 'IDM', instrument: 'archaeology', inst: { source: { kind: 'forest', seed: 11 } }, bpm: 122, space: 0.2, drift: 0.12,
    chains: { SUB: [], HIT: ['CHOP', 'VERB'], BAND: ['DLY', 'VERB'], GRAIN: ['FILT', 'DLY', 'VERB'], PAD: ['DLY', 'VERB'] },
    params: { 'CHOP.div': 3, 'CHOP.depth': 0.8, 'CHOP.drop': 0.2, 'DLY.div': 4, 'DLY.fb': 0.4, 'DLY.wet': 0.3, 'VERB.mix': 0.35, 'VERB.size': 3, 'FILT.mode': 1, 'FILT.cut': 900, 'FILT.res': 3,
      'GRAIN.size': 0.03, 'GRAIN.dens': 4, 'HIT.len': 0.06, 'HIT.tone': 500, 'BAND.q': 30, 'PAD.style': 1, 'PAD.cut': 3200, 'PAD.release': 0.8 },
    code: `// BIRD MACHINE — birdsong cut into rotating triplet grids
bpm(122)

// keys: an electric piano that only plays on the off-beats
chords('Am9 Em7 Fmaj7 Dm9', { style: 'keys', rhythm: '. . x . | . . . x | . x . . | . . . .' })

seq('SUB',   'X . . . | . . x? . | X . . . | . . . .')
seq('HIT',   '. . . . | X . . . | . . . . | X . x*3 .')     // x*3 = a quick triplet roll
seq('GRAIN', euclidean(12, 5))                               // 5 hits spread evenly over 12 triplet steps
seq('BAND',  '0 . . 3 | . . 7 . | . 10 . . | 12 . 7 .')

rule('shift', { every: 4, voice: 'GRAIN' })   // rotate the grain pattern — it never sits still
rule('dig',   { every: 8, voice: 'BAND' })
`,
  }),
  P({
    name: 'TRIPLET MACHINE', genre: 'IDM', instrument: 'archaeology', inst: { source: { kind: 'glass', seed: 21 } }, bpm: 138,
    chains: { SUB: [], HIT: ['CRUSH', 'VERB'], GRAIN: ['CHOP', 'FILT', 'VERB'], BAND: ['DLY', 'VERB'], PAD: ['FILT', 'VERB'] },
    params: { 'CHOP.div': 3, 'CHOP.depth': 0.9, 'CHOP.drop': 0.25, 'CHOP.duty': 0.55, 'DLY.div': 1, 'DLY.fb': 0.35, 'VERB.mix': 0.3, 'CRUSH.bits': 10, 'CRUSH.mix': 0.35, 'FILT.mode': 0, 'FILT.cut': 2600,
      'GRAIN.dens': 3, 'PAD.style': 2, 'PAD.cut': 2200, 'PAD.vol': 0.7 },
    code: `// TRIPLET MACHINE — 12-step grids, 1/16T chops, stabbed chords
bpm(138)
chords('Cm9 Abmaj7 Ebmaj7 Bbsus2', { style: 'stab', rhythm: 'x . . | x . . | . x . | . . x' })
seq('SUB',   'X . . | . . . | X . x? | . . .')
seq('HIT',   '. . . | X . . | . . . | X . x*3')
seq('GRAIN', 'x x x | x x x | x x x | x x*3 x')
seq('BAND',  '. . 7 | . . . | . 3 . | . . 10')
seq('STUT',  '. . . | . . . | . . . | . x*3 .')
every(2, () => set('CHOP.drop', rand(0.1, 0.5)))
rule('shift', { every: 4, voice: 'GRAIN' })
rule('dig',   { every: 8, voice: 'HIT' })
`,
  }),
  P({
    name: 'CLOCKWORK GARDEN', genre: 'IDM', instrument: 'archaeology', inst: { source: { kind: 'metal', seed: 8, fx: ['warm'] } }, bpm: 110, space: 0.25,
    chains: { SUB: [], HIT: ['FILT', 'VERB'], BAND: ['DLY', 'VERB'], GRAIN: ['STUT', 'CHOP', 'VERB'], PAD: ['VERB'] },
    params: { 'CHOP.div': 4, 'CHOP.depth': 0.6, 'CHOP.drop': 0.3, 'DLY.div': 4, 'DLY.fb': 0.5, 'DLY.wet': 0.4, 'VERB.mix': 0.4, 'VERB.size': 3.5, 'FILT.mode': 2, 'FILT.cut': 1800, 'FILT.res': 2,
      'BAND.q': 45, 'BAND.len': 0.5, 'GRAIN.size': 0.02, 'GRAIN.dens': 6, 'PAD.style': 3, 'PAD.vol': 0.55 },
    code: `// CLOCKWORK GARDEN — warm metal, polyrhythms, music-box chords
bpm(110)
chords('F#m9 Dmaj7 Bm9 C#m7', { style: 'glass', rhythm: 'x . . . | . . x . | . . . . | x . . .' })
seq('SUB',   euclidean(16, 3))
seq('HIT',   euclidean(16, 5))
seq('GRAIN', euclidean(12, 7))
seq('BAND',  '0 . 5 . 7 | . 12 . 10 .')     // 10 steps against 16 — a 5:8 polyrhythm
rule('shift', { every: 2, voice: 'HIT' })
rule('shift', { every: 3, voice: 'GRAIN' })
`,
  }),
  P({
    name: 'ROTOR', genre: 'IDM', instrument: 'archaeology', inst: { source: { kind: 'metal', seed: 41 } }, bpm: 97, space: 0.16, drift: 0.05,
    chains: { SUB: ['FILT'], HIT: ['CRUSH', 'VERB'], BAND: ['FOLD', 'DLY', 'VERB'], GRAIN: ['CHOP', 'STUT', 'VERB'], PAD: ['FILT', 'VERB'] },
    params: { 'CRUSH.bits': 11, 'CRUSH.sr': 2, 'CRUSH.mix': 0.3, 'FOLD.amt': 0.22, 'FOLD.mix': 0.35, 'CHOP.div': 4, 'CHOP.depth': 0.9, 'CHOP.drop': 0.3, 'CHOP.duty': 0.45, 'STUT.len': 45,
      'DLY.div': 4, 'DLY.fb': 0.35, 'DLY.wet': 0.25, 'VERB.mix': 0.22, 'VERB.size': 2.2, 'FILT.mode': 0, 'FILT.cut': 900, 'FILT.res': 3, 'FILT.lfo': 0.3,
      'HIT.len': 0.05, 'HIT.tone': 1200, 'GRAIN.size': 0.015, 'GRAIN.dens': 6, 'BAND.q': 45, 'BAND.len': 0.35, 'SUB.len': 0.35, 'PAD.style': 3, 'PAD.cut': 1800, 'PAD.vol': 0.45 },
    code: `// ROTOR — cold metal on grids that never line up; the machine rewires itself
bpm(97)
chords('Dm9 - - -', { style: 'glass', vel: 0.5, rhythm: 'x . . . | . . . . | . . . . | . . . .' })
seq('SUB',   euclidean(16, 5))          // 5 over 16
seq('HIT',   euclidean(13, 4))          // 13 steps against 16: drifts a step every bar
seq('GRAIN', euclidean(11, 7))          // and 11 against both
seq('BAND',  '0 . 1 . | . 6 . . | 13 . . 1 | . . . . | 6 .')   // 18 steps: a melody that never repeats where you expect
seq('STUT',  '. . . . | . . . . | . . . x*3? | . . . .')
every(2, () => set('FILT.cut', rand(500, 2400)))
rule('shift',  { every: 2, voice: 'HIT' })
rule('shift',  { every: 3, voice: 'GRAIN' })
rule('rewire', { every: 8, prob: 0.4 })
`,
  }),
  // ───────────── JUNGLE ─────────────
  P({
    name: 'NIGHT BUS 170', genre: 'JUNGLE', instrument: 'archaeology', inst: { source: { kind: 'jungle', seed: 3 } }, bpm: 170, drift: 0.05, space: 0.2,
    chains: { SUB: [], HIT: ['VERB'], GRAIN: ['STUT', 'VERB'], BAND: ['DLY', 'VERB'], PAD: ['DLY', 'VERB'] },
    params: { 'HIT.tone': 40, 'HIT.vol': 1, 'GRAIN.size': 0.07, 'GRAIN.spray': 0.12, 'GRAIN.dens': 2, 'STUT.len': 62,
      'SUB.len': 1.2, 'SUB.vol': 1.45, 'SUB.cut': 90, 'VERB.mix': 0.16, 'VERB.size': 2.5, 'DLY.div': 3, 'DLY.fb': 0.35, 'DLY.wet': 0.25, 'PAD.style': 0, 'PAD.attack': 1, 'PAD.release': 2.5, 'PAD.cut': 1800, 'PAD.vol': 0.6 },
    code: `// NIGHT BUS 170 — the break at 170, a deep rolling sub
bpm(170)
source('jungle', 3)
chords('Fm9 - Dbmaj7 -', { style: 'pad', bass: true })

const straight = '0 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 | 16 17 18 19 20 21 22 23 24 25 26 27 28 29 30 31'
const edit     = '0 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 | 16 17 18 19 20 21 22 23 8 9 12 13 12 12*2 12*3 12*4'
slices(choose([straight, straight, straight, edit]), { bars: 2 })   // 16ths of the break; 12 = snare

seq('SUB',   '0 . . . | . . . . | . . 0 . | . . -2 . | -4 . . . | . . . . | . . -4 . | . -2 . .', { bars: 2 })
seq('BAND',  '. . . . | . . 7 . | . . . . | 3 . . .', { bars: 2 })
`,
  }),
  P({
    name: 'DUB SIREN', genre: 'JUNGLE', instrument: 'archaeology', inst: { source: { kind: 'jungle', seed: 19, fx: ['warm'] } }, bpm: 166, drift: 0.1, space: 0.28,
    chains: { SUB: [], HIT: ['VERB'], GRAIN: ['FILT', 'VERB'], BAND: ['DLY', 'VERB'], PAD: ['CHOP', 'DLY', 'VERB'] },
    params: { 'HIT.tone': 40, 'HIT.vol': 1, 'SUB.len': 1.3, 'SUB.vol': 1.45, 'SUB.cut': 90, 'GRAIN.size': 0.08, 'GRAIN.dens': 2, 'FILT.mode': 2, 'FILT.cut': 1400, 'FILT.res': 3, 'FILT.lfo': 0.4,
      'DLY.div': 2, 'DLY.fb': 0.6, 'DLY.wet': 0.4, 'VERB.mix': 0.3, 'VERB.size': 5, 'CHOP.div': 0, 'CHOP.depth': 0.5, 'BAND.q': 35, 'BAND.len': 0.5, 'PAD.style': 2, 'PAD.cut': 2200, 'PAD.vol': 0.55 },
    code: `// DUB SIREN — ragga-jungle: the break, stabs into long echoes, a walking sub
bpm(166)
source('jungle', 19, ['warm'])
chords('Gm - Ebmaj7 F', { style: 'stab', rhythm: '. . x . | . . . . | . . x . | . . . .' })

const straight = '0 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 | 16 17 18 19 20 21 22 23 24 25 26 27 28 29 30 31'
const gap      = '0 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 | 0 1 2 3 4 5 6 7 8 9 10 11 . . 12 13'
slices(choose([straight, straight, gap]), { bars: 2 })

seq('SUB',   '0 . . . | . . . 0 | . . 3 . | . . . . | 5 . . . | . . . 3 | . . 0 . | . . -2 .', { bars: 2 })
seq('BAND',  '0 . . . | . . . . | 7 . . . | . . 12 .', { bars: 2 })
every(4, () => set('DLY.fb', choose([0.45, 0.6, 0.72])))
rule('nudge', { every: 2, target: 'FILT.cut', range: [700, 2600] })
`,
  }),
  P({
    name: 'SUB PRESSURE', genre: 'JUNGLE', instrument: 'archaeology', inst: { source: { kind: 'rain', seed: 33 } }, bpm: 172, drift: 0.1,
    chains: { SUB: [], HIT: ['CHOP', 'VERB'], GRAIN: ['FILT', 'DLY'], BAND: ['VERB'], PAD: ['DLY', 'VERB'] },
    params: { 'CHOP.div': 2, 'CHOP.depth': 0.7, 'CHOP.drop': 0.2, 'FILT.mode': 1, 'FILT.cut': 3000, 'FILT.lfo': 0.5, 'DLY.div': 2, 'DLY.wet': 0.25, 'VERB.mix': 0.3, 'SUB.len': 0.6, 'HIT.len': 0.14, 'HIT.tone': 400,
      'PAD.style': 1, 'PAD.vol': 0.7 },
    code: `// SUB PRESSURE — 172 rolls made from rain, clean sub, keys on top
bpm(172)
chords('Dm Bbmaj7 F C', { style: 'keys', rhythm: 'x . . . | . . x . | . . . . | x . . .' })
seq('SUB',   'X . . . | . . . . | . . X . | . . . .')
seq('HIT',   '. . . . | X . . x? | . . x . | X . x*3 .')
seq('GRAIN', 'x . x x | x . x x*2 | x . x x | x x*3 x x')
seq('SUB',   '. . . . | . . . . | . . . . | . . . -5?0.5')
rule('nudge', { every: 2, target: 'CHOP.drop', range: [0, 0.5] })
rule('shift', { every: 8, voice: 'GRAIN' })
`,
  }),
  // ───────────── DEEP 140 ─────────────
  P({
    name: 'SOUTH OF THE RIVER', genre: 'DUBSTEP', instrument: 'archaeology', inst: { source: { kind: 'break', seed: 12 } }, bpm: 140, drift: 0.08, space: 0.3,
    chains: { SUB: [], HIT: ['VERB'], BAND: ['DLY', 'VERB'], GRAIN: ['FILT', 'VERB'], PAD: ['FILT', 'VERB'] },
    params: { 'HIT.tone': 60, 'HIT.vol': 1.1, 'SUB.len': 0.5, 'SUB.vol': 1.1, 'VERB.mix': 0.42, 'VERB.size': 4.2, 'VERB.damp': 0.6, 'DLY.div': 4, 'DLY.fb': 0.55, 'DLY.wet': 0.35,
      'BAND.q': 22, 'BAND.len': 0.5, 'BAND.vol': 0.55, 'GRAIN.vol': 0.5, 'FILT.cut': 900, 'FILT.res': 2, 'FILT.lfo': 0.25, 'PAD.style': 0, 'PAD.cut': 900, 'PAD.attack': 2, 'PAD.release': 4, 'PAD.vol': 0.3,
      'MIX.ECHO.FB': 0.6 },
    code: `// SOUTH OF THE RIVER — 140, halftime, almost nothing: a kick, one snare in a big room, and the sub.
// The drums are slices of the break (0 = its kick, 4 = its snare, 2 = a hat). key() tunes the sub to the chords.
bpm(140)
key('E')

seq('SUB', 'X . . . | . . . . | . . . . | . . x?0.3 .')       // the kick (SUB, tuned to E)
slices('. . . . | . . . . | 4 . . . | . . . .')               // the snare on 3, in the room
slices('. . 2 . | . . . . | . . 2 . | . 2 . .', { vel: 0.4 })  // a few hats, far away

// the sub: plain held notes (0 = no wobble) that slide into each other
wob('0 - - - | - - - . | . . 0 - | - - 0 - | 0 - - - | - - - - | . . . . | 0 - 0 -', { notes: '0 0 -2 0 3', glide: 0.12, bars: 2 })

// a dark pad, barely there: E minor to F (the flat second)
chords('Em - Fmaj7 -', { style: 'pad', bars: 2, vel: 0.35 })
seq('BAND', '. . . . | . . . . | . . . . | . . . . | . . . . | . . . . | 7 . . . | . . . .', { bars: 2 })

every(4, () => mix('HIT', { echo: [0.8, 0] }, { over: 1 }))   // every 4th bar the snare is thrown into the echo
`,
  }),
  P({
    name: 'TRIBAL FOG', genre: 'DUBSTEP', instrument: 'archaeology', inst: { source: { kind: 'break', seed: 21 } }, bpm: 140, drift: 0.1, space: 0.28,
    chains: { SUB: [], HIT: ['VERB'], BAND: ['DLY', 'VERB'], GRAIN: ['CHOP', 'VERB'], PAD: ['VERB'] },
    params: { 'HIT.tone': 80, 'HIT.vol': 1.05, 'SUB.len': 0.45, 'SUB.vol': 1.1, 'VERB.mix': 0.36, 'VERB.size': 3.6, 'DLY.div': 2, 'DLY.fb': 0.4, 'DLY.wet': 0.22,
      'BAND.q': 9, 'BAND.len': 0.16, 'BAND.vol': 0.85, 'GRAIN.vol': 0.45, 'CHOP.div': 1, 'CHOP.depth': 0.5, 'PAD.style': 4, 'PAD.cut': 1300, 'PAD.attack': 2.5, 'PAD.release': 4, 'PAD.vol': 0.32 },
    code: `// TRIBAL FOG — hand drums in threes over a halftime beat, an eastern minor, a sub that bends.
bpm(140)
key('G')

seq('SUB', 'X . . . | . . . . | . . . . | . . . .')                // the kick
slices('. . . . | . . . . | 4 . . . | . . . .')                    // the snare on 3
slices('2 . 2 | . 2 . | 2 . 2 | 2 . 2', { vel: 0.35 })             // shaker in triplets

// hand drums: BAND, short and tuned, 12 steps = triplets (0 low, 7 mid, 12 high)
seq('BAND', '0 . . | 7 . 0 | . . 12 | 7 . . ', { vel: 0.8 })
seq('BAND', '. . . | . . . | . . . | . . 7*2', { vel: 0.5 })

// the sub: held notes with a flat second (1) for the eastern colour, sliding
wob('0 - - - | - - 0 - | . . 0 - | 0 - - - | 0 - - - | - - - - | . . 0 - | 0 - 0 -', { notes: '0 0 1 0 0 -2 1 0', glide: 0.08, bars: 2 })

chords('Gm - Abmaj7 -', { style: 'choir', bars: 2, vel: 0.4 })
`,
  }),
  P({
    name: 'DUBPLATE PRESSURE', genre: 'DUBSTEP', instrument: 'archaeology', inst: { source: { kind: 'break', seed: 7 } }, bpm: 140, drift: 0.06, space: 0.24,
    chains: { SUB: [], HIT: ['VERB'], BAND: ['DLY', 'VERB'], GRAIN: ['VERB'], PAD: ['DLY', 'VERB'] },
    params: { 'HIT.tone': 90, 'HIT.vol': 1.1, 'SUB.len': 0.5, 'SUB.vol': 1.05, 'VERB.mix': 0.32, 'VERB.size': 3.2, 'DLY.div': 5, 'DLY.fb': 0.5, 'DLY.wet': 0.3,
      'BAND.q': 26, 'BAND.len': 0.4, 'BAND.vol': 0.6, 'PAD.style': 2, 'PAD.cut': 1700, 'PAD.vol': 0.45, 'MIX.ECHO.FB': 0.55 },
    code: `// DUBPLATE PRESSURE — a slow rolling wobble (one or two per note), skanking hats, stabs into the echo.
bpm(140)
key('D')

seq('SUB', 'X . . . | . . . . | . . . . | . . . .')                // the kick
slices('. . . . | . . 2 . | 4 . . . | . . 2 .')                    // snare on 3, the skank around it
slices('2 . . . | 2 . . 2 | . . . . | 2 . . .', { vel: 0.3 })

// the roll: a gentle sine wobble, 1 or 2 per note, low and round
wob('2 - - - | - - - - | 4 - - - | 2 - 0 - | 2 - - - | - - - - | 1 - - - | - - 4 -', { notes: '0 0 5 3 0 -2', depth: 0.45, cut: 90, res: 5, glide: 0.06, bars: 2 })

// stabs on the offbeat, thrown into the echo
chords('Dm - Bbmaj7 -', { style: 'stab', bars: 2, rhythm: '. . . . | . . x . | . . . . | . . . .', vel: 0.55 })
every(8, () => mix('PAD', { echo: [0.9, 0.2] }, { over: 2 }))
`,
  }),
  P({
    name: 'WOBBLE DOCTRINE', genre: 'DUBSTEP', instrument: 'archaeology', inst: { source: { kind: 'break', seed: 31 } }, bpm: 140, drift: 0.05, space: 0.2,
    chains: { SUB: [], HIT: ['VERB'], BAND: ['DLY', 'VERB'], GRAIN: ['STUT', 'VERB'], PAD: ['FILT', 'VERB'] },
    params: { 'HIT.tone': 100, 'HIT.vol': 1.1, 'SUB.len': 0.45, 'SUB.vol': 1, 'VERB.mix': 0.28, 'VERB.size': 2.8, 'DLY.div': 1, 'DLY.fb': 0.35, 'DLY.wet': 0.2,
      'FILT.mode': 0, 'FILT.cut': 1100, 'FILT.res': 4, 'FILT.lfo': 0.4, 'FILT.rate': 2, 'PAD.style': 4, 'PAD.cut': 1500, 'PAD.vol': 0.3 },
    code: `// WOBBLE DOCTRINE — four kinds of wobble, one per bar: sine (wub), down (opens hard, closes slow),
// up (yoy) and square (gated). Same notes, same key; only the movement changes.
bpm(140)
key('F')

seq('SUB', 'X . . . | . . . . | . . . . | . . x?0.3 .')
slices('. . . . | . . . . | 4 . . . | . . . .')
slices('. . 2 . | 2 . 2 . | . . 2 . | 2 2 . 2', { vel: 0.35 })

const shapes = ['sine', 'down', 'up', 'square']
wob('4 - 8 - | 8t - - - | 4 - 16 - | 2 - - -', { notes: '0 0 3 -2 0', shape: shapes[bar % 4], glide: 0.05, depth: 0.7, cut: 110, res: 7 })

chords('Fm - Dbmaj7 -', { style: 'choir', bars: 2, vel: 0.35 })
`,
  }),
  // ───────────── DRILL'N'BASS ─────────────
  P({
    name: 'SUGAR DRILL', genre: 'DRILLNBASS', instrument: 'archaeology', inst: { source: { kind: 'jungle', seed: 58 } }, bpm: 178, drift: 0.04, space: 0.18,
    chains: { SUB: [], HIT: ['STUT', 'VERB'], GRAIN: ['CHOP', 'STUT', 'VERB'], BAND: ['DLY', 'VERB'], PAD: ['VERB'] },
    params: { 'HIT.tone': 40, 'HIT.vol': 1, 'STUT.len': 45, 'SUB.vol': 1.4, 'SUB.cut': 90, 'CHOP.div': 4, 'CHOP.depth': 0.85, 'CHOP.drop': 0.2, 'GRAIN.size': 0.04, 'GRAIN.dens': 3, 'GRAIN.spray': 0.1,
      'SUB.len': 1.1, 'VERB.mix': 0.18, 'VERB.size': 2.5, 'DLY.div': 1, 'DLY.fb': 0.3, 'DLY.wet': 0.2, 'BAND.q': 40, 'PAD.style': 3, 'PAD.cut': 3200, 'PAD.release': 1.2, 'PAD.vol': 0.7 },
    code: `// SUGAR DRILL — the break holds, then shatters at the end of each phrase; a music-box tune on top
bpm(178)
source('jungle', 58)
chords('Cmaj7 Am7 Fmaj7 G6', { style: 'glass', rhythm: 'x . . x | . . x . | . x . . | x . . .' })

// the first bar and a half stay straight; the last half-bar becomes rolls
const cut = () => Array.from({ length: 32 }, (_, i) =>
  i >= 24 && Math.random() < 0.6 ? choose([4, 12, 20, 28]) + choose(['*2', '*3', '*4']) : i).join(' ')
slices(cut(), { bars: 2 })

seq('SUB',   '0 . . . | . . . . | . . 0 . | . . . . | -5 . . . | . . . . | -3 . . . | . . . .', { bars: 2 })
seq('BAND',  '12 . 7 . | 9 . 7 4 | 12 . 7 . | 16 . 14 12')
seq('STUT',  '. . . . | . . . . | . . . . | . . x*4 .')
`,
  }),
  P({
    name: 'BEDROOM MACHINE', genre: 'DRILLNBASS', instrument: 'archaeology', inst: { source: { kind: 'jungle', seed: 7 } }, bpm: 172, drift: 0.12, space: 0.24,
    chains: { SUB: [], HIT: ['CRUSH', 'VERB'], GRAIN: ['STUT', 'FILT', 'VERB'], BAND: ['DLY', 'VERB'], PAD: ['FILT', 'VERB'] },
    params: { 'HIT.tone': 40, 'SUB.vol': 1.4, 'SUB.cut': 90, 'CRUSH.bits': 11, 'CRUSH.mix': 0.25, 'STUT.len': 62, 'FILT.mode': 1, 'FILT.cut': 1200, 'FILT.res': 2, 'GRAIN.size': 0.05, 'GRAIN.dens': 3,
      'SUB.len': 1.6, 'VERB.mix': 0.25, 'VERB.size': 4, 'DLY.div': 4, 'DLY.fb': 0.4, 'DLY.wet': 0.3, 'PAD.style': 0, 'PAD.attack': 0.8, 'PAD.release': 3, 'PAD.cut': 2000, 'PAD.vol': 0.75 },
    code: `// BEDROOM MACHINE — warm pads, a break that folds back on itself, a tune sliding against it
bpm(172)
source('jungle', 7)
chords('Ebmaj9 Cm9 Abmaj9 Bbsus2', { style: 'pad', bars: 2 })

const straight = '0 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 | 16 17 18 19 20 21 22 23 24 25 26 27 28 29 30 31'
const swapped  = '0 1 2 3 8 9 10 11 4 5 6 7 12 13 14 15 | 16 17 18 19 24 25 26 27 20 21 22 23 28 29 30 31'
const stutter  = '0 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 | 16 17 18 19 16 17 18 19 28 29 28 29 28*2 29*2 30*3 31*4'
slices(choose([straight, straight, swapped, stutter]), { bars: 2 })

seq('SUB',   '0 . . . | . . . . | . . . . | . . . . | -4 . . . | . . . . | -2 . . . | . . . .', { bars: 2 })
seq('BAND',  '0 . 3 . 7 | . 10 . 7 . | 12 . . 10 .')     // 15 steps against 16
rule('shift', { every: 4, voice: 'BAND' })
rule('nudge', { every: 2, target: 'FILT.cut', range: [600, 2400] })
`,
  }),
  // ───────────── BREAKCORE ─────────────
  P({
    name: 'LULLABY CORE', genre: 'BREAKCORE', instrument: 'archaeology', inst: { source: { kind: 'break', seed: 12 } }, bpm: 174, drift: 0.08, space: 0.22,
    chains: { SUB: [], HIT: ['VERB'], GRAIN: ['STUT', 'FILT', 'VERB'], BAND: ['DLY', 'VERB'], PAD: ['VERB'] },
    params: { 'HIT.len': 0.16, 'HIT.tone': 90, 'HIT.vol': 1.1, 'GRAIN.size': 0.09, 'GRAIN.spray': 0.15, 'GRAIN.dens': 2, 'VERB.mix': 0.35, 'VERB.size': 5, 'FILT.mode': 1, 'FILT.cut': 700,
      'SUB.len': 0.5, 'PAD.style': 0, 'PAD.attack': 0.4, 'PAD.release': 2, 'PAD.cut': 2400, 'PAD.vol': 0.75 },
    code: `// LULLABY CORE — a breakbeat chopped at 174 under huge sad chords
bpm(174)
source('break', 12)
chords('Am Fmaj7 C G', { style: 'pad', bass: true })   // bass: true adds the root note underneath

// HIT re-cuts the break: every bar it jumps to a new slice position
seq('HIT',   'x . x . | x . . x | . x x . | x x*3 . x')
every(1, () => set('HIT.pos', choose([0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875])))

seq('SUB',   'X . . . | . . . . | . . X . | . . . .')
seq('GRAIN', '. . . . | . . x*4 . | . . . . | x*8?0.5 . . .')   // x*8 = machine-gun roll
seq('STUT',  '. . . . | . . . . | . . . . | . . x*3 .')
rule('dig', { every: 4, voice: 'GRAIN' })
`,
  }),
  P({
    name: 'BREAK SURGERY', genre: 'BREAKCORE', instrument: 'archaeology', inst: { source: { kind: 'break', seed: 77, fx: ['shuf'] } }, bpm: 180, drift: 0.06,
    chains: { SUB: [], HIT: ['CHOP', 'VERB'], GRAIN: ['STUT', 'FILT', 'VERB'], BAND: ['CRUSH', 'DLY', 'VERB'], PAD: ['VERB'] },
    params: { 'HIT.len': 0.18, 'HIT.tone': 120, 'CHOP.div': 3, 'CHOP.depth': 0.6, 'CHOP.drop': 0.15, 'GRAIN.size': 0.09, 'GRAIN.spray': 0.2, 'VERB.mix': 0.25, 'DLY.div': 1, 'FILT.mode': 1, 'FILT.cut': 900,
      'CRUSH.bits': 9, 'CRUSH.mix': 0.4, 'PAD.style': 4, 'PAD.vol': 0.7 },
    code: `// BREAK SURGERY — shuffled break, 180 bpm, a choir holding on
bpm(180)
source('break', 77, ['shuf'])        // the sample tool SHUF re-orders the break
chords('Em - Cmaj7 -  G - Dsus4 -', { style: 'choir' })   // '-' holds a chord one more bar
seq('SUB',   'X . . . | . . . . | . . X . | . . x? .')
seq('HIT',   'x . x . | x . . x | . x x . | x x*3 . x')
seq('GRAIN', '. . . . | . . x*3 . | . . . . | x*4?0.5 . . .')
seq('STUT',  '. . . . | . . . . | . . . . | . . x*3 .')
every(2, () => set('HIT.pos', choose([0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875])))
rule('dig', { every: 4, voice: 'GRAIN' })
`,
  }),
  P({
    name: 'HYMN SHREDDER', genre: 'BREAKCORE', instrument: 'archaeology', inst: { source: { kind: 'jungle', seed: 90 } }, bpm: 186, drift: 0.05, space: 0.26,
    chains: { SUB: [], HIT: ['CHOP', 'CRUSH', 'VERB'], GRAIN: ['STUT', 'FILT', 'VERB'], BAND: ['DLY', 'VERB'], PAD: ['VERB'] },
    params: { 'HIT.tone': 40, 'HIT.vol': 1, 'SUB.vol': 1.4, 'SUB.cut': 90, 'CHOP.div': 4, 'CHOP.depth': 0.3, 'CHOP.drop': 0.15, 'CRUSH.bits': 9, 'CRUSH.mix': 0.35, 'STUT.len': 30, 'FILT.mode': 1, 'FILT.cut': 1000,
      'GRAIN.size': 0.06, 'GRAIN.dens': 2, 'SUB.len': 1.2, 'VERB.mix': 0.3, 'VERB.size': 6, 'PAD.style': 4, 'PAD.attack': 0.6, 'PAD.release': 3, 'PAD.vol': 0.8 },
    code: `// HYMN SHREDDER — a choir holding still while the break comes apart at the end of every bar
bpm(186)
source('jungle', 90)
chords('Am - F -  C - G -', { style: 'choir' })

// beats 1–2 of each bar stay whole; beats 3–4 are cut into snare and kick rolls
const shred = () => Array.from({ length: 32 }, (_, i) =>
  i % 16 >= 8 && Math.random() < 0.45 ? choose([4, 12, 20, 28, 0]) + choose(['', '*2', '*3', '*4']) : i).join(' ')
slices(shred(), { bars: 2 })

seq('SUB',   '0 . . . | . . . . | . . 0 . | . . . . | -4 . . . | . . . . | -2 . . . | . . . .', { bars: 2 })
seq('STUT',  '. . . . | . . . . | . . . . | . . x*4 .')
`,
  }),
  // ───────────── GLITCH ─────────────
  P({
    name: 'GLITCH CHOIR', genre: 'GLITCH', instrument: 'archaeology', inst: { source: { kind: 'glitch', seed: 5, fx: ['warm'] } }, bpm: 110, space: 0.3,
    chains: { SUB: ['FILT'], HIT: ['STUT', 'VERB'], BAND: ['DLY', 'VERB'], GRAIN: ['FOLD', 'VERB'], PAD: ['VERB'] },
    params: { 'BAND.q': 40, 'BAND.len': 0.6, 'DLY.div': 3, 'DLY.fb': 0.55, 'DLY.wet': 0.5, 'VERB.mix': 0.6, 'VERB.size': 5.5, 'FOLD.amt': 0.3, 'FOLD.mix': 0.35, 'FILT.cut': 600, 'FILT.lfo': 0.1, 'STUT.len': 60,
      'HIT.tone': 700, 'PAD.style': 4, 'PAD.vol': 0.5 },
    code: `// GLITCH CHOIR — resonant peaks sung through long echoes
bpm(110)
chords('Cm9 - Abmaj7 -', { style: 'choir', vel: 0.6 })
seq('BAND',  '0 . . 5 | . . 7 . | 12 . . . | 10 . 7 .')
seq('SUB',   'X . . . | . . . . | . . . . | . . . .')
seq('HIT',   '. . x . | . . . . | . . x*3 . | . . . .')
seq('GRAIN', '. . . . | x*4?0.5 . . . | . . . . | . . x*2? .')
seq('STUT',  '. . . . | . . . . | . . x . | . . . .')
every(2, () => set('BAND.peak', choose([0, 1, 2, 3, 4])))
rule('dig', { every: 4, voice: 'BAND' })
`,
  }),
  P({
    name: 'BROKEN TAPE', genre: 'GLITCH', instrument: 'archaeology', inst: { source: { kind: 'rhodes', seed: 6, fx: ['rev', 'warm'] } }, bpm: 96, space: 0.22, drift: 0.4,
    chains: { SUB: [], HIT: ['STUT', 'VERB'], BAND: ['CRUSH', 'DLY', 'VERB'], GRAIN: ['CHOP', 'VERB'], PAD: ['VERB'] },
    params: { 'STUT.len': 90, 'CHOP.div': 4, 'CHOP.depth': 1, 'CHOP.drop': 0.45, 'CHOP.duty': 0.5, 'CRUSH.bits': 9, 'CRUSH.sr': 3, 'CRUSH.mix': 0.4, 'DLY.div': 4, 'DLY.fb': 0.4,
      'VERB.mix': 0.35, 'GRAIN.size': 0.05, 'GRAIN.dens': 6, 'HIT.rev': 1, 'HIT.len': 0.12, 'HIT.tone': 300, 'BAND.q': 20 },
    code: `// BROKEN TAPE — a reversed piano chewed by the stutter buffer
bpm(96)
source('rhodes', 6, ['rev', 'warm'])
seq('SUB',   'X . . . | . . . . | X . . . | . . . .')
seq('HIT',   '. . . . | X . . x?0.3 | . . . . | X . . .')
seq('GRAIN', 'x x x x | x x x x | x x x x | x x x x')
seq('BAND',  '. 7 . . | . . 3 . | . . . 10 | . . . .')
seq('STUT',  '. . . . | . . . x?0.5 | . . . . | . . x*2 .')
every(2, () => set('STUT.len', choose([30, 60, 90, 125])))
rule('rewire', { every: 4, prob: 0.5 })   // move one cable in the patch
rule('dig',    { every: 2, voice: 'GRAIN' })
`,
  }),
  P({
    name: 'DATA RAIN', genre: 'GLITCH', instrument: 'bytes', bpm: 172, space: 0.25,
    chains: { READ: ['CRUSH', 'VERB'], SCAN: ['CHOP', 'DLY', 'VERB'], BIT: ['FILT', 'DLY', 'VERB'], PAD: ['VERB'] },
    params: { 'CHOP.div': 3, 'CHOP.depth': 0.85, 'DLY.div': 1, 'DLY.fb': 0.45, 'VERB.mix': 0.4, 'FILT.cut': 2200, 'FILT.res': 4, 'BIT.len': 0.09, 'CRUSH.bits': 10, 'CRUSH.mix': 0.4, 'PAD.style': 3, 'PAD.vol': 0.5 },
    code: `// DATA RAIN — this page's own bytes, triplet-chopped
bpm(172)
chords('Am9 - Fmaj9 -', { style: 'glass', rhythm: 'x . . . | . . . . | x . . . | . . . .' })
seq('READ', 'X . . . | . . x . | . . X . | . x*3 . .')
seq('SCAN', 'x x x | x x x | x x x | x x x')
seq('BIT',  '0 . . 7 | . . 12 . | . 3 . . | 10 . . .')
every(2, () => set('READ.pos', rand()))
rule('dig', { every: 4, voice: 'BIT' })
`,
  }),
  P({
    name: 'STATIC GARDEN', genre: 'GLITCH', instrument: 'noise', bpm: 138,
    chains: { BROWN: ['FILT'], WHITE: ['VERB'], CRACK: ['STUT', 'VERB'], PINK: ['DLY', 'VERB'] },
    params: { 'NOISE.cutoff': 1200, 'NOISE.res': 7, 'NOISE.motion': 0.5, 'NOISE.release': 0.12, 'DLY.div': 3, 'DLY.fb': 0.5, 'FILT.cut': 400, 'VERB.mix': 0.35 },
    code: `// STATIC GARDEN — resonant noise plucks on dotted echoes
bpm(138)
seq('PINK',  'x . . x | . . x . | . x . . | x . x*3 .')
seq('BROWN', 'X . . . | . . . . | X . . . | . . x? .')
seq('WHITE', '. . . . | X . . . | . . . . | X . . .')
seq('CRACK', '. . . . | . . . . | . . . . | x*4 . . .')
every(2, () => set('NOISE.cutoff', choose([600, 900, 1400, 2200])))
`,
  }),
  // ───────────── VAPORWAVE ─────────────
  P({
    name: 'MALL AT 3AM', genre: 'VAPORWAVE', instrument: 'archaeology', inst: { source: { kind: 'rhodes', seed: 3, fx: ['vapor'] } }, bpm: 78, space: 0.32, drift: 0.55,
    chains: { SUB: [], HIT: ['VERB'], BAND: ['DLY', 'VERB'], GRAIN: ['FILT', 'VERB'], PAD: ['FILT', 'DLY', 'VERB'] },
    params: { 'VERB.mix': 0.5, 'VERB.size': 5.5, 'VERB.damp': 0.75, 'DLY.div': 5, 'DLY.fb': 0.45, 'DLY.wet': 0.3, 'FILT.cut': 2800, 'FILT.lfo': 0.25,
      'HIT.len': 0.2, 'HIT.tone': 250, 'HIT.rev': 1, 'SUB.len': 0.9, 'GRAIN.size': 0.2, 'GRAIN.dens': 2, 'GRAIN.spray': 0.4, 'BAND.q': 18, 'BAND.len': 0.8,
      'PAD.style': 1, 'PAD.cut': 2600, 'PAD.release': 1.6, 'PAD.vol': 0.85 },
    code: `// MALL AT 3AM — slowed electric piano, tape wobble (DRIFT), reversed hits
bpm(78)
source('rhodes', 3, ['vapor'])   // VAPOR = 80% speed + warm + wobbly tape

chords('Fmaj7 Em7 Dm7 Cmaj7', { style: 'keys', rhythm: 'x . . . | . . . x | . . x . | . . . .', bass: true })

seq('SUB',   'X . . . | . . . . | . . X . | . . . .')
seq('HIT',   '. . . . | . . . . | X . . . | . . . .')        // the snare: a reversed slice
seq('GRAIN', 'x . . . | x . . . | x . . . | x . . .')
seq('BAND',  '. . . . | . . 7 . | . . . . | 12 . . .', { bars: 2 })
rule('dig', { every: 4, voice: 'GRAIN' })
`,
  }),
  P({
    name: 'SUNSET.EXE', genre: 'VAPORWAVE', instrument: 'archaeology', inst: { source: { kind: 'chord', seed: 3, fx: ['vapor'] } }, bpm: 84, space: 0.3, drift: 0.45,
    chains: { SUB: [], BAND: ['DLY', 'VERB'], GRAIN: ['CHOP', 'VERB'], HIT: ['FILT', 'VERB'], PAD: ['CHOP', 'VERB'] },
    params: { 'BAND.q': 30, 'BAND.len': 0.9, 'GRAIN.size': 0.12, 'GRAIN.dens': 4, 'GRAIN.spray': 0.6, 'CHOP.div': 1, 'CHOP.depth': 0.5, 'CHOP.duty': 0.6, 'CHOP.drop': 0.05, 'DLY.div': 3, 'DLY.fb': 0.5,
      'VERB.mix': 0.55, 'VERB.size': 5, 'SUB.len': 1.6, 'PAD.style': 0, 'PAD.cut': 1800, 'PAD.vol': 0.7 },
    code: `// SUNSET.EXE — a slowed chord sample, gated pads in 1/8 triplets
bpm(84)
source('chord', 3, ['vapor'])
chords('Ebmaj9 Dm7 Cm9 Bbmaj7', { style: 'pad' })
seq('BAND',  '0 . . . | 3 . . . | 7 . . 0 | . . 12 .')
seq('GRAIN', 'x x x | x x x | x x x | x x x')
seq('SUB',   'X . . . | . . . . | . . . . | . . . .')
seq('HIT',   '. . . . | . . . . | x . . . | . . . .')
every(1, () => set('BAND.peak', choose([0, 1, 2, 3, 4, 5])))
rule('dig', { every: 4, voice: 'GRAIN' })
`,
  }),
  P({
    name: 'POOL LOBBY', genre: 'VAPORWAVE', instrument: 'archaeology', inst: { source: { kind: 'waves', seed: 2, fx: ['slow', 'warm'] } }, bpm: 72, space: 0.35, drift: 0.5,
    chains: { SUB: [], HIT: ['VERB'], BAND: ['DLY', 'VERB'], GRAIN: ['VERB'], PAD: ['DLY', 'VERB'] },
    params: { 'VERB.mix': 0.5, 'VERB.size': 6, 'DLY.div': 5, 'DLY.fb': 0.5, 'DLY.wet': 0.35, 'GRAIN.size': 0.25, 'GRAIN.dens': 2, 'GRAIN.spray': 1, 'SUB.len': 1.2, 'HIT.tone': 200, 'HIT.len': 0.25,
      'PAD.style': 1, 'PAD.vol': 0.9, 'PAD.cut': 2200 },
    code: `// POOL LOBBY — slowed surf, smooth jazz keys, nobody here
bpm(72)
chords('Abmaj7 Gm7 Fm9 Ebmaj7', { style: 'keys', rhythm: 'x . . . | . . . . | . x . . | . . . .', bass: true })
seq('GRAIN', 'x . x . | x . x . | x . x . | x . x .')
seq('SUB',   'X . . . | . . . x? | . . X . | . . . .')
seq('HIT',   '. . . . | . . . . | X . . . | . . . .')
seq('BAND',  '. . . . | . . . . | . . 7 . | . . . .')
rule('nudge', { every: 4, target: 'PAD.cut', range: [1400, 3200] })
`,
  }),
];

// level matching: the louder presets are trimmed on the master fader so switching between them
// doesn't jump (measured with dris-render, RMS over 16 bars; the quiet ambient ones are left as they are)
const TRIM = {
  'INTERCEPT': 2,   // the one quiet preset with headroom to spare (peak 0.72)
  'BIRD MACHINE': -0.3,
  'TRIPLET MACHINE': -0.7,
  'ROTOR': -0.5,
  'NIGHT BUS 170': -2.6,
  'DUB SIREN': -3.0,
  'SUB PRESSURE': -0.5,
  'SUGAR DRILL': -1.5,
  'BEDROOM MACHINE': -1.6,
  'LULLABY CORE': -0.3,
  'BREAK SURGERY': -0.5,
  'HYMN SHREDDER': -1.9,
  'MALL AT 3AM': -0.6,
};
for (const p of PRESETS) if (TRIM[p.name] != null && p.params['MIX.MASTER'] == null) p.params['MIX.MASTER'] = TRIM[p.name];

// ───────── randomizer ─────────
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const r = (a, b) => +(a + Math.random() * (b - a)).toFixed(2);
const chance = (p) => Math.random() < p;

const PROGS = {
  AMBIENT: ['Cmaj9 Am9 Fmaj9 G6', 'Dmaj9 Bm9 Gmaj9 Aadd9', 'Ebmaj9 Cm9 Abmaj9 Bbsus2', 'Fmaj9 - Dm9 -', 'Am9 Fmaj7 Cmaj9 Gadd9', 'Emaj9 C#m9 Amaj9 Bsus4', 'Gmaj9 Em9 Cmaj9 D6'],
  IDM: ['Am9 Em7 Fmaj7 Dm9', 'Cm9 Abmaj7 Ebmaj7 Bbsus2', 'F#m9 Dmaj7 Bm9 C#m7', 'Gm9 Ebmaj7 Bbmaj9 Fsus2', 'Dm9 Am7 Bbmaj7 C6'],
  DUBSTEP: ['Fm - Dbmaj7 -', 'Gm - Abmaj7 -', 'Em - Fmaj7 -', 'Em - C -', 'Dm - Bbmaj7 -', 'Am - - Bbmaj7', 'Cm - Abmaj7 -'],
  JUNGLE: ['Fm9 - Dbmaj7 -', 'Am9 - Fmaj7 -', 'Gm - Ebmaj7 F', 'Cm9 - Abmaj9 -', 'Dm9 Bbmaj7 Gm9 A7', 'Ebm9 - Bmaj7 -'],
  DRILLNBASS: ['Cmaj7 Am7 Fmaj7 G6', 'Ebmaj9 Cm9 Abmaj9 Bbsus2', 'Fmaj9 Dm9 Bbmaj7 C6', 'Gmaj7 Em9 Cmaj7 D6', 'Dmaj9 Bm9 Gmaj9 A6'],
  BREAKCORE: ['Am Fmaj7 C G', 'Em Cmaj7 G Dsus4', 'Dm Bbmaj7 F C', 'Bm G D Asus4', 'F#m D A E', 'Cm Abmaj7 Eb Bb'],
  GLITCH: ['Cm9 - Abmaj7 -', 'Dm9 - - -', 'Am9 - Fmaj7 -', 'Ebmaj9 - Cm9 -'],
  VAPORWAVE: ['Fmaj7 Em7 Dm7 Cmaj7', 'Ebmaj9 Dm7 Cm9 Bbmaj7', 'Abmaj7 Gm7 Fm9 Ebmaj7', 'Dbmaj9 Cm7 Bbm9 Ebsus4', 'Cmaj9 Bm7 Am9 Gmaj7'],
};
const SCALES = { minor: [0, 3, 5, 7, 10, 12], dorian: [0, 2, 3, 7, 9, 12], penta: [0, 3, 7, 10, 12, 15], maj: [0, 4, 7, 11, 12, 14] };

// style recipes — every range here was chosen to stay musical and never hiss or scream
const RECUT = "choose([0, 0.0625, 0.125, 0.1875, 0.25, 0.375, 0.5, 0.5625, 0.625, 0.75, 0.8125, 0.875])";
const G = {
  AMBIENT: {
    bpm: [70, 72, 76, 80, 84], sources: ['rain', 'waves', 'forest', 'chord', 'choir', 'glass', 'rain', 'waves', 'radio'], tools: [[], [], ['slow'], ['warm']],
    styles: [['pad', 0], ['choir', 4], ['glass', 3], ['pad', 0]], bars: [2, 2, 1], drift: [0.15, 0.4], space: [0.25, 0.38],
    kick: ['X . . . | . . . . | . . . . | . . . .', 'X . . . | . . . . | . . X? . | . . . .'], kickBars: 2,
    snare: [null, null, '. . . . | . . . . | . . . . | . . . x?0.3'],
    hats: ['x x x x | x x x x | x x x x | x x x x', 'x . x . | x . x . | x . x . | x . x .', 'x x x | x x x | x x x | x x x'],
    melBars: 2, melDens: [0.12, 0.25],
    chains: () => ({ SUB: [], HIT: ['VERB'], BAND: ['DLY', 'VERB'], GRAIN: [pick(['FILT', 'CHOP']), 'VERB'], PAD: [pick(['DLY', 'CHOP', 'FILT']), 'VERB'] }),
    params: () => ({ 'VERB.mix': r(0.5, 0.65), 'VERB.size': r(5, 8), 'VERB.damp': r(0.6, 0.8), 'DLY.div': pick([3, 5, 6]), 'DLY.fb': r(0.35, 0.55), 'DLY.wet': r(0.25, 0.4),
      'CHOP.div': pick([0, 1]), 'CHOP.depth': r(0.2, 0.5), 'CHOP.drop': r(0, 0.15), 'CHOP.duty': r(0.7, 0.95), 'FILT.mode': 0, 'FILT.cut': pick([1800, 2600, 3600]), 'FILT.res': r(0.7, 2), 'FILT.lfo': r(0.1, 0.4),
      'GRAIN.size': r(0.12, 0.24), 'GRAIN.dens': pick([2, 3, 4]), 'GRAIN.spray': r(0.6, 1), 'BAND.q': r(25, 45), 'BAND.len': r(0.8, 1.4), 'SUB.len': r(1.4, 2.2), 'SUB.vol': r(0.55, 0.75),
      'PAD.attack': r(1, 2.5), 'PAD.release': r(2.5, 4.5), 'PAD.cut': pick([1600, 2000, 2600]), 'PAD.vol': r(0.75, 0.95) }),
    nudges: [['PAD.cut', 1200, 3200], ['FILT.cut', 1200, 4000], ['VERB.mix', 0.45, 0.7], ['CHOP.depth', 0.1, 0.5]],
  },
  IDM: {
    bpm: [95, 104, 110, 118, 122, 128, 138], sources: ['forest', 'glass', 'metal', 'metal', 'glitch', 'break', 'rhodes', 'chord'], tools: [[], [], ['warm'], ['oct']],
    styles: [['keys', 1], ['glass', 3], ['stab', 2]], rhythms: ['. . x . | . . . x | . x . . | . . . .', 'x . . | x . . | . x . | . . x', 'x . . . | . . x . | . . . . | x . . .', '. x . . | x . . . | . . x . | . . . x'],
    drift: [0.05, 0.2], space: [0.15, 0.25],
    kick: ['X . . . | . . x? . | X . . . | . . . .', 'X . . | . . . | X . x? | . . .', 'euclidean(16, 3)', 'X . . x | . . . . | X . . . | . x? . .'],
    snare: ['. . . . | X . . . | . . . . | X . x*3 .', '. . . | X . . | . . . | X . x*3', 'euclidean(16, 5)', '. . x . | X . . . | . . x? . | X . . x*2'],
    hats: ['euclidean(12, 5)', 'euclidean(12, 7)', 'euclidean(11, 7)', 'euclidean(13, 5)', 'x x x | x x x | x x x | x x*3 x', 'x*3 . x | . x*3 . | x . x*3 | . x . .', 'x?0.7 x?0.4 x x?0.4 | x?0.7 x?0.4 x x*3 | x?0.7 x?0.4 x x?0.4 | x x*2 x x*4?0.5'],
    melDens: [0.3, 0.5], shift: true, rewireChance: 0.5,
    chains: () => ({ SUB: [], HIT: [pick(['CHOP', 'FILT', 'CRUSH']), 'VERB'], BAND: ['DLY', 'VERB'], GRAIN: [pick(['CHOP', 'STUT']), pick(['FILT', 'DLY']), 'VERB'], PAD: [pick(['DLY', 'FILT']), 'VERB'] }),
    params: () => ({ 'VERB.mix': r(0.25, 0.4), 'VERB.size': r(2, 4), 'DLY.div': pick([1, 3, 4]), 'DLY.fb': r(0.3, 0.5), 'DLY.wet': r(0.2, 0.35), 'CHOP.div': pick([1, 3, 3, 2]), 'CHOP.depth': r(0.6, 0.95), 'CHOP.drop': r(0.1, 0.35),
      'FILT.mode': pick([0, 1, 2]), 'FILT.cut': pick([900, 1600, 2600]), 'FILT.res': r(1, 4), 'FILT.lfo': r(0.1, 0.5), 'CRUSH.bits': pick([10, 11, 12]), 'CRUSH.mix': r(0.2, 0.4),
      'GRAIN.size': r(0.02, 0.06), 'GRAIN.dens': pick([3, 4, 6]), 'HIT.len': r(0.05, 0.1), 'HIT.tone': pick([300, 500, 800]), 'BAND.q': r(20, 40), 'PAD.release': r(0.5, 1.2), 'PAD.cut': pick([2200, 3200]) }),
    nudges: [['FILT.cut', 700, 4000], ['CHOP.drop', 0.05, 0.4], ['DLY.fb', 0.25, 0.55]],
  },
  DUBSTEP: {
    bpm: [138, 140, 140, 140, 142], sources: ['break', 'break', 'jungle', 'hum', 'radio'], tools: [[], [], ['warm']], deep: true,
    styles: [['choir', 4], ['stab', 2], ['pad', 0], ['pad', 0]], rhythms: ['. . . . | . . x . | . . . . | . . . .', '. . . . | . . . . | . . x . | . . . .'], bars: [2], chordChance: 0.7,
    drift: [0.04, 0.1], space: [0.24, 0.32],
    kick: ['X . . . | . . . . | . . . . | . . . .', 'X . . . | . . . . | . . . . | . . x?0.3 .', 'X . . . | . . . . | . . . . | . x?0.4 . .', 'X . . . | . . . x?0.3 | . . . . | . . . .'],
    // halftime from the break: 4 = its snare (on 3), 2 = a hat, 0 = its kick
    deepSnare: ['. . . . | . . . . | 4 . . . | . . . .', '. . . . | . . . . | 4 . . . | . . . 4?0.3', '. . . . | . . 2 . | 4 . . . | . . 2 .'],
    deepHats: ['. . 2 . | . . . . | . . 2 . | . 2 . .', '2 . . 2 | . . 2 . | . 2 . . | 2 . 2 .', '2 . 2 | . 2 . | 2 . 2 | 2 . 2', '. . 2 . | 2 . 2 . | . . 2 . | 2 2 . 2'],
    snare: ['. . . . | . . . . | X . . . | . . . .'],
    hats: ['. . x . | . . . . | . . x . | . x . .', 'x . . x | . . x . | . x . . | x . x .', 'x . x | . x . | x . x | x . x'],
    wob: [
      ["0 - - - | - - - . | . . 0 - | - - 0 - | 0 - - - | - - - - | . . . . | 0 - 0 -", "notes: '0 0 -2 0 3', glide: 0.12, bars: 2"],
      ["0 - - - | - - 0 - | . . 0 - | 0 - - - | 0 - - - | - - - - | . . 0 - | 0 - 0 -", "notes: '0 0 1 0 0 -2 1 0', glide: 0.08, bars: 2"],
      ["2 - - - | - - - - | 4 - - - | 2 - 0 - | 2 - - - | - - - - | 1 - - - | - - 4 -", "notes: '0 0 5 3 0 -2', depth: 0.45, cut: 90, res: 5, glide: 0.06, bars: 2"],
      ["1 - - - | - - - - | 2 - - - | - - - - | 1 - - - | - - - - | 4t - - - | - - 2 -", "notes: '0 0 -2 0 3', shape: 'down', depth: 0.6, cut: 100, bars: 2"],
      ["4 - 8 - | 8t - - - | 4 - 16 - | 2 - - -", "notes: '0 0 3 -2 0', shape: choose(['sine', 'down', 'up', 'square']), glide: 0.05, depth: 0.7, cut: 110, res: 7"],
      ["2 - - - | - - 4t - | - - - - | 8 - 0 -", "notes: '0 0 -2 0', shape: 'up', depth: 0.65, cut: 120, res: 8, glide: 0.04"],
    ],
    melBars: 2, melDens: [0.05, 0.12],
    chains: () => ({ SUB: [], HIT: ['VERB'], GRAIN: [pick(['CHOP', 'STUT', 'FILT']), 'VERB'], BAND: ['DLY', 'VERB'], PAD: [pick(['FILT', 'DLY']), 'VERB'] }),
    params: () => ({ 'HIT.len': r(0.2, 0.28), 'HIT.tone': pick([60, 80, 100]), 'HIT.vol': 1.1, 'SUB.len': r(0.45, 0.6), 'SUB.vol': 1.05,
      'FILT.mode': 0, 'FILT.cut': pick([800, 1100, 1400]), 'FILT.res': r(2, 4), 'FILT.lfo': r(0.2, 0.4), 'FILT.rate': pick([0, 1, 2]),
      'GRAIN.size': r(0.03, 0.06), 'GRAIN.dens': 2, 'CHOP.div': 1, 'CHOP.depth': r(0.3, 0.5), 'STUT.len': pick([62, 90]),
      'VERB.mix': r(0.3, 0.42), 'VERB.size': r(3, 4.5), 'VERB.damp': r(0.5, 0.7), 'DLY.div': pick([2, 4, 5]), 'DLY.fb': r(0.4, 0.58), 'DLY.wet': r(0.22, 0.35), 'BAND.q': r(18, 30),
      'MIX.ECHO.FB': r(0.45, 0.6), 'MIX.MASTER': -2.5, 'PAD.cut': pick([900, 1300, 1700]), 'PAD.vol': r(0.3, 0.45) }),
    nudges: [['FILT.cut', 500, 1600], ['DLY.fb', 0.35, 0.6]],
  },
  JUNGLE: {
    bpm: [160, 165, 168, 170, 172, 174], sources: ['jungle', 'jungle', 'jungle', 'break'], tools: [[], [], ['warm'], ['shuf']],
    styles: [['pad', 0], ['stab', 2], ['keys', 1], ['pad', 0]], rhythms: ['. . x . | . . . . | . . x . | . . . .', 'x . . . | . . x . | . . . . | . . . .'],
    drift: [0.04, 0.12], space: [0.18, 0.28], recut: [1, 1, 2], editRate: 0.15, rolls: ['', '', '*2', '*3'],
    kick: ['0 . . . | . . . . | . . 0 . | . . -2 . | -4 . . . | . . . . | . . -4 . | . -2 . .', '0 . . . | . . . 0 | . . 3 . | . . . . | 5 . . . | . . . 3 | . . 0 . | . . -2 .',
      'X . . . | . . . . | . . X . | . . . . | X . . . | . . . . | . . . . | . . . .', '0 . . . | . . . . | . . . . | . . . . | -5 . . . | . . . . | -3 . . . | . . . .'], kickBars: 2,
    breakHits: ['x . x . | x . . x | . x x . | x . x x', 'x . . x | . . x . | x . x . | . x . x', 'x . x . | x . . x | . x . x | x x*2 x x', 'x x . x | . x . x | x . x x | . x x*3 .'],
    hats: ['. . . . | . . . . | . . . . | . . x*4?0.4 .', '. . . . | . . . . | . . . . | x*3 . . .', '. . . . | . . x*2? . | . . . . | . . x*4 .'],
    melBars: 2, melDens: [0.1, 0.2],
    chains: () => ({ SUB: [], HIT: [pick(['FILT', 'VERB']), 'VERB'], GRAIN: [pick(['STUT', 'FILT']), 'VERB'], BAND: ['DLY', 'VERB'], PAD: [pick(['DLY', 'CHOP']), 'VERB'] }),
    params: () => ({ 'HIT.len': r(0.16, 0.24), 'HIT.tone': pick([90, 100, 140]), 'HIT.vol': 1.12, 'FILT.mode': pick([1, 2]), 'FILT.cut': pick([140, 900, 1400]), 'FILT.res': r(0.8, 2.5), 'FILT.lfo': r(0.1, 0.4),
      'GRAIN.size': r(0.06, 0.09), 'GRAIN.dens': 2, 'GRAIN.spray': r(0.08, 0.2), 'STUT.len': pick([45, 62, 90]), 'SUB.len': r(0.8, 1.2), 'SUB.vol': 1,
      'VERB.mix': r(0.18, 0.32), 'VERB.size': r(2.5, 5), 'DLY.div': pick([2, 3, 5]), 'DLY.fb': r(0.35, 0.6), 'DLY.wet': r(0.2, 0.35), 'CHOP.div': 0, 'CHOP.depth': r(0.3, 0.6), 'BAND.q': r(25, 40),
      'PAD.attack': r(0.4, 1.2), 'PAD.release': r(1.5, 3), 'PAD.cut': pick([1600, 2000, 2400]), 'PAD.vol': r(0.5, 0.65) }),
    nudges: [['FILT.cut', 600, 2600], ['DLY.fb', 0.35, 0.7]],
  },
  DRILLNBASS: {
    bpm: [165, 172, 176, 182, 188], sources: ['jungle', 'jungle', 'break'], tools: [[], ['shuf'], [], ['warm']],
    styles: [['glass', 3], ['glass', 3], ['keys', 1], ['pad', 0]], rhythms: ['x . . x | . . x . | . x . . | x . . .', 'x . x . | . . x . | x . . . | . x . .'],
    drift: [0.03, 0.12], space: [0.16, 0.24], recut: [1], lenJump: true, liveCut: true, editRate: 0.3, rolls: ['*2', '*3', '*4'],
    kick: ['X . . . | . . . . | . . X . | . . . .', 'X . . X | . . . . | . . X . | . . . .', 'X . . . | . . x . | . . X . | x . . .'],
    breakHits: ['x x . x | x . x*2 x | . x x x*3 | x x*4 . x*2', 'x . x x | . x . x*3 | x x . x | x*2 . x*4 x', 'x*2 x . x | x x*3 . x | x . x*2 x | x*4 x*2 x x*3'],
    hats: ['. . . . | . . x*8 . | . . . . | x*16?0.5 . . .', 'x*3 . . . | . . x*6 . | . . . . | x*12?0.5 . . .', '. . x*4 . | . . . . | . x*8 . . | . . x*16 .'],
    stut: true, melDens: [0.55, 0.8], sweet: true,
    chains: () => ({ SUB: [], HIT: [pick(['STUT', 'CRUSH']), 'VERB'], GRAIN: [pick(['CHOP', 'STUT']), pick(['STUT', 'FILT']), 'VERB'], BAND: ['DLY', 'VERB'], PAD: [pick(['VERB', 'FILT']), 'VERB'] }),
    params: () => ({ 'HIT.len': r(0.09, 0.15), 'HIT.tone': pick([110, 150, 200]), 'HIT.vol': 1.1, 'STUT.len': pick([30, 45, 62]), 'CRUSH.bits': pick([10, 11, 12]), 'CRUSH.mix': r(0.2, 0.35),
      'CHOP.div': pick([3, 4]), 'CHOP.depth': r(0.7, 0.95), 'CHOP.drop': r(0.1, 0.3), 'FILT.mode': 1, 'FILT.cut': pick([800, 1200, 1800]), 'FILT.res': r(1, 3), 'GRAIN.size': r(0.03, 0.06), 'GRAIN.dens': 3,
      'SUB.len': r(0.35, 0.6), 'VERB.mix': r(0.2, 0.3), 'VERB.size': r(2, 4), 'DLY.div': pick([1, 4]), 'DLY.fb': r(0.25, 0.4), 'DLY.wet': r(0.15, 0.3), 'BAND.q': r(30, 45),
      'PAD.cut': pick([2600, 3200]), 'PAD.release': r(0.8, 2), 'PAD.vol': r(0.65, 0.8) }),
    nudges: [['STUT.len', 30, 90], ['CHOP.drop', 0.05, 0.35], ['FILT.cut', 700, 2600]],
  },
  BREAKCORE: {
    bpm: [175, 180, 186, 192, 200], sources: ['break', 'break', 'jungle'], recut: [1, 2], liveCut: true, editRate: 0.45, rolls: ['', '*2', '*3', '*4'], tools: [[], ['shuf'], [], ['warm']],
    styles: [['pad', 0], ['choir', 4], ['pad', 0], ['keys', 1]], bass: 0.6, drift: [0.04, 0.1], space: [0.18, 0.25],
    kick: ['X . . . | . . . . | . . X . | . . . .', 'X . . . | . . . . | . . X . | . . x? .', 'X . . x | . . . . | . . X . | . . . .'],
    breakHits: ['x . x . | x . . x | . x x . | x x*3 . x', 'x . x x | . x . x | x . x . | x*4 . x x', 'x x . x | . x x . | x . x x | x x*3 x x*2'],
    hats: ['. . . . | . . x*4 . | . . . . | x*8?0.5 . . .', '. . . . | . . . . | . . x*3 . | x*4 . x*2 .', 'x*2 . . . | . . x*4 . | . . . . | x*8 . . .'],
    chains: () => ({ SUB: [], HIT: [pick(['CHOP', 'FILT', 'VERB']), 'VERB'], GRAIN: ['STUT', 'FILT', 'VERB'], BAND: ['DLY', 'VERB'], PAD: ['VERB'] }),
    params: () => ({ 'HIT.len': r(0.12, 0.2), 'HIT.tone': pick([80, 120, 200]), 'HIT.vol': 1.1, 'CHOP.div': pick([2, 3]), 'CHOP.depth': r(0.4, 0.7), 'CHOP.drop': r(0.05, 0.2), 'FILT.mode': 1, 'FILT.cut': pick([500, 800, 1200]), 'FILT.res': r(1, 3),
      'GRAIN.size': r(0.06, 0.1), 'GRAIN.spray': r(0.1, 0.3), 'GRAIN.dens': 2, 'VERB.mix': r(0.25, 0.38), 'VERB.size': r(3, 5.5), 'SUB.len': r(0.4, 0.7), 'STUT.len': pick([62, 90, 125]),
      'PAD.attack': r(0.2, 0.6), 'PAD.release': r(1.2, 2.4), 'PAD.cut': pick([2000, 2600, 3200]), 'PAD.vol': r(0.65, 0.8) }),
    nudges: [['FILT.cut', 400, 2400], ['CHOP.drop', 0, 0.3]],
  },
  GLITCH: {
    bpm: [96, 110, 120, 132, 140], sources: ['glitch', 'hum', 'fan', 'metal', 'break', 'rhodes', 'radio'], tools: [['warm'], ['warm'], ['rev', 'warm'], ['shuf', 'warm']],
    styles: [['glass', 3], ['choir', 4], ['keys', 1]], chordChance: 0.6, drift: [0.1, 0.4], space: [0.15, 0.28],
    kick: ['X . . . | . . . . | X . . . | . . . .', 'X . . . | . . x? . | . . X . | . . . .', 'euclidean(16, 3)'],
    snare: ['. . x . | . . . . | . . x*3 . | . . . .', '. . . . | X . . x?0.3 | . . . . | X . . .', 'euclidean(16, 5)'],
    hats: ['x x x x | x x x x | x x x x | x x x x', '. . . . | x*4?0.5 . . . | . . . . | . . x*2? .', 'x*2 x x*3 x | x x*2 x x | x*4 x x x*2 | x x x*3 x'],
    stut: true, rewire: true, melDens: [0.25, 0.4],
    chains: () => ({ SUB: [pick(['FILT', 'VERB'])], HIT: ['STUT', 'VERB'], BAND: [pick(['CRUSH', 'FOLD']), 'DLY', 'VERB'], GRAIN: [pick(['CHOP', 'FOLD']), 'VERB'], PAD: ['VERB'] }),
    params: () => ({ 'STUT.len': pick([30, 45, 62, 90, 125]), 'CHOP.div': pick([2, 3, 4]), 'CHOP.depth': r(0.7, 1), 'CHOP.drop': r(0.2, 0.45), 'CHOP.duty': r(0.4, 0.7),
      'CRUSH.bits': pick([8, 9, 10, 12]), 'CRUSH.sr': pick([1, 2, 3]), 'CRUSH.mix': r(0.25, 0.45), 'FOLD.amt': r(0.1, 0.35), 'FOLD.mix': r(0.25, 0.45), 'DLY.div': pick([1, 3, 4]), 'DLY.fb': r(0.35, 0.55),
      'VERB.mix': r(0.3, 0.5), 'VERB.size': r(2, 5), 'FILT.cut': pick([500, 900, 1600]), 'FILT.res': r(1, 4), 'HIT.tone': pick([300, 600, 900]), 'GRAIN.size': r(0.015, 0.05), 'GRAIN.dens': pick([4, 6, 8]),
      'BAND.q': r(20, 45), 'PAD.vol': r(0.45, 0.6) }),
    nudges: [['STUT.len', 30, 140], ['CHOP.drop', 0.1, 0.5], ['FOLD.amt', 0.05, 0.35], ['CRUSH.mix', 0.15, 0.45]],
  },
  VAPORWAVE: {
    bpm: [72, 75, 78, 80, 84], sources: ['rhodes', 'chord', 'choir', 'waves', 'rhodes'], tools: [['vapor'], ['vapor'], ['slow', 'warm'], ['vapor', 'rev']],
    styles: [['keys', 1], ['keys', 1], ['pad', 0]], rhythms: ['x . . . | . . . x | . . x . | . . . .', 'x . . . | . . . . | . x . . | . . . .', 'x . . . | . . x . | . . . . | x . . .'],
    bass: 0.7, drift: [0.4, 0.65], space: [0.28, 0.38],
    kick: ['X . . . | . . . . | . . X . | . . . .', 'X . . . | . . . x? | . . X . | . . . .'],
    snare: ['. . . . | . . . . | X . . . | . . . .'], snareRev: true,
    hats: ['x . . . | x . . . | x . . . | x . . .', 'x . x . | x . x . | x . x . | x . x .', 'x x x | x x x | x x x | x x x'],
    melBars: 2, melDens: [0.15, 0.3],
    chains: () => ({ SUB: [], HIT: ['VERB'], BAND: ['DLY', 'VERB'], GRAIN: [pick(['FILT', 'CHOP']), 'VERB'], PAD: [pick(['FILT', 'CHOP']), 'DLY', 'VERB'] }),
    params: () => ({ 'VERB.mix': r(0.45, 0.6), 'VERB.size': r(4, 6.5), 'VERB.damp': r(0.65, 0.8), 'DLY.div': pick([5, 6, 3]), 'DLY.fb': r(0.35, 0.5), 'DLY.wet': r(0.25, 0.35),
      'FILT.mode': 0, 'FILT.cut': pick([2200, 2800, 3400]), 'FILT.res': r(0.7, 2), 'FILT.lfo': r(0.1, 0.35), 'CHOP.div': 1, 'CHOP.depth': r(0.3, 0.6), 'CHOP.drop': r(0, 0.1), 'CHOP.duty': r(0.6, 0.85),
      'HIT.len': r(0.18, 0.28), 'HIT.tone': pick([200, 300]), 'SUB.len': r(0.8, 1.4), 'GRAIN.size': r(0.15, 0.25), 'GRAIN.dens': 2, 'BAND.q': r(15, 30), 'BAND.len': r(0.6, 1),
      'PAD.cut': pick([2200, 2600, 3000]), 'PAD.release': r(1.2, 2), 'PAD.vol': r(0.8, 0.95) }),
    nudges: [['PAD.cut', 1600, 3200], ['FILT.cut', 1600, 3600]],
  },
};

function melody(scale, dens, n = 16) {
  let last = null;
  const note = () => { let v; do v = pick(scale) - (chance(0.15) ? 12 : 0); while (v === last && scale.length > 1); return (last = v); };
  const toks = Array.from({ length: n }, (_, i) => (i === 0 ? (chance(0.6) ? '0' : '.') : chance(dens) ? String(note()) : '.'));
  const g = n % 4 === 0 ? 4 : 3;
  return toks.map((t, i) => (i && i % g === 0 ? '| ' : '') + t).join(' ');
}
const seqLine = (v, pat, opts) => {
  const arg = pat.startsWith('euclidean') ? pat : `'${pat}'`;
  return `seq('${v}', ${' '.repeat(Math.max(0, 6 - v.length))}${arg}${opts ? ', ' + opts : ''})`;
};

export function randomPatch(genre) {
  const id = GENRES.some((g) => g.id === genre) ? genre : pick(GENRES).id;
  const g = G[id];
  const bpm = pick(g.bpm), seed = 1 + Math.floor(Math.random() * 9999);
  const src = pick(g.sources), fx = pick(g.tools);
  const [style, styleIdx] = pick(g.styles);
  const prog = pick(PROGS[id]);
  const scale = g.sweet ? pick([SCALES.maj, [0, 2, 4, 7, 9, 12, 14, 16]]) : g.deep ? pick([SCALES.minor, SCALES.penta, [0, 1, 3, 7, 8, 12]]) : pick(Object.values(SCALES));
  const params = { ...g.params(), 'PAD.style': styleIdx };
  const withChords = chance(g.chordChance ?? 1);
  const L = [];
  const add = (...x) => L.push(...x);
  add(`// RANDOM ${GENRES.find((x) => x.id === id).label || id} #${seed} — ${src}${fx.length ? ' (' + fx.join(' + ') + ')' : ''} · ${bpm} bpm`,
    `// press RANDOM again for another, or change a line and press Ctrl/Cmd+Enter`, `bpm(${bpm})`,
    `source('${src}', ${seed}${fx.length ? `, [${fx.map((t) => `'${t}'`).join(', ')}]` : ''})`, '');
  if (g.deep) add(`key('${prog.match(/^[A-G][#b]?/)[0]}')  // the sub and the melody play in the key of the chords`, '');
  if (withChords) {
    const o = [`style: '${style}'`];
    if (g.bars) { const b = pick(g.bars); if (b !== 1) o.push(`bars: ${b}`); }
    if (g.rhythms && style !== 'pad' && style !== 'choir') o.push(`rhythm: '${pick(g.rhythms)}'`);
    if (g.bass && chance(g.bass)) o.push('bass: true');
    add(`// the harmony`, `chords('${prog}', { ${o.join(', ')} })`, '');
  }
  add('// the beat');
  add(seqLine('SUB', pick(g.kick), g.kickBars ? `{ bars: ${g.kickBars} }` : null));
  if (g.deep && (src === 'jungle' || src === 'break')) {
    // halftime, cut from the break: its snare on 3, a few of its hats far away
    Object.assign(params, { 'HIT.tone': 60, 'HIT.vol': 1.1 });
    add(`slices('${pick(g.deepSnare)}')`, `slices('${pick(g.deepHats)}', { vel: 0.35 })`);
    if (chance(0.5)) add(`every(4, () => mix('HIT', { echo: [0.8, 0] }, { over: 1 }))   // the snare thrown into the echo`);
  } else if (g.breakHits && (src === 'jungle' || src === 'break')) {
    // the break played slice by slice (16ths of the source), straight or edited
    const ST = Array.from({ length: 32 }, (_, i) => i);
    const fmt = (a) => a.slice(0, 16).join(' ') + ' | ' + a.slice(16).join(' ');
    const edit = () => { const a = ST.slice(); for (let i = 0; i < 32; i++) if (i % 16 >= 8 && chance((g.editRate || 0.15) * 2)) a[i] = pick([4, 12, 20, 0, 16]) + pick(g.rolls || ['', '*2']); return fmt(a); };
    Object.assign(params, { 'HIT.tone': 40, 'HIT.vol': 1, 'SUB.vol': 1.4, 'SUB.cut': 90, 'SUB.len': r(1, 1.4) });
    if (g.liveCut) {
      add(`// the break: beats 1–2 stay whole, beats 3–4 get cut into rolls (a new cut every two bars)`,
        `const cut = () => Array.from({ length: 32 }, (_, i) =>`,
        `  i % 16 >= 8 && Math.random() < ${g.editRate} ? choose([4, 12, 20, 28]) + choose([${(g.rolls || ['']).map((x) => `'${x}'`).join(', ')}]) : i).join(' ')`,
        `slices(cut(), { bars: 2 })`);
    } else {
      add(`// the break, slice by slice (16ths): straight, or an edit at the end of the phrase`,
        `const straight = '${fmt(ST)}'`, `const edit     = '${edit()}'`,
        `slices(choose([straight, straight, edit]), { bars: 2 })`);
    }
  } else if (g.breakHits) {
    add(seqLine('HIT', pick(g.breakHits)));
    add(`every(${pick(g.recut)}, () => set('HIT.pos', ${src === 'jungle' ? RECUT : 'choose([0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875])'}))  // re-cut the break`);
    if (g.lenJump) add(`every(1, () => set('HIT.len', choose([0.06, 0.09, 0.12, 0.18])))  // and change the slice length`);
  } else {
    const sn = pick(g.snare || [null]);
    if (sn) { add(seqLine('HIT', sn)); if (g.snareRev) params['HIT.rev'] = chance(0.6) ? 1 : 0; }
  }
  if (!(g.deep && (src === 'jungle' || src === 'break'))) add(seqLine('GRAIN', pick(g.hats)));
  add('');
  if (g.wob) { const [w, o] = pick(g.wob); add('// the bass: each number is a held note and how many times it wobbles per bar (0 = no wobble, just the sub)', `wob('${w}', { ${o} })`, ''); }
  add(g.deep ? '// the melody (numbers = semitones above the key)' : '// the melody (numbers = semitones above the note BAND found)');
  const n = pick([16, 16, 12]);
  add(seqLine('BAND', melody(scale, r(...(g.melDens || [0.2, 0.4])), n), g.melBars ? `{ bars: ${g.melBars} }` : null));
  if (g.stut || chance(0.4)) add(seqLine('STUT', `. . . . | . . . . | . . . . | . . ${pick(['x', 'x*3', 'x?', 'x*2'])} .`));
  add('', '// how it changes over time');
  add(`every(4, () => set('BAND.peak', choose([0, 1, 2, 3])))`);
  add((([k, lo, hi]) => `rule('nudge', { every: 2, target: '${k}', range: [${lo}, ${hi}] })`)(pick(g.nudges)));
  add(`rule('dig',   { every: ${pick([4, 8])}, voice: 'GRAIN' })`);
  if (g.shift) add(`rule('shift', { every: ${pick([2, 4])}, voice: 'GRAIN' })`);
  if (g.rewire || (g.rewireChance && chance(g.rewireChance))) add(`rule('rewire', { every: ${g.rewire ? 4 : 8}, prob: ${g.rewire ? 0.5 : 0.4} })`);
  return P({
    name: `${GENRES.find((x) => x.id === id).label || id} #${seed}`, genre: id, instrument: 'archaeology', bpm, drift: r(...g.drift), space: r(...g.space),
    inst: { source: { kind: src, seed, fx } }, chains: g.chains(), params, code: L.join('\n') + '\n', random: true,
  });
}
