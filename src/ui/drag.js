// Tiny tactile number control bound to a Params key.
// Drag vertically (shift = fine), wheel to nudge, double-click to reset.
export function dragValue(node, params, key, fmt = (v) => v.toFixed(2)) {
  node.classList.add('dv');
  node.dataset.param = key;   // MIDI learn finds it by this
  node.tabIndex = 0;
  if (!node.title) node.title = `${key} — drag up/down (shift = fine) · double-click resets · in code: set('${key}', …)`;
  const draw = () => { const v = params.get(key); node.textContent = v == null ? '—' : fmt(v); };
  const off = params.on(key, draw);
  draw();
  const apply = (v0, k) => {
    const s = params.spec(key); if (!s) return;
    params.set(key, s.log ? v0 * Math.pow(s.max / s.min, k) : v0 + k * (s.max - s.min));
  };
  node.addEventListener('pointerdown', (e) => {
    e.stopPropagation(); e.preventDefault();
    node.setPointerCapture(e.pointerId);
    const y0 = e.clientY, v0 = params.get(key);
    node.classList.add('drag');
    const mv = (ev) => apply(v0, ((y0 - ev.clientY) / 160) * (ev.shiftKey ? 0.1 : 1));
    const up = () => { node.classList.remove('drag'); node.removeEventListener('pointermove', mv); node.removeEventListener('pointerup', up); };
    node.addEventListener('pointermove', mv); node.addEventListener('pointerup', up);
  });
  node.addEventListener('wheel', (e) => { e.preventDefault(); apply(params.get(key), (e.deltaY < 0 ? 1 : -1) * 0.01); }, { passive: false });
  node.addEventListener('dblclick', (e) => { e.stopPropagation(); const s = params.spec(key); if (s && s.def != null) params.set(key, s.def); });
  node.addEventListener('click', (e) => e.stopPropagation());
  return off;
}

// small DOM builder
export function h(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const k in attrs) {
    if (k === 'class') n.className = attrs[k];
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), attrs[k]);
    else n.setAttribute(k, attrs[k]);
  }
  for (const k of kids.flat()) if (k != null) n.append(k.nodeType ? k : document.createTextNode(k));
  return n;
}
