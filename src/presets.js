// One-click patches + a randomizer that writes readable, musical code.
// A preset is a partial .dris: instrument, source, tempo, master, params, chains, code.
// Params not named fall back to their defaults, so every preset starts clean.
import { chains } from './chains.js';

const P = (o) => ({ format: 'dris', version: 1, autoMutate: true, drift: 0.15, space: 0.2, ...o, graph: chains(o.chains) });

export const PRESETS = [
  P({
    name: 'DUST PLATE', instrument: 'archaeology', inst: { source: { kind: 'hum', seed: 7 } }, bpm: 84, space: 0.3, drift: 0.3,
    chains: { SUB: [], HIT: ['FILT', 'VERB'], BAND: ['DLY', 'VERB'], GRAIN: ['STUT', 'VERB'] },
    params: { 'VERB.mix': 0.55, 'VERB.size': 4.8, 'VERB.damp': 0.65, 'DLY.div': 1, 'DLY.fb': 0.5, 'DLY.wet': 0.45, 'FILT.cut': 2400, 'FILT.lfo': 0.4, 'BAND.q': 24, 'GRAIN.spray': 0.5, 'SUB.len': 1.4 },
    code: `// DUST PLATE — halftime hum, triplet echoes, long plate
bpm(84)
seq('SUB',   'X . . . | . . . . | . . X . | . . . .')
seq('HIT',   '. . . . | . . . . | X . . . | . . . .')
seq('BAND',  '0 . . 7 . . | 3 . . . . 5 ')
seq('GRAIN', '. . x?0.4 . | . x*3?0.5 . . | . . . . | x?0.3 . . .')
seq('STUT',  '. . . . | . . . . | . . . . | . . . x?0.4')
every(4, () => set('BAND.peak', choose([0, 1, 2])))
rule('dig',   { every: 8, voice: 'GRAIN' })
rule('nudge', { every: 4, target: 'FILT.cut', range: [900, 5000] })
`,
  }),
  P({
    name: 'TRIPLET MACHINE', instrument: 'archaeology', inst: { source: { kind: 'fan', seed: 21 } }, bpm: 138,
    chains: { SUB: [], HIT: ['CRUSH', 'VERB'], GRAIN: ['CHOP', 'FILT', 'VERB'], BAND: ['DLY', 'VERB'] },
    params: { 'CHOP.div': 3, 'CHOP.depth': 0.9, 'CHOP.drop': 0.25, 'CHOP.duty': 0.55, 'DLY.div': 1, 'DLY.fb': 0.35, 'VERB.mix': 0.3, 'CRUSH.bits': 9, 'CRUSH.mix': 0.45, 'FILT.mode': 1, 'FILT.cut': 1800, 'GRAIN.dens': 3 },
    code: `// TRIPLET MACHINE — 12-step grids, 1/16T chops, 1/8T echoes
bpm(138)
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
    name: 'GLITCH CHOIR', instrument: 'archaeology', inst: { source: { kind: 'glitch', seed: 5 } }, bpm: 110, space: 0.3,
    chains: { SUB: ['FILT'], HIT: ['STUT', 'VERB'], BAND: ['DLY', 'VERB'], GRAIN: ['FOLD', 'VERB'] },
    params: { 'BAND.q': 40, 'BAND.len': 0.6, 'DLY.div': 3, 'DLY.fb': 0.55, 'DLY.wet': 0.5, 'VERB.mix': 0.6, 'VERB.size': 5.5, 'FOLD.amt': 0.4, 'FOLD.mix': 0.4, 'FILT.cut': 600, 'FILT.lfo': 0.1, 'STUT.len': 60 },
    code: `// GLITCH CHOIR — resonant peaks sung through long echoes
bpm(110)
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
    name: 'SUB PRESSURE', instrument: 'archaeology', inst: { source: { kind: 'hum', seed: 33 } }, bpm: 172, drift: 0.1,
    chains: { SUB: [], HIT: ['CHOP', 'VERB'], GRAIN: ['FILT', 'DLY'], BAND: ['CRUSH', 'VERB'] },
    params: { 'CHOP.div': 4, 'CHOP.depth': 0.7, 'CHOP.drop': 0.2, 'FILT.mode': 1, 'FILT.cut': 3000, 'FILT.lfo': 0.5, 'DLY.div': 2, 'DLY.wet': 0.25, 'VERB.mix': 0.25, 'SUB.len': 0.6, 'HIT.len': 0.14, 'HIT.tone': 400 },
    code: `// SUB PRESSURE — 172 rolls, clean sub, chopped breaks
bpm(172)
seq('SUB',   'X . . . | . . . . | . . X . | . . . .')
seq('HIT',   '. . . . | X . . x? | . . x . | X . x*3 .')
seq('GRAIN', 'x . x x | x . x x*2 | x . x x | x x*3 x x')
seq('BAND',  '. . . . | . . . . | . . . . | . . 7 .')
seq('SUB',   '. . . . | . . . . | . . . . | . . . -5?0.5')
rule('nudge', { every: 2, target: 'CHOP.drop', range: [0, 0.5] })
rule('shift', { every: 8, voice: 'GRAIN' })
`,
  }),
  P({
    name: 'RITUAL', instrument: 'archaeology', inst: { source: { kind: 'fan', seed: 2 } }, bpm: 84, space: 0.35, drift: 0.35,
    chains: { SUB: ['VERB'], HIT: ['DLY', 'VERB'], BAND: ['FOLD', 'VERB'], GRAIN: ['CHOP', 'VERB'] },
    params: { 'VERB.mix': 0.5, 'VERB.size': 6.5, 'VERB.damp': 0.7, 'DLY.div': 3, 'DLY.fb': 0.45, 'CHOP.div': 1, 'CHOP.depth': 1, 'CHOP.drop': 0.4, 'FOLD.amt': 0.2, 'BAND.len': 1.1, 'SUB.len': 2 },
    code: `// RITUAL — slow triplet procession in a big room
bpm(84)
seq('SUB',   'X . . | . . . | . . . | X . .')
seq('HIT',   '. . . | x . . | . . x? | x . .')
seq('BAND',  '0 . . . . . | . . 3 . . .', { bars: 2 })
seq('GRAIN', 'x x x | x x x | x x x | x x x')
rule('dig',   { every: 4, voice: 'BAND' })
rule('nudge', { every: 2, target: 'FOLD.amt', range: [0, 0.5] })
`,
  }),
  P({
    name: 'BREAK SURGERY', instrument: 'archaeology', inst: { source: { kind: 'break', seed: 12 } }, bpm: 172, drift: 0.08,
    chains: { SUB: [], HIT: ['CHOP', 'VERB'], GRAIN: ['STUT', 'FILT', 'VERB'], BAND: ['CRUSH', 'DLY', 'VERB'] },
    params: { 'HIT.len': 0.18, 'HIT.tone': 150, 'CHOP.div': 3, 'CHOP.depth': 0.6, 'CHOP.drop': 0.15, 'GRAIN.size': 0.09, 'GRAIN.spray': 0.2, 'VERB.mix': 0.25, 'DLY.div': 1, 'FILT.mode': 1, 'FILT.cut': 900 },
    code: `// BREAK SURGERY — a generated breakbeat, cut up and re-sequenced
bpm(172)
source('break', 12)
seq('SUB',   'X . . . | . . . . | . . X . | . . . .')
seq('HIT',   'x . x . | x . . x | . x x . | x x*3 . x')
seq('GRAIN', '. . . . | . . x*3 . | . . . . | x*4?0.5 . . .')
seq('STUT',  '. . . . | . . . . | . . . . | . . x*3 .')
every(2, () => set('HIT.pos', choose([0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875])))
rule('dig', { every: 4, voice: 'GRAIN' })
`,
  }),
  P({
    name: 'CHORD DIGGER', instrument: 'archaeology', inst: { source: { kind: 'chord', seed: 3 } }, bpm: 84, space: 0.3, drift: 0.25,
    chains: { SUB: [], BAND: ['DLY', 'VERB'], GRAIN: ['CHOP', 'VERB'], HIT: ['FILT', 'VERB'] },
    params: { 'BAND.q': 30, 'BAND.len': 0.9, 'GRAIN.size': 0.12, 'GRAIN.dens': 4, 'GRAIN.spray': 0.6, 'CHOP.div': 1, 'CHOP.depth': 0.9, 'CHOP.duty': 0.5, 'DLY.div': 3, 'DLY.fb': 0.5, 'VERB.mix': 0.55, 'VERB.size': 5, 'SUB.len': 1.6 },
    code: `// CHORD DIGGER — BAND picks single notes out of a generated minor-9 chord
bpm(84)
source('chord', 3)
seq('BAND',  '0 . . . | 3 . . . | 7 . . 0 | . . 12 .')
seq('GRAIN', 'x x x | x x x | x x x | x x x')
seq('SUB',   'X . . . | . . . . | . . . . | . . . .')
seq('HIT',   '. . . . | . . . . | x . . . | . . . .')
every(1, () => set('BAND.peak', choose([0, 1, 2, 3, 4, 5])))
rule('dig', { every: 4, voice: 'GRAIN' })
`,
  }),
  P({
    name: 'RAIN ENGINE', instrument: 'noise', bpm: 110, space: 0.3,
    chains: { BROWN: [], WHITE: ['VERB'], CRACK: ['CHOP', 'DLY', 'VERB'], PINK: ['FILT', 'VERB'] },
    params: { 'NOISE.cutoff': 2600, 'NOISE.res': 3, 'NOISE.release': 0.18, 'CHOP.div': 3, 'CHOP.depth': 0.8, 'DLY.div': 1, 'VERB.mix': 0.5, 'VERB.size': 3.5, 'FILT.lfo': 0.6 },
    code: `// RAIN ENGINE — crackle in triplet chops, pink wash
bpm(110)
seq('BROWN', 'X . . . | . . . . | X . . . | . . . .')
seq('WHITE', '. . . . | X . . . | . . . . | X . . .')
seq('CRACK', 'x x x | x x x | x x x | x x*3 x')
seq('PINK',  'x?0.5 . x . | . x?0.5 . . | x . . x? | . . x*3 .')
set('NOISE.cutoff', rand(1500, 5000))
`,
  }),
  P({
    name: 'STATIC GARDEN', instrument: 'noise', bpm: 138,
    chains: { BROWN: ['FILT'], WHITE: ['CRUSH', 'VERB'], CRACK: ['STUT', 'VERB'], PINK: ['DLY', 'VERB'] },
    params: { 'NOISE.cutoff': 1200, 'NOISE.res': 9, 'NOISE.motion': 0.5, 'NOISE.release': 0.12, 'DLY.div': 3, 'DLY.fb': 0.5, 'CRUSH.bits': 7, 'FILT.cut': 400, 'VERB.mix': 0.35 },
    code: `// STATIC GARDEN — resonant noise plucks on dotted echoes
bpm(138)
seq('PINK',  'x . . x | . . x . | . x . . | x . x*3 .')
seq('BROWN', 'X . . . | . . . . | X . . . | . . x? .')
seq('WHITE', '. . . . | X . . . | . . . . | X . . .')
seq('CRACK', '. . . . | . . . . | . . . . | x*4 . . .')
every(2, () => set('NOISE.cutoff', choose([600, 900, 1400, 2200])))
`,
  }),
  P({
    name: 'DATA RAIN', instrument: 'bytes', bpm: 172, space: 0.25,
    chains: { READ: ['CRUSH', 'VERB'], SCAN: ['CHOP', 'DLY', 'VERB'], BIT: ['FILT', 'DLY', 'VERB'] },
    params: { 'CHOP.div': 3, 'CHOP.depth': 0.85, 'DLY.div': 1, 'DLY.fb': 0.45, 'VERB.mix': 0.4, 'FILT.cut': 2200, 'FILT.res': 6, 'BIT.len': 0.09 },
    code: `// DATA RAIN — this page's own bytes, triplet-chopped
bpm(172)
seq('READ', 'X . . . | . . x . | . . X . | . x*3 . .')
seq('SCAN', 'x x x | x x x | x x x | x x x')
seq('BIT',  '0 . . 7 | . . 12 . | . 3 . . | 10 . . .')
every(2, () => set('READ.pos', rand()))
rule('dig', { every: 4, voice: 'BIT' })
`,
  }),
];

// ───────── randomizer ─────────
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const r = (a, b) => +(a + Math.random() * (b - a)).toFixed(2);

const KICK = ['X . . . | . . . . | X . . . | . . . .', 'X . . . | . . x? . | . . X . | . . . .', 'X . . . | . . . . | . . X . | . . . .',
  'X . . x | . . . . | X . . . | . x? . .', 'X . . | . . . | X . x? | . . .', 'X . . | . . . | . . . | X . .'];
const SNARE = ['. . . . | X . . . | . . . . | X . . .', '. . . . | X . . x? | . . . . | X . x*3 .', '. . . | X . . | . . . | X . x*3',
  '. . . . | . . . . | X . . . | . . . .', '. . x . | X . . . | . . x? . | X . . x*2'];
const HATS = ['x . x . | x . x . | x . x . | x . x*2 .', '. x . x | . x . x | . x . x | . x . x*3', 'x x x | x x x | x x x | x x*3 x',
  'x*3 . x | . x*3 . | x . x*3 | . x . .', 'x?0.7 x?0.4 x x?0.4 | x?0.7 x?0.4 x x*3 | x?0.7 x?0.4 x x?0.4 | x x*2 x x*4?0.5',
  'x x? x | x x x? | x x? x | x*3 x x'];
const TEXTURE = ['. x*4?0.3 . . | . . . x*2 | . . . . | x*8?0.2 . . .', '. . x?0.4 . | . x*3?0.5 . . | . . . . | x?0.3 . . .', 'x . . x . . | . . x . . .'];
const SCALES = [[0, 3, 5, 7, 10, 12], [0, 2, 3, 7, 8, 12], [0, 3, 7, 10, 14], [0, 1, 5, 7, 8]];
function melody() {
  const sc = pick(SCALES), n = pick([16, 12, 12, 16, 6]), dens = r(0.2, 0.45);
  let last = null;
  const note = () => { let v; do v = pick(sc) - (Math.random() < 0.2 ? 12 : 0); while (v === last && sc.length > 1); return (last = v); };
  const toks = Array.from({ length: n }, (_, i) => (i === 0 ? '0' : Math.random() < dens ? String(note()) : '.'));
  const g = n % 4 === 0 ? 4 : 3;
  return toks.map((t, i) => (i && i % g === 0 ? '| ' : '') + t).join(' ');
}
const ROLES = {
  archaeology: { kick: 'SUB', snare: 'HIT', hats: 'GRAIN', mel: 'BAND', sources: ['hum', 'glitch', 'fan', 'break', 'break', 'chord', 'chord', 'metal'] },
  noise: { kick: 'BROWN', snare: 'WHITE', hats: 'CRACK', mel: 'PINK' },
  bytes: { kick: 'READ', snare: null, hats: 'SCAN', mel: 'BIT' },
};
const NUDGES = [['FILT.cut', 700, 8000], ['CHOP.drop', 0.05, 0.5], ['FOLD.amt', 0, 0.5], ['DLY.fb', 0.2, 0.6], ['VERB.mix', 0.2, 0.6]];
const FXP = ['FOLD', 'CRUSH', 'STUT', 'CHOP', 'FILT', 'DLY'];

export function randomPatch() {
  const instrument = Math.random() < 0.7 ? 'archaeology' : pick(['noise', 'bytes']);
  const R = ROLES[instrument], bpm = pick([84, 110, 138, 138, 172]), seed = 1 + Math.floor(Math.random() * 9999);
  const src = R.sources ? pick(R.sources) : null;
  const ch = {};
  ch[R.kick] = Math.random() < 0.7 ? [] : [pick(['FILT', 'VERB'])];
  if (R.snare) ch[R.snare] = [pick(['CRUSH', 'FOLD', 'CHOP', 'FILT']), 'VERB'];
  ch[R.hats] = [pick(['CHOP', 'STUT', 'CHOP']), ...(Math.random() < 0.5 ? [pick(['FILT', 'DLY'])] : []), 'VERB'];
  ch[R.mel] = [...(Math.random() < 0.4 ? [pick(FXP)] : []), 'DLY', 'VERB'];
  const params = {
    'VERB.mix': r(0.25, 0.6), 'VERB.size': r(1.5, 6), 'VERB.damp': r(0.3, 0.8),
    'DLY.div': pick([1, 1, 3, 2, 4]), 'DLY.fb': r(0.25, 0.6), 'DLY.wet': r(0.2, 0.5),
    'CHOP.div': pick([1, 3, 3, 2, 4]), 'CHOP.depth': r(0.6, 1), 'CHOP.drop': r(0.1, 0.45), 'CHOP.duty': r(0.4, 0.9),
    'FILT.mode': pick([0, 0, 1, 2]), 'FILT.cut': Math.round(pick([600, 1200, 2400, 4000, 7000])), 'FILT.res': r(1, 8), 'FILT.lfo': r(0, 0.7),
    'FOLD.amt': r(0.1, 0.5), 'CRUSH.bits': pick([6, 8, 10, 12]), 'STUT.len': pick([40, 62, 125, 250]),
  };
  if (instrument === 'archaeology') Object.assign(params, { 'BAND.q': r(8, 40), 'GRAIN.spray': r(0.1, 0.7), 'SUB.len': r(0.4, 1.6), 'HIT.tone': pick([300, 600, 1200]) });
  if (instrument === 'noise') Object.assign(params, { 'NOISE.cutoff': pick([900, 1800, 3200]), 'NOISE.res': r(2, 10), 'NOISE.release': r(0.1, 0.4) });
  const tag = `#${seed}`;
  const lines = [
    `// RANDOM ${tag} — ${src ? src + ' · ' : ''}${bpm} bpm · press RANDOM again, or tweak and Ctrl/Cmd+Enter`,
    `bpm(${bpm})`,
    `seq('${R.kick}', '${pick(KICK)}')`,
    R.snare && `seq('${R.snare}', '${pick(SNARE)}')`,
    `seq('${R.hats}', '${pick(HATS)}')`,
    `seq('${R.mel}', '${melody()}')`,
    instrument === 'archaeology' && Math.random() < 0.6 && `seq('GRAIN', '${pick(TEXTURE)}')`,
    Math.random() < 0.6 && `seq('STUT', '. . . . | . . . . | . . . . | . . ${pick(['x', 'x*3', 'x?'])} .')`,
    instrument === 'archaeology' && `every(4, () => set('BAND.peak', choose([0, 1, 2, 3])))`,
    (([k, lo, hi]) => `rule('nudge', { every: 2, target: '${k}', range: [${lo}, ${hi}] })`)(pick(NUDGES)),
    `rule('dig',   { every: ${pick([4, 8])}, voice: '${R.hats}' })`,
    Math.random() < 0.5 && `rule('shift', { every: 8, voice: '${R.hats}' })`,
  ].filter(Boolean);
  // a duplicate 'GRAIN' seq simply layers a second pattern on the same voice
  return P({
    name: 'RANDOM ' + tag, instrument, bpm, drift: r(0.05, 0.35), space: r(0.12, 0.3),
    inst: src ? { source: { kind: src, seed } } : {}, chains: ch, params, code: lines.join('\n') + '\n', random: true,
  });
}
