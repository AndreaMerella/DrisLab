// Self-mutating patch graph. Every cable is a real Web Audio connection.
// Click an OUT jack, then an IN jack, to toggle a cable (drag works too).
// Click a cable to cut it. Cycles are refused, so it stays a DAG.

const NS = 'http://www.w3.org/2000/svg';
const W = 124, HEAD = 22, ROW = 15;
const el = (tag, attrs = {}, parent) => {
  const n = document.createElementNS(NS, tag);
  for (const k in attrs) n.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(n);
  return n;
};

export class PatchGraph {
  constructor(svg, params) {
    this.svg = svg;
    this.params = params;
    this.nodes = new Map();   // id -> {id, kind, input, output, params:[{key,label,fmt}], x, y, h}
    this.cables = new Map();  // 'A>B' -> {from, to}
    this.pending = null;
    this.onChange = () => {};
    this._unsubs = [];
    svg.addEventListener('pointermove', (e) => this._move(e));
    svg.addEventListener('pointerup', (e) => this._up(e));
    svg.addEventListener('pointerdown', (e) => { if (e.target === svg) this._cancel(); });
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape') this._cancel(); });
    new ResizeObserver(() => this.render()).observe(svg);
  }

  addNode(n) { this.nodes.set(n.id, { params: [], ...n }); this.render(); }
  removeNode(id) {
    for (const [k, c] of [...this.cables]) if (c.from === id || c.to === id) this.disconnect(c.from, c.to, true);
    this.nodes.delete(id);
    this.render();
  }

  _reaches(a, b) { // is b reachable from a?
    const seen = new Set(), stack = [a];
    while (stack.length) {
      const n = stack.pop();
      if (n === b) return true;
      if (seen.has(n)) continue; seen.add(n);
      for (const c of this.cables.values()) if (c.from === n) stack.push(c.to);
    }
    return false;
  }
  canConnect(a, b) {
    const A = this.nodes.get(a), B = this.nodes.get(b);
    return A && B && A.output && B.input && a !== b && !this.cables.has(`${a}>${b}`) && !this._reaches(b, a);
  }
  connect(a, b, opts = {}) {
    if (!this.canConnect(a, b)) return false;
    this.nodes.get(a).output.connect(this.nodes.get(b).input);
    this.cables.set(`${a}>${b}`, { from: a, to: b });
    if (!opts.quiet) { this.render(); if (opts.flash) this.flashCable(a, b); this.onChange(); }
    return true;
  }
  disconnect(a, b, quiet) {
    const k = `${a}>${b}`;
    if (!this.cables.has(k)) return;
    try { this.nodes.get(a).output.disconnect(this.nodes.get(b).input); } catch (_) {}
    this.cables.delete(k);
    if (!quiet) { this.render(); this.onChange(); }
  }
  clear() { for (const c of [...this.cables.values()]) this.disconnect(c.from, c.to, true); this.render(); }
  load(list) {
    this.clear();
    for (const [a, b] of list || []) this.connect(a, b, { quiet: true });
    this.render();
  }
  serialize() { return [...this.cables.values()].map((c) => [c.from, c.to]); }

  // mutation: move one random cable's destination somewhere new (keeps a DAG)
  rewireRandom() {
    const cs = [...this.cables.values()].sort(() => Math.random() - 0.5);
    for (const c of cs) {
      const dests = [...this.nodes.values()].filter((n) => n.input && n.id !== c.to && n.id !== c.from);
      dests.sort(() => Math.random() - 0.5);
      for (const d of dests) {
        this.disconnect(c.from, c.to, true);
        if (this.connect(c.from, d.id, { quiet: true })) {
          this.render(); this.flashCable(c.from, d.id); this.flashNode(c.from, 'mut'); this.onChange();
          return `${c.from} ⇢ ${d.id}`;
        }
        this.connect(c.from, c.to, { quiet: true }); // restore
      }
    }
    return null;
  }

  // ---------- view ----------
  _layout() {
    const cols = { src: [], fx: [], out: [] };
    for (const n of this.nodes.values()) cols[n.kind].push(n);
    const size = (n) => HEAD + Math.max(0, n.params.length) * ROW + (n.params.length ? 6 : 0);
    const vbW = 620;
    let H = 0;
    const place = (list, x, gap) => {
      let y = 14;
      for (const n of list) { n.h = size(n); n.x = x; n.y = y; y += n.h + gap; }
      H = Math.max(H, y);
    };
    place(cols.src, 10, 12);
    const fx = cols.fx, half = Math.ceil(fx.length / 2);
    place(fx.slice(0, half), 190, 22);
    place(fx.slice(half), 342, 22);
    // stagger second fx column a bit to keep cables readable
    fx.slice(half).forEach((n) => (n.y += 30));
    H = Math.max(H, ...fx.map((n) => n.y + n.h + 14));
    for (const n of cols.out) { n.h = HEAD; n.x = vbW - W - 10; n.y = Math.max(14, H / 2 - HEAD / 2); }
    this.vb = { w: vbW, h: Math.max(H, 200) };
  }
  _jack(n, side) { return { x: side === 'in' ? n.x : n.x + W, y: n.y + HEAD / 2 }; }
  _path(a, b) {
    const dx = Math.max(40, Math.abs(b.x - a.x) * 0.45);
    return `M${a.x},${a.y} C${a.x + dx},${a.y} ${b.x - dx},${b.y} ${b.x},${b.y}`;
  }

  render() {
    const svg = this.svg;
    this._unsubs.forEach((u) => u()); this._unsubs = [];
    this._layout();
    svg.setAttribute('viewBox', `0 0 ${this.vb.w} ${this.vb.h}`);
    // never smaller than its real size (scroll instead); it may grow when there is room
    svg.style.minWidth = `${this.vb.w}px`; svg.style.minHeight = `${this.vb.h}px`;
    svg.innerHTML = '';
    const gc = el('g', { class: 'cables' }, svg);
    const gn = el('g', { class: 'nodes' }, svg);
    this.tmp = el('path', { class: 'cable pending', d: '' }, svg);

    for (const [k, c] of this.cables) {
      const A = this.nodes.get(c.from), B = this.nodes.get(c.to);
      if (!A || !B) continue;
      const d = this._path(this._jack(A, 'out'), this._jack(B, 'in'));
      const g = el('g', { 'data-cable': k, 'data-from': c.from }, gc);
      el('path', { class: 'cable', d }, g);
      const hit = el('path', { class: 'cable-hit', d }, g);
      hit.addEventListener('pointerdown', (e) => { e.stopPropagation(); this.disconnect(c.from, c.to); });
    }
    for (const n of this.nodes.values()) {
      const g = el('g', { class: `node ${n.kind}`, 'data-node': n.id, transform: `translate(${n.x},${n.y})` }, gn);
      el('rect', { class: 'body', width: W, height: n.h }, g);
      el('line', { x1: 0, x2: W, y1: HEAD, y2: HEAD, class: 'sep', opacity: n.params.length ? 1 : 0 }, g);
      const t = el('text', { x: 10, y: 15, class: 'label' }, g); t.textContent = n.label || n.id;
      if (n.tip) el('title', {}, g).textContent = n.tip;
      n.params.forEach((p, i) => {
        const tx = el('text', { x: 10, y: HEAD + 14 + i * ROW, class: 'pv' }, g);
        const ts = el('tspan', {}, tx);
        const draw = () => { ts.textContent = `${p.label.padEnd(5)} ${p.fmt(this.params.get(p.key))}`; };
        draw();
        el('title', {}, tx).textContent = `${p.key} — drag up/down · double-click resets · in code: set('${p.key}', …)`;
        this._unsubs.push(this.params.on(p.key, draw));
        this._dragParam(tx, p);
      });
      if (n.input) this._jackEl(g, n, 'in', 0);
      if (n.output) this._jackEl(g, n, 'out', W);
    }
  }
  _jackEl(g, n, side, x) {
    const c = el('circle', { cx: x, cy: HEAD / 2, r: 5.5, class: `jack ${side}` }, g);
    const hit = el('circle', { cx: x, cy: HEAD / 2, r: 12, class: 'jack-hit', 'data-jack': `${side}:${n.id}` }, g);
    hit.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      if (side === 'out') { this.pending = n.id; this._dragging = true; c.classList.add('armed'); this.svg.classList.add('patching'); }
      else if (this.pending) this._finish(n.id);
      else this._dropIncoming(n.id);
    });
  }
  _dropIncoming(id) { // click on an IN with nothing armed: cut everything feeding it
    for (const c of [...this.cables.values()]) if (c.to === id) this.disconnect(c.from, c.to, true);
    this.render(); this.onChange();
  }
  _finish(to) {
    const from = this.pending; this._cancel();
    if (this.cables.has(`${from}>${to}`)) this.disconnect(from, to);
    else if (!this.connect(from, to, { flash: true })) this.flashNode(to, 'deny');
  }
  _cancel() { this.pending = null; this._dragging = false; this.svg.classList.remove('patching'); if (this.tmp) this.tmp.setAttribute('d', ''); this.svg.querySelectorAll('.armed').forEach((n) => n.classList.remove('armed')); }
  _svgPt(e) {
    const p = this.svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY;
    return p.matrixTransform(this.svg.getScreenCTM().inverse());
  }
  _move(e) {
    if (!this.pending) return;
    const n = this.nodes.get(this.pending);
    this.tmp.setAttribute('d', this._path(this._jack(n, 'out'), this._svgPt(e)));
  }
  _up(e) {
    if (!this.pending || !this._dragging) return;
    this._dragging = false;
    const t = document.elementFromPoint(e.clientX, e.clientY);
    const j = t && t.dataset && t.dataset.jack;
    if (j && j.startsWith('in:')) this._finish(j.slice(3));
    // otherwise stay armed: click-click patching
  }
  _dragParam(tx, p) {
    tx.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      const spec = this.params.spec(p.key); if (!spec) return;
      if (p.toggle) { this.params.set(p.key, spec.get() >= 0.5 ? 0 : 1); return; }
      tx.setPointerCapture(e.pointerId);
      const y0 = e.clientY, v0 = spec.get();
      const mv = (ev) => {
        const k = ((y0 - ev.clientY) / 140) * (ev.shiftKey ? 0.1 : 1);
        const v = spec.log ? v0 * Math.pow(spec.max / spec.min, k) : v0 + k * (spec.max - spec.min);
        this.params.set(p.key, v);
      };
      const upF = () => { tx.removeEventListener('pointermove', mv); tx.removeEventListener('pointerup', upF); };
      tx.addEventListener('pointermove', mv); tx.addEventListener('pointerup', upF);
    });
    tx.addEventListener('dblclick', () => { const s = this.params.spec(p.key); if (s && s.def != null) this.params.set(p.key, s.def); });
  }

  flashCable(a, b) {
    const g = this.svg.querySelector(`[data-cable="${a}>${b}"]`);
    if (!g) return;
    g.classList.remove('mut'); void g.getBBox(); g.classList.add('mut');
    setTimeout(() => g.classList.remove('mut'), 1400);
  }
  flashNode(id, cls = 'hot', ms = 110) {
    const g = this.svg.querySelector(`[data-node="${id}"]`);
    if (!g) return;
    g.classList.add(cls);
    clearTimeout(g['_t' + cls]);
    g['_t' + cls] = setTimeout(() => g.classList.remove(cls), cls === 'hot' ? ms : 900);
    if (cls === 'hot') this.svg.querySelectorAll(`[data-from="${id}"]`).forEach((c) => {
      c.classList.add('hot'); clearTimeout(c._t); c._t = setTimeout(() => c.classList.remove('hot'), ms);
    });
  }
}
