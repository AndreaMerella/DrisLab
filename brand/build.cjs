// NOKT brand assets — one script makes every logo, icon, the share card and the native header path.
// The logo is the name: NOKT in Unbounded SemiBold (OFL, by NaN) as outlines, with the O replaced by
// an eclipse — an orange ring of light round a dark moon. The icon is the eclipse alone on black.
// Run from a folder that has: npm i opentype.js @fontsource/unbounded playwright
//   node /path/to/brand/build.cjs <repo root>
const opentype = require('opentype.js'); const fs = require('fs'); const path = require('path');
const { chromium } = require('playwright');
const ROOT = process.argv[2] || path.resolve(__dirname, '..');
const INK = '#ffffff', BLACK = '#000000', SIG = '#ff4a00';
const font = opentype.parse(fs.readFileSync(require.resolve('@fontsource/unbounded/files/unbounded-latin-600-normal.woff')).buffer.slice(0));

// eclipse as one even-odd path (the dark moon is a hole, so it works on any background).
// centred at (cx, 50); r = 53 gives round shapes the overshoot they need next to flat capitals.
const R = 53, MOON = { dx: 9, dy: -7, r: R * 0.745 };  // leaves a hairline of light all round
const circ = (x, y, r) => `M${x - r} ${y} a${r} ${r} 0 1 0 ${2 * r} 0 a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
const eclipse = (cx) => circ(cx, 50, R) + circ(cx + MOON.dx, 50 + MOON.dy, MOON.r);

// NOKT laid out with tracking; cap height 100, baseline y = 100; the O is left out and its centre kept
function wordmark() {
  const size = 100 / (font.tables.os2.sCapHeight / font.unitsPerEm), track = 0.04 * size;
  let x = 0, d = '', ocx = 0;
  for (const ch of 'NOKT') {
    const g = font.charToGlyph(ch), p = g.getPath(x, 100, size);
    if (ch === 'O') { const bb = p.getBoundingBox(); ocx = (bb.x1 + bb.x2) / 2; } else d += p.toPathData(2);
    x += (g.advanceWidth / font.unitsPerEm) * size + track;
  }
  return { d, w: x - track, ocx };
}
const W = wordmark();
const logo = (ink) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-4 -8 ${(W.w + 8).toFixed(1)} 116" role="img" aria-label="NOKT">
<path d="${W.d}" fill="${ink}"/><path d="${eclipse(W.ocx)}" fill="${SIG}" fill-rule="evenodd"/></svg>`;
// icon tile: the eclipse alone, centred on black
function icon({ inset = 0.24, radius = 0, tile = 1024, pad = 0 } = {}) {
  const box = tile - 2 * pad, d = box * (1 - 2 * inset), k = d / (2 * R);
  const bg = radius ? `<rect x="${pad}" y="${pad}" width="${box}" height="${box}" rx="${radius}" fill="${BLACK}"/>` : `<rect width="${tile}" height="${tile}" fill="${BLACK}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${tile} ${tile}">${bg}
<g transform="translate(${tile / 2} ${tile / 2}) scale(${k}) translate(0 -50)"><path d="${eclipse(0)}" fill="${SIG}" fill-rule="evenodd"/></g></svg>`;
}
function og() {
  const cap = 150, k = cap / 100, w = W.w * k;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630"><rect width="1200" height="630" fill="${BLACK}"/>
<g transform="translate(${(1200 - w) / 2} ${315 - cap / 2}) scale(${k})"><path d="${W.d}" fill="${INK}"/><path d="${eclipse(W.ocx)}" fill="${SIG}" fill-rule="evenodd"/></g></svg>`;
}
(async () => {
  const out = (p, s) => fs.writeFileSync(path.join(ROOT, p), s);
  out('brand/nokt-logo-light.svg', logo(INK));
  out('brand/nokt-logo-dark.svg', logo('#111114'));
  out('brand/nokt-mark.svg', icon({ inset: 0.24, radius: 230 }));
  out('icons/logo.svg', icon({ inset: 0.16, radius: 230 }));
  out('brand/wordmark.json', JSON.stringify({ capHeight: 100, width: +W.w.toFixed(2), d: W.d, eclipse: eclipse(W.ocx) }));
  const b = await chromium.launch(); const p = await b.newPage();
  const png = async (svg, size, file, transparent = false) => {
    await p.setViewportSize({ width: size, height: size });
    await p.setContent(`<html><head><style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style></head><body>${svg}</body></html>`);
    await p.locator('svg').screenshot({ path: path.join(ROOT, file), omitBackground: transparent });
  };
  await png(icon({ inset: 0.24 }), 512, 'icons/icon-512.png');
  await png(icon({ inset: 0.24 }), 192, 'icons/icon-192.png');
  await png(icon({ inset: 0.24 }), 180, 'icons/apple-touch-icon.png');
  await png(icon({ inset: 0.32 }), 512, 'icons/maskable-512.png');
  await png(icon({ inset: 0.14, radius: 220 }), 32, 'icons/favicon-32.png', true);
  await png(icon({ inset: 0.24, radius: 186, pad: 100 }), 1024, 'native/plugin/assets/icon.png', true);
  // the app/plugin header draws this (ink = the lab-console charcoal), 4× its on-screen size
  {
    const h = 17 * 4 * 1.16, w = Math.ceil(h * (W.w + 8) / 116);
    await p.setViewportSize({ width: w, height: Math.ceil(h) });
    await p.setContent(`<html><head><style>html,body{margin:0;background:transparent}svg{display:block;width:${w}px;height:${Math.ceil(h)}px}</style></head><body>${logo('#1f2327')}</body></html>`);
    await p.locator('svg').screenshot({ path: path.join(ROOT, 'native/plugin/assets/logo.png'), omitBackground: true });
  }
  await p.setViewportSize({ width: 1200, height: 630 });
  await p.setContent(`<html><head><style>html,body{margin:0}</style></head><body>${og()}</body></html>`);
  await p.locator('svg').screenshot({ path: path.join(ROOT, 'icons/og.png') });
  await b.close();
  console.log('wordmark width at cap 100:', W.w.toFixed(1));
})();
