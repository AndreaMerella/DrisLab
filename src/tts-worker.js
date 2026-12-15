// DRIS LAB live voices — Piper TTS (https://github.com/rhasspy/piper) in a worker, so a
// line being spoken never holds up the sequencer. Classic worker: importScripts() may load
// the engines from a CDN. Everything downloaded is kept in Cache Storage ('dris-voices').
//   init  { ort, phonemizer, voice }  → progress … → ready { speakers, sampleRate }
//   speak { text, speaker }           → audio (Float32Array, mono)
/* global ort, createPiperPhonemize */
'use strict';

let C = null, cfg = null, session = null, phWasm = null, phData = null, ready = null;

const post = (m, t) => self.postMessage(m, t || []);

async function cached(url, label) {
  const cache = self.caches ? await self.caches.open('dris-voices') : null;
  const hit = cache && (await cache.match(url));
  if (hit) return hit.arrayBuffer();
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${label}: HTTP ${res.status}`);
  const total = +res.headers.get('content-length') || 0, reader = res.body.getReader(), parts = [];
  let got = 0, last = 0;
  for (;;) {
    const { done, value } = await reader.read(); if (done) break;
    parts.push(value); got += value.length;
    if (got - last > 1 << 20) { last = got; post({ type: 'progress', label, got, total }); }
  }
  const buf = new Uint8Array(got); let o = 0; for (const p of parts) { buf.set(p, o); o += p.length; }
  if (cache) { try { await cache.put(url, new Response(buf.slice(0))); } catch (e) { /* quota: works, just not offline */ } }
  return buf.buffer;
}

async function init(c) {
  C = c;
  // every piece goes through the cache (blob: URLs), so live voices also work offline
  const blobURL = async (url, label, type) => URL.createObjectURL(new Blob([await cached(url, label)], { type }));
  const [ortJs, phJs, ortWasm] = await Promise.all([
    blobURL(C.ort + 'ort.min.js', 'voice engine', 'text/javascript'),
    blobURL(C.phonemizer + 'piper_phonemize.js', 'phonemizer', 'text/javascript'),
    blobURL(C.ort + 'ort-wasm-simd.wasm', 'voice engine', 'application/wasm'),
  ]);
  importScripts(ortJs, phJs);
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = { 'ort-wasm-simd.wasm': ortWasm, 'ort-wasm.wasm': C.ort + 'ort-wasm.wasm' };
  const [json, model, wasm, data] = await Promise.all([
    cached(C.voice + '.json', 'voice settings'),
    cached(C.voice, 'voice'),
    cached(C.phonemizer + 'piper_phonemize.wasm', 'phonemizer'),
    cached(C.phonemizer + 'piper_phonemize.data', 'language data'),
  ]);
  cfg = JSON.parse(new TextDecoder().decode(json)); phWasm = wasm; phData = data;
  post({ type: 'progress', label: 'starting the voice engine', got: 1, total: 1 });
  session = await ort.InferenceSession.create(new Uint8Array(model), { executionProviders: ['wasm'] });
  return { speakers: cfg.num_speakers || Object.keys(cfg.speaker_id_map || {}).length || 1, sampleRate: cfg.audio.sample_rate };
}

function phonemize(text) {
  return new Promise((resolve, reject) => {
    let out = null;
    createPiperPhonemize({
      wasmBinary: phWasm,
      getPreloadedPackage: () => phData.slice(0),
      locateFile: (f) => C.phonemizer + f,
      print: (line) => { try { out = JSON.parse(line).phoneme_ids; } catch (e) { /* not ours */ } },
      printErr: (e) => { if (!out) reject(new Error(e)); },
    }).then((m) => {
      m.callMain(['-l', cfg.espeak.voice, '--input', JSON.stringify([{ text }]), '--espeak_data', '/espeak-ng-data']);
      out ? resolve(out) : reject(new Error('could not read that text'));
    }, reject);
  });
}

async function speak(text, speaker) {
  const ids = await phonemize(text);
  const inf = cfg.inference || {};
  const feeds = {
    input: new ort.Tensor('int64', BigInt64Array.from(ids.map(BigInt)), [1, ids.length]),
    input_lengths: new ort.Tensor('int64', BigInt64Array.from([BigInt(ids.length)]), [1]),
    scales: new ort.Tensor('float32', Float32Array.from([inf.noise_scale ?? 0.667, inf.length_scale ?? 1, inf.noise_w ?? 0.8]), [3]),
  };
  const n = cfg.num_speakers || 1;
  if (n > 1) feeds.sid = new ort.Tensor('int64', BigInt64Array.from([BigInt(((speaker | 0) % n + n) % n)]), [1]);
  const { output } = await session.run(feeds);
  return Float32Array.from(output.data);
}

self.onmessage = async (e) => {
  const { id, type } = e.data;
  try {
    if (type === 'init') { ready = ready || init(e.data.config); post({ id, type: 'ready', ...(await ready) }); }
    else if (type === 'speak') {
      await ready;
      const audio = await speak(e.data.text, e.data.speaker);
      post({ id, type: 'audio', audio, sampleRate: cfg.audio.sample_rate }, [audio.buffer]);
    }
  } catch (err) {
    if (type === 'init') ready = null;
    post({ id, type: 'error', error: String((err && err.message) || err) });
  }
};
