// LIVE row: SCENES (A–D moments, launched on the bar) · BREAK · CHAIN · TAPES.
// TAPES keeps every render / bounce (IndexedDB, last 12) so it can be played,
// saved, or recycled as a new SOURCE.
import { h } from './drag.js';

// ── tiny IndexedDB store ──
const DB = 'dris', ST = 'tapes';
const db = () => new Promise((res, rej) => {
  const r = indexedDB.open(DB, 1);
  r.onupgradeneeded = () => r.result.createObjectStore(ST, { keyPath: 'id' });
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
});
const tx = async (mode, fn) => { const d = await db(); return new Promise((res, rej) => { const t = d.transaction(ST, mode), s = t.objectStore(ST), q = fn(s); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); }); };

export function createLive({ ctx, onSceneSave, onSceneLaunch, onBreak, onChain, onUseTape, log }) {
  // ───── scenes ─────
  const scenes = [null, null, null, null];
  try { const s = JSON.parse(localStorage.getItem('dris:scenes') || 'null'); if (Array.isArray(s)) s.forEach((x, i) => (scenes[i] = x)); } catch (_) {}
  const keepScenes = () => { try { localStorage.setItem('dris:scenes', JSON.stringify(scenes)); } catch (_) { log('! scenes too big to remember (uploaded audio?) — they still work this session', 'warn'); } };
  const L = 'ABCD';
  const sBtns = scenes.map((_, i) => {
    const b = h('button', { class: 'btn scene', title: '' });
    b.addEventListener('click', (e) => {
      if (e.shiftKey || !scenes[i]) { scenes[i] = onSceneSave(); keepScenes(); paint(); log(`◆ scene ${L[i]} saved — ${scenes[i].name}`, 'ok'); return; }
      onSceneLaunch(scenes[i], i);
    });
    b.addEventListener('contextmenu', (e) => { e.preventDefault(); if (scenes[i]) { scenes[i] = null; keepScenes(); paint(); log(`◇ scene ${L[i]} cleared`); } });
    return b;
  });
  let current = -1, queued = -1;
  function paint() {
    sBtns.forEach((b, i) => {
      const s = scenes[i];
      b.innerHTML = s ? `<b>${L[i]}</b> ${s.name.slice(0, 14)}` : `+ ${L[i]}`;
      b.classList.toggle('full', !!s); b.classList.toggle('on', i === current); b.classList.toggle('queued', i === queued);
      b.title = s ? `scene ${L[i]}: ${s.name} — click: switch on the next bar · shift-click: save over it · right-click: clear` : `save this moment as scene ${L[i]}`;
    });
  }
  paint();

  const brk = h('button', { class: 'btn brk', title: 'BREAK (key B): drop the drums on the next bar — chords and textures keep breathing, the room opens. Press again to bring the beat back.', onclick: () => onBreak() }, 'BREAK');
  const CH = [0, 8, 16];
  let chainI = 0;
  const chain = h('button', { class: 'btn chain', title: 'CHAIN: walk through your saved scenes by itself (every 8 or 16 bars), with a break now and then — so the set keeps going on its own', onclick: () => { chainI = (chainI + 1) % CH.length; chain.textContent = CH[chainI] ? `CHAIN ${CH[chainI]}` : 'CHAIN OFF'; chain.classList.toggle('on', !!CH[chainI]); onChain(CH[chainI]); } }, 'CHAIN OFF');

  // ───── tapes ─────
  const shelf = h('div', { class: 'tape-list' });
  const empty = h('span', { class: 'hint tape-empty' }, 'renders and recordings land here — play them, save them, or ⟲ turn them into a new source');
  let tapes = [], playing = null;
  const stopPreview = () => { if (playing) { try { playing.src.stop(); } catch (_) {} playing.btn.textContent = '▶'; playing = null; } };
  async function decode(t) { if (!t.buf) t.buf = await ctx.decodeAudioData(await t.blob.arrayBuffer()); return t.buf; }
  function card(t) {
    const cv = h('canvas', { width: 120, height: 26 });
    const play = h('button', { class: 'btn mini', title: 'listen' }, '▶');
    play.onclick = async () => {
      if (playing && playing.id === t.id) return stopPreview();
      stopPreview();
      const s = ctx.createBufferSource(); s.buffer = await decode(t); s.connect(ctx.destination); s.start();
      s.onended = () => { if (playing && playing.src === s) stopPreview(); };
      playing = { id: t.id, src: s, btn: play }; play.textContent = '■';
    };
    const el = h('div', { class: 'tape', title: `${t.name} · ${t.secs.toFixed(1)} s` },
      cv, h('span', { class: 'tape-name' }, t.name.replace(/\.wav$/, '')),
      h('div', { class: 'row' }, play,
        h('button', { class: 'btn mini sig', title: 'recycle: load this recording as the SOURCE and carve it again', onclick: () => onUseTape(t) }, '⟲ SOURCE'),
        h('button', { class: 'btn mini', title: 'save the WAV', onclick: () => { const a = document.createElement('a'); a.href = URL.createObjectURL(t.blob); a.download = t.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); } }, '⤓'),
        h('button', { class: 'btn mini ghost', title: 'delete', onclick: async () => { stopPreview(); tapes = tapes.filter((x) => x !== t); el.remove(); empty.hidden = tapes.length > 0; try { await tx('readwrite', (s) => s.delete(t.id)); } catch (_) {} } }, '✕')));
    decode(t).then((b) => {
      const g = cv.getContext('2d'), d = b.getChannelData(0), per = d.length / 120;
      g.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--wave').trim() || '#8a8a92';
      for (let x = 0; x < 120; x++) { let m = 0; for (let i = Math.floor(x * per); i < (x + 1) * per; i += 16) m = Math.max(m, Math.abs(d[i] || 0)); g.fillRect(x, 13 - m * 12, 1, Math.max(1, m * 24)); }
    }).catch(() => {});
    return el;
  }
  async function add(blob, name, secs) {
    const t = { id: Date.now() + Math.random(), name, secs, blob };
    tapes.unshift(t); shelf.prepend(card(t)); empty.hidden = true;
    while (tapes.length > 12) { const old = tapes.pop(); shelf.lastChild && shelf.lastChild.remove(); try { await tx('readwrite', (s) => s.delete(old.id)); } catch (_) {} }
    try { await tx('readwrite', (s) => s.put({ id: t.id, name, secs, blob })); } catch (_) { /* private mode: session only */ }
  }
  (async () => {
    try {
      const all = (await tx('readonly', (s) => s.getAll())) || [];
      all.sort((a, b) => b.id - a.id).slice(0, 12).forEach((t) => { tapes.push(t); shelf.append(card(t)); });
    } catch (_) {}
    empty.hidden = tapes.length > 0;
  })();

  const el = h('div', { class: 'liverow' },
    h('span', { class: 'lbl step', title: 'play it live: moments you can jump between on the bar' }, 'LIVE'),
    h('div', { class: 'scenes' }, ...sBtns), brk, chain,
    h('span', { class: 'lbl step tapes-lbl' }, 'TAPES'), h('div', { class: 'tapes' }, empty, shelf));

  return {
    el, add, scenes,
    setCurrent(i) { current = i; queued = -1; paint(); },
    setQueued(i) { queued = i; paint(); },
    setBreak(on, pending) { brk.classList.toggle('on', on); brk.classList.toggle('queued', !!pending); brk.textContent = on ? 'BREAK ● BACK IN' : 'BREAK'; },
    filled() { return scenes.map((s, i) => (s ? i : -1)).filter((i) => i >= 0); },
  };
}
