// Mutation rules. Evaluated on bar lines while AUTO-MUTATE is on.
//   rule('rewire', { every: 4, prob: 0.5 })                    move one cable
//   rule('nudge',  { every: 2, target: 'FOLD.amt', range: [0, .8] })   random-walk a param
//   rule('dig',    { every: 8, voice: 'GRAIN' })                 instrument-specific (move dig point…)
//   rule('shift',  { every: 8, voice: 'HIT', by: 1 })            rotate a voice's pattern
//   rule(({ bar, set, rewire, dig }) => …, { every: 4 })         custom
// With no rules in code, DEFAULT_RULES apply.

export const DEFAULT_RULES = [
  { kind: 'rewire', every: 4, prob: 0.5 },
  { kind: 'nudge', every: 2, prob: 0.6 },
  { kind: 'dig', every: 4, prob: 0.4 },
  { kind: 'shift', every: 8, prob: 0.3 },
];

export class Mutator {
  constructor({ graph, params, instrument, rot, log }) {
    Object.assign(this, { graph, params, instrument, rot, log });
  }
  apply(r, bar = 0) {
    let msg = null;
    try {
      switch (r.kind) {
        case 'rewire': msg = this.graph.rewireRandom(); break;
        case 'nudge': {
          const keys = r.target ? [r.target] : this.params.keys().filter((k) => !k.startsWith('MIX.') && !/\.(POS|PITCH|HOLD|DIV|PEAK|SR|MODE|SIZE|DAMP|REV|VOL|OCT|STYLE|ATTACK|RELEASE|BITS)$/i.test(k));
          const k = keys[Math.floor(Math.random() * keys.length)];
          if (k) { const sp = this.params.spec(k), range = r.range || (r.target ? null : [sp.min + (sp.max - sp.min) * 0.1, sp.min + (sp.max - sp.min) * 0.7]); const v = this.params.nudge(k, range); msg = `nudge ${k.toLowerCase()} → ${(+v).toFixed(2)}`; this._flashParam(k); }
          break;
        }
        case 'dig': msg = this.instrument().dig(r.voice); if (r.voice) this.graph.flashNode(r.voice.toUpperCase(), 'mut'); break;
        case 'shift': {
          const voices = this.instrument().voices, v = (r.voice || voices[Math.floor(Math.random() * voices.length)]).toUpperCase();
          const by = r.by ?? 1 + Math.floor(Math.random() * 3);
          this.rot[v] = (this.rot[v] || 0) + by;
          msg = `shift ${v} pattern ${by > 0 ? '+' : ''}${by}`; this.graph.flashNode(v, 'mut');
          break;
        }
        case 'fn':
          r.fn({
            bar,
            set: (k, v) => this.params.set(k, v),
            rewire: () => this.graph.rewireRandom(),
            dig: (v) => this.instrument().dig(v),
            connect: (a, b) => this.graph.connect(String(a).toUpperCase(), String(b).toUpperCase(), { flash: true }),
            disconnect: (a, b) => this.graph.disconnect(String(a).toUpperCase(), String(b).toUpperCase()),
          });
          msg = r.name ? `rule ${r.name}` : 'custom rule';
          break;
        default: msg = `? unknown rule "${r.kind}"`;
      }
    } catch (e) { msg = `✗ rule ${r.kind}: ${e.message}`; }
    if (msg) this.log('⟁ ' + msg, 'mut');
    return msg;
  }
  // scale: CHAOS macro (0 = never, 1 = as written, 2 = twice as likely)
  onBar(bar, rules, scale = 1) {
    for (const r of rules.length ? rules : DEFAULT_RULES) {
      if (bar > 0 && bar % (r.every || 4) === 0 && Math.random() < (r.prob ?? 1) * scale) this.apply(r, bar);
    }
  }
  _flashParam(k) {
    const [node] = k.split('.');
    this.graph.flashNode(node, 'mut');
  }
}
