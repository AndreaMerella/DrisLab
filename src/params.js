// Flat parameter registry ('BAND.q', 'FOLD.amt' …). Code, UI drags, mutation
// rules and .DRIS files all read and write through it.
import { clamp } from './dsp.js';

export class Params {
  constructor() { this.map = new Map(); this.subs = new Map(); }

  define(key, spec) {
    // spec: { get, set, min, max, def, log?, step? }
    const k = key.toUpperCase();
    this.map.set(k, { key: k, step: 0, ...spec });
    return k;
  }
  undefine(prefix) {
    const p = prefix.toUpperCase();
    for (const k of [...this.map.keys()]) if (k.startsWith(p)) { this.map.delete(k); this.subs.delete(k); }
  }
  has(key) { return this.map.has(String(key).toUpperCase()); }
  spec(key) { return this.map.get(String(key).toUpperCase()); }
  get(key) { const p = this.spec(key); return p ? p.get() : undefined; }
  set(key, v) {
    const p = this.spec(key);
    if (!p) throw new Error(`unknown param "${key}" — try one of: ${this.keys().join(' ')}`);
    v = clamp(+v, p.min, p.max);
    if (p.step) v = Math.round(v / p.step) * p.step;
    if (!Number.isFinite(v)) return;
    p.set(v);
    (this.subs.get(p.key) || []).forEach((fn) => fn(v));
    return v;
  }
  on(key, fn) {
    const k = key.toUpperCase();
    if (!this.subs.has(k)) this.subs.set(k, new Set());
    this.subs.get(k).add(fn);
    return () => this.subs.get(k) && this.subs.get(k).delete(fn);
  }
  keys(prefix = '') { const p = prefix.toUpperCase(); return [...this.map.keys()].filter((k) => k.startsWith(p)); }
  // random walk inside a range (used by 'nudge' mutations)
  nudge(key, range) {
    const p = this.spec(key); if (!p) return;
    const [lo, hi] = range || [p.min, p.max];
    let v;
    if (p.log && lo > 0) v = Math.exp(Math.log(p.get()) + (Math.random() * 2 - 1) * Math.log(hi / lo) * 0.3);
    else v = p.get() + (Math.random() * 2 - 1) * (hi - lo) * 0.3;
    return this.set(key, clamp(v, lo, hi));
  }
  reset() { for (const p of this.map.values()) if (p.def != null) this.set(p.key, p.def); }
  snapshot() { const o = {}; for (const [k, p] of this.map) o[k] = p.get(); return o; }
  restore(o) { for (const k in o || {}) if (this.has(k)) this.set(k, o[k]); }
}
