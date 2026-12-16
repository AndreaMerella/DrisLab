// Takes the manual's pictures from the real app, so they always match the current build.
//   node tools/manual-shots.mjs [http://localhost:8765/] [--pdf NOKT-Manual.pdf]
// Writes manual/shots/*.png and manual/shots/shots.json (where each control sits in each picture,
// so the manual can place its numbered markers on top). Run by .github/workflows/manual.yml.
import { createRequire } from 'node:module';
import { writeFileSync, mkdirSync } from 'node:fs';
import { execSync } from 'node:child_process';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');

const args = process.argv.slice(2), pdfAt = args.indexOf('--pdf');
const PDF = pdfAt >= 0 ? args.splice(pdfAt, 2)[1] : null;
const BASE = args[0] || 'http://localhost:8765/';
const OUT = new URL('../manual/shots/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });
const meta = { built: new Date().toISOString().slice(0, 10), shots: {} };
try { meta.commit = execSync('git rev-parse --short HEAD').toString().trim(); } catch {}

// what to mark in each picture: id → CSS selector (the first visible match is used)
const MARKS = {
  main: {
    view: '.grp.seg.view', transport: '.grp.transport', bpm: '#bpm', drift: '#drift', auto: '#auto', sync: '#sync-status, .grp.opt:has(.seg) .seg',
    mic: '#mic', midi: '#midi', bounce: '#bounce', video: '#video', save: '#save', getapp: '#getapp', theme: '#theme', help: '#help', scope: '#scope',
    genres: '#genres', presets: '#presets', source: '.srcbar.main', knobs: '.knobs', export: '.render', scenes: '.scenes', tapes: '.tapes',
  },
  full: {
    edit: '.srcbar.tools', wave: '.wave', voices: '.pads', live: '.scenes', patch: '#graph', code: '#editor', how: '#how', back: '#back-code', explain: '#explain', steps: '#steps',
  },
};

async function boxes(p, marks, clip) {
  return p.evaluate(({ marks, clip }) => {
    const o = {}, W = clip ? clip.width : innerWidth, H = clip ? clip.height : innerHeight, X = clip ? clip.x : 0, Y = clip ? clip.y : 0;
    for (const [k, sel] of Object.entries(marks)) {
      for (const s of sel.split(', ')) {
        let e; try { e = [...document.querySelectorAll(s)].find((x) => x.getBoundingClientRect().width > 0); } catch {}
        if (!e) continue;
        const r = e.getBoundingClientRect();
        if (r.bottom < Y || r.top > Y + H) break;
        o[k] = [(r.x - X) / W, (r.y - Y) / H, r.width / W, r.height / H].map((v) => +v.toFixed(4));
        break;
      }
    }
    return o;
  }, { marks, clip });
}

async function open(b, opts, preset = ['JUNGLE', 'NIGHT BUS']) {
  const p = await b.newPage(opts);
  await p.goto(BASE + '?nosw', { waitUntil: 'networkidle' });
  await p.evaluate(() => { localStorage.clear(); localStorage.setItem('dris:seen', '1'); localStorage.setItem('dris:guide', '["preset","play","shape","record","listen"]'); });
  await p.reload({ waitUntil: 'networkidle' });
  if (preset) { await p.locator('#genres .btn', { hasText: preset[0] }).first().click(); await p.locator('#presets .btn', { hasText: preset[1] }).first().click(); }
  return p;
}
async function shot(p, name, marks, clip) {
  await p.screenshot({ path: OUT + name + '.png', clip });
  const vp = p.viewportSize();
  meta.shots[name] = { w: clip ? clip.width : vp.width, h: clip ? clip.height : vp.height, marks: marks ? await boxes(p, marks, clip) : {} };
  console.log('shot', name, Object.keys(meta.shots[name].marks).length, 'marks');
}

const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const desk = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 };

// 1 · the main window, simple view, playing
let p = await open(b, desk);
await p.waitForTimeout(2500);
await shot(p, 'main', MARKS.main);
// close-ups of the record row
const rec = await p.locator('#mic').boundingBox(), rec2 = await p.locator('#help').boundingBox();
await p.locator('#video').click(); await p.waitForTimeout(400);
await shot(p, 'video-menu', null, { x: rec.x - 20, y: 0, width: rec2.x + rec2.width - rec.x + 40, height: 190 });
await p.keyboard.press('Escape'); await p.mouse.click(5, 880);

// 2 · the full view: sample, voices, patch, code
await p.locator('.grp.seg.view .btn', { hasText: 'FULL' }).click(); await p.waitForTimeout(1500);
await p.evaluate(() => scrollTo(0, 0));
await shot(p, 'full', MARKS.full);
const ed = await p.locator('#editor').boundingBox();
await p.locator('#editor').scrollIntoViewIfNeeded(); await p.waitForTimeout(1200);
const ed2 = await p.locator('#editor').boundingBox();
await shot(p, 'code', null, { x: Math.max(0, ed2.x - 8), y: Math.max(0, ed2.y - 40), width: Math.min(ed2.width + 16, 1440), height: Math.min(ed2.height + 48, 900 - Math.max(0, ed2.y - 40)) });
void ed;
await p.close();

// 3 · the code guide drawer
p = await open(b, desk);
await p.locator('.grp.seg.view .btn', { hasText: 'FULL' }).click(); await p.waitForTimeout(800);
await p.locator('#how').click(); await p.waitForTimeout(600);
const pane = await p.locator('#editor').evaluate((e) => { const r = e.closest('.pane').getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: Math.min(r.height, innerHeight - r.y) }; });
await shot(p, 'how', null, pane);
await p.close();

// 4 · the three looks
for (const [i, name] of ['console', 'receiver', 'tape'].entries()) {
  p = await open(b, { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  for (let k = 0; k < i; k++) { await p.locator('#theme').click(); await p.waitForTimeout(200); }
  await p.waitForTimeout(1200);
  await shot(p, 'look-' + name);
  await p.close();
}

// 5 · phone
p = await open(b, { ...devices['iPhone 13'] });
await p.waitForTimeout(2000);
await shot(p, 'phone');
await p.close();

writeFileSync(OUT + 'shots.json', JSON.stringify(meta, null, 1));

// 6 · the manual as a PDF, from the page itself (with the pictures just taken)
if (PDF) {
  p = await b.newPage({ viewport: { width: 1200, height: 900 } });
  await p.goto(BASE + 'manual/', { waitUntil: 'networkidle' });
  await p.waitForSelector('html[data-ready]');
  await p.evaluate(() => Promise.all([...document.images].map((i) => { i.loading = 'eager'; return i.complete ? 0 : new Promise((r) => { i.onload = i.onerror = r; }); })));
  await p.pdf({ path: PDF, format: 'A4', printBackground: true });
  console.log('pdf', PDF);
}
await b.close();
console.log('done', meta.built, meta.commit || '');
