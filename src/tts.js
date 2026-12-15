// Live voices: type any line, hear it spoken (Piper TTS, in a worker — see tts-worker.js).
// Nothing downloads until the first time a live line is used; then ~105 MB once (the voice
// ≈ 78 MB, language data 18 MB, engine ≈ 10 MB), kept in Cache Storage for offline use.
// Voice: LibriTTS-R "medium" from rhasspy/piper-voices, CC BY 4.0 — 904 speakers.
//
//   const tts = new LiveVoices(log)
//   tts.prepare(text, who)   start making it now (called when the code is evaluated)
//   tts.get(text, who)       Float32Array when ready, else null (and starts it)
export const TTS_DEFAULTS = {
  ort: 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.18.0/dist/',
  phonemizer: 'https://cdn.jsdelivr.net/npm/@diffusionstudio/piper-wasm@1.0.0/build/',
  voice: 'https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/libritts_r/medium/en_US-libritts_r-medium.onnx',
};

// a few voices that read clearly; names map to them so 'nightjar' always sounds the same
const CAST = [12, 40, 87, 133, 190, 248, 300, 365, 420, 488, 560, 612, 700, 777, 850, 893];
export function speakerFor(who, n = 904) {
  if (typeof who === 'number' && isFinite(who)) return ((Math.round(who) % n) + n) % n;
  const s = String(who || 'control').toLowerCase();
  let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return CAST[(h >>> 0) % CAST.length] % n;
}

export class LiveVoices {
  constructor(log = () => {}) {
    this.log = log; this.w = null; this.ids = 0; this.wait = new Map();
    this.cache = new Map();       // key → { audio, sr } | 'pending' | 'error'
    this.queue = []; this.busy = false; this.state = 'off';   // off · loading · ready · failed
    this.speakers = 904; this.sr = 22050;
  }
  config() {
    try { return { ...TTS_DEFAULTS, ...JSON.parse(localStorage.getItem('dris:tts') || '{}') }; } catch { return TTS_DEFAULTS; }
  }
  _call(msg) {
    const id = ++this.ids;
    return new Promise((res, rej) => { this.wait.set(id, { res, rej }); this.w.postMessage({ id, ...msg }); });
  }
  start() {
    if (this.ready) return this.ready;
    this.state = 'loading';
    this.log('📻 live voices: loading the voice (about 105 MB the first time, then it works offline)…', 'warn');
    this.w = new Worker(new URL('./tts-worker.js', import.meta.url));
    let shown = '';
    this.w.onmessage = (e) => {
      const m = e.data;
      if (m.type === 'progress') {
        const pct = m.total ? Math.round((m.got / m.total) * 100) + '%' : (m.got / 1048576).toFixed(0) + ' MB';
        const line = `📻 ${m.label} ${pct}`;
        if (line !== shown && (!m.total || m.got === m.total || /0%$/.test(pct))) { shown = line; this.log(line); }
        return;
      }
      const p = this.wait.get(m.id); if (!p) return; this.wait.delete(m.id);
      m.type === 'error' ? p.rej(new Error(m.error)) : p.res(m);
    };
    this.w.onerror = (e) => { this.state = 'failed'; this.log('✗ live voices: ' + (e.message || 'the worker failed'), 'err'); };
    this.ready = this._call({ type: 'init', config: this.config() }).then((r) => {
      this.state = 'ready'; this.speakers = r.speakers; this.sr = r.sampleRate;
      this.log(`📻 live voices ready — ${r.speakers} speakers`, 'ok');
      this._pump();
    }, (e) => {
      this.state = 'failed'; this.ready = null; this.w.terminate(); this.w = null;
      this.log('✗ live voices could not load: ' + e.message + ' (needs a connection the first time)', 'err');
      for (const [k, v] of this.cache) if (v === 'pending') this.cache.delete(k);
      this.queue = [];
    });
    return this.ready;
  }
  key(text, who) { return speakerFor(who, this.speakers) + '|' + String(text).trim(); }
  prepare(text, who) {
    text = String(text || '').trim(); if (!text) return;
    const k = this.key(text, who);
    if (this.cache.has(k)) return;
    if (this.state === 'failed') return;
    this.cache.set(k, 'pending'); this.queue.push({ k, text, speaker: speakerFor(who, this.speakers) });
    this.start(); this._pump();
  }
  get(text, who) {
    const v = this.cache.get(this.key(text, who));
    if (v && typeof v === 'object') return v;
    if (!v) this.prepare(text, who);
    return null;
  }
  async _pump() {
    if (this.busy || this.state !== 'ready') return;
    this.busy = true;
    while (this.queue.length) {
      const job = this.queue.shift();
      try {
        const r = await this._call({ type: 'speak', text: job.text, speaker: job.speaker });
        this.cache.set(job.k, { audio: r.audio, sr: r.sampleRate });
      } catch (e) { this.cache.set(job.k, 'error'); this.log('✗ say: ' + e.message, 'err'); }
    }
    this.busy = false;
  }
}
