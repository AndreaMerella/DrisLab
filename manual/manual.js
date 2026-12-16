// The manual reads its reference straight from NOKT's own code, so it changes when the app does:
// styles, presets, sources, sample tools, knobs, code commands and recipes. The pictures come from
// tools/manual-shots.mjs, with shots.json saying where each control sits in each picture.
import { GENRES, PRESETS } from '../src/presets.js';
import { GROUPS, SRC_TIPS, TOOLS } from '../src/instruments/archaeology.js';
import { KNOBS } from '../src/ui/simple.js';
import { SIGS } from '../src/ui/editor.js';
import { RECIPES } from '../src/ui/help.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const el = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) k === 'html' ? (e.innerHTML = v) : e.setAttribute(k, v);
  e.append(...kids.flat().filter((k) => k != null));
  return e;
};
const ui = (t) => el('span', { class: 'ui' }, t);
const firstComment = (code) => (code.split('\n')[0] || '').replace(/^\/\/\s*/, '').replace(/^[^—]*—\s*/, '');

// ── styles and presets ──
function styles() {
  const box = $('#gen-styles');
  for (const g of GENRES) {
    const list = PRESETS.filter((p) => p.genre === g.id);
    const bpms = list.map((p) => p.bpm).filter(Boolean);
    box.append(el('div', { class: 'style' },
      el('h4', {}, g.label || g.id, bpms.length ? el('small', {}, `${Math.min(...bpms)}–${Math.max(...bpms)} bpm in the presets`) : null),
      el('p', {}, g.tip.replace(/\s*\([^)]*bpm\)/, '')),
      el('table', {}, el('tbody', {}, list.map((p) => el('tr', {},
        el('td', {}, ui(p.name)),
        el('td', {}, firstComment(p.code)),
        el('td', { class: 'bpm' }, `${p.bpm || ''} bpm`, p.inst && p.inst.source ? ` · ${p.inst.source.kind}` : '')))))));
  }
}

// ── sources, sample tools, knobs ──
function sources() {
  $('#gen-sources').append(...GROUPS.map(([name, kinds]) => el('div', { class: 'srcgrp' },
    el('span', {}, name),
    el('dl', {}, kinds.flatMap((k) => [el('dt', {}, ui(k)), el('dd', {}, SRC_TIPS[k] || '')])))));
  $('#gen-tools').append(el('table', {}, el('tbody', {}, Object.entries(TOOLS).map(([k, t]) => el('tr', {}, el('td', {}, ui(k)), el('td', {}, t.tip))))));
  $('#gen-knobs').append(el('table', {}, el('tbody', {}, KNOBS.map(([name, range, tip]) => el('tr', {}, el('td', {}, ui(name)), el('td', {}, range), el('td', {}, tip))))));
}

// ── code: commands and recipes ──
function code() {
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  $('#gen-sigs').append(el('table', {}, el('tbody', {}, Object.entries(SIGS).map(([verb, sig]) => {
    const [call, ...rest] = sig.split(' · ');
    return el('tr', {}, el('td', {}, el('code', {}, verb)),
      el('td', {}, el('div', { class: 'sig', html: `<b>${esc(call)}</b>` }), rest.length ? el('div', { class: 'sig', html: esc(rest.join(' · ')) }) : null));
  }))));
  $('#gen-recipes').append(...RECIPES.map(([title, src]) => {
    const btn = el('button', { class: 'copy', type: 'button' }, 'COPY');
    btn.onclick = async () => { try { await navigator.clipboard.writeText(src); btn.textContent = 'COPIED'; setTimeout(() => (btn.textContent = 'COPY'), 1400); } catch { /* clipboard blocked */ } };
    return el('div', { class: 'recipe' }, el('div', { class: 'recipe-head' }, el('span', {}, title), btn), el('pre', {}, src));
  }));
}

// ── pictures: frames, numbered markers, the legend, zoom ──
async function pictures() {
  let meta = { shots: {} };
  try { meta = await (await fetch('shots/shots.json', { cache: 'no-cache' })).json(); } catch { /* pictures without markers */ }
  if (meta.built) {
    const d = new Date(meta.built + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
    const txt = `Pictures taken from NOKT${meta.commit ? ` build ${meta.commit}` : ''} on ${d}. This manual updates itself whenever NOKT changes.`;
    $('#build').textContent = txt; $('#build-end').textContent = txt;
  }
  for (const fig of $$('figure.shot')) {
    const img = $('img', fig), frame = el('div', { class: 'frame' });
    img.replaceWith(frame); frame.append(img);
    img.loading = fig.closest('.cover') ? 'eager' : 'lazy';
    frame.onclick = (e) => { if (e.target.closest('.mk')) return; const lb = $('#lightbox'); $('img', lb).src = img.src; lb.hidden = false; };
  }
  $('#lightbox').onclick = () => ($('#lightbox').hidden = true);
  addEventListener('keydown', (e) => { if (e.key === 'Escape') $('#lightbox').hidden = true; });

  for (const legend of $$('ol.legend')) {
    const name = legend.dataset.for, fig = $(`figure[data-shot="${name}"]`), frame = fig && $('.frame', fig);
    const marks = (meta.shots[name] || {}).marks || {};
    let n = 0;
    for (const li of $$('li', legend)) {
      const r = marks[li.dataset.mark];
      if (!r) { li.dataset.gone = ''; continue; }   // the control moved or left the app: leave it out
      li.dataset.n = ++n;
      const [x, y, w, hgt] = r, pct = (v) => `${(v * 100).toFixed(3)}%`;
      const box = el('div', { class: 'box', style: `left:${pct(x)};top:${pct(y)};width:${pct(w)};height:${pct(hgt)}` });
      const mk = el('div', { class: 'mk', style: `left:${pct(x)};top:${pct(y)}`, title: li.textContent.trim() }, String(n));
      frame.append(box, mk);
      const lit = (on) => { box.classList.toggle('lit', on); mk.classList.toggle('lit', on); li.classList.toggle('lit', on); };
      for (const t of [li, mk]) { t.addEventListener('pointerenter', () => lit(true)); t.addEventListener('pointerleave', () => lit(false)); }
      mk.onclick = () => { li.scrollIntoView({ block: 'center' }); lit(true); setTimeout(() => lit(false), 1600); };
    }
  }
}

// ── contents, with the current chapter marked ──
function contents() {
  const toc = $('#toc');
  const secs = $$('main > section');
  for (const s of secs) toc.append(el('li', {}, el('a', { href: `#${s.id}` }, $('h2', s).textContent)));
  const links = $$('a', toc);
  const io = new IntersectionObserver((es) => {
    for (const e of es) if (e.isIntersecting) links.forEach((a) => a.classList.toggle('here', a.hash === `#${e.target.id}`));
  }, { rootMargin: '-20% 0px -70% 0px' });
  secs.forEach((s) => io.observe(s));
  $('#print').onclick = (e) => { e.preventDefault(); print(); };
}

contents(); styles(); sources(); code();
await pictures();
document.documentElement.dataset.ready = '1';
