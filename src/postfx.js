/* Motor de revelado, tramas (Dither, ASCII, Halftone) y post-proceso
   derivado de Cianotipia, optimizado con buffers reutilizables para tiempo real. */
(function (root) {
  'use strict';

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const ASPECT = 1 / 0.6;

  const COLS = Object.freeze({
    dither: [48, 360, 4],
    ascii: [24, 180, 2],
    halftone: [16, 160, 2],
  });

  const PALETTES = Object.freeze([
    ['Cianotipia', '#1c1cb0', '#c7c9d8', null],
    ['Azul Prusia', '#06264a', '#e8f1f6', '#1b6aa8'],
    ['Tinta sobre papel', '#efeadb', '#1a1a2e', null],
    ['Rosa riso', '#2a1a6e', '#ff6aa8', null],
    ['Fósforo', '#04140a', '#7dffa8', null],
    ['Ámbar', '#1a0d03', '#ffd08a', '#9a4a0f'],
    ['Sepia', '#2b1d14', '#e9d6b8', null],
    ['Monocromo', '#000000', '#ffffff', null],
  ]);

  const RAMPS = Object.freeze({
    classic: ' .:-=+*#%@',
    detailed: " .'`^\",:;Il!i><~+_-?][}{1)(|/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$",
    blocks: ' ░▒▓█',
    minimal: ' .oO@',
    symbols: ' ·:+×#',
  });

  const DITHER_ALGOS = Object.freeze([
    ['atkinson', 'Atkinson'],
    ['fs', 'Floyd–Steinberg'],
    ['bayer4', 'Bayer 4×4'],
    ['bayer8', 'Bayer 8×8'],
    ['dots', 'Puntos'],
    ['noise', 'Ruido'],
    ['thresh', 'Umbral'],
  ]);

  const HALFTONE_SHAPES = Object.freeze([
    ['dot', 'Punto'],
    ['square', 'Cuadrado'],
    ['diamond', 'Rombo'],
    ['line', 'Línea'],
  ]);

  const SYMMETRIES = Object.freeze([
    ['none', '1×'],
    ['mirror-x', '| X'],
    ['mirror-y', '— Y'],
    ['quad', '4×'],
  ]);

  const FONTS = Object.freeze([
    ['IBM Plex Mono', 'IBM Plex Mono'],
    ['JetBrains Mono', 'JetBrains Mono'],
    ['Space Mono', 'Space Mono'],
    ['ui-monospace', 'Sistema'],
  ]);

  const EXPORT_SIZES = Object.freeze([
    ['stage', 'Vista actual'],
    ['1080x1080', 'Cuadrado · 1080 × 1080'],
    ['1080x1350', 'Retrato 4:5 · 1080 × 1350'],
    ['1080x1920', 'Vertical 9:16 · 1080 × 1920'],
    ['1920x1080', 'Horizontal 16:9 · 1920 × 1080'],
    ['2048x2048', 'Cuadrado HD · 2048 × 2048'],
  ]);

  const DEFAULTS = Object.freeze({
    postMode: 'direct',
    cols: { dither: 180, ascii: 88, halftone: 64 },
    algo: 'atkinson',
    levels: 2,
    screenP: 6,
    ramp: 'classic',
    customRamp: ' .:-=+*#%@',
    font: 'IBM Plex Mono',
    shape: 'dot',
    gain: 100,
    rot: 45,
    palette: 'Cianotipia',
    paletteOn: false,
    sh: '#1c1cb0',
    mid: '#4a4ad8',
    useMid: false,
    li: '#c7c9d8',
    mix: 0,
    gradInk: false,
    seed: 7,
    bright: 0,
    contrast: 0,
    gamma: 1,
    black: 0,
    white: 100,
    sharp: 0,
    blur: 0,
    edge: 0,
    noise: 0,
    invert: false,
    auto: false,
    scan: 0,
    grain: 0,
    vig: 0,
    glow: 0,
    symmetry: 'none',
    zoom: 100,
    bgColor: '#000000',
    usePaletteBg: false,
  });

  function createPostState() {
    return {
      ...DEFAULTS,
      cols: { ...DEFAULTS.cols },
    };
  }

  function sanitizeHex(val, fallback) {
    return typeof val === 'string' && /^#[0-9a-fA-F]{6}$/.test(val.trim())
      ? val.trim().toLowerCase()
      : fallback;
  }

  function sanitizeRamp(val) {
    if (typeof val !== 'string') return RAMPS.classic;
    const cleaned = Array.from(val)
      .filter((ch) => {
        const cp = ch.codePointAt(0);
        return cp >= 32 && cp !== 127;
      })
      .slice(0, 80)
      .join('');
    return cleaned.length >= 2 ? cleaned : RAMPS.classic;
  }

  function hex2(h) {
    const n = parseInt(sanitizeHex(h, '#000000').slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function lum(c) {
    return (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255;
  }

  function rngf(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function buildBayerMatrix(n) {
    let m = [
      [0, 2],
      [3, 1],
    ];
    while (m.length < n) {
      const s = m.length;
      const o = [];
      for (let y = 0; y < s * 2; y++) {
        const row = [];
        for (let x = 0; x < s * 2; x++) {
          const v = m[y % s][x % s] * 4;
          const q = (y / s) | 0;
          const p = (x / s) | 0;
          row.push(v + (q === 0 ? (p === 0 ? 0 : 2) : p === 0 ? 3 : 1));
        }
        o.push(row);
      }
      m = o;
    }
    const flat = m.flat();
    const denom = n * n;
    const out = new Float32Array(flat.length);
    for (let i = 0; i < flat.length; i++) out[i] = (flat[i] + 0.5) / denom;
    return out;
  }

  const B4_NORM = buildBayerMatrix(4);
  const B8_NORM = buildBayerMatrix(8);
  const IS_LITTLE_ENDIAN = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;

  function packRgba32(r, g, b, a = 255) {
    if (IS_LITTLE_ENDIAN) return ((a << 24) | (b << 16) | (g << 8) | r) >>> 0;
    return ((r << 24) | (g << 16) | (b << 8) | a) >>> 0;
  }

  function boxBlur(src, dst, tmp, w, h, r) {
    const n = w * h;
    if (r < 1) {
      dst.set(src.subarray(0, n));
      return dst;
    }
    const invD = 1 / (2 * r + 1);
    for (let y = 0; y < h; y++) {
      const row = y * w;
      let s = 0;
      for (let x = -r; x <= r; x++) {
        s += src[row + (x < 0 ? 0 : x >= w ? w - 1 : x)];
      }
      for (let x = 0; x < w; x++) {
        tmp[row + x] = s * invD;
        const rx = x + r + 1;
        const lx = x - r;
        s += src[row + (rx >= w ? w - 1 : rx)] - src[row + (lx < 0 ? 0 : lx)];
      }
    }
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let y = -r; y <= r; y++) {
        s += tmp[(y < 0 ? 0 : y >= h ? h - 1 : y) * w + x];
      }
      for (let y = 0; y < h; y++) {
        dst[y * w + x] = s * invD;
        const ry = y + r + 1;
        const ly = y - r;
        s += tmp[(ry >= h ? h - 1 : ry) * w + x] - tmp[(ly < 0 ? 0 : ly) * w + x];
      }
    }
    return dst;
  }

  function sobel(src, dst, w, h) {
    const n = w * h;
    dst.fill(0, 0, n);
    for (let y = 1; y < h - 1; y++) {
      const row = y * w;
      for (let x = 1; x < w - 1; x++) {
        const i = row + x;
        const tl = src[i - w - 1];
        const tc = src[i - w];
        const tr = src[i - w + 1];
        const ml = src[i - 1];
        const mr = src[i + 1];
        const bl = src[i + w - 1];
        const bc = src[i + w];
        const br = src[i + w + 1];
        const gx = -tl - 2 * ml - bl + tr + 2 * mr + br;
        const gy = -tl - 2 * tc - tr + bl + 2 * bc + br;
        const mag = Math.hypot(gx, gy) * 0.7;
        dst[i] = mag > 1 ? 1 : mag;
      }
    }
    return dst;
  }

  function createBufferPool() {
    return {
      cap: 0,
      baseL: new Float32Array(0),
      adjL: new Float32Array(0),
      workA: new Float32Array(0),
      workB: new Float32Array(0),
      blurTmp: new Float32Array(0),
      edgeOut: new Float32Array(0),
      R: new Uint8Array(0),
      G: new Uint8Array(0),
      B: new Uint8Array(0),
      ditherQ: new Float32Array(0),
      ditherErr: new Float32Array(0),
      asciiIdx: new Int16Array(0),
      hist: new Uint32Array(256),
      lut: new Uint8ClampedArray(768),
      lut32: new Uint32Array(256),
    };
  }

  function ensurePoolCapacity(pool, n) {
    if (n <= pool.cap) return;
    const nextCap = Math.max(n, Math.ceil(pool.cap * 1.5));
    pool.cap = nextCap;
    pool.baseL = new Float32Array(nextCap);
    pool.adjL = new Float32Array(nextCap);
    pool.workA = new Float32Array(nextCap);
    pool.workB = new Float32Array(nextCap);
    pool.blurTmp = new Float32Array(nextCap);
    pool.edgeOut = new Float32Array(nextCap);
    pool.R = new Uint8Array(nextCap);
    pool.G = new Uint8Array(nextCap);
    pool.B = new Uint8Array(nextCap);
    pool.ditherQ = new Float32Array(nextCap);
    pool.ditherErr = new Float32Array(nextCap);
    pool.asciiIdx = new Int16Array(nextCap);
  }

  function adjustLuminance(baseL, outL, w, h, S, pool) {
    const n = w * h;
    ensurePoolCapacity(pool, n);
    let cur = baseL;

    if (S.auto) {
      const hist = pool.hist;
      hist.fill(0);
      for (let i = 0; i < n; i++) {
        const bin = (cur[i] * 255) | 0;
        hist[bin < 0 ? 0 : bin > 255 ? 255 : bin]++;
      }
      let s = 0;
      let lo = 0;
      let hi = 255;
      const cut = n * 0.01;
      for (let i = 0; i < 256; i++) {
        s += hist[i];
        if (s >= cut) {
          lo = i;
          break;
        }
      }
      s = 0;
      for (let i = 255; i >= 0; i--) {
        s += hist[i];
        if (s >= cut) {
          hi = i;
          break;
        }
      }
      if (hi - lo > 5) {
        const l = lo / 255;
        const invSpan = 1 / (hi / 255 - l);
        const dst = pool.workA;
        for (let i = 0; i < n; i++) dst[i] = (cur[i] - l) * invSpan;
        cur = dst;
      }
    }

    const bl = Math.round(S.blur);
    if (bl >= 1) {
      const dst = cur === pool.workA ? pool.workB : pool.workA;
      boxBlur(cur, dst, pool.blurTmp, w, h, bl);
      cur = dst;
    }

    if (S.sharp > 0) {
      const blurred = cur === pool.workA ? pool.workB : pool.workA;
      boxBlur(cur, blurred, pool.blurTmp, w, h, 1);
      const k = (S.sharp / 100) * 2.5;
      const dst = cur === pool.workA ? pool.workA : pool.workB;
      for (let i = 0; i < n; i++) {
        const v = cur[i];
        dst[i] = v + k * (v - blurred[i]);
      }
      cur = dst;
    }

    if (S.edge > 0) {
      const e = sobel(cur, pool.edgeOut, w, h);
      const k = (S.edge / 100) * 1.5;
      const dst = cur === pool.workA ? pool.workA : pool.workB;
      for (let i = 0; i < n; i++) dst[i] = cur[i] + k * e[i];
      cur = dst;
    }

    const bk = S.black / 100;
    const wh = Math.max(bk + 0.02, S.white / 100);
    const invRange = 1 / (wh - bk);
    const c = S.contrast >= 0 ? 1 + S.contrast / 50 : 1 + S.contrast / 110;
    const br = S.bright / 100;
    const gm = 1 / Math.max(0.1, S.gamma);
    const na = S.noise / 100;
    const inv = !!S.invert;
    const rnd = na > 0 ? rngf((S.seed || 7) * 7919 + 1) : null;

    for (let i = 0; i < n; i++) {
      let v = (cur[i] - bk) * invRange + br;
      v = (v - 0.5) * c + 0.5;
      if (v <= 0) v = 0;
      else if (v >= 1) v = 1;
      else if (gm !== 1) v = Math.pow(v, gm);
      if (inv) v = 1 - v;
      if (rnd !== null) {
        v += (rnd() - 0.5) * na;
        if (v < 0) v = 0;
        else if (v > 1) v = 1;
      }
      outL[i] = v;
    }
  }

  function buildLut(S, lutOut, lut32Out) {
    const a = hex2(S.sh);
    const b = hex2(S.li);
    const m = S.useMid ? hex2(S.mid) : null;
    for (let i = 0; i < 256; i++) {
      const t = i / 255;
      let p;
      let q;
      let u;
      if (m) {
        if (t < 0.5) {
          p = a;
          q = m;
          u = t * 2;
        } else {
          p = m;
          q = b;
          u = (t - 0.5) * 2;
        }
      } else {
        p = a;
        q = b;
        u = t;
      }
      const r = (p[0] + (q[0] - p[0]) * u) | 0;
      const g = (p[1] + (q[1] - p[1]) * u) | 0;
      const bl = (p[2] + (q[2] - p[2]) * u) | 0;
      const o = i * 3;
      lutOut[o] = r;
      lutOut[o + 1] = g;
      lutOut[o + 2] = bl;
      if (lut32Out) lut32Out[i] = packRgba32(r, g, bl, 255);
    }
    return lutOut;
  }

  function ditherQ(L, w, h, S, pool) {
    const n = w * h;
    ensurePoolCapacity(pool, n);
    const q = pool.ditherQ;
    const levels = clamp(Math.round(S.levels || 2), 2, 6);
    const k = levels - 1;
    const invK = 1 / k;
    const a = S.algo;

    if (a === 'fs' || a === 'atkinson') {
      const e = pool.ditherErr;
      e.set(L.subarray(0, n));
      for (let y = 0; y < h; y++) {
        const row = y * w;
        const rev = a === 'fs' && (y & 1) !== 0;
        for (let xx = 0; xx < w; xx++) {
          const x = rev ? w - 1 - xx : xx;
          const i = row + x;
          const o = e[i];
          let nv = Math.round(o * k) * invK;
          if (nv < 0) nv = 0;
          else if (nv > 1) nv = 1;
          q[i] = nv;
          const er = o - nv;
          if (a === 'fs') {
            const d = rev ? -1 : 1;
            if (x + d >= 0 && x + d < w) e[i + d] += er * (7 / 16);
            if (y + 1 < h) {
              if (x - d >= 0 && x - d < w) e[i + w - d] += er * (3 / 16);
              e[i + w] += er * (5 / 16);
              if (x + d >= 0 && x + d < w) e[i + w + d] += er * (1 / 16);
            }
          } else {
            const f = er * 0.125;
            if (x + 1 < w) e[i + 1] += f;
            if (x + 2 < w) e[i + 2] += f;
            if (y + 1 < h) {
              if (x > 0) e[i + w - 1] += f;
              e[i + w] += f;
              if (x + 1 < w) e[i + w + 1] += f;
            }
            if (y + 2 < h) e[i + 2 * w] += f;
          }
        }
      }
      return q;
    }

    const rnd = a === 'noise' ? rngf((S.seed || 7) * 104729 + 3) : null;
    const tw = (Math.PI * 2) / Math.max(2, S.screenP || 6);
    for (let y = 0; y < h; y++) {
      const row = y * w;
      const b4Row = (y & 3) * 4;
      const b8Row = (y & 7) * 8;
      for (let x = 0; x < w; x++) {
        const i = row + x;
        let t;
        if (a === 'bayer4') t = B4_NORM[b4Row + (x & 3)];
        else if (a === 'bayer8') t = B8_NORM[b8Row + (x & 7)];
        else if (a === 'dots') {
          const u = (x + y) * 0.7071;
          const v = (x - y) * 0.7071;
          t = 0.5 - 0.25 * (Math.cos(u * tw) + Math.cos(v * tw));
        } else if (rnd !== null) t = rnd();
        else t = 0.5;
        const val = L[i] * k;
        const fl = val | 0;
        const f = val - fl;
        const res = (fl + (f > t ? 1 : 0)) * invK;
        q[i] = res > 1 ? 1 : res;
      }
    }
    return q;
  }

  function asciiPlan(L, len, rampChars, lighter, outIdx) {
    const n = rampChars.length;
    for (let i = 0; i < len; i++) {
      const v = lighter ? L[i] : 1 - L[i];
      const k = (v * n) | 0;
      outIdx[i] = k >= n ? n - 1 : k < 0 ? 0 : k;
    }
    return outIdx;
  }

  function getRamp(S) {
    return S.ramp === 'custom' ? sanitizeRamp(S.customRamp) : RAMPS[S.ramp] || RAMPS.classic;
  }

  function fontStack(fontName) {
    return fontName === 'ui-monospace'
      ? 'ui-monospace,Menlo,Consolas,monospace'
      : `"${fontName || 'IBM Plex Mono'}",ui-monospace,Menlo,Consolas,monospace`;
  }

  function inkLighter(S) {
    return lum(hex2(S.li)) >= lum(hex2(S.sh));
  }

  function hasToneOrDetailFilter(S) {
    return (
      S.bright !== 0 ||
      S.contrast !== 0 ||
      S.gamma !== 1 ||
      S.black !== 0 ||
      S.white !== 100 ||
      S.sharp > 0 ||
      S.blur > 0 ||
      S.edge > 0 ||
      S.noise > 0 ||
      S.invert ||
      S.auto
    );
  }

  function computeCellRgb(pool, p, lut, liRgb, gradInk, mix) {
    let r;
    let gg;
    let b;
    if (gradInk) {
      const k = Math.round(pool.adjL[p] * 255) * 3;
      r = lut[k];
      gg = lut[k + 1];
      b = lut[k + 2];
    } else {
      r = liRgb[0];
      gg = liRgb[1];
      b = liRgb[2];
    }
    if (mix > 0) {
      r += (pool.R[p] - r) * mix;
      gg += (pool.G[p] - gg) * mix;
      b += (pool.B[p] - b) * mix;
    }
    return ((r & 248) << 16) | ((gg & 248) << 8) | (b & 248);
  }

  function addShape(ctx, shape, x, y, cs, d, gain, th) {
    if (shape === 'dot') {
      const r = cs * 0.56 * Math.sqrt(d) * gain;
      ctx.moveTo(x + r, y);
      ctx.arc(x, y, r, 0, 6.2831853);
      return;
    }
    let hw;
    let hh;
    let ang = th;
    if (shape === 'square') hw = hh = cs * 0.54 * Math.sqrt(d) * gain;
    else if (shape === 'diamond') {
      hw = hh = cs * 0.58 * Math.sqrt(d) * gain;
      ang = th + Math.PI / 4;
    } else {
      hw = cs * 0.52;
      hh = cs * 0.5 * d * gain;
    }
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    const hwc = hw * c;
    const hws = hw * s;
    const hhc = hh * c;
    const hhs = hh * s;
    ctx.moveTo(x - hwc + hhs, y - hws - hhc);
    ctx.lineTo(x + hwc + hhs, y + hws - hhc);
    ctx.lineTo(x + hwc - hhs, y + hws + hhc);
    ctx.lineTo(x - hwc - hhs, y - hws + hhc);
    ctx.closePath();
  }

  function createRenderer() {
    const pool = createBufferPool();
    let sampleCv = null;
    let sampleCtx = null;
    let paintCv = null;
    let paintCtx = null;
    let paintImg = null;
    let paintBuf32 = null;
    let paintW = 0;
    let paintH = 0;
    let symCv = null;
    let symCtx = null;
    let atlasCv = null;
    let atlasCtx = null;
    let atlasKey = '';
    let atlasCellW = 0;
    let atlasCellH = 0;
    let gradAtlasCv = null;
    let gradAtlasCtx = null;
    let gradAtlasKey = '';
    let gradCellW = 0;
    let gradCellH = 0;
    let bmpMaskCv = null;
    let bmpMaskCtx = null;
    let bmpMaskKey = '';
    let bmpMasks = null;
    let bmpGw = 10;
    let bmpGh = 16;
    let asciiOutCv = null;
    let asciiOutCtx = null;
    let asciiOutImg = null;
    let asciiOutBuf32 = null;
    let asciiOutW = 0;
    let asciiOutH = 0;
    let glowCv = null;
    let glowCtx = null;
    let glowCv2 = null;
    let glowCtx2 = null;
    let vigCv = null;
    let vigKey = '';
    let scanCv = null;
    let scanPat = null;
    let scanPatCtx = null;
    let scanKey = '';
    let grainPat = null;
    let grainPatCtx = null;
    let noiseTile = null;

    function ensurePaintBuffer(cols, rows) {
      if (!paintCv) {
        paintCv = document.createElement('canvas');
        paintCtx = paintCv.getContext('2d');
      }
      if (paintW !== cols || paintH !== rows || !paintImg) {
        paintCv.width = cols;
        paintCv.height = rows;
        paintW = cols;
        paintH = rows;
        paintImg = paintCtx.createImageData(cols, rows);
        paintBuf32 = new Uint32Array(paintImg.data.buffer);
      }
      return paintBuf32;
    }

    function getNoiseTile() {
      if (noiseTile) return noiseTile;
      noiseTile = document.createElement('canvas');
      noiseTile.width = 256;
      noiseTile.height = 256;
      const x = noiseTile.getContext('2d');
      const im = x.createImageData(256, 256);
      const buf32 = new Uint32Array(im.data.buffer);
      const r = rngf(99);
      for (let i = 0; i < 65536; i++) {
        const v = (r() * 255) | 0;
        buf32[i] = packRgba32(v, v, v, 255);
      }
      x.putImageData(im, 0, 0);
      return noiseTile;
    }

    function getVignetteCanvas(vigPct) {
      const q = Math.round(vigPct);
      const key = String(q);
      if (vigCv && vigKey === key) return vigCv;
      if (!vigCv) {
        vigCv = document.createElement('canvas');
        vigCv.width = 256;
        vigCv.height = 256;
      }
      const g = vigCv.getContext('2d');
      g.clearRect(0, 0, 256, 256);
      const gr = g.createRadialGradient(128, 128, 76, 128, 128, 181);
      gr.addColorStop(0, 'rgba(0,0,0,0)');
      gr.addColorStop(1, `rgba(0,0,0,${(q / 100) * 0.85})`);
      g.fillStyle = gr;
      g.fillRect(0, 0, 256, 256);
      vigKey = key;
      return vigCv;
    }

    function getScanPattern(ctx, pitch, scanPct) {
      const alpha = Math.round((scanPct / 100) * 52) / 100;
      const key = `${pitch}|${alpha}`;
      if (scanPat && scanPatCtx === ctx && scanKey === key) return scanPat;
      if (!scanCv) scanCv = document.createElement('canvas');
      scanCv.width = 4;
      scanCv.height = pitch * 2;
      const g = scanCv.getContext('2d');
      g.clearRect(0, 0, 4, pitch * 2);
      g.fillStyle = `rgba(0,0,0,${alpha})`;
      g.fillRect(0, 0, 4, pitch);
      scanPat = ctx.createPattern(scanCv, 'repeat');
      scanPatCtx = ctx;
      scanKey = key;
      return scanPat;
    }

    function prepareSource(srcCanvas, W, H, S) {
      const sym = S.symmetry || 'none';
      const zoom = clamp(S.zoom || 100, 60, 160) / 100;
      if (sym === 'none' && Math.abs(zoom - 1) < 0.005) return srcCanvas;

      if (!symCv) {
        symCv = document.createElement('canvas');
        symCtx = symCv.getContext('2d');
      }
      if (symCv.width !== W || symCv.height !== H) {
        symCv.width = W;
        symCv.height = H;
      }
      const g = symCtx;
      g.globalCompositeOperation = 'source-over';
      g.globalAlpha = 1;
      g.clearRect(0, 0, W, H);

      const drawZoomed = (targetG) => {
        if (Math.abs(zoom - 1) < 0.005) {
          targetG.drawImage(srcCanvas, 0, 0, W, H);
          return;
        }
        targetG.save();
        targetG.translate(W * 0.5, H * 0.5);
        targetG.scale(zoom, zoom);
        targetG.drawImage(srcCanvas, -W * 0.5, -H * 0.5, W, H);
        targetG.restore();
      };

      if (sym === 'none') {
        drawZoomed(g);
        return symCv;
      }

      if (sym === 'mirror-x') {
        g.save();
        g.beginPath();
        g.rect(0, 0, W / 2, H);
        g.clip();
        drawZoomed(g);
        g.restore();
        g.save();
        g.translate(W, 0);
        g.scale(-1, 1);
        g.drawImage(symCv, 0, 0, W / 2, H, 0, 0, W / 2, H);
        g.restore();
      } else if (sym === 'mirror-y') {
        g.save();
        g.beginPath();
        g.rect(0, 0, W, H / 2);
        g.clip();
        drawZoomed(g);
        g.restore();
        g.save();
        g.translate(0, H);
        g.scale(1, -1);
        g.drawImage(symCv, 0, 0, W, H / 2, 0, 0, W, H / 2);
        g.restore();
      } else {
        g.save();
        g.beginPath();
        g.rect(0, 0, W / 2, H / 2);
        g.clip();
        drawZoomed(g);
        g.restore();
        g.save();
        g.translate(W, 0);
        g.scale(-1, 1);
        g.drawImage(symCv, 0, 0, W / 2, H / 2, 0, 0, W / 2, H / 2);
        g.restore();
        g.save();
        g.translate(0, H);
        g.scale(1, -1);
        g.drawImage(symCv, 0, 0, W, H / 2, 0, 0, W, H / 2);
        g.restore();
      }
      return symCv;
    }

    function sample(srcCanvas, cols, rows) {
      if (!sampleCv) {
        sampleCv = document.createElement('canvas');
        sampleCtx = sampleCv.getContext('2d', { willReadFrequently: true });
      }
      if (sampleCv.width !== cols || sampleCv.height !== rows) {
        sampleCv.width = cols;
        sampleCv.height = rows;
      }
      sampleCtx.clearRect(0, 0, cols, rows);
      sampleCtx.imageSmoothingEnabled = true;
      sampleCtx.imageSmoothingQuality = 'medium';
      sampleCtx.drawImage(srcCanvas, 0, 0, cols, rows);

      const d = sampleCtx.getImageData(0, 0, cols, rows).data;
      const n = cols * rows;
      ensurePoolCapacity(pool, n);
      const { baseL, R, G, B } = pool;
      for (let i = 0; i < n; i++) {
        const o = i * 4;
        const r = d[o];
        const g = d[o + 1];
        const b = d[o + 2];
        R[i] = r;
        G[i] = g;
        B[i] = b;
        baseL[i] = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
      }
      return n;
    }

    function paintDither(ctx, W, H, cols, rows, S) {
      const q = ditherQ(pool.adjL, cols, rows, S, pool);
      const buf32 = ensurePaintBuffer(cols, rows);
      const lut = pool.lut;
      const lut32 = pool.lut32;
      const mix = S.mix / 100;
      const n = cols * rows;
      const { R, G, B } = pool;

      if (mix === 0) {
        for (let i = 0; i < n; i++) buf32[i] = lut32[Math.round(q[i] * 255)];
      } else {
        for (let i = 0; i < n; i++) {
          const v = q[i];
          const k = Math.round(v * 255) * 3;
          let r = lut[k];
          let gg = lut[k + 1];
          let b = lut[k + 2];
          const m = mix * v;
          r += (R[i] - r) * m;
          gg += (G[i] - gg) * m;
          b += (B[i] - b) * m;
          buf32[i] = packRgba32(r | 0, gg | 0, b | 0, 255);
        }
      }

      paintCtx.putImageData(paintImg, 0, 0);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(paintCv, 0, 0, W, H);
      ctx.imageSmoothingEnabled = true;
    }

    function paintDirectTone(ctx, W, H, cols, rows, S) {
      const buf32 = ensurePaintBuffer(cols, rows);
      const n = cols * rows;
      const { adjL, baseL, R, G, B, lut, lut32 } = pool;

      if (S.paletteOn) {
        const mix = S.mix / 100;
        if (mix === 0) {
          for (let i = 0; i < n; i++) buf32[i] = lut32[Math.round(adjL[i] * 255)];
        } else {
          for (let i = 0; i < n; i++) {
            const v = adjL[i];
            const k = Math.round(v * 255) * 3;
            const r = lut[k] + (R[i] - lut[k]) * mix;
            const gg = lut[k + 1] + (G[i] - lut[k + 1]) * mix;
            const b = lut[k + 2] + (B[i] - lut[k + 2]) * mix;
            buf32[i] = packRgba32(r | 0, gg | 0, b | 0, 255);
          }
        }
      } else {
        for (let i = 0; i < n; i++) {
          const b0 = baseL[i];
          const a0 = adjL[i];
          const ratio = b0 > 0.004 ? a0 / b0 : 0;
          const add = b0 <= 0.004 ? a0 * 255 : 0;
          const r = clamp(R[i] * ratio + add, 0, 255) | 0;
          const gg = clamp(G[i] * ratio + add, 0, 255) | 0;
          const b = clamp(B[i] * ratio + add, 0, 255) | 0;
          buf32[i] = packRgba32(r, gg, b, 255);
        }
      }

      paintCtx.putImageData(paintImg, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(paintCv, 0, 0, W, H);
    }

    function getAsciiAtlas(ramp, cw, ch, fontName, color) {
      const cellW = Math.min(48, Math.max(8, Math.ceil(cw)));
      const cellH = Math.min(64, Math.max(8, Math.ceil(ch)));
      const key = `${ramp.join('')}|${cellW}x${cellH}|${fontName}|${color}`;
      if (atlasKey === key && atlasCv) return atlasCv;

      if (!atlasCv) {
        atlasCv = document.createElement('canvas');
        atlasCtx = atlasCv.getContext('2d');
      }
      atlasCv.width = Math.max(1, ramp.length * cellW);
      atlasCv.height = cellH;
      atlasCtx.clearRect(0, 0, atlasCv.width, atlasCv.height);
      atlasCtx.font = `${Math.max(5, cellH * 0.94)}px ${fontStack(fontName)}`;
      atlasCtx.textAlign = 'center';
      atlasCtx.textBaseline = 'middle';
      atlasCtx.fillStyle = color;
      const py = cellH * 0.54;
      for (let i = 0; i < ramp.length; i++) {
        if (ramp[i] !== ' ') atlasCtx.fillText(ramp[i], (i + 0.5) * cellW, py);
      }
      atlasKey = key;
      atlasCellW = cellW;
      atlasCellH = cellH;
      return atlasCv;
    }

    function getAsciiGradAtlas(ramp, cw, ch, fontName, S) {
      const cellW = Math.min(44, Math.max(8, Math.ceil(cw)));
      const cellH = Math.min(58, Math.max(8, Math.ceil(ch)));
      const stops = 8;
      const key = `${ramp.join('')}|${cellW}x${cellH}|${fontName}|${S.sh}|${S.mid}|${S.li}|${S.useMid}`;
      if (gradAtlasKey === key && gradAtlasCv) return gradAtlasCv;

      if (!gradAtlasCv) {
        gradAtlasCv = document.createElement('canvas');
        gradAtlasCtx = gradAtlasCv.getContext('2d');
      }
      gradAtlasCv.width = Math.max(1, ramp.length * cellW);
      gradAtlasCv.height = stops * cellH;
      gradAtlasCtx.clearRect(0, 0, gradAtlasCv.width, gradAtlasCv.height);
      gradAtlasCtx.font = `${Math.max(5, cellH * 0.94)}px ${fontStack(fontName)}`;
      gradAtlasCtx.textAlign = 'center';
      gradAtlasCtx.textBaseline = 'middle';
      const lut = pool.lut;
      for (let row = 0; row < stops; row++) {
        const k = Math.round((row / (stops - 1)) * 255) * 3;
        gradAtlasCtx.fillStyle = `rgb(${lut[k]},${lut[k + 1]},${lut[k + 2]})`;
        const py = (row + 0.54) * cellH;
        for (let i = 0; i < ramp.length; i++) {
          if (ramp[i] !== ' ') gradAtlasCtx.fillText(ramp[i], (i + 0.5) * cellW, py);
        }
      }
      gradAtlasKey = key;
      gradCellW = cellW;
      gradCellH = cellH;
      return gradAtlasCv;
    }

    function getAsciiGlyphMasks(ramp, fontName, gw, gh) {
      const key = `${ramp.join('')}|${fontName}|${gw}x${gh}`;
      if (bmpMaskKey === key && bmpMasks) return bmpMasks;
      if (!bmpMaskCv) {
        bmpMaskCv = document.createElement('canvas');
        bmpMaskCtx = bmpMaskCv.getContext('2d', { willReadFrequently: true });
      }
      const totalW = Math.max(1, ramp.length * gw);
      bmpMaskCv.width = totalW;
      bmpMaskCv.height = gh;
      const g = bmpMaskCtx;
      g.clearRect(0, 0, totalW, gh);
      g.font = `${Math.max(6, Math.round(gh * 0.92))}px ${fontStack(fontName)}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = '#ffffff';
      const py = gh * 0.54;
      for (let i = 0; i < ramp.length; i++) {
        if (ramp[i] !== ' ') g.fillText(ramp[i], (i + 0.5) * gw, py);
      }
      const data = g.getImageData(0, 0, totalW, gh).data;
      const cellPixels = gw * gh;
      bmpMasks = new Uint8Array(ramp.length * cellPixels);
      for (let c = 0; c < ramp.length; c++) {
        const dstBase = c * cellPixels;
        const xOff = c * gw;
        for (let y = 0; y < gh; y++) {
          const srcRow = (y * totalW + xOff) * 4;
          const dstRow = dstBase + y * gw;
          for (let x = 0; x < gw; x++) {
            bmpMasks[dstRow + x] = data[srcRow + x * 4 + 3];
          }
        }
      }
      bmpMaskKey = key;
      bmpGw = gw;
      bmpGh = gh;
      return bmpMasks;
    }

    function paintAsciiBitmap(ctx, W, H, cols, rows, S, isLite) {
      const ramp = Array.from(getRamp(S));
      const len = cols * rows;
      const idx = asciiPlan(pool.adjL, len, ramp, inkLighter(S), pool.asciiIdx);
      const gw = isLite ? 8 : 10;
      const gh = isLite ? 13 : 16;
      const masks = getAsciiGlyphMasks(ramp, S.font, gw, gh);
      const bw = cols * gw;
      const bh = rows * gh;

      if (!asciiOutCv) {
        asciiOutCv = document.createElement('canvas');
        asciiOutCtx = asciiOutCv.getContext('2d');
      }
      if (asciiOutW !== bw || asciiOutH !== bh || !asciiOutImg) {
        asciiOutCv.width = bw;
        asciiOutCv.height = bh;
        asciiOutW = bw;
        asciiOutH = bh;
        asciiOutImg = asciiOutCtx.createImageData(bw, bh);
        asciiOutBuf32 = new Uint32Array(asciiOutImg.data.buffer);
      }

      const bg = hex2(S.sh);
      const bgR = bg[0], bgG = bg[1], bgB = bg[2];
      const bg32 = packRgba32(bgR, bgG, bgB, 255);
      const buf32 = asciiOutBuf32;
      buf32.fill(bg32);

      const li = hex2(S.li);
      const liR = li[0], liG = li[1], liB = li[2];
      const li32 = packRgba32(liR, liG, liB, 255);
      const mix = S.mix / 100;
      const gradInk = !!S.gradInk;
      const uni = !gradInk && mix === 0;
      const lut = pool.lut;
      const adjL = pool.adjL;
      const pR = pool.R, pG = pool.G, pB = pool.B;
      const cellPx = gw * gh;

      for (let j = 0; j < rows; j++) {
        const rowBase = j * cols;
        const dstYBase = j * gh * bw;
        for (let i = 0; i < cols; i++) {
          const p = rowBase + i;
          const k = idx[p];
          const ch = ramp[k];
          if (!ch || ch === ' ') continue;

          let fr = liR, fg = liG, fb = liB, fg32 = li32;
          if (!uni) {
            if (gradInk) {
              const lk = ((adjL[p] * 255) | 0) * 3;
              fr = lut[lk]; fg = lut[lk + 1]; fb = lut[lk + 2];
            }
            if (mix > 0) {
              fr = (fr + (pR[p] - fr) * mix) | 0;
              fg = (fg + (pG[p] - fg) * mix) | 0;
              fb = (fb + (pB[p] - fb) * mix) | 0;
            }
            fg32 = packRgba32(fr, fg, fb, 255);
          }

          const dR = fr - bgR, dG = fg - bgG, dB = fb - bgB;
          let mo = k * cellPx;
          let dstRow = dstYBase + i * gw;
          for (let gy = 0; gy < gh; gy++) {
            for (let gx = 0; gx < gw; gx++) {
              const a = masks[mo++];
              if (a < 20) continue;
              if (a > 235) {
                buf32[dstRow + gx] = fg32;
              } else {
                buf32[dstRow + gx] = packRgba32(
                  bgR + ((dR * a) >> 8),
                  bgG + ((dG * a) >> 8),
                  bgB + ((dB * a) >> 8),
                  255
                );
              }
            }
            dstRow += bw;
          }
        }
      }

      asciiOutCtx.putImageData(asciiOutImg, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(asciiOutCv, 0, 0, W, H);
    }

    function paintAscii(ctx, W, H, cols, rows, S, isLite, fastBitmap) {
      if (fastBitmap) {
        paintAsciiBitmap(ctx, W, H, cols, rows, S, isLite);
        return;
      }
      const ramp = Array.from(getRamp(S));
      const len = cols * rows;
      const idx = asciiPlan(pool.adjL, len, ramp, inkLighter(S), pool.asciiIdx);
      const cw = W / cols;
      const ch = H / rows;
      const mix = S.mix / 100;
      const gradInk = S.gradInk;
      const uni = !gradInk && mix === 0;

      if (uni) {
        const atlas = getAsciiAtlas(ramp, cw, ch, S.font, S.li);
        const aw = atlasCellW;
        const ah = atlasCellH;
        for (let j = 0; j < rows; j++) {
          const rowBase = j * cols;
          const dy = j * ch;
          for (let i = 0; i < cols; i++) {
            const k = idx[rowBase + i];
            const c = ramp[k];
            if (!c || c === ' ') continue;
            ctx.drawImage(atlas, k * aw, 0, aw, ah, i * cw, dy, cw, ch);
          }
        }
        return;
      }

      /* Modo gradiente de tinta o modo lite: 100% GPU atlas sin fillText por celda */
      if (mix === 0 || isLite) {
        const atlas = getAsciiGradAtlas(ramp, cw, ch, S.font, S);
        const aw = gradCellW;
        const ah = gradCellH;
        const adjL = pool.adjL;
        for (let j = 0; j < rows; j++) {
          const rowBase = j * cols;
          const dy = j * ch;
          for (let i = 0; i < cols; i++) {
            const p = rowBase + i;
            const k = idx[p];
            const c = ramp[k];
            if (!c || c === ' ') continue;
            const stop = Math.min(7, (adjL[p] * 8) | 0);
            ctx.drawImage(atlas, k * aw, stop * ah, aw, ah, i * cw, dy, cw, ch);
          }
        }
        return;
      }

      const liRgb = hex2(S.li);
      const lut = pool.lut;
      ctx.font = `${Math.max(5, ch * 0.96)}px ${fontStack(S.font)}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      let lastRgb = -1;
      const yOff = ch * 0.04;
      for (let j = 0; j < rows; j++) {
        const rowBase = j * cols;
        const py = (j + 0.5) * ch + yOff;
        for (let i = 0; i < cols; i++) {
          const p = rowBase + i;
          const c = ramp[idx[p]];
          if (!c || c === ' ') continue;
          const rgb = computeCellRgb(pool, p, lut, liRgb, gradInk, mix);
          if (rgb !== lastRgb) {
            lastRgb = rgb;
            ctx.fillStyle = `rgb(${(rgb >> 16) & 255},${(rgb >> 8) & 255},${rgb & 255})`;
          }
          ctx.fillText(c, (i + 0.5) * cw, py);
        }
      }
    }

    function paintHalftone(ctx, W, H, cols, rows, S, isLite) {
      const cs = W / cols;
      const th = (S.rot * Math.PI) / 180;
      const co = Math.cos(th);
      const si = Math.sin(th);
      const lighter = inkLighter(S);
      const gain = S.gain / 100;
      const mix = S.mix / 100;
      const gradInk = S.gradInk;
      const uni = !gradInk && mix === 0;
      const liRgb = hex2(S.li);
      const lut = pool.lut;
      const cx = W * 0.5;
      const cy = H * 0.5;
      const nm = Math.ceil((Math.hypot(W, H) * 0.5) / cs) + 1;
      const wLimit = W + cs;
      const hLimit = H + cs;
      const colsOverW = cols / W;
      const rowsOverH = rows / H;

      if (uni) {
        ctx.fillStyle = S.li;
        ctx.beginPath();
        for (let j = -nm; j <= nm; j++) {
          const ly = j * cs;
          const baseX = cx - ly * si;
          const baseY = cy + ly * co;
          for (let i = -nm; i <= nm; i++) {
            const lx = i * cs;
            const x = baseX + lx * co;
            const y = baseY + lx * si;
            if (x < -cs || y < -cs || x > wLimit || y > hLimit) continue;
            const gx = clamp((x * colsOverW) | 0, 0, cols - 1);
            const gy = clamp((y * rowsOverH) | 0, 0, rows - 1);
            const p = gy * cols + gx;
            const d = lighter ? pool.adjL[p] : 1 - pool.adjL[p];
            if (d < 0.03) continue;
            addShape(ctx, S.shape, x, y, cs, d, gain, th);
          }
        }
        ctx.fill();
        return;
      }

      /* Agrupado por lotes de color: reduce cientos de ctx.fill() a <= 12 pasadas */
      if (mix === 0 || isLite) {
        const stops = 10;
        const buckets = Array.from({ length: stops }, () => []);
        for (let j = -nm; j <= nm; j++) {
          const ly = j * cs;
          const baseX = cx - ly * si;
          const baseY = cy + ly * co;
          for (let i = -nm; i <= nm; i++) {
            const lx = i * cs;
            const x = baseX + lx * co;
            const y = baseY + lx * si;
            if (x < -cs || y < -cs || x > wLimit || y > hLimit) continue;
            const gx = clamp((x * colsOverW) | 0, 0, cols - 1);
            const gy = clamp((y * rowsOverH) | 0, 0, rows - 1);
            const p = gy * cols + gx;
            const d = lighter ? pool.adjL[p] : 1 - pool.adjL[p];
            if (d < 0.03) continue;
            const bi = Math.min(stops - 1, (pool.adjL[p] * stops) | 0);
            buckets[bi].push(x, y, d);
          }
        }
        for (let b = 0; b < stops; b++) {
          const pts = buckets[b];
          if (!pts.length) continue;
          const k = Math.round((b / (stops - 1)) * 255) * 3;
          ctx.fillStyle = `rgb(${lut[k]},${lut[k + 1]},${lut[k + 2]})`;
          ctx.beginPath();
          for (let m = 0; m < pts.length; m += 3) {
            addShape(ctx, S.shape, pts[m], pts[m + 1], cs, pts[m + 2], gain, th);
          }
          ctx.fill();
        }
        return;
      }

      const map = new Map();
      for (let j = -nm; j <= nm; j++) {
        const ly = j * cs;
        const baseX = cx - ly * si;
        const baseY = cy + ly * co;
        for (let i = -nm; i <= nm; i++) {
          const lx = i * cs;
          const x = baseX + lx * co;
          const y = baseY + lx * si;
          if (x < -cs || y < -cs || x > wLimit || y > hLimit) continue;
          const gx = clamp((x * colsOverW) | 0, 0, cols - 1);
          const gy = clamp((y * rowsOverH) | 0, 0, rows - 1);
          const p = gy * cols + gx;
          const d = lighter ? pool.adjL[p] : 1 - pool.adjL[p];
          if (d < 0.03) continue;
          const raw = computeCellRgb(pool, p, lut, liRgb, gradInk, mix);
          const rgb = (((raw >> 16) & 224) << 16) | (((raw >> 8) & 224) << 8) | (raw & 224);
          let arr = map.get(rgb);
          if (!arr) { arr = []; map.set(rgb, arr); }
          arr.push(x, y, d);
        }
      }
      for (const [rgb, pts] of map.entries()) {
        ctx.fillStyle = `rgb(${(rgb >> 16) & 255},${(rgb >> 8) & 255},${rgb & 255})`;
        ctx.beginPath();
        for (let m = 0; m < pts.length; m += 3) {
          addShape(ctx, S.shape, pts[m], pts[m + 1], cs, pts[m + 2], gain, th);
        }
        ctx.fill();
      }
    }

    function applyOverlays(ctx, W, H, S, srcCanvas, skipGlow = false) {
      /* Glow GPU por submuestreo bilineal: elimina ctx.filter (hasta 30x más liviano en móvil/Safari) */
      if (S.glow > 0 && srcCanvas && !skipGlow) {
        const gw = Math.max(48, Math.min(200, Math.round(W / 8)));
        const gh = Math.max(27, Math.min(200, Math.round(H / 8)));
        if (!glowCv) {
          glowCv = document.createElement('canvas');
          glowCtx = glowCv.getContext('2d');
          glowCv2 = document.createElement('canvas');
          glowCtx2 = glowCv2.getContext('2d');
        }
        if (glowCv.width !== gw || glowCv.height !== gh) {
          glowCv.width = gw;
          glowCv.height = gh;
          glowCv2.width = Math.max(24, gw >> 1);
          glowCv2.height = Math.max(16, gh >> 1);
        }
        glowCtx.clearRect(0, 0, gw, gh);
        glowCtx.imageSmoothingEnabled = true;
        glowCtx.drawImage(srcCanvas, 0, 0, gw, gh);

        let bloomSrc = glowCv;
        if (S.glow >= 35) {
          glowCtx2.clearRect(0, 0, glowCv2.width, glowCv2.height);
          glowCtx2.imageSmoothingEnabled = true;
          glowCtx2.drawImage(glowCv, 0, 0, glowCv2.width, glowCv2.height);
          bloomSrc = glowCv2;
        }
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = (S.glow / 100) * 0.62;
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(bloomSrc, 0, 0, W, H);
        ctx.restore();
      }
      if (S.scan > 0) {
        const p = Math.max(2, Math.round(W / 320));
        ctx.fillStyle = getScanPattern(ctx, p, S.scan);
        ctx.fillRect(0, 0, W, H);
      }
      if (S.grain > 0) {
        const tile = getNoiseTile();
        if (!grainPat || grainPatCtx !== ctx) {
          grainPat = ctx.createPattern(tile, 'repeat');
          grainPatCtx = ctx;
        }
        const k = Math.max(1, W / 900);
        ctx.save();
        ctx.globalCompositeOperation = 'overlay';
        ctx.globalAlpha = (S.grain / 100) * 0.6;
        ctx.scale(k, k);
        ctx.fillStyle = grainPat;
        ctx.fillRect(0, 0, W / k + 1, H / k + 1);
        ctx.restore();
      }
      if (S.vig > 0) {
        ctx.drawImage(getVignetteCanvas(S.vig), 0, 0, W, H);
      }
    }

    function render(dstCtx, srcCanvas, W, H, S, colScale = 1, skipGlow = false, isLite = false, fastLive = false) {
      const prepared = prepareSource(srcCanvas, W, H, S);
      const mode = S.postMode || 'direct';
      const needsRaster =
        mode !== 'direct' || S.paletteOn || hasToneOrDetailFilter(S);

      if (!needsRaster) {
        if (prepared !== srcCanvas) {
          dstCtx.globalCompositeOperation = 'source-over';
          dstCtx.globalAlpha = 1;
          dstCtx.fillStyle = S.usePaletteBg ? S.sh : S.bgColor || '#000000';
          dstCtx.fillRect(0, 0, W, H);
          dstCtx.drawImage(prepared, 0, 0, W, H);
        }
        applyOverlays(dstCtx, W, H, S, prepared, skipGlow);
        return;
      }

      const maxCols = isLite
        ? { direct: 120, dither: 136, ascii: 52, halftone: 46 }[mode]
        : { direct: 200, dither: 360, ascii: 180, halftone: 160 }[mode];
      const rawCols =
        mode === 'direct'
          ? Math.min(maxCols, Math.max(64, Math.round(W * 0.28 * colScale)))
          : Math.min(maxCols, Math.round((S.cols[mode] || 120) * colScale));
      const cols = clamp(rawCols, 16, 900);
      const a = mode === 'ascii' ? ASPECT : 1;
      const rows = Math.max(1, Math.round((cols * H) / W / a));

      sample(prepared, cols, rows);
      const effS = isLite && S.blur > 2 ? { ...S, blur: 2 } : S;
      adjustLuminance(pool.baseL, pool.adjL, cols, rows, effS, pool);
      buildLut(S, pool.lut, pool.lut32);

      dstCtx.globalCompositeOperation = 'source-over';
      dstCtx.globalAlpha = 1;
      dstCtx.fillStyle = mode === 'direct' && !S.paletteOn ? (S.bgColor || '#000000') : S.sh;
      dstCtx.fillRect(0, 0, W, H);

      if (mode === 'dither') paintDither(dstCtx, W, H, cols, rows, S);
      else if (mode === 'ascii') paintAscii(dstCtx, W, H, cols, rows, S, isLite, fastLive);
      else if (mode === 'halftone') paintHalftone(dstCtx, W, H, cols, rows, S, isLite);
      else paintDirectTone(dstCtx, W, H, cols, rows, S);

      applyOverlays(dstCtx, W, H, S, dstCtx.canvas, skipGlow);
    }

    function exportAsciiText(srcCanvas, W, H, S) {
      const cols = clamp(S.cols.ascii || 88, 24, 240);
      const rows = Math.max(1, Math.round((cols * H) / W / ASPECT));
      const prepared = prepareSource(srcCanvas, W, H, S);
      const len = sample(prepared, cols, rows);
      adjustLuminance(pool.baseL, pool.adjL, cols, rows, S, pool);
      const ramp = Array.from(getRamp(S));
      const idx = asciiPlan(pool.adjL, len, ramp, inkLighter(S), pool.asciiIdx);
      const lines = [];
      for (let j = 0; j < rows; j++) {
        let line = '';
        for (let i = 0; i < cols; i++) {
          line += ramp[idx[j * cols + i]] || ' ';
        }
        lines.push(line.replace(/\s+$/, ''));
      }
      return { cols, rows, text: lines.join('\n') };
    }

    return { render, exportAsciiText, pool };
  }

  const api = {
    ASPECT,
    COLS,
    PALETTES,
    RAMPS,
    DITHER_ALGOS,
    HALFTONE_SHAPES,
    SYMMETRIES,
    FONTS,
    EXPORT_SIZES,
    DEFAULTS,
    createPostState,
    sanitizeHex,
    sanitizeRamp,
    hex2,
    lum,
    boxBlur,
    sobel,
    createBufferPool,
    ensurePoolCapacity,
    adjustLuminance,
    buildLut,
    ditherQ,
    asciiPlan,
    getRamp,
    fontStack,
    inkLighter,
    hasToneOrDetailFilter,
    createRenderer,
  };

  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SynthPostFX = api;
})(this);
