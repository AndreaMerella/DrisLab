// ● VIDEO: records a clip of the performance, the code lighting up as it plays plus the sound,
// ready to post. 9:16 (stories, reels, shorts) or 16:9. Drawn on a canvas at 30 fps; the audio is
// tapped from the master output, so the music itself is untouched.
import { tokenLines } from './editor.js';

const PAL = { bg: '#101214', fg: '#ece9e2', str: '#c9c4b8', dim: '#6a7077', line: '#22262b', sig: '#ff4a00' };
const FPS = 30, MAX_SECS = 180;
const LOGO = 'brand/nokt-logo-light.svg';

function pickMime() {
  // H.264 + AAC first: the one MP4 that plays everywhere (iPhone, QuickTime, every social app).
  // H.264 + Opus next, then whatever MP4 or WebM the browser can write.
  const opts = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a.40.2',
    'video/mp4;codecs=avc1,opus', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  return opts.find((m) => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || '';
}

export function createVideo({ engine, editor, info }) {
  const mono = (getComputedStyle(document.documentElement).getPropertyValue('--mono') || 'monospace').trim();
  const logo = new Image(); logo.src = LOGO;
  let rec = null;

  function start(shape = '9:16') {
    if (rec) return rec;
    const tall = shape === '9:16', W = tall ? 1080 : 1920, H = tall ? 1920 : 1080;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const g = cv.getContext('2d');
    const glows = [];   // { ln, col, len, t }
    editor.onGlow = (sp) => glows.push({ ...sp, t: performance.now() });
    const td = new Uint8Array(engine.analyser.fftSize);

    // code layout: soft-wrap long lines, pick the biggest font that fits the code area
    let layout = null, laidFor = '';
    const codeBox = tall ? { x: 72, y: 290, w: W - 144, h: 1140 } : { x: 90, y: 110, w: 1180, h: 860 };
    // where each line breaks into rows: at the last space that fits, so words stay whole
    const breaksOf = (text, cols) => {
      const b = [0];
      for (let pos = 0; text.length - pos > cols; ) {
        const sp = text.lastIndexOf(' ', pos + cols);
        pos = sp > pos ? sp + 1 : pos + cols;
        b.push(pos);
      }
      return b;
    };
    function lay() {
      const src = editor.value;
      if (src === laidFor && layout) return layout;
      laidFor = src;
      const lines = tokenLines(src.replace(/\s+$/, '')), texts = lines.map((l) => l.map((t) => t.text).join(''));
      for (let fs = tall ? 40 : 30; fs >= 14; fs -= 2) {
        g.font = `${fs}px ${mono}`;
        const cw = g.measureText('0').width, cols = Math.max(12, Math.floor(codeBox.w / cw)), lh = fs * 1.55;
        const brk = texts.map((t) => breaksOf(t, cols)), rowOf = [];
        let rows = 0; for (const b of brk) { rowOf.push(rows); rows += b.length; }
        if (rows * lh <= codeBox.h || fs <= 14) return (layout = { lines, fs, cw, cols, lh, brk, rowOf });
      }
    }
    let envMax = 0;
    const env = [];   // rolling level, one value per frame (about 4 s on screen)

    function draw() {
      const now = performance.now(), L = lay();
      g.fillStyle = PAL.bg; g.fillRect(0, 0, W, H);
      // header: the wordmark, what's playing, tempo
      const head = info();
      if (logo.complete && logo.naturalWidth) { const lw = tall ? 300 : 260; g.drawImage(logo, tall ? 72 : W - 90 - lw, tall ? 90 : 110, lw, lw * 116 / 507); }
      g.fillStyle = PAL.fg; g.font = `600 ${tall ? 40 : 34}px ${mono}`;
      g.textBaseline = 'alphabetic';
      if (tall) { g.fillText(head.name, 72, 205); g.fillStyle = PAL.dim; g.font = `${32}px ${mono}`; g.textAlign = 'right'; g.fillText(`${head.bpm} BPM`, W - 72, 205); g.textAlign = 'left'; if (head.by) g.fillText(head.by, 72, 248); }
      else { g.fillText(head.name, 1350, 250); g.fillStyle = PAL.dim; g.font = `30px ${mono}`; g.fillText(`${head.bpm} BPM · BAR ${head.bar}`, 1350, 300); if (head.by) g.fillText(head.by, 1350, 345); }
      // code, with the glows behind it
      g.save(); g.beginPath(); g.rect(codeBox.x - 12, codeBox.y - 8, codeBox.w + 24, codeBox.h + 16); g.clip();
      g.font = `${L.fs}px ${mono}`; g.textBaseline = 'top';
      const at = (ln, col) => {
        const b = L.brk[ln] || [0]; let r = b.length - 1; while (r > 0 && b[r] > col) r--;
        return { x: codeBox.x + (col - b[r]) * L.cw, y: codeBox.y + (L.rowOf[ln] + r) * L.lh };
      };
      for (let i = glows.length - 1; i >= 0; i--) {
        const gl = glows[i], age = (now - gl.t) / 420;
        if (age >= 1 || gl.ln >= L.rowOf.length) { glows.splice(i, 1); continue; }
        const p = at(gl.ln, gl.col);
        g.globalAlpha = 0.85 * (1 - age); g.fillStyle = PAL.sig;
        g.beginPath(); g.roundRect(p.x - 3, p.y + L.lh * 0.08, gl.len * L.cw + 6, L.lh * 0.84, 6); g.fill();
      }
      g.globalAlpha = 1;
      L.lines.forEach((toks, ln) => {
        let col = 0;
        for (const t of toks) {
          g.fillStyle = t.kind === 'com' ? PAL.dim : t.kind === 'str' || t.kind === 'num' ? PAL.str : PAL.fg;
          g.font = `${t.kind === 'verb' ? '600 ' : ''}${L.fs}px ${mono}`;
          const b = L.brk[ln];
          for (let i = 0; i < t.text.length; ) {   // chunk at the row breaks
            let r = b.length - 1; while (r > 0 && b[r] > col) r--;
            const end = r + 1 < b.length ? b[r + 1] : Infinity, piece = t.text.slice(i, i + (end - col)), p = at(ln, col);
            g.fillText(piece.replace(/ $/, ''), p.x, p.y + L.lh * 0.18);
            i += piece.length; col += piece.length;
          }
        }
      });
      g.restore();
      // the sound: a rolling level meter, so the rhythm reads at a glance
      engine.analyser.getByteTimeDomainData(td);
      // the hits, not the bass: energy of the sample-to-sample change, against a slowly falling ceiling
      let e = 0; for (let i = 1; i < td.length; i++) { const d = (td[i] - td[i - 1]) / 128; e += d * d; }
      e = Math.sqrt(e / td.length); envMax = Math.max(e, envMax * 0.995, 1e-4);
      env.push(Math.pow(e / envMax, 1.6)); if (env.length > 120) env.shift();
      const band = tall ? { x: 72, y: 1500, w: W - 144, h: 220 } : { x: 1350, y: 380, w: 480, h: 300 };
      const bw = band.w / 120, mid = band.y + band.h / 2;
      env.forEach((v, i) => {
        const hgt = Math.max(3, v * band.h * 0.95), x = band.x + band.w - (env.length - i) * bw;
        g.globalAlpha = 0.25 + 0.75 * (i / env.length);
        g.fillStyle = i === env.length - 1 ? PAL.fg : PAL.sig;
        g.fillRect(x + 1, mid - hgt / 2, Math.max(1, bw - 2), hgt);
      });
      g.globalAlpha = 1;
      // the bar: 16 steps
      const st = head.step % 16, sb = tall ? { x: 72, y: 1790, w: W - 144 } : { x: 1350, y: 740, w: 480 }, sw = sb.w / 16;
      for (let i = 0; i < 16; i++) { g.fillStyle = i === st ? PAL.sig : i % 4 === 0 ? '#3a3f45' : PAL.line; g.fillRect(sb.x + i * sw + 3, sb.y, sw - 6, 10); }
      if (head.url) { g.fillStyle = PAL.dim; g.font = `${tall ? 28 : 24}px ${mono}`; g.textBaseline = 'alphabetic'; g.fillText(head.url, tall ? 72 : 1350, tall ? 1865 : 990); }
    }

    // audio: a tap on the master output (the speakers keep their own path)
    const dest = engine.ctx.createMediaStreamDestination();
    engine.out.connect(dest);
    const stream = new MediaStream([...cv.captureStream(FPS).getVideoTracks(), ...dest.stream.getAudioTracks()]);
    const mime = pickMime();
    const mr = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), videoBitsPerSecond: tall ? 8e6 : 10e6, audioBitsPerSecond: 256e3 });
    const chunks = []; mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    const t0 = performance.now();
    let raf = 0, last = 0;
    const loop = (t) => { raf = requestAnimationFrame(loop); if (t - last >= 1000 / FPS - 2) { last = t; draw(); } if ((t - t0) / 1000 > MAX_SECS) rec && rec.stop(); };
    draw(); raf = requestAnimationFrame(loop);
    mr.start(1000);
    let resolveStop;
    const done = new Promise((r) => (resolveStop = r));
    mr.onstop = () => {
      cancelAnimationFrame(raf); editor.onGlow = null;
      try { engine.out.disconnect(dest); } catch (_) {}
      const type = (mime || 'video/webm').split(';')[0];
      resolveStop({ blob: new Blob(chunks, { type }), ext: type.includes('mp4') ? 'mp4' : 'webm', secs: (performance.now() - t0) / 1000 });
    };
    rec = { shape, canvas: cv, secs: () => (performance.now() - t0) / 1000, stop: () => { if (mr.state !== 'inactive') mr.stop(); rec = null; return done; }, done };
    return rec;
  }
  return { start, get active() { return rec; }, supported: !!(window.MediaRecorder && HTMLCanvasElement.prototype.captureStream) };
}
