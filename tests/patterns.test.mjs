// Pattern language checks: node tests/patterns.test.mjs  (exits 1 on any failure)
import { compile, runCycle, parsePattern } from '../src/lang.js';
const run = (code, bar = 1) => runCycle(compile(code), { bar, rot: {}, bpm: () => 120, setBpm() {}, log() {}, density: 0.5 }).events.filter((e) => e.target).map((e) => `${e.target}@${e.pos.toFixed(2)}${e.opts.slice != null ? ' s' + e.opts.slice : ''} p${e.opts.pitch}`);
let failed = 0;
const ok = (name, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) failed++; console.log((JSON.stringify(got) === JSON.stringify(want) ? 'ok  ' : 'FAIL') + ' ' + name + (JSON.stringify(got) === JSON.stringify(want) ? '' : '\n   got  ' + JSON.stringify(got) + '\n   want ' + JSON.stringify(want))); };
ok('plain', run("seq('HIT','x . x .')"), ['HIT@0.00 p0', 'HIT@8.00 p0']);
ok('euclid 3,8', run("seq('HIT','x(3,8)')"), ['HIT@0.00 p0', 'HIT@6.00 p0', 'HIT@12.00 p0']);
ok('euclid rot', run("seq('HIT','x(3,8,1)')").length, 3);
ok('group', run("seq('HIT','x [x x] . x')"), ['HIT@0.00 p0', 'HIT@4.00 p0', 'HIT@6.00 p0', 'HIT@12.00 p0']);
ok('alt bar1', run("seq('SUB','<0 7 -5> . . .')", 1), ['SUB@0.00 p0']);
ok('alt bar2', run("seq('SUB','<0 7 -5> . . .')", 2), ['SUB@0.00 p7']);
ok('alt bar3', run("seq('SUB','<0 7 -5> . . .')", 3), ['SUB@0.00 p-5']);
ok('alt bar4', run("seq('SUB','<0 7 -5> . . .')", 4), ['SUB@0.00 p0']);
ok('nested', run("seq('HIT','[x <x [x x]>] . . .')", 2), ['HIT@0.00 p0', 'HIT@2.00 p0', 'HIT@3.00 p0']);
ok('ratchet in group', run("seq('HIT','[x*2 .] . . .')"), ['HIT@0.00 p0', 'HIT@1.00 p0']);
ok('slices group', run("slices('[0 1] 2 . .')"), ['HIT@0.00 s0 p0', 'HIT@2.00 s1 p0', 'HIT@4.00 s2 p0']);
ok('old syntax 16', run("seq('HIT','x . . . | x . . . | x . . . | x . . .')").length, 4);
ok('euclid array', run("seq('HIT', euclidean(8,3))").length, 3);
ok('chords rhythm group', run("chords('Am', { rhythm: 'x [x x] . .' })").length, 2);
for (const bad of ["x [x", "x ]", "x <>", "q"]) { try { parsePattern(bad); console.log('FAIL no error for', bad); failed++; } catch (e) { console.log('ok   error:', e.message); } }
const hl = runCycle(compile("seq('HIT','x [x X]')"), { bar: 1, rot: {}, bpm: () => 120, setBpm() {}, log() {} }).events.map((e) => e.hl);
ok('glow spans', hl, [['x [x X]', 0, 1], ['x [x X]', 3, 1], ['x [x X]', 5, 1]]);
if (failed) { console.log(failed + ' failed'); process.exit(1); } else console.log('all passed');
