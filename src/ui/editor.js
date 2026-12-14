// Tight monospace editor: textarea over a highlight layer + line gutter.
// Ctrl/Cmd+Enter evaluates, Tab indents, Ctrl/Cmd+/ toggles comments.
import { VERBS } from '../lang.js';

const esc = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const TOK = new RegExp(
  String.raw`(\/\/.*$)|('(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|\`[^\`]*\`)|\b(${VERBS.join('|')})\b|(\b\d+\.?\d*\b)`,
  'gm'
);
function highlight(src) {
  let out = '', last = 0;
  src.replace(TOK, (m, com, str, verb, num, idx) => {
    out += esc(src.slice(last, idx));
    if (com) out += `<span class="t-com">${esc(m)}</span>`;
    else if (str) out += `<span class="t-str">${esc(m).replace(/(?<=[\s'"|])([xX])(?=[\s*?|'"]|$)/g, '<b>$1</b>')}</span>`;
    else if (verb) out += `<span class="t-verb">${m}</span>`;
    else out += `<span class="t-num">${m}</span>`;
    last = idx + m.length;
    return m;
  });
  return out + esc(src.slice(last)) + '\n';
}

export class Editor {
  constructor(root, { onEval }) {
    this.root = root;
    this.gutter = root.querySelector('.gutter');
    this.hl = root.querySelector('.hl');
    this.ta = root.querySelector('textarea');
    this.onEval = onEval;
    this.ta.addEventListener('input', () => this.refresh());
    this.ta.addEventListener('scroll', () => this._sync());
    this.ta.addEventListener('keydown', (e) => this._key(e));
    this.refresh();
  }
  get value() { return this.ta.value; }
  set value(v) { this.ta.value = v; this.refresh(); }
  refresh() {
    this.hl.innerHTML = highlight(this.ta.value);
    const n = this.ta.value.split('\n').length;
    if (n !== this._n) { this._n = n; this.gutter.textContent = Array.from({ length: n }, (_, i) => i + 1).join('\n'); }
    this._sync();
  }
  _sync() { this.hl.scrollTop = this.ta.scrollTop; this.hl.scrollLeft = this.ta.scrollLeft; this.gutter.scrollTop = this.ta.scrollTop; }
  flash(cls) {
    this.root.classList.remove('ok', 'err', 'queued'); void this.root.offsetWidth;
    this.root.classList.add(cls);
    clearTimeout(this._t);
    if (cls !== 'queued') this._t = setTimeout(() => this.root.classList.remove(cls), 600);
  }
  _key(e) {
    const ta = this.ta, mod = e.ctrlKey || e.metaKey;
    if (mod && e.key === 'Enter') { e.preventDefault(); this.onEval(ta.value); return; }
    if (e.key === 'Tab') {
      e.preventDefault();
      const s = ta.selectionStart, en = ta.selectionEnd;
      ta.setRangeText('  ', s, en, 'end'); this.refresh(); return;
    }
    if (mod && e.key === '/') {
      e.preventDefault();
      const v = ta.value, s = v.lastIndexOf('\n', ta.selectionStart - 1) + 1;
      let en = v.indexOf('\n', ta.selectionEnd); if (en < 0) en = v.length;
      const lines = v.slice(s, en).split('\n');
      const all = lines.every((l) => /^\s*\/\//.test(l) || !l.trim());
      const next = lines.map((l) => (all ? l.replace(/^(\s*)\/\/ ?/, '$1') : l.trim() ? '// ' + l : l)).join('\n');
      ta.setRangeText(next, s, en, 'select'); this.refresh();
    }
  }
}
