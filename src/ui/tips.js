// Inline help, folded away: every `.hint` becomes a small ⓘ that opens its text in a pop-up.
// Works on hints added later too (instrument UIs re-mount), so the screen stays quiet and the
// explanation is one tap away.
let pop = null, owner = null;

function close() {
  if (!pop) return;
  pop.remove(); pop = null;
  if (owner) owner.setAttribute('aria-expanded', 'false');
  owner = null;
}

function open(btn, html) {
  if (owner === btn) return close();
  close();
  pop = document.createElement('div');
  pop.className = 'info-pop'; pop.setAttribute('role', 'tooltip'); pop.innerHTML = html;
  document.body.append(pop);
  const r = btn.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight;
  const left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2));
  const below = r.bottom + 8 + h < innerHeight;
  pop.style.left = `${left + scrollX}px`;
  pop.style.top = `${(below ? r.bottom + 8 : r.top - h - 8) + scrollY}px`;
  pop.classList.toggle('up', !below);
  owner = btn; btn.setAttribute('aria-expanded', 'true');
}

function fold(hint) {
  if (hint.dataset.folded || hint.closest('.info-pop, .tapes')) return;
  hint.dataset.folded = '1';
  const btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'info ' + [...hint.classList].filter((c) => c !== 'hint').join(' ');
  btn.textContent = 'i'; btn.setAttribute('aria-label', 'what is this?'); btn.setAttribute('aria-expanded', 'false');
  const html = hint.innerHTML;
  btn.title = hint.textContent.trim();
  btn.addEventListener('click', (e) => { e.stopPropagation(); open(btn, html); });
  hint.replaceWith(btn);
}

export function foldHints(root = document.body) {
  const run = (el) => el.querySelectorAll && el.querySelectorAll('.hint').forEach(fold);
  run(root);
  new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1) { if (n.classList.contains('hint')) fold(n); else run(n); } })
    .observe(root, { childList: true, subtree: true });
  document.addEventListener('click', (e) => { if (pop && !pop.contains(e.target)) close(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  addEventListener('resize', close);
  addEventListener('scroll', close, { passive: true });
}
