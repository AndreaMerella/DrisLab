// Build a patch from per-voice effect chains, e.g.
//   chains({ SUB: [], HIT: ['CRUSH', 'VERB'], GRAIN: ['CHOP', 'DLY'] })
// Chains are sorted into FX_ORDER, so the result is always acyclic, and every
// effect's output is wired onward (to VERB, then OUT) so a rewire never dead-ends.
import { FX_ORDER } from './fx.js';

export function chains(map) {
  const set = new Set();
  const rank = (n) => FX_ORDER.indexOf(n);
  for (const [src, chain] of Object.entries(map)) {
    const ordered = [...new Set(chain)].filter((n) => rank(n) >= 0).sort((a, b) => rank(a) - rank(b));
    let prev = src;
    for (const n of [...ordered, 'OUT']) { set.add(`${prev}>${n}`); prev = n; }
  }
  for (const fx of FX_ORDER) {
    if (![...set].some((c) => c.startsWith(fx + '>'))) set.add(`${fx}>${fx === 'VERB' ? 'OUT' : 'VERB'}`);
  }
  if (!map.PAD && ![...set].some((c) => c.startsWith('PAD>'))) set.add('PAD>VERB');
  set.add('KIT>OUT');
  return [...set].map((c) => c.split('>'));
}
