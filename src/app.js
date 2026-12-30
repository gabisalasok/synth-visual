(() => {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;

  const PostFX = window.SynthPostFX;
  const { PRESETS } = window.SynthPresets;
  const { setButtonIcon, createKnob } = window.SynthUI;
  const Sec = window.SynthSecurity;

  /* ---------- modelo ---------- */
  const PARAMS = [
    { id: 'density', name: 'DENS', full: 'Densidad', min: 5, max: 100, def: 50 },
    { id: 'speed', name: 'SPEED', full: 'Velocidad', min: 0, max: 100, def: 35 },
    { id: 'distort', name: 'DIST', full: 'Distorsión', min: 0, max: 100, def: 45 },
    { id: 'rotation', name: 'ROT', full: 'Rotación', min: -100, max: 100, def: 0 },
    { id: 'scale', name: 'SIZE', full: 'Tamaño', min: 8, max: 48, def: 22 },
    { id: 'pulse', name: 'PULSE', full: 'Pulso', min: 0, max: 100, def: 25 },
    { id: 'hue', name: 'HUE', full: 'Matiz', min: 0, max: 360, def: 140 },
    { id: 'cycle', name: 'CYCLE', full: 'Ciclo de color', min: 0, max: 100, def: 20 },
    { id: 'trail', name: 'TRAIL', full: 'Estela', min: 0, max: 92, def: 55 },
    { id: 'chaos', name: 'CHAOS', full: 'Caos', min: 0, max: 100, def: 0 },
    { id: 'opacity', name: 'MIX', full: 'Mezcla', min: 0, max: 100, def: 100 },
  ];
  const PM = Object.fromEntries(PARAMS.map((p) => [p.id, p]));
  const EFFECTS = [
    'flow', 'tunnel', 'spiral', 'fractal', 'particle', 'wave', 'kaleido', 'grid',
    'orbit', 'plasma', 'matrix', 'mandala', 'vortex', 'lissa', 'terrain', 'ripple',
  ];
  const FXNAME = {
    flow: 'FLOW', tunnel: 'TUNNEL', spiral: 'SPIRAL', fractal: 'FRACTAL',
    particle: 'PARTICLE', wave: 'WAVE', kaleido: 'KALEIDO', grid: 'GRID',
    orbit: 'ORBIT', plasma: 'PLASMA', matrix: 'MATRIX', mandala: 'MANDALA',
    vortex: 'VORTEX', lissa: 'LISSAJOUS', terrain: 'TERRAIN', ripple: 'RIPPLE',
  };
  const BLENDS = [
    ['lighter', 'ADD'], ['screen', 'SCREEN'], ['source-over', 'NORMAL'],
    ['difference', 'DIFF'], ['exclusion', 'EXCL'], ['overlay', 'OVERLAY'],
  ];
  const SHAPES = ['sine', 'tri', 'square', 'saw', 'rand'];
  const COLORS = ['#2fb35a', '#e53935', '#0a84ff', '#e89b1c'];
  const CHARSETS = {
    BLOQUES: '█▓▒░●○◆◇■□+x*·',
    BINARIO: '01',
    ASCII: 'OMNIESFERA 2026 ~#@&%+=/',
    SÍMBOLOS: '+-*/=<>{}[]()|\\^~#@&%$',
  };

  /* ---------- detección de dispositivo lite / móvil ---------- */
  function detectLiteDevice() {
    const coarse = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
    const ua = (navigator && navigator.userAgent) || '';
    const mobileUA = /Android|iPhone|iPad|iPod|Mobile|Opera Mini|IEMobile/i.test(ua);
    const vw = window.innerWidth || 1280;
    return mobileUA || coarse || vw <= 768;
  }
  let liteManual = null;
  let isLiteDevice = detectLiteDevice();
  function isLiteActive() {
    return liteManual !== null ? liteManual : isLiteDevice;
  }

  let layers = [];
  let lfos = [];
  let post = PostFX.createPostState();
  let sel = 0;
  let selLfo = 0;
  let currentPreset = 'Respiración';
  let dur = 30;
  let mode = 'linear';
  let snapOn = false;
  let playing = false;
  let rec = false;
  let loop = false;
  let time = 0;
  let fps = isLiteDevice ? 30 : 60;
  const touch = new Set();
  let GL = [];
  let GN = 1;
  let dataStr = '';
  let undoState = null;

  function defaults() {
    const o = {};
    PARAMS.forEach((p) => { o[p.id] = p.def; });
    return o;
  }
  function mkLayer(i) {
    return {
      i,
      color: COLORS[i],
      on: i < 2,
      effect: EFFECTS[(i * 3) % EFFECTS.length],
      blend: 'lighter',
      params: defaults(),
      eff: defaults(),
      auto: {},
      fx: [],
      t: Math.random() * 20,
      hp: 0,
      rot: 0,
      cv: null,
      cx: null,
    };
  }
  function mkLfo() {
    return { on: false, shape: 'sine', rate: 0.2, depth: 40, target: '0|distort', ph: 0, sh: 0, val: 0 };
  }

  /* ---------- fuente de datos ---------- */
  function parseData(str) {
    dataStr = Sec ? Sec.sanitizeDataStr(str, CHARSETS.BLOQUES) : String(str || '').slice(0, 256);
    let g;
    const toks = dataStr.trim().split(/[\s,;]+/).filter(Boolean);
    if (toks.length >= 2 && toks.every((t) => /^\d{1,5}$/.test(t))) {
      g = toks.map((n) => String.fromCodePoint(clamp(+n, 33, 65535)));
    } else {
      g = Array.from(dataStr).filter((ch) => !/\s/.test(ch));
    }
    GL = g.length ? g : Array.from(CHARSETS.BLOQUES);
    GN = GL.length;
  }

  /* ---------- render (WebGL1 GPU primario + respaldo Canvas 2D) ---------- */
  const stageWrap = $('#stageWrap');
  const stageEl = $('#stage');
  const cv = $('#cv');
  const webgl = window.SynthWebGL ? window.SynthWebGL.create(cv) : null;
  const ctx = webgl ? null : cv.getContext('2d', { alpha: false });
  const masterCv = document.createElement('canvas');
  const masterCtx = masterCv.getContext('2d', { alpha: false });
  const postCv = document.createElement('canvas');
  const postCtx = postCv.getContext('2d', { alpha: false });
  const postRenderer = PostFX.createRenderer();
  const exportPostRenderer = PostFX.createRenderer();
  let activeWebGL = null;

  let W = isLiteDevice ? 640 : 1920;
  let H = isLiteDevice ? 360 : 1080;
  let stageModeLabel = isLiteDevice ? 'LITE' : '1080P';
  let isExpanded = false;
  let isFull = false;
  let moreControlsOpen = false;

  function isCompactMobileUI() {
    return isLiteDevice && !moreControlsOpen;
  }

  /* 4 niveles discretos de calidad con histéresis: evita realocar canvases cuadro a cuadro */
  const QUALITY_TIERS = [
    { res: 1.0, detail: 1.0, post: 1.0, glow: true },
    { res: 0.78, detail: 0.78, post: 0.78, glow: true },
    { res: 0.60, detail: 0.58, post: 0.60, glow: false },
    { res: 0.44, detail: 0.42, post: 0.44, glow: false },
  ];
  let govTier = 0;
  let paceDiv = 1;
  let lastTierChange = 0;

  function getStageDisplayInfo() {
    isLiteDevice = detectLiteDevice();
    const lite = isLiteActive();
    const nativeFull = document.fullscreenElement === stageWrap;
    const browserFull = isExpanded || isFull;
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    const vw = Math.max(1, window.innerWidth || stageEl.clientWidth || 1280);
    const vh = Math.max(1, window.innerHeight || stageEl.clientHeight || 720);

    if (lite) {
      if (nativeFull || browserFull) {
        const longMax = webgl ? 960 : 720;
        const aspect = vw / vh;
        const w = aspect >= 1 ? longMax : clamp(Math.round(longMax * aspect), 360, longMax);
        const h = aspect >= 1 ? clamp(Math.round(longMax / aspect), 360, longMax) : longMax;
        return { w, h, mode: nativeFull ? 'FULL GPU' : 'MÓVIL FULL' };
      }
      if (webgl) {
        const boxW = Math.max(320, stageEl.clientWidth || vw);
        const w = clamp(Math.round((boxW * dpr) / 2) * 2, 540, 864);
        const h = Math.round((w * 9) / 16 / 2) * 2;
        return { w, h, mode: 'MÓVIL GPU' };
      }
      return { w: 640, h: 360, mode: 'MÓVIL LITE' };
    }

    if (nativeFull) {
      const aspect = vw / vh;
      const w = clamp(aspect >= 1 ? 1920 : Math.round(1920 * aspect), 1080, 1920);
      const h = clamp(aspect >= 1 ? Math.round(1920 / aspect) : 1920, 640, 1920);
      return { w, h, mode: 'FULLSCREEN' };
    }
    if (browserFull) {
      const aspect = vw / vh;
      const w = clamp(aspect >= 1 ? 1920 : Math.round(1920 * aspect), 1080, 1920);
      const h = clamp(aspect >= 1 ? Math.round(1920 / aspect) : 1920, 640, 1920);
      return { w, h, mode: 'NAVEGADOR' };
    }
    return { w: 1920, h: 1080, mode: '1080P' };
  }

  let fpsManual = false;
  function syncLiteUI() {
    const lite = isLiteActive();
    const b = $('#bLite');
    if (b) {
      b.classList.toggle('on', lite);
      b.setAttribute('aria-pressed', String(lite));
    }
  }
  function fit() {
    const prevLite = isLiteActive();
    const info = getStageDisplayInfo();
    const nextLite = isLiteActive();
    stageModeLabel = info.mode;
    if (prevLite !== nextLite && !fpsManual) {
      fps = nextLite ? 30 : 60;
      $$('#fpsSeg button').forEach((x) => x.classList.toggle('on', +x.dataset.fps === fps));
    }
    syncLiteUI();
    if (W !== info.w || H !== info.h || cv.width !== info.w || cv.height !== info.h) {
      W = info.w;
      H = info.h;
      cv.width = W;
      cv.height = H;
    }
  }
  new ResizeObserver(fit).observe(stageEl);
  window.addEventListener('resize', fit);

  function seededPrng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ---------- ATLAS GPU DE GLIFOS (0 fillText por cuadro en vivo) ---------- */
  const HUE_BUCKETS = 24;
  const BRIGHT_ROW = HUE_BUCKETS;
  let synthAtlasCv = null;
  let synthAtlasCtx = null;
  let synthAtlasKey = '';
  let synthAtlasCell = 36;
  let glyphToCol = new Int16Array(0);
  let synthAtlasReady = false;

  function ensureSynthAtlas(glyphs, fontStackStr, cellPx) {
    const uniq = [];
    const map = new Map();
    const n = glyphs.length;
    if (glyphToCol.length !== n) glyphToCol = new Int16Array(n);
    for (let i = 0; i < n; i++) {
      const ch = glyphs[i];
      let col = map.get(ch);
      if (col === undefined) {
        if (uniq.length >= 48) {
          col = i % uniq.length;
        } else {
          col = uniq.length;
          uniq.push(ch);
          map.set(ch, col);
        }
      }
      glyphToCol[i] = col;
    }

    const key = `${uniq.join('')}|${fontStackStr}|${cellPx}`;
    if (synthAtlasKey === key && synthAtlasCv) {
      synthAtlasReady = true;
      return synthAtlasCv;
    }
    if (!synthAtlasCv) {
      synthAtlasCv = document.createElement('canvas');
      synthAtlasCtx = synthAtlasCv.getContext('2d');
    }
    const cols = Math.max(1, uniq.length);
    const rows = HUE_BUCKETS + 1;
    synthAtlasCv.width = cols * cellPx;
    synthAtlasCv.height = rows * cellPx;
    synthAtlasCell = cellPx;

    const g = synthAtlasCtx;
    g.clearRect(0, 0, synthAtlasCv.width, synthAtlasCv.height);
    g.font = `600 ${Math.round(cellPx * 0.84)}px ${fontStackStr}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';

    for (let r = 0; r < rows; r++) {
      g.fillStyle = r === BRIGHT_ROW ? '#ffffff' : `hsl(${r * (360 / HUE_BUCKETS)},90%,62%)`;
      const py = (r + 0.52) * cellPx;
      for (let c = 0; c < cols; c++) {
        g.fillText(uniq[c], (c + 0.5) * cellPx, py);
      }
    }
    synthAtlasKey = key;
    synthAtlasReady = true;
    return synthAtlasCv;
  }

  let R, T, D, DI, PU, SZ, HB, CH, CX, CY, LROT, cL, curSize, activeFont;
  let PX_SCALE = 1;
  let activePrng = Math.random;
  let activeGL = GL;
  let activeGN = GN;
  let useVectorText = false;
  let fxDensityScale = 1;
  let maxFieldCells = 1100;
  let activeLayerCount = 2;
  let lastAlphaQ = -1;

  function pick(i) { return activeGL[((i | 0) % activeGN + activeGN) % activeGN]; }
  function put(i, x, y, s, h, l, a) {
    if (a < 0.04) return;
    if (CH > 0) {
      x += (activePrng() - 0.5) * CH;
      y += (activePrng() - 0.5) * CH;
    }
    const drawSz = s * PX_SCALE;
    if (drawSz < 2) return;
    /* Descarte rápido fuera de pantalla (incluye margen para rotación) */
    const pad = Math.abs(LROT) > 0.001 ? Math.max(W, H) * 0.35 + drawSz : drawSz;
    if (x < -pad || x > W + pad || y < -pad || y > H + pad) return;

    /* Ruta GPU WebGL: 1 escritura a Float32Array sin Canvas 2D ni strings */
    if (activeWebGL) {
      activeWebGL.pushGlyph(i, x, y, drawSz, HB + h, l, a);
      return;
    }

    if (!useVectorText && synthAtlasReady) {
      const idx = ((i | 0) % activeGN + activeGN) % activeGN;
      const col = glyphToCol[idx];
      const row = l >= 78 ? BRIGHT_ROW : (((((HB + h) % 360) + 360) % 360) * (HUE_BUCKETS / 360)) | 0;
      const lumMod = l >= 78 ? 1 : 0.56 + 0.44 * clamp((l - 18) / 68, 0, 1);
      const aq = clamp((a * lumMod * 20) | 0, 1, 20);
      if (aq !== lastAlphaQ) {
        cL.globalAlpha = aq * 0.05;
        lastAlphaQ = aq;
      }
      const box = drawSz * (PX_SCALE < 0.65 ? 1.48 : 1.28);
      const half = box * 0.5;
      const cell = synthAtlasCell;
      cL.drawImage(synthAtlasCv, col * cell, row * cell, cell, cell, x - half, y - half, box, box);
      return;
    }

    const sz = Math.max(6, Math.round(drawSz / 2) * 2);
    if (sz !== curSize) {
      cL.font = sz + 'px ' + activeFont;
      curSize = sz;
    }
    const hh = (((HB + h) % 360) + 360) % 360;
    cL.fillStyle = `hsla(${hh | 0},88%,${clamp(l, 18, 92) | 0}%,${(clamp(a, 0, 1) * 100 | 0) / 100})`;
    cL.fillText(pick(i), x, y);
  }
  function field(cell, fn) {
    const rot = Math.abs(LROT) > 0.001;
    const px = rot ? (Math.hypot(W, H) - W) / 2 : 0;
    const py = rot ? (Math.hypot(W, H) - H) / 2 : 0;
    let c = (cell / Math.max(0.45, Math.sqrt(fxDensityScale))) * PX_SCALE;
    const cap = maxFieldCells;
    while (((W + 2 * px) / c) * ((H + 2 * py) / c) > cap) c *= 1.15;
    const i0 = Math.floor(-px / c), i1 = Math.ceil((W + px) / c);
    const j0 = Math.floor(-py / c), j1 = Math.ceil((H + py) / c);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) fn(i, j, i * c, j * c);
  }
  const sp = (v) => SZ * (1 + Math.sin(v) * PU * 0.5);
  const hash = (n) => {
    const x = Math.sin(n * 12.9898) * 43758.5453;
    return x - Math.floor(x);
  };

  const FX = {
    flow() {
      const d = DI * PX_SCALE;
      field(lerp(76, 22, D), (i, j, x, y) => {
        put(i + j + (T * 3 | 0), x + Math.sin(j * 0.35 + T) * d * 0.7, y + Math.cos(i * 0.3 + T * 1.1) * d * 0.7, sp(T * 2 + i + j), i * 4 + j * 4, 52 + Math.sin(T + i * 0.3) * 18, 1);
      });
    },
    tunnel() {
      const rings = isLiteActive() && !useVectorText ? 10 : 14;
      const n = Math.max(6, Math.round((6 + D * 18) * fxDensityScale));
      const maxR = Math.hypot(W, H) * 0.5, d = DI * PX_SCALE;
      for (let k = 0; k < rings; k++) {
        const z = (k / rings + T * 0.12) % 1, r = z * z * maxR * 0.9 + 8 * PX_SCALE;
        for (let j = 0; j < n; j++) {
          const a = (j / n) * TAU + k * 0.3 + T * 0.2, w = Math.sin(a * 3 + T * 2) * d * 0.5 * z;
          put(k + j, CX + Math.cos(a) * (r + w), CY + Math.sin(a) * (r + w), SZ * (0.35 + z * 1.3) * (1 + Math.sin(T * 3 + j) * PU * 0.4), z * 200 + k * 5, 38 + z * 32, clamp(z * 1.6, 0, 1));
        }
      }
    },
    spiral() {
      const N = Math.max(48, Math.round((68 + D * 360) * fxDensityScale));
      const R0 = Math.min(W, H) * 0.5, d = DI * PX_SCALE;
      for (let i = 0; i < N; i++) {
        const p = i / N, a = p * TAU * 5 + T, r = p * R0 + Math.sin(T * 2 + p * 9) * d * 0.5;
        put(i + (T * 4 | 0), CX + Math.cos(a) * r, CY + Math.sin(a) * r, SZ * (0.4 + p * 0.9) * (1 + Math.sin(T * 3 - p * 12) * PU * 0.5), p * 300, 50 + p * 20, 1 - p * 0.4);
      }
    },
    fractal() {
      let depth = D < 0.5 ? 4 : 5;
      if (!useVectorText) {
        const lite = isLiteActive();
        if (lite && activeLayerCount >= 4 && govTier >= 2) depth = 3;
        else if (lite || activeLayerCount >= 3 || govTier >= 1) depth = 4;
      }
      const spread = 0.45 + (DI / 100) * 1.1, len0 = Math.min(W, H) * 0.13;
      const rec_ = (x, y, len, ang, dp) => {
        if (dp === 0) return;
        const ex = x + Math.cos(ang) * len, ey = y + Math.sin(ang) * len;
        put(dp + (T * 4 | 0), ex, ey, SZ * (0.4 + dp * 0.12) * (1 + Math.sin(T * 2 + dp) * PU * 0.4), dp * 50 + ang * 20, 45 + dp * 8, 1);
        for (let k = -1; k <= 1; k++) rec_(ex, ey, len * 0.56, ang + k * spread + Math.sin(T + dp) * 0.12, dp - 1);
      };
      for (let a = 0; a < 6; a++) rec_(CX, CY, len0 * (1 + Math.sin(T) * 0.15), (a / 6) * TAU + T * 0.15, depth);
    },
    particle() {
      const N = Math.max(48, Math.round((68 + D * 360) * fxDensityScale));
      const R0 = Math.min(W, H) * 0.62;
      for (let i = 0; i < N; i++) {
        const life = (T * 0.18 + i * 0.61803) % 1, a = i * 2.39996 + T * 0.15 + Math.sin(T * 0.7 + i) * DI * 0.004, r = life * R0;
        put(i, CX + Math.cos(a) * r, CY + Math.sin(a) * r, SZ * (0.4 + life * 0.9) * (1 + Math.sin(T * 3 + i) * PU * 0.5), i * 3 + life * 120, 45 + life * 30, 1 - life);
      }
    },
    wave() {
      const d = DI * PX_SCALE;
      field(lerp(70, 24, D), (i, j, x, y) => {
        const w1 = Math.sin(i * 0.35 + T * 2) * d * 0.6, w2 = Math.cos(j * 0.3 + T * 2.6) * d * 0.4, w3 = Math.sin((i + j) * 0.15 + T) * d * 0.3;
        put(i * j + (T * 5 | 0), x + w3 * 0.5, y + w1 + w2, sp(T + i + j), (w1 + w2) * 2 / PX_SCALE + i * 2, 50 + ((w1 + w2) / PX_SCALE) * 0.2, 1);
      });
    },
    kaleido() {
      const segs = isLiteActive() && !useVectorText && activeLayerCount >= 3 ? 6 : 8;
      const wedge = TAU / segs;
      const n = Math.max(8, Math.round((12 + D * 42) * fxDensityScale));
      const R0 = Math.min(W, H) * 0.48, d = DI * PX_SCALE;
      for (let i = 0; i < n; i++) {
        const p = i / n, th = p * TAU * 1.5 + T * 0.3, a = Math.abs(((th % wedge) + wedge) % wedge - wedge / 2), r = R0 * (0.12 + p * 0.88) + Math.sin(T * 1.3 + p * 8) * d * 0.6;
        for (let k = 0; k < segs; k++) for (let s = -1; s <= 1; s += 2) {
          const an = k * wedge + a * s;
          put(i + k, CX + Math.cos(an) * r, CY + Math.sin(an) * r, sp(T * 2 + i * 0.4), k * 45 + p * 90, 52 + p * 14, 1);
        }
      }
    },
    grid() {
      const dScale = DI * PX_SCALE;
      field(lerp(72, 24, D), (i, j, x, y) => {
        const dx = x - CX, dy = y - CY, rawDist = Math.hypot(dx, dy) || 1;
        const d = rawDist / PX_SCALE, push = Math.sin(d * 0.018 - T * 2) * dScale * 0.55;
        put((d / 22 | 0) + (T * 3 | 0), x + (dx / rawDist) * push, y + (dy / rawDist) * push, SZ * (1 + Math.sin(d * 0.02 - T * 2) * PU * 0.5), d * 0.35, 50 + Math.sin(d * 0.02 - T * 2) * 16, 1);
      });
    },
    orbit() {
      const base = Math.min(W, H) * 0.06, d = DI * PX_SCALE;
      const rings = isLiteActive() && !useVectorText && activeLayerCount >= 3 ? 5 : 7;
      for (let o = 0; o < rings; o++) {
        const n = Math.max(5, Math.round((6 + D * 18 + o * 2) * fxDensityScale)), r = base * (o + 1.2) + Math.sin(T + o) * d * 0.4, dir = o % 2 ? 1 : -1;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU + T * dir * (0.5 + o * 0.12);
          put(i + o, CX + Math.cos(a) * r, CY + Math.sin(a) * r, SZ * (0.7 + Math.sin(T * 2 + o + i) * PU * 0.5), o * 40, 55, 1);
        }
      }
    },
    plasma() {
      const cell = lerp(46, 20, D), d = DI * PX_SCALE;
      const invCell = 1 / (cell * PX_SCALE);
      field(cell, (i, j, x, y) => {
        const v = Math.sin(i * 0.18 + T) + Math.sin(j * 0.16 + T * 0.7) + Math.sin((i + j) * 0.12 + T * 1.3) + Math.sin(Math.hypot(i - CX * invCell, j - CY * invCell) * 0.22 - T);
        put(Math.floor((v + 4) * 1.75), x + v * d * 0.12, y + v * d * 0.12, SZ * (1 + v * 0.12 * PU * 2), (v + 4) * 45, 35 + (v + 4) * 7, 1);
      });
    },
    matrix() {
      const cw = (lerp(46, 20, D) / Math.max(0.5, Math.sqrt(fxDensityScale))) * PX_SCALE;
      const cols = Math.min(isLiteActive() && !useVectorText ? 34 : 68, Math.ceil(W / cw) + 1);
      const len = Math.max(5, Math.round((7 + D * 10) * fxDensityScale)), d = DI * PX_SCALE;
      for (let c = 0; c < cols; c++) {
        const h = hash(c + 1), head = (T * (120 + h * 160) * PX_SCALE + h * H * 5) % (H + len * cw), x = c * cw + Math.sin(T + c) * d * 0.15;
        for (let k = 0; k < len; k++) {
          const y = head - k * cw * 0.9;
          if (y < -cw || y > H + cw) continue;
          put(c * 7 + k + (T * (5 + h * 8) | 0), x, y, SZ * (0.8 + PU * 0.3 * Math.sin(T * 3 + c)), c * 2, k === 0 ? 92 : 48, 1 - k / len);
        }
      }
    },
    mandala() {
      const R0 = Math.min(W, H) * 0.48, d = DI * PX_SCALE;
      const rings = isLiteActive() && !useVectorText && activeLayerCount >= 3 ? 6 : 8;
      for (let k = 0; k < rings; k++) {
        const n = Math.max(6, Math.round((8 + k * 4) * (0.48 + D * 0.68) * fxDensityScale));
        const r = (R0 * (k + 1)) / rings + Math.sin(T * 1.5 + k) * d * 0.2;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU + T * 0.25 * (k % 2 ? 1 : -1), w = Math.sin(T * 2 + k + i * 0.7) * d * 0.18;
          put(k + i, CX + Math.cos(a) * (r + w), CY + Math.sin(a) * (r + w), SZ * (1 - k * 0.04) * (1 + Math.sin(T * 3 + i) * PU * 0.4), a * 40 + k * 28, 45 + k * 3, 1);
        }
      }
    },
    vortex() {
      const n = Math.max(16, Math.round((24 + D * 84) * fxDensityScale)), R0 = Math.min(W, H) * 0.55, d = DI * PX_SCALE;
      for (let s = 0; s < 5; s++) {
        for (let i = 0; i < n; i++) {
          const p = i / n, a = p * TAU * 1.4 + (s / 5) * TAU + T * (s % 2 ? -0.8 : 0.8) + p * p * 3, r = Math.pow(p, 1.15) * R0 + Math.sin(T * 2 + s + p * 10) * d * 0.3;
          put(i + s * 9, CX + Math.cos(a) * r, CY + Math.sin(a) * r, SZ * (0.4 + p * 0.8) * (1 + Math.sin(T * 2 + i * 0.1) * PU * 0.4), p * 360 + s * 72, 50 + p * 18, 1 - p * 0.5);
        }
      }
    },
    lissa() {
      const n = Math.max(36, Math.round((64 + D * 210) * fxDensityScale)), A = W * 0.42, B = H * 0.42;
      for (let c = 0; c < 3; c++) {
        for (let i = 0; i < n; i++) {
          const u = (i / n) * TAU, x = CX + Math.sin(u * (3 + c) + T * 0.6) * A, y = CY + Math.sin(u * (2 + c + DI / 100) + T * 0.4 + c) * B;
          put(i + c, x, y, SZ * (0.9 + Math.sin(u * 3 + T * 3) * PU * 0.4), u * 50 + c * 100, 55, 0.9);
        }
      }
    },
    terrain() {
      const rows = Math.max(10, Math.round(18 * Math.min(1, fxDensityScale + 0.15)));
      const cols = Math.max(8, Math.round((12 + D * 16) * fxDensityScale)), hz = H * 0.32, sc = T * 0.35, idx = Math.floor(sc), fr = sc - idx;
      for (let j = 0; j < rows; j++) {
        const z = (j + fr) / rows, wid = j - idx, base = hz + z * z * (H - hz);
        for (let i = 0; i < cols; i++) {
          const hgt = Math.sin(i * 0.55 + wid * 0.4 + T * 0.3) * 0.6 + Math.sin(i * 0.23 - wid * 0.7) * 0.4;
          put(i + wid, CX + (i / (cols - 1) - 0.5) * W * 1.6 * z, base - hgt * DI * 0.012 * H * z, SZ * (0.3 + z * 1.1), z * 160 + hgt * 40, 35 + z * 38 + hgt * 18, z);
        }
      }
    },
    ripple() {
      const R0 = Math.hypot(W, H) * 0.5, d = DI * PX_SCALE;
      const rings = isLiteActive() && !useVectorText && activeLayerCount >= 3 ? 5 : 7;
      const maxPts = isLiteActive() && !useVectorText ? 36 : 56;
      for (let c = 0; c < 3; c++) {
        const ox = CX + Math.sin(T * 0.4 + c * 2.1) * W * 0.25, oy = CY + Math.cos(T * 0.33 + c * 1.7) * H * 0.25;
        for (let k = 0; k < rings; k++) {
          const life = (k / rings + T * 0.12 + c * 0.3) % 1, r = life * R0 * 0.6;
          const n = clamp(Math.round(((TAU * r) / (lerp(50, 26, D) * PX_SCALE)) * fxDensityScale), 6, maxPts);
          for (let i = 0; i < n; i++) {
            const a = (i / n) * TAU + T * 0.2, rr = r + Math.sin(a * 4 + T * 3) * d * 0.15;
            put(k + i, ox + Math.cos(a) * rr, oy + Math.sin(a) * rr, SZ * (1 + PU * 0.4 * Math.sin(T * 4 + k)), c * 110 + life * 90, 50, 1 - life);
          }
        }
      }
    },
  };

  function layerCanvas(L, cw, ch) {
    if (!L.cv) {
      L.cv = document.createElement('canvas');
      L.cx = L.cv.getContext('2d');
    }
    if (L.cv.width !== cw || L.cv.height !== ch) {
      L.cv.width = cw;
      L.cv.height = ch;
    }
    return L.cx;
  }

  function renderLayer(L, cw = W, ch = H, pxScale = 1, prng = Math.random, clearFirst = false) {
    const prevW = W, prevH = H, prevScale = PX_SCALE, prevPrng = activePrng;
    W = cw; H = ch;
    PX_SCALE = pxScale;
    activePrng = prng;
    activeGL = GL;
    activeGN = GN;
    R = L.eff;
    T = L.t;
    D = R.density / 100;
    DI = R.distort;
    PU = R.pulse / 100;
    SZ = R.scale;
    HB = R.hue + L.hp;
    CH = R.chaos * 0.6 * pxScale;
    CX = W / 2;
    CY = H / 2;
    LROT = L.rot;
    activeFont = PostFX.fontStack(post.font);

    if (!useVectorText) {
      ensureSynthAtlas(activeGL, activeFont, isLiteActive() ? 30 : 40);
    }

    const c = layerCanvas(L, W, H);
    cL = c;
    c.globalAlpha = 1;
    if (clearFirst || R.trail <= 4) {
      c.globalCompositeOperation = 'source-over';
      c.clearRect(0, 0, W, H);
    } else {
      c.globalCompositeOperation = 'destination-out';
      c.fillStyle = 'rgba(0,0,0,' + (1 - R.trail / 100) + ')';
      c.fillRect(0, 0, W, H);
    }
    c.globalCompositeOperation = 'source-over';
    c.save();
    if (Math.abs(L.rot) > 0.001) {
      c.translate(CX, CY);
      c.rotate(L.rot);
      c.translate(-CX, -CY);
    }
    if (useVectorText) {
      c.textAlign = 'center';
      c.textBaseline = 'middle';
    }
    curSize = 0;
    lastAlphaQ = -1;
    FX[L.effect]();
    c.globalAlpha = 1;
    c.restore();
    W = prevW; H = prevH; PX_SCALE = prevScale; activePrng = prevPrng;
  }

  function renderSceneWebGL(cw, ch) {
    const lite = isLiteActive();
    const tier = QUALITY_TIERS[govTier] || QUALITY_TIERS[0];
    let onCount = 0;
    for (let i = 0; i < layers.length; i++) if (layers[i].on) onCount++;
    activeLayerCount = Math.max(1, onCount);

    let activeLfos = 0;
    for (let i = 0; i < lfos.length; i++) if (lfos[i].on) activeLfos++;
    const lfoFactor = activeLfos >= 3 ? 0.92 : 1;
    const layerShare = 1 / Math.pow(activeLayerCount, 0.38);
    const devBase = lite ? 0.68 : 1.0;
    fxDensityScale = clamp(devBase * layerShare * tier.detail * lfoFactor, 0.25, 1.0);
    maxFieldCells = Math.max(
      140,
      Math.round((lite ? 480 : 1200) * layerShare * tier.detail * lfoFactor)
    );

    const fboLongCap = lite ? 560 : 1280;
    const longSide = Math.max(cw, ch) || 1;
    const fboScale = Math.min(1, (fboLongCap * tier.res) / longSide);
    const fw = Math.max(lite ? 256 : 480, Math.round((cw * fboScale) / 2) * 2);
    const fh = Math.max(lite ? 144 : 270, Math.round((ch * fboScale) / 2) * 2);
    const pxScale = Math.min(fw / 1280, fh / 720);

    webgl.ensureSizes(cw, ch, fw, fh);
    webgl.ensureGlyphAtlas(GL, PostFX.fontStack(post.font));

    const prevW = W, prevH = H, prevScale = PX_SCALE, prevPrng = activePrng;
    W = fw; H = fh;
    PX_SCALE = pxScale;
    activePrng = Math.random;
    activeGL = GL;
    activeGN = GN;
    useVectorText = false;
    activeWebGL = webgl;

    for (let i = 0; i < layers.length; i++) {
      const L = layers[i];
      if (!L.on) continue;
      R = L.eff;
      T = L.t;
      D = R.density / 100;
      DI = R.distort;
      PU = R.pulse / 100;
      SZ = R.scale;
      HB = R.hue + L.hp;
      CH = R.chaos * 0.6 * pxScale;
      CX = fw * 0.5;
      CY = fh * 0.5;
      LROT = L.rot;

      webgl.beginLayer(L.i, R.trail, L.rot);
      FX[L.effect]();
      webgl.endLayer();
    }

    activeWebGL = null;
    W = prevW; H = prevH; PX_SCALE = prevScale; activePrng = prevPrng;

    const postColScale = clamp(tier.post * (lite ? 0.85 : 1.0), 0.45, 1.0);
    const skipGlow = !tier.glow;
    webgl.compositeAndPost(layers, post, PostFX, postColScale, skipGlow, lite);
  }

  function renderSceneTo(targetCtx, srcCv, srcCtx, cw, ch) {
    if (webgl && webgl.isReady()) {
      renderSceneWebGL(cw, ch);
      return;
    }
    if (!targetCtx) return;
    const lite = isLiteActive();
    const tier = QUALITY_TIERS[govTier] || QUALITY_TIERS[0];
    let onCount = 0;
    for (let i = 0; i < layers.length; i++) if (layers[i].on) onCount++;
    activeLayerCount = Math.max(1, onCount);

    /* Presupuesto cooperativo: repartir carga equitativamente si conviven L1+L2+L3+L4 + 4 LFOs */
    let activeLfos = 0;
    for (let i = 0; i < lfos.length; i++) if (lfos[i].on) activeLfos++;
    const lfoFactor = activeLfos >= 3 ? 0.9 : 1;
    const layerShare = 1 / Math.pow(activeLayerCount, 0.44);
    const devBase = lite ? 0.56 : 1.0;
    fxDensityScale = clamp(devBase * layerShare * tier.detail * lfoFactor, 0.22, 1.0);
    maxFieldCells = Math.max(
      120,
      Math.round((lite ? 380 : 1000) * layerShare * tier.detail * lfoFactor)
    );

    const needsRaster =
      post.postMode !== 'direct' || post.paletteOn || PostFX.hasToneOrDetailFilter(post);

    /* Si PostFX va a submuestrear (Dither/ASCII/Halftone/Paleta), las capas sintetizadas
       solo necesitan un buffer liviano (~384-512px) — elimina el cuello de botella GPU->CPU
       de getImageData sin perder nada de nitidez en la salida final. */
    let synthW, synthH;
    if (needsRaster) {
      const targetLong = Math.round((lite ? 320 : 480) * tier.res);
      const longSide = Math.max(cw, ch) || 1;
      const sc = Math.min(1, targetLong / longSide);
      synthW = Math.max(192, Math.round((cw * sc) / 2) * 2);
      synthH = Math.max(108, Math.round((ch * sc) / 2) * 2);
    } else {
      const baseWorkScale = lite ? 1.0 : (activeLayerCount >= 3 ? 0.67 : 0.78);
      const workScale = clamp(baseWorkScale * tier.res, 0.34, 1.0);
      const minW = lite ? 256 : 480;
      const minH = lite ? 144 : 270;
      synthW = Math.max(minW, Math.round((cw * workScale) / 2) * 2);
      synthH = Math.max(minH, Math.round((ch * workScale) / 2) * 2);
    }
    const pxScale = Math.min(synthW / 1280, synthH / 720);

    if (srcCv.width !== synthW || srcCv.height !== synthH) {
      srcCv.width = synthW;
      srcCv.height = synthH;
    }
    srcCtx.globalCompositeOperation = 'source-over';
    srcCtx.globalAlpha = 1;
    srcCtx.fillStyle = post.bgColor || '#000000';
    srcCtx.fillRect(0, 0, synthW, synthH);

    useVectorText = false;
    for (let i = 0; i < layers.length; i++) {
      const L = layers[i];
      if (!L.on) continue;
      renderLayer(L, synthW, synthH, pxScale);
      srcCtx.globalAlpha = L.eff.opacity / 100;
      srcCtx.globalCompositeOperation = L.blend;
      srcCtx.drawImage(L.cv, 0, 0);
    }
    srcCtx.globalAlpha = 1;
    srcCtx.globalCompositeOperation = 'source-over';

    /* PostFX corre en un buffer de salida limpio (<= 1280px escritorio, <= 640px móvil) */
    const postScaleCap = lite ? 1.0 : (post.postMode === 'dither' ? 0.5 : 0.67);
    const outScale = clamp(postScaleCap * tier.res, 0.36, 1.0);
    const outW = Math.max(lite ? 256 : 480, Math.round((cw * outScale) / 2) * 2);
    const outH = Math.max(lite ? 144 : 270, Math.round((ch * outScale) / 2) * 2);

    const postColScale = clamp(
      tier.post * (lite ? 0.68 : (activeLayerCount >= 3 ? 0.78 : 0.92)),
      0.32,
      1.0
    );
    const skipGlow = !tier.glow || (lite && activeLayerCount >= 3 && post.postMode !== 'direct');

    if (outW === cw && outH === ch) {
      targetCtx.globalCompositeOperation = 'source-over';
      targetCtx.globalAlpha = 1;
      targetCtx.drawImage(srcCv, 0, 0, cw, ch);
      postRenderer.render(targetCtx, srcCv, cw, ch, post, postColScale, skipGlow, lite, true);
    } else {
      if (postCv.width !== outW || postCv.height !== outH) {
        postCv.width = outW;
        postCv.height = outH;
      }
      postCtx.globalCompositeOperation = 'source-over';
      postCtx.globalAlpha = 1;
      postCtx.drawImage(srcCv, 0, 0, outW, outH);
      postRenderer.render(postCtx, srcCv, outW, outH, post, postColScale, skipGlow, lite, true);
      targetCtx.globalCompositeOperation = 'source-over';
      targetCtx.globalAlpha = 1;
      targetCtx.imageSmoothingEnabled = post.postMode !== 'dither';
      targetCtx.drawImage(postCv, 0, 0, cw, ch);
      targetCtx.imageSmoothingEnabled = true;
    }
  }

  /* ---------- CAPTURA HD EXACTA DIRECTA DESDE CÓDIGO (FRAME CONGELADO) ---------- */
  function createFrozenSnapshot() {
    return {
      refW: Math.max(320, W),
      refH: Math.max(180, H),
      time,
      gl: GL.slice(),
      post: { ...post, cols: { ...post.cols } },
      layers: layers.map((L) => ({
        i: L.i,
        on: L.on,
        effect: L.effect,
        blend: L.blend,
        eff: { ...L.eff },
        t: L.t,
        hp: L.hp,
        rot: L.rot,
      })),
    };
  }

  function renderFrozenHD(snap, ew, eh) {
    const outCv = document.createElement('canvas');
    outCv.width = ew;
    outCv.height = eh;
    const outCtx = outCv.getContext('2d');

    const tmpCv = document.createElement('canvas');
    tmpCv.width = ew;
    tmpCv.height = eh;
    const tmpCtx = tmpCv.getContext('2d');
    tmpCtx.fillStyle = snap.post.bgColor || '#000000';
    tmpCtx.fillRect(0, 0, ew, eh);

    const prevW = W, prevH = H, prevScale = PX_SCALE, prevPrng = activePrng, prevGL = activeGL, prevGN = activeGN;
    const prevVec = useVectorText, prevDens = fxDensityScale, prevMaxCells = maxFieldCells, prevWgl = activeWebGL;
    W = ew;
    H = eh;
    PX_SCALE = Math.min(ew / 1280, eh / 720);
    activeGL = snap.gl;
    activeGN = snap.gl.length || 1;
    activeFont = PostFX.fontStack(snap.post.font);
    useVectorText = true;
    activeWebGL = null;
    fxDensityScale = 1;
    maxFieldCells = 9500;

    const expLayerCv = document.createElement('canvas');
    expLayerCv.width = ew;
    expLayerCv.height = eh;
    const expLayerCtx = expLayerCv.getContext('2d');

    snap.layers.forEach((L) => {
      if (!L.on) return;
      const eff = L.eff;
      const trailSteps = eff.trail > 15 ? 5 : 1;
      expLayerCtx.globalCompositeOperation = 'source-over';
      expLayerCtx.clearRect(0, 0, ew, eh);

      for (let st = trailSteps - 1; st >= 0; st--) {
        const dtBack = st * 0.022;
        if (st < trailSteps - 1) {
          expLayerCtx.globalCompositeOperation = 'destination-out';
          expLayerCtx.fillStyle = 'rgba(0,0,0,' + (1 - eff.trail / 100) + ')';
          expLayerCtx.fillRect(0, 0, ew, eh);
        }
        R = eff;
        T = L.t - dtBack * (eff.speed / 100) * 2.5;
        D = eff.density / 100;
        DI = eff.distort;
        PU = eff.pulse / 100;
        SZ = eff.scale;
        HB = eff.hue + (L.hp - dtBack * eff.cycle * 2.4);
        CH = eff.chaos * 0.6 * PX_SCALE;
        CX = ew / 2;
        CY = eh / 2;
        LROT = L.rot - dtBack * (eff.rotation / 100) * 1.5;
        activePrng = seededPrng((Math.floor(snap.time * 1000) + L.i * 997 + st * 31 + 17) >>> 0);
        cL = expLayerCtx;
        curSize = 0;

        expLayerCtx.globalCompositeOperation = 'source-over';
        expLayerCtx.save();
        expLayerCtx.translate(CX, CY);
        expLayerCtx.rotate(LROT);
        expLayerCtx.translate(-CX, -CY);
        expLayerCtx.textAlign = 'center';
        expLayerCtx.textBaseline = 'middle';
        FX[L.effect]();
        expLayerCtx.restore();
      }

      tmpCtx.globalAlpha = eff.opacity / 100;
      tmpCtx.globalCompositeOperation = L.blend;
      tmpCtx.drawImage(expLayerCv, 0, 0);
    });

    W = prevW; H = prevH; PX_SCALE = prevScale; activePrng = prevPrng; activeGL = prevGL; activeGN = prevGN;
    useVectorText = prevVec; fxDensityScale = prevDens; maxFieldCells = prevMaxCells; activeWebGL = prevWgl;
    tmpCtx.globalAlpha = 1;
    tmpCtx.globalCompositeOperation = 'source-over';

    outCtx.globalCompositeOperation = 'source-over';
    outCtx.globalAlpha = 1;
    outCtx.drawImage(tmpCv, 0, 0);
    exportPostRenderer.render(outCtx, tmpCv, ew, eh, snap.post, Math.max(1, PX_SCALE * 0.9), false, false);
    return outCv;
  }

  /* ---------- LFO + automatización ---------- */
  function lfoVal(l) {
    const p = l.ph;
    switch (l.shape) {
      case 'sine': return Math.sin(p * TAU);
      case 'tri': return p < 0.5 ? p * 4 - 1 : 3 - p * 4;
      case 'square': return p < 0.5 ? 1 : -1;
      case 'saw': return p * 2 - 1;
      default: return l.sh;
    }
  }
  function evalNum(pts, t) {
    const n = pts.length;
    if (!n) return null;
    if (t <= pts[0].t) return pts[0].v;
    if (t >= pts[n - 1].t) return pts[n - 1].v;
    let i = 1;
    while (pts[i].t < t) i++;
    const a = pts[i - 1], b = pts[i], u = (t - a.t) / (b.t - a.t || 1e-6);
    if (mode === 'step') return a.v;
    if (mode === 'smooth') return a.v + (b.v - a.v) * (u * u * (3 - 2 * u));
    return a.v + (b.v - a.v) * u;
  }
  function evalFx(pts, t) {
    let e = null;
    for (const p of pts) {
      if (p.t <= t) e = p.e;
      else break;
    }
    return e;
  }
  function applyAuto(t) {
    layers.forEach((L) => {
      PARAMS.forEach((p) => {
        const pts = L.auto[p.id];
        if (pts && pts.length && !touch.has(L.i + p.id)) L.params[p.id] = evalNum(pts, t);
      });
      if (L.fx.length) {
        const e = evalFx(L.fx, t);
        if (e && e !== L.effect) {
          L.effect = e;
          syncLayerRack();
        }
      }
    });
  }
  function computeEff(dt) {
    layers.forEach((L) => PARAMS.forEach((p) => { L.eff[p.id] = L.params[p.id]; }));
    lfos.forEach((l) => {
      if (!l.on) return;
      l.ph += dt * l.rate;
      if (l.ph >= 1) {
        l.ph -= Math.floor(l.ph);
        l.sh = Math.random() * 2 - 1;
      }
      l.val = lfoVal(l);
      const [li, pid] = l.target.split('|');
      const L = layers[+li], P = PM[pid];
      if (!L || !P) return;
      L.eff[pid] += (l.val * l.depth) / 100 * ((P.max - P.min) / 2);
    });
    layers.forEach((L) => PARAMS.forEach((p) => {
      if (p.id !== 'hue') L.eff[p.id] = clamp(L.eff[p.id], p.min, p.max);
    }));
  }

  /* ---------- UI: ICONOS, TEMA, FULLSCREEN, ZEN & VIDEO REC ---------- */
  function initIcons() {
    setButtonIcon($('#bPrevPreset'), 'prev');
    setButtonIcon($('#bNextPreset'), 'next');
    setButtonIcon($('#bPlayTop'), 'play', true);
    setButtonIcon($('#bStopTop'), 'stop', true);
    setButtonIcon($('#bRecTop'), 'rec', true);
    setButtonIcon($('#bLoopTop'), 'loop');
    setButtonIcon($('#bRandom'), 'random');
    setButtonIcon($('#bUndo'), 'undo');
    setButtonIcon($('#bFrame'), 'camera');
    setButtonIcon($('#bVideoRec'), 'video');
    setButtonIcon($('#bExpand'), 'expand');
    setButtonIcon($('#bFull'), 'fullscreen');
    setButtonIcon($('#bZen'), 'eyeOff');
    setButtonIcon($('#bTheme'), 'theme');
    setButtonIcon($('#bSwapColors'), 'swap');
    setButtonIcon($('#bResetFx'), 'reset');
    setButtonIcon($('#bPlay'), 'play', true);
    setButtonIcon($('#bStop'), 'stop', true);
    setButtonIcon($('#bRec'), 'rec', true);
    setButtonIcon($('#bLoop'), 'loop');
  }

  const THEMES = ['light', 'dark'];
  const THEME_NAMES = { light: 'Tema: Claro', dark: 'Tema: Oscuro' };
  let theme = 'light';
  try {
    const saved = localStorage.getItem('omniesfera-theme');
    if (THEMES.includes(saved)) theme = saved;
  } catch (_) {}
  function applyTheme(next) {
    theme = next;
    document.documentElement.dataset.theme = theme;
    $('#bTheme').title = THEME_NAMES[theme];
    try { localStorage.setItem('omniesfera-theme', theme); } catch (_) {}
  }
  $('#bTheme').onclick = () => applyTheme(theme === 'light' ? 'dark' : 'light');
  applyTheme(theme);

  function syncFullscreenUI() {
    const nativeFull = document.fullscreenElement === stageWrap;
    const active = nativeFull || isFull || isExpanded;
    stageWrap.classList.toggle('is-fullscreen', active);
    stageEl.classList.toggle('is-fullscreen', active);
    setButtonIcon($('#bFull'), (nativeFull || isFull) ? 'exitFull' : 'fullscreen');
    setButtonIcon($('#bExpand'), isExpanded ? 'exitFull' : 'expand');
    $('#bFull').classList.toggle('on', nativeFull || isFull);
    $('#bExpand').classList.toggle('on', isExpanded);
    fit();
    setTimeout(fit, 40);
  }
  function toggleExpand() {
    if (document.fullscreenElement === stageWrap) {
      try { document.exitFullscreen(); } catch (_) {}
    }
    isFull = false;
    isExpanded = !isExpanded;
    syncFullscreenUI();
  }
  async function toggleFullscreen() {
    if (document.fullscreenElement === stageWrap) {
      isFull = false;
      try { await document.exitFullscreen(); } catch (_) {}
      syncFullscreenUI();
      return;
    }
    if (isFull) {
      isFull = false;
      syncFullscreenUI();
      return;
    }
    isExpanded = false;
    isFull = true;
    if (stageWrap.requestFullscreen) {
      try { await stageWrap.requestFullscreen(); } catch (_) {}
    }
    syncFullscreenUI();
  }
  $('#bExpand').onclick = toggleExpand;
  $('#bFull').onclick = toggleFullscreen;
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement) isFull = false;
    syncFullscreenUI();
  });

  function toggleZen() {
    const on = document.body.classList.toggle('is-zen');
    $('#bZen').classList.toggle('on', on);
  }
  $('#bZen').onclick = toggleZen;

  /* ---------- GRABACIÓN DE VIDEO LIMPIO DESDE EL LIENZO ---------- */
  let mediaRec = null;
  let recChunks = [];
  function toggleVideoRec() {
    if (mediaRec && mediaRec.state === 'recording') {
      mediaRec.stop();
      return;
    }
    if (typeof cv.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
      msg('Tu navegador no admite grabación directa de video');
      return;
    }
    const stream = cv.captureStream(fps);
    const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
      ? 'video/webm;codecs=vp9'
      : 'video/webm';
    recChunks = [];
    mediaRec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8_000_000 });
    mediaRec.ondataavailable = (e) => { if (e.data && e.data.size > 0) recChunks.push(e.data); };
    mediaRec.onstop = () => {
      document.body.classList.remove('is-recording');
      $('#bVideoRec').classList.remove('on');
      const blob = new Blob(recChunks, { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `omniesfera-${W}x${H}.webm`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      msg(`Video guardado (${W}×${H})`);
    };
    if (!playing) setPlay(true);
    document.body.classList.add('is-recording');
    $('#bVideoRec').classList.add('on');
    mediaRec.start(200);
    msg('Grabando video limpio (sin botones)');
  }
  $('#bVideoRec').onclick = toggleVideoRec;

  /* ---------- UI: MATRIX TABS ---------- */
  function selectMatrixTab(tab) {
    $$('#matrixTabs button').forEach((b) => {
      const on = b.dataset.mtab === tab;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', String(on));
    });
    $$('.matrix-body .mpane').forEach((p) => { p.hidden = p.id !== 'mpane-' + tab; });
    if (tab === 'tl') setTimeout(redrawAll, 0);
    if (tab === 'lfo') setTimeout(() => drawLfoScope(true), 0);
  }
  $('#matrixTabs').onclick = (e) => {
    const b = e.target.closest('button');
    if (b) selectMatrixTab(b.dataset.mtab);
  };

  /* ---------- UI: 4 VERTICAL LAYER STRIPS (estilo referencia) ---------- */
  const layerCards = [];
  function buildLayerRack() {
    const box = $('#layerRack');
    box.replaceChildren();
    layerCards.length = 0;

    layers.forEach((L) => {
      const strip = document.createElement('div');
      strip.className = 'hw-strip';
      strip.style.setProperty('--lc', L.color);

      const top = document.createElement('div');
      top.className = 'strip-top';
      const badge = document.createElement('div');
      badge.className = 'strip-tag';
      const dot = document.createElement('span'); dot.className = 'layer-dot';
      const lbl = document.createElement('span'); lbl.textContent = 'L' + (L.i + 1);
      badge.append(dot, lbl);

      const pwr = document.createElement('button');
      pwr.type = 'button';
      pwr.className = 'pwr-btn';
      pwr.setAttribute('aria-label', 'Activar L' + (L.i + 1));
      setButtonIcon(pwr, 'power');
      pwr.onclick = (e) => {
        e.stopPropagation();
        L.on = !L.on;
        syncLayerRack();
      };
      top.append(badge, pwr);

      const oled = document.createElement('div');
      oled.className = 'oled-box compact';
      const oTitle = document.createElement('span');
      oTitle.className = 'oled-title';
      oTitle.textContent = 'EFECTO';
      const effSel = document.createElement('select');
      effSel.className = 'oled-select';
      effSel.setAttribute('aria-label', 'Efecto L' + (L.i + 1));
      EFFECTS.forEach((e) => {
        const o = document.createElement('option');
        o.value = e; o.textContent = FXNAME[e];
        effSel.appendChild(o);
      });
      effSel.onclick = (e) => e.stopPropagation();
      effSel.onchange = () => {
        L.effect = effSel.value;
        if (rec && playing && L.i === sel) {
          L.fx = L.fx.filter((p) => Math.abs(p.t - time) > 0.1);
          L.fx.push({ t: time, e: L.effect });
          L.fx.sort((a, b) => a.t - b.t);
          markLane('__fx');
        }
        syncLayerRack();
      };
      oled.append(oTitle, effSel);

      const blendSel = document.createElement('select');
      blendSel.className = 'hw-select adv-ctrl';
      blendSel.setAttribute('aria-label', 'Mezcla L' + (L.i + 1));
      BLENDS.forEach(([v, t]) => {
        const o = document.createElement('option');
        o.value = v; o.textContent = t;
        blendSel.appendChild(o);
      });
      blendSel.onclick = (e) => e.stopPropagation();
      blendSel.onchange = () => { L.blend = blendSel.value; };

      const meters = document.createElement('div');
      meters.className = 'v-meters adv-ctrl';
      const meterBars = {};
      [['density', 'DEN'], ['speed', 'SPD'], ['distort', 'DST'], ['opacity', 'MIX']].forEach(([pid, short]) => {
        const m = document.createElement('div');
        m.className = 'v-m';
        const tr = document.createElement('i');
        const fill = document.createElement('b');
        tr.appendChild(fill);
        const nm = document.createElement('span'); nm.textContent = short;
        m.append(tr, nm);
        meters.appendChild(m);
        meterBars[pid] = fill;
      });

      strip.append(top, oled, blendSel, meters);
      strip.onclick = () => selectLayer(L.i);
      box.appendChild(strip);
      layerCards.push({ L, card: strip, pwr, effSel, blendSel, meterBars });
    });
  }

  function syncLayerRack() {
    let activeCount = 0;
    layerCards.forEach(({ L, card, pwr, effSel, blendSel, meterBars }) => {
      if (L.on) activeCount++;
      card.classList.toggle('off', !L.on);
      card.classList.toggle('sel', L.i === sel);
      pwr.classList.toggle('on', L.on);
      pwr.setAttribute('aria-pressed', String(L.on));
      effSel.value = L.effect;
      blendSel.value = L.blend;
      Object.entries(meterBars).forEach(([pid, fill]) => {
        const P = PM[pid];
        const pct = clamp(((L.params[pid] - P.min) / (P.max - P.min)) * 100, 0, 100);
        fill.style.height = pct.toFixed(0) + '%';
      });
    });
    $('#layersCount').textContent = `${activeCount}/4`;
    const cur = layers[sel];
    $('#layerTitle').textContent = 'CAPA L' + (cur.i + 1);
    $('#activeLayerDot').style.background = cur.color;
    $('#tlLayer').textContent = 'L' + (cur.i + 1);
    $('#tlLayer').style.color = cur.color;
  }

  function selectLayer(i) {
    sel = clamp(i, 0, layers.length - 1);
    syncLayerRack();
    layerKnobs.forEach((k) => k.knob.setColor(layers[sel].color));
    syncLayerKnobs();
    buildLanes();
  }

  /* ---------- UI: 11 PERILLAS DE CAPA (6 esenciales + 5 avanzadas en móvil) ---------- */
  const ESSENTIAL_PARAMS = new Set(['density', 'speed', 'distort', 'scale', 'hue', 'trail']);
  const layerKnobs = [];
  function buildLayerKnobs() {
    const box = $('#faders');
    box.replaceChildren();
    layerKnobs.length = 0;
    PARAMS.forEach((p) => {
      const knob = createKnob({
        label: p.name, full: p.full, min: p.min, max: p.max, step: 1, def: p.def,
        showSlots: true,
        onGrabStart: () => touch.add(sel + p.id),
        onGrabEnd: () => touch.delete(sel + p.id),
        onChange: (v) => {
          const L = layers[sel];
          L.params[p.id] = Math.round(v);
          if (rec && playing) recordPoint(L, p.id, L.params[p.id]);
          syncLayerRack();
        },
      });
      if (!ESSENTIAL_PARAMS.has(p.id)) knob.el.classList.add('adv-ctrl');
      box.appendChild(knob.el);
      layerKnobs.push({ p, knob });
    });
  }

  function syncLayerKnobs() {
    const L = layers[sel];
    layerKnobs.forEach(({ p, knob }) => {
      knob.setValue(L.params[p.id], L.eff[p.id]);
      let mask = 0;
      lfos.forEach((l, idx) => {
        if (l.on && l.target === sel + '|' + p.id) mask |= (1 << idx);
      });
      knob.setSlots(mask);
    });
  }

  function recordPoint(L, pid, v) {
    const pts = L.auto[pid] || (L.auto[pid] = []);
    for (let i = pts.length - 1; i >= 0; i--) if (Math.abs(pts[i].t - time) < 0.1) pts.splice(i, 1);
    pts.push({ t: time, v });
    pts.sort((a, b) => a.t - b.t);
    if (L.i === sel) markLane(pid);
  }

  /* ---------- UI: CIANOTIPIA, ÓPTICA Y PERILLAS DE POST-PROCESO ---------- */
  const postKnobCtl = {};
  let zoomKnob;

  function buildPostAndOpticsUI() {
    PostFX.DITHER_ALGOS.forEach(([v, t]) => {
      const o = document.createElement('option'); o.value = v; o.textContent = t;
      $('#fxAlgo').appendChild(o);
    });
    PostFX.FONTS.forEach(([v, t]) => {
      const o = document.createElement('option'); o.value = v; o.textContent = t;
      $('#fxFont').appendChild(o);
    });
    PostFX.HALFTONE_SHAPES.forEach(([v, t]) => {
      const b = document.createElement('button'); b.type = 'button'; b.dataset.shape = v; b.textContent = t;
      $('#htShapeSeg').appendChild(b);
    });
    PostFX.SYMMETRIES.forEach(([v, t]) => {
      const b = document.createElement('button'); b.type = 'button'; b.dataset.sym = v; b.textContent = t;
      $('#symSeg').appendChild(b);
    });
    PostFX.EXPORT_SIZES.forEach(([v, t]) => {
      const o = document.createElement('option'); o.value = v; o.textContent = t;
      $('#expSize').appendChild(o);
    });
    $('#expSize').value = '1920x1080';

    const palBox = $('#palettes');
    PostFX.PALETTES.forEach(([name, sh, li, mid]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'pal-chip';
      b.dataset.pal = name;
      const sw = document.createElement('i');
      sw.style.background = `linear-gradient(90deg,${sh},${mid || sh},${li})`;
      const spn = document.createElement('span');
      spn.textContent = name;
      b.append(sw, spn);
      b.onclick = () => {
        post.palette = name;
        post.paletteOn = true;
        post.sh = sh; post.li = li;
        post.mid = mid || sh; post.useMid = !!mid;
        syncPostUI();
      };
      palBox.appendChild(b);
    });

    zoomKnob = createKnob({
      label: 'ZOOM', full: 'Zoom', min: 60, max: 160, step: 1, def: 100,
      format: (v) => Math.round(v) + '%',
      onChange: (v) => { post.zoom = Math.round(v); },
    });
    $('#zoomKnobSlot').appendChild(zoomKnob.el);

    const pkBox = $('#postKnobs');
    const mkPostKnob = (key, spec) => {
      const k = createKnob({
        ...spec,
        onChange: (v) => {
          if (key === 'cols') {
            if (post.postMode !== 'direct') post.cols[post.postMode] = Math.round(v);
          } else {
            post[key] = spec.step < 1 ? +v.toFixed(2) : Math.round(v);
          }
        },
      });
      postKnobCtl[key] = k;
      return k.el;
    };
    pkBox.append(
      mkPostKnob('cols', { label: 'COLS', full: 'Columnas trama', min: 24, max: 360, step: 2, def: 180 }),
      mkPostKnob('levels', { label: 'NIVEL', full: 'Niveles dither', min: 2, max: 6, step: 1, def: 2 }),
      mkPostKnob('gain', { label: 'MARCA', full: 'Tamaño marca halftone', min: 40, max: 140, step: 1, def: 100, format: (v) => Math.round(v) + '%' }),
      mkPostKnob('rot', { label: 'ANG', full: 'Ángulo halftone', min: 0, max: 90, step: 1, def: 45, format: (v) => Math.round(v) + '°' }),
      mkPostKnob('screenP', { label: 'PUNTO', full: 'Tamaño de punto', min: 3, max: 14, step: 1, def: 6 }),
      mkPostKnob('mix', { label: 'RGB', full: 'Mezcla color original', min: 0, max: 100, step: 1, def: 0, format: (v) => Math.round(v) + '%' })
    );

    $('#toneKnobs').append(
      mkPostKnob('bright', { label: 'BRILLO', min: -100, max: 100, step: 1, def: 0 }),
      mkPostKnob('contrast', { label: 'CONTR', min: -100, max: 100, step: 1, def: 0 }),
      mkPostKnob('gamma', { label: 'GAMMA', min: 0.4, max: 2.5, step: 0.05, def: 1, format: (v) => v.toFixed(2) }),
      mkPostKnob('black', { label: 'NEGRO', min: 0, max: 60, step: 1, def: 0, format: (v) => Math.round(v) + '%' }),
      mkPostKnob('white', { label: 'BLANCO', min: 40, max: 100, step: 1, def: 100, format: (v) => Math.round(v) + '%' })
    );

    $('#detailKnobs').append(
      mkPostKnob('blur', { label: 'BLUR', min: 0, max: 6, step: 1, def: 0 }),
      mkPostKnob('sharp', { label: 'NITID', min: 0, max: 100, step: 1, def: 0 }),
      mkPostKnob('edge', { label: 'SOBEL', min: 0, max: 100, step: 1, def: 0 }),
      mkPostKnob('noise', { label: 'TONO N', min: 0, max: 100, step: 1, def: 0 }),
      mkPostKnob('scan', { label: 'SCAN', min: 0, max: 100, step: 1, def: 0 }),
      mkPostKnob('grain', { label: 'GRANO', min: 0, max: 100, step: 1, def: 0 }),
      mkPostKnob('vig', { label: 'VIÑETA', min: 0, max: 100, step: 1, def: 0 }),
      mkPostKnob('glow', { label: 'GLOW', min: 0, max: 100, step: 1, def: 0 })
    );

    $('#postModeSeg').onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      post.postMode = b.dataset.pm;
      if (post.postMode !== 'direct') post.paletteOn = true;
      syncPostUI();
    };
    $('#htShapeSeg').onclick = (e) => {
      const b = e.target.closest('button');
      if (b) { post.shape = b.dataset.shape; syncPostUI(); }
    };
    $('#symSeg').onclick = (e) => {
      const b = e.target.closest('button');
      if (b) { post.symmetry = b.dataset.sym; syncPostUI(); }
    };
    $('#fxAlgo').onchange = (e) => { post.algo = e.target.value; syncPostUI(); };
    $('#fxRamp').onchange = (e) => { post.ramp = e.target.value; syncPostUI(); };
    $('#fxFont').onchange = (e) => { post.font = e.target.value; };
    $('#fxCustomRamp').oninput = (e) => { post.customRamp = e.target.value; };

    $('#fxPaletteOn').onchange = (e) => { post.paletteOn = e.target.checked; syncPostUI(); };
    $('#fxUseMid').onchange = (e) => { post.useMid = e.target.checked; };
    $('#fxGradInk').onchange = (e) => { post.gradInk = e.target.checked; };
    $('#fxAuto').onchange = (e) => { post.auto = e.target.checked; };
    $('#fxInvert').onchange = (e) => { post.invert = e.target.checked; };

    $('#fxSh').oninput = (e) => { post.sh = e.target.value; post.palette = 'Personalizada'; syncPostUI(); };
    $('#fxMid').oninput = (e) => { post.mid = e.target.value; post.palette = 'Personalizada'; syncPostUI(); };
    $('#fxLi').oninput = (e) => { post.li = e.target.value; post.palette = 'Personalizada'; syncPostUI(); };
    $('#fxBg').oninput = (e) => { post.bgColor = e.target.value; };

    $('#bSwapColors').onclick = () => {
      [post.sh, post.li] = [post.li, post.sh];
      post.palette = 'Personalizada';
      syncPostUI();
    };
    $('#bResetFx').onclick = () => {
      post = PostFX.createPostState();
      syncPostUI();
      msg('Revelado restablecido');
    };
  }

  function syncPostUI() {
    const pm = post.postMode;
    $$('#postModeSeg button').forEach((b) => b.classList.toggle('on', b.dataset.pm === pm));
    $$('.mode-strip').forEach((el) => { el.hidden = el.dataset.for !== pm; });

    $('#fxCustomRamp').hidden = pm !== 'ascii' || post.ramp !== 'custom';
    $('#fxAlgo').value = post.algo;
    $('#fxRamp').value = post.ramp;
    $('#fxCustomRamp').value = post.customRamp;
    $('#fxFont').value = post.font;
    $$('#htShapeSeg button').forEach((b) => b.classList.toggle('on', b.dataset.shape === post.shape));
    $$('#symSeg button').forEach((b) => b.classList.toggle('on', b.dataset.sym === post.symmetry));

    postKnobCtl.cols.el.hidden = pm === 'direct';
    postKnobCtl.levels.el.hidden = pm !== 'dither';
    postKnobCtl.screenP.el.hidden = pm !== 'dither' || post.algo !== 'dots';
    postKnobCtl.gain.el.hidden = pm !== 'halftone';
    postKnobCtl.rot.el.hidden = pm !== 'halftone';

    if (pm !== 'direct') postKnobCtl.cols.setValue(post.cols[pm] || 120);
    postKnobCtl.levels.setValue(post.levels);
    postKnobCtl.screenP.setValue(post.screenP);
    postKnobCtl.gain.setValue(post.gain);
    postKnobCtl.rot.setValue(post.rot);
    postKnobCtl.mix.setValue(post.mix);
    postKnobCtl.bright.setValue(post.bright);
    postKnobCtl.contrast.setValue(post.contrast);
    postKnobCtl.gamma.setValue(post.gamma);
    postKnobCtl.black.setValue(post.black);
    postKnobCtl.white.setValue(post.white);
    postKnobCtl.blur.setValue(post.blur);
    postKnobCtl.sharp.setValue(post.sharp);
    postKnobCtl.edge.setValue(post.edge);
    postKnobCtl.noise.setValue(post.noise);
    postKnobCtl.scan.setValue(post.scan);
    postKnobCtl.grain.setValue(post.grain);
    postKnobCtl.vig.setValue(post.vig);
    postKnobCtl.glow.setValue(post.glow);
    zoomKnob.setValue(post.zoom);

    $$('#palettes .pal-chip').forEach((b) => b.classList.toggle('on', post.paletteOn && b.dataset.pal === post.palette));
    $('#fxPaletteOn').checked = post.paletteOn;
    $('#fxSh').value = post.sh;
    $('#fxMid').value = post.mid;
    $('#fxLi').value = post.li;
    $('#fxUseMid').checked = post.useMid;
    $('#fxGradInk').checked = post.gradInk;
    $('#fxAuto').checked = post.auto;
    $('#fxInvert').checked = post.invert;
    $('#fxBg').value = post.bgColor;
    $('#bExportTxt').hidden = pm !== 'ascii';
  }

  /* ---------- UI: LFO MATRIX EDITOR ---------- */
  let lfoRateKnob, lfoDepthKnob;
  const lfoSlotBtns = [];
  function buildLfoEditor() {
    const slots = $('#lfoSlots');
    slots.replaceChildren();
    lfoSlotBtns.length = 0;

    for (let i = 0; i < 4; i++) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'lfo-slot-btn';
      const lbl = document.createElement('span'); lbl.textContent = 'LFO ' + (i + 1);
      const dot = document.createElement('i');
      b.append(lbl, dot);
      b.onclick = () => { selLfo = i; syncLfoUI(); };
      slots.appendChild(b);
      lfoSlotBtns.push(b);
    }

    const shSel = $('#lfoShapeSel');
    shSel.replaceChildren();
    SHAPES.forEach((s) => {
      const o = document.createElement('option'); o.value = s; o.textContent = s;
      shSel.appendChild(o);
    });
    const tgSel = $('#lfoTargetSel');
    tgSel.replaceChildren();
    layers.forEach((L) => {
      const og = document.createElement('optgroup');
      og.label = 'L' + (L.i + 1);
      PARAMS.forEach((p) => {
        const o = document.createElement('option');
        o.value = L.i + '|' + p.id;
        o.textContent = 'L' + (L.i + 1) + ' · ' + p.name;
        og.appendChild(o);
      });
      tgSel.appendChild(og);
    });

    lfoRateKnob = createKnob({
      label: 'RATE', full: 'Frecuencia LFO', min: 0.02, max: 4, step: 0.01, def: 0.2,
      format: (v) => v.toFixed(2) + 'Hz',
      onChange: (v) => { lfos[selLfo].rate = +v.toFixed(2); },
    });
    lfoDepthKnob = createKnob({
      label: 'DEPTH', full: 'Profundidad LFO', min: 0, max: 100, step: 1, def: 40,
      format: (v) => Math.round(v) + '%',
      onChange: (v) => { lfos[selLfo].depth = Math.round(v); },
    });
    $('#lfoKnobs').replaceChildren(lfoRateKnob.el, lfoDepthKnob.el);

    $('#lfoActiveSwitch').onchange = (e) => {
      lfos[selLfo].on = e.target.checked;
      syncLfoUI();
      syncLayerKnobs();
    };
    shSel.onchange = (e) => { lfos[selLfo].shape = e.target.value; };
    tgSel.onchange = (e) => {
      lfos[selLfo].target = e.target.value;
      syncLayerKnobs();
    };
  }

  function syncLfoUI() {
    lfoSlotBtns.forEach((b, i) => {
      b.classList.toggle('sel', i === selLfo);
      b.classList.toggle('active', !!lfos[i].on);
    });
    const l = lfos[selLfo];
    $('#lfoActiveSwitch').checked = !!l.on;
    $('#lfoShapeSel').value = l.shape;
    $('#lfoTargetSel').value = l.target;
    lfoRateKnob.setValue(l.rate);
    lfoDepthKnob.setValue(l.depth);
    drawLfoScope(true);
  }

  let lfoScopeCtx = null;
  function drawLfoScope(force = false) {
    const c = $('#lfoScope');
    if (!c) return;
    const pane = $('#mpane-lfo');
    if (pane && pane.hidden) return;
    const l = lfos[selLfo];
    if (!force && (!l || !l.on)) return;
    const w = c.clientWidth, h = c.clientHeight;
    if (!w || !h) return;
    const dpr = isLiteActive() ? 1 : Math.min(devicePixelRatio || 1, 2);
    const cw = Math.round(w * dpr), ch = Math.round(h * dpr);
    if (c.width !== cw || c.height !== ch) {
      c.width = cw; c.height = ch;
    }
    if (!lfoScopeCtx) lfoScopeCtx = c.getContext('2d');
    const g = lfoScopeCtx;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);

    g.strokeStyle = 'rgba(255,255,255,0.08)';
    g.lineWidth = 1;
    g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.stroke();

    const save = l.ph;
    const step = isLiteActive() ? 4 : 2;
    g.strokeStyle = l.on ? '#30d158' : '#636366';
    g.lineWidth = 2;
    g.beginPath();
    for (let x = 0; x <= w; x += step) {
      l.ph = x / w;
      const y = h / 2 - lfoVal(l) * (h / 2 - 6);
      x ? g.lineTo(x, y) : g.moveTo(x, y);
    }
    g.stroke();
    l.ph = save;
    if (l.on) {
      g.fillStyle = '#fff';
      g.beginPath();
      g.arc(l.ph * w, h / 2 - lfoVal(l) * (h / 2 - 6), 3.5, 0, TAU);
      g.fill();
    }
  }

  /* ---------- UI: timeline ---------- */
  let lanes = [];
  const rulerCv = $('#ruler');
  const fmt = (t) => {
    const m = Math.floor(t / 60), s = Math.floor(t % 60), d = Math.floor((t * 10) % 10);
    return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0') + '.' + d;
  };
  function gridStep() {
    const w = rulerCv.clientWidth || 500, pps = w / dur;
    for (const s of [0.5, 1, 2, 5, 10, 15, 30, 60, 120]) if (s * pps >= 48) return s;
    return 120;
  }
  function getPts(ln) {
    const L = layers[sel];
    return ln.def.kind === 'fx' ? L.fx : L.auto[ln.def.id] || (L.auto[ln.def.id] = []);
  }
  function markLane(pid) {
    const ln = lanes.find((l) => l.def.id === pid);
    if (ln) ln.dirty = true;
  }
  function sizeCanvas(c) {
    const dpr = Math.min(devicePixelRatio || 1, 2), w = c.clientWidth, h = c.clientHeight;
    c._dpr = dpr;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
      c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
    }
  }
  function drawGrid(c, w, h, labels) {
    const st = gridStep();
    c.lineWidth = 1;
    for (let t = 0; t <= dur + 0.001; t += st) {
      const x = Math.round((t / dur) * w) + 0.5;
      c.strokeStyle = labels ? 'rgba(255,255,255,0.18)' : 'rgba(255,255,255,0.06)';
      c.beginPath(); c.moveTo(x, labels ? 11 : 0); c.lineTo(x, h); c.stroke();
      if (labels) {
        c.fillStyle = 'rgba(255,255,255,0.55)';
        c.font = '10px monospace';
        c.textBaseline = 'top';
        c.fillText(st < 1 ? t.toFixed(1) : t >= 60 ? fmt(t).slice(0, 5) : t + 's', x + 4, 2);
      }
    }
  }
  function drawRuler() {
    const c = rulerCv;
    sizeCanvas(c);
    const w = c.clientWidth, h = c.clientHeight;
    if (!w) return;
    const g = c.getContext('2d');
    g.setTransform(c._dpr, 0, 0, c._dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    drawGrid(g, w, h, true);
  }
  function drawLane(ln) {
    const c = ln.cv;
    sizeCanvas(c);
    const w = c.clientWidth, h = c.clientHeight;
    if (!w || !h) return;
    const g = c.getContext('2d');
    g.setTransform(c._dpr, 0, 0, c._dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    drawGrid(g, w, h, false);
    const L = layers[sel], pts = getPts(ln), col = L.color;
    ln.label.classList.toggle('has', pts.length > 0);
    if (ln.def.kind === 'fx') {
      g.font = '10px monospace'; g.textBaseline = 'middle';
      pts.forEach((p, i) => {
        const x0 = (p.t / dur) * w, x1 = ((i < pts.length - 1 ? pts[i + 1].t : dur) / dur) * w;
        g.fillStyle = col + '26'; g.fillRect(x0, 5, Math.max(1, x1 - x0), h - 10);
        g.fillStyle = col; g.fillRect(x0, 5, 2, h - 10);
        g.save(); g.beginPath(); g.rect(x0, 0, Math.max(0, x1 - x0 - 2), h); g.clip();
        g.fillText(FXNAME[p.e] || p.e, x0 + 7, h / 2); g.restore();
      });
    } else {
      const P = ln.def, ny = (v) => h - 5 - ((v - P.min) / (P.max - P.min)) * (h - 10);
      if (!pts.length) {
        g.fillStyle = 'rgba(255,255,255,0.28)'; g.font = '10px monospace'; g.textBaseline = 'middle';
        g.fillText('click para dibujar', 8, h / 2);
        return;
      }
      g.beginPath();
      for (let x = 0; x <= w; x += 2) {
        const y = ny(evalNum(pts, (x / w) * dur));
        x ? g.lineTo(x, y) : g.moveTo(x, y);
      }
      g.strokeStyle = col; g.lineWidth = 1.6; g.stroke();
      g.lineTo(w, h); g.lineTo(0, h); g.fillStyle = col + '22'; g.fill();
      pts.forEach((p) => { g.beginPath(); g.arc((p.t / dur) * w, ny(p.v), 4, 0, TAU); g.fillStyle = col; g.fill(); });
    }
  }
  function buildLanes() {
    const box = $('#lanes');
    box.replaceChildren();
    lanes = [];
    const defs = [{ id: '__fx', name: 'EFFECT', kind: 'fx' }].concat(
      PARAMS.map((p) => ({ id: p.id, name: p.name, min: p.min, max: p.max, kind: 'num' }))
    );
    defs.forEach((def) => {
      const row = document.createElement('div'); row.className = 'lane';
      const label = document.createElement('div'); label.className = 'lane-label';
      label.style.setProperty('--lc', layers[sel].color);
      const spn = document.createElement('span'); spn.textContent = def.name;
      const xBtn = document.createElement('button'); xBtn.type = 'button'; xBtn.className = 'x';
      xBtn.setAttribute('aria-label', 'Borrar lane ' + def.name); xBtn.textContent = '×';
      label.append(spn, xBtn);
      const cvWrap = document.createElement('div'); cvWrap.className = 'lane-cv';
      const cvEl = document.createElement('canvas'); cvWrap.appendChild(cvEl);
      row.append(label, cvWrap);
      box.appendChild(row);
      const ln = { def, row, cv: cvEl, label, dirty: true };
      lanes.push(ln);
      xBtn.onclick = () => { getPts(ln).length = 0; ln.dirty = true; };
      wireLane(ln);
    });
  }
  function wireLane(ln) {
    const c = ln.cv, fx = ln.def.kind === 'fx';
    let drag = null;
    const pos = (e) => { const r = c.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height }; };
    const nodeXY = (p, P) => (fx ? { x: (p.t / dur) * P.w, y: P.y } : { x: (p.t / dur) * P.w, y: P.h - 5 - ((p.v - ln.def.min) / (ln.def.max - ln.def.min)) * (P.h - 10) });
    const snapT = (t) => { t = clamp(t, 0, dur); if (!snapOn) return t; const s = gridStep() / 2; return clamp(Math.round(t / s) * s, 0, dur); };
    const snapV = (v) => { v = clamp(v, ln.def.min, ln.def.max); if (!snapOn) return v; const s = (ln.def.max - ln.def.min) / 20; return clamp(ln.def.min + Math.round((v - ln.def.min) / s) * s, ln.def.min, ln.def.max); };
    const val = (P) => ln.def.min + clamp(1 - (P.y - 5) / (P.h - 10), 0, 1) * (ln.def.max - ln.def.min);
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('pointerdown', (e) => {
      const P = pos(e), pts = getPts(ln);
      let hit = -1, best = 11;
      pts.forEach((p, i) => {
        const q = nodeXY(p, P), d = Math.hypot(q.x - P.x, fx ? 0 : q.y - P.y);
        if (d < best) { best = d; hit = i; }
      });
      if (e.button === 2 || (e.button === 0 && e.shiftKey)) {
        if (hit >= 0) { pts.splice(hit, 1); ln.dirty = true; }
        return;
      }
      if (e.button !== 0) return;
      let created = false;
      if (hit < 0) {
        const t = snapT((P.x / P.w) * dur);
        const pt = fx ? { t, e: layers[sel].effect } : { t, v: snapV(val(P)) };
        pts.push(pt); pts.sort((a, b) => a.t - b.t); hit = pts.indexOf(pt); created = true;
      }
      drag = { pt: pts[hit], pts, created, moved: false, x0: e.clientX };
      c.setPointerCapture(e.pointerId); ln.dirty = true;
    });
    c.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const P = pos(e);
      if (Math.abs(e.clientX - drag.x0) > 3) drag.moved = true;
      drag.pt.t = snapT((P.x / P.w) * dur);
      if (!fx) drag.pt.v = snapV(val(P));
      drag.pts.sort((a, b) => a.t - b.t);
      ln.dirty = true;
    });
    const up = () => {
      if (drag && fx && !drag.moved && !drag.created) {
        const i = EFFECTS.indexOf(drag.pt.e);
        drag.pt.e = EFFECTS[(i + 1) % EFFECTS.length];
        ln.dirty = true;
      }
      drag = null;
    };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
  }
  function redrawAll() { drawRuler(); lanes.forEach((l) => { l.dirty = true; }); }
  new ResizeObserver(redrawAll).observe($('#lanes-inner'));
  (() => {
    let seeking = false;
    const seek = (e) => {
      const r = rulerCv.getBoundingClientRect();
      time = clamp((e.clientX - r.left) / r.width, 0, 1) * dur;
      applyAuto(time);
    };
    rulerCv.addEventListener('pointerdown', (e) => { seeking = true; rulerCv.setPointerCapture(e.pointerId); seek(e); });
    rulerCv.addEventListener('pointermove', (e) => { if (seeking) seek(e); });
    rulerCv.addEventListener('pointerup', () => { seeking = false; });
  })();

  /* ---------- transporte ---------- */
  function setPlay(v) {
    playing = v;
    $('#bPlay').classList.toggle('on', v);
    $('#bPlayTop').classList.toggle('on', v);
    setButtonIcon($('#bPlay'), v ? 'pause' : 'play', true);
    setButtonIcon($('#bPlayTop'), v ? 'pause' : 'play', true);
    if (!v) setRec(false);
  }
  function setRec(v) {
    rec = v;
    $('#bRec').classList.toggle('on', v);
    $('#bRecTop').classList.toggle('on', v);
  }
  const togglePlay = () => { if (!playing && time >= dur) time = 0; setPlay(!playing); };
  const doStop = () => { setPlay(false); time = 0; applyAuto(0); };
  const toggleRec = () => { if (rec) { setRec(false); return; } if (time >= dur) time = 0; setPlay(true); setRec(true); };
  const toggleLoop = () => {
    loop = !loop;
    $('#bLoop').classList.toggle('on', loop);
    $('#bLoopTop').classList.toggle('on', loop);
  };
  $('#bPlay').onclick = togglePlay; $('#bPlayTop').onclick = togglePlay;
  $('#bStop').onclick = doStop; $('#bStopTop').onclick = doStop;
  $('#bRec').onclick = toggleRec; $('#bRecTop').onclick = toggleRec;
  $('#bLoop').onclick = toggleLoop; $('#bLoopTop').onclick = toggleLoop;
  $('#bSnap').onclick = (e) => { snapOn = !snapOn; e.currentTarget.classList.toggle('on', snapOn); };

  function setMode(m) {
    mode = m;
    $$('#modeSeg button').forEach((x) => x.classList.toggle('on', x.dataset.m === m));
    lanes.forEach((l) => { l.dirty = true; });
  }
  $('#modeSeg').onclick = (e) => { const b = e.target.closest('button'); if (b) setMode(b.dataset.m); };
  $('#dur').onchange = (e) => { dur = clamp(Math.round(+e.target.value) || 30, 5, 300); e.target.value = dur; time = Math.min(time, dur); redrawAll(); };
  $('#fpsSeg').onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    fpsManual = true;
    fps = +b.dataset.fps;
    paceDiv = 1;
    $$('#fpsSeg button').forEach((x) => x.classList.toggle('on', x === b));
  };
  $('#bLite').onclick = () => {
    const next = !isLiteActive();
    liteManual = next;
    govTier = 0;
    paceDiv = 1;
    if (!fpsManual) {
      fps = next ? 30 : 60;
      $$('#fpsSeg button').forEach((x) => x.classList.toggle('on', +x.dataset.fps === fps));
    }
    fit();
    msg(next ? 'Modo Lite activado (ultra liviano)' : 'Modo HD activado');
  };
  const bMore = $('#bMoreControls');
  if (bMore) {
    bMore.onclick = () => {
      moreControlsOpen = !moreControlsOpen;
      document.body.classList.toggle('show-more-controls', moreControlsOpen);
      bMore.classList.toggle('on', moreControlsOpen);
      bMore.setAttribute('aria-expanded', String(moreControlsOpen));
      bMore.textContent = moreControlsOpen ? 'Menos controles' : 'Más controles';
      if (moreControlsOpen) {
        syncLayerKnobs();
        setTimeout(() => { drawLfoScope(true); redrawAll(); }, 20);
      }
    };
  }

  /* ---------- presets / random / proyecto / export HD ---------- */
  const PRESET_NAMES = Object.keys(PRESETS);
  function syncPresetUI() {
    $('#presetSel').value = PRESET_NAMES.includes(currentPreset) ? currentPreset : '';
    $$('#presetGrid .preset-btn').forEach((b) => b.classList.toggle('on', b.textContent === currentPreset));
  }

  function applyPreset(name) {
    const P = PRESETS[name];
    if (!P) return;
    currentPreset = name;
    layers = [0, 1, 2, 3].map(mkLayer);
    lfos = [0, 1, 2, 3].map(mkLfo);
    P.L.forEach((c, i) => {
      const L = layers[i];
      L.on = true; L.effect = c.e; L.blend = c.b || 'lighter';
      Object.assign(L.params, c.p || {});
    });
    layers.forEach((L, i) => { if (i >= P.L.length) L.on = false; });
    P.F.forEach((f, i) => Object.assign(lfos[i], { on: !!f.on, shape: f.shape, rate: f.rate, depth: f.depth, target: f.target }));
    layers.forEach((L) => PARAMS.forEach((p) => { L.eff[p.id] = L.params[p.id]; }));

    post = PostFX.createPostState();
    if (P.post) {
      Object.assign(post, P.post);
      if (P.post.palette) {
        const pal = PostFX.PALETTES.find((x) => x[0] === P.post.palette);
        if (pal) {
          post.sh = pal[1]; post.li = pal[2];
          post.mid = pal[3] || pal[1]; post.useMid = !!pal[3];
        }
      }
    }
    buildLayerRack();
    buildLfoEditor();
    syncLfoUI();
    syncPostUI();
    syncPresetUI();
    selectLayer(Math.min(sel, P.L.length - 1));
    msg('Preset: ' + name);
  }

  function stepPreset(dir) {
    const idx = Math.max(0, PRESET_NAMES.indexOf(currentPreset));
    const next = (idx + dir + PRESET_NAMES.length) % PRESET_NAMES.length;
    applyPreset(PRESET_NAMES[next]);
  }
  $('#bPrevPreset').onclick = () => stepPreset(-1);
  $('#bNextPreset').onclick = () => stepPreset(1);
  $('#presetSel').onchange = (e) => { if (e.target.value) applyPreset(e.target.value); };

  function randomize() {
    undoState = serialize();
    $('#bUndo').disabled = false;
    const r = window.SynthRandom.scene({
      params: PARAMS,
      effects: EFFECTS,
      blends: BLENDS.map((b) => b[0]),
      shapes: SHAPES,
      charsets: Object.values(CHARSETS),
      palettes: PostFX.PALETTES,
      algos: PostFX.DITHER_ALGOS.map((x) => x[0]),
      shapesHt: PostFX.HALFTONE_SHAPES.map((x) => x[0]),
      ramps: Object.keys(PostFX.RAMPS),
      fonts: PostFX.FONTS.map((x) => x[0]),
      symmetries: PostFX.SYMMETRIES.map((x) => x[0]),
      layers: layers.map((L) => ({ auto: L.auto, fx: L.fx })),
      duration: dur,
      lite: isLiteActive(),
    });
    currentPreset = '';
    $('#data').value = r.data;
    parseData(r.data);
    setMode(r.mode);
    r.layers.forEach((s, i) => {
      const L = layers[i];
      Object.assign(L, { on: s.on, effect: s.effect, blend: s.blend, auto: s.auto, fx: s.fx });
      Object.assign(L.params, s.params);
      Object.assign(L.eff, s.params);
    });
    r.lfos.forEach((s, i) => Object.assign(lfos[i], s));
    if (r.post) {
      Object.assign(post, r.post, { cols: { ...post.cols, ...(r.post.cols || {}) } });
    }
    syncLfoUI();
    syncPostUI();
    syncPresetUI();
    selectLayer(layers[sel].on ? sel : layers.findIndex((L) => L.on));
    msg(`Random · CPU est. ${r.estimatedCost}%`);
  }

  function undoRandom() {
    if (!undoState) return;
    const s = sel;
    loadProject(undoState);
    selectLayer(s);
    undoState = null;
    $('#bUndo').disabled = true;
    msg('Random deshecho');
  }

  function serialize() {
    return JSON.stringify({
      v: 3, duration: dur, mode, data: dataStr, post,
      layers: layers.map((L) => ({ on: L.on, effect: L.effect, blend: L.blend, params: L.params, auto: L.auto, fx: L.fx })),
      lfos: lfos.map((l) => ({ on: l.on, shape: l.shape, rate: l.rate, depth: l.depth, target: l.target })),
    }, null, 1);
  }

  function loadProject(txt) {
    const d = Sec ? Sec.safeParseProject(txt) : JSON.parse(txt);
    if (!d || !Array.isArray(d.layers)) throw new Error('Formato inválido');
    const maxPts = Sec ? Sec.MAX_AUTO_POINTS : 500;
    dur = clamp(Math.round(+d.duration) || 30, 5, 300);
    $('#dur').value = dur;
    setMode(['linear', 'smooth', 'step'].includes(d.mode) ? d.mode : 'linear');
    if (typeof d.data === 'string' && d.data) { $('#data').value = d.data; parseData(d.data); }
    layers = [0, 1, 2, 3].map(mkLayer);
    d.layers.slice(0, 4).forEach((s, i) => {
      const L = layers[i];
      L.on = !!s.on;
      L.effect = EFFECTS.includes(s.effect) ? s.effect : 'flow';
      L.blend = BLENDS.some((b) => b[0] === s.blend) ? s.blend : 'lighter';
      PARAMS.forEach((p) => {
        const v = s.params && +s.params[p.id];
        if (isFinite(v) && s.params[p.id] != null) L.params[p.id] = clamp(v, p.min, p.max);
      });
      PARAMS.forEach((p) => {
        const a = s.auto && s.auto[p.id];
        if (Array.isArray(a)) {
          L.auto[p.id] = a.slice(0, maxPts).map((q) => ({ t: clamp(+q.t || 0, 0, 300), v: clamp(+q.v || 0, p.min, p.max) })).sort((x, y) => x.t - y.t);
        }
      });
      if (Array.isArray(s.fx)) {
        L.fx = s.fx.slice(0, maxPts).filter((q) => EFFECTS.includes(q.e)).map((q) => ({ t: clamp(+q.t || 0, 0, 300), e: q.e })).sort((x, y) => x.t - y.t);
      }
      PARAMS.forEach((p) => { L.eff[p.id] = L.params[p.id]; });
    });
    lfos = [0, 1, 2, 3].map(mkLfo);
    (d.lfos || []).slice(0, 4).forEach((s, i) => {
      const l = lfos[i];
      l.on = !!s.on;
      l.shape = SHAPES.includes(s.shape) ? s.shape : 'sine';
      l.rate = clamp(+s.rate || 0.2, 0.02, 4);
      l.depth = clamp(+s.depth || 0, 0, 100);
      const [a, b] = String(s.target).split('|');
      l.target = layers[+a] && PM[b] ? s.target : '0|distort';
    });

    post = PostFX.createPostState();
    if (d.post && typeof d.post === 'object') {
      const p = d.post;
      if (['direct', 'dither', 'ascii', 'halftone'].includes(p.postMode)) post.postMode = p.postMode;
      if (p.cols && typeof p.cols === 'object') {
        Object.keys(PostFX.COLS).forEach((k) => {
          if (isFinite(+p.cols[k])) post.cols[k] = clamp(Math.round(+p.cols[k]), PostFX.COLS[k][0], PostFX.COLS[k][1]);
        });
      }
      if (PostFX.DITHER_ALGOS.some((x) => x[0] === p.algo)) post.algo = p.algo;
      if (isFinite(+p.levels)) post.levels = clamp(Math.round(+p.levels), 2, 6);
      if (isFinite(+p.screenP)) post.screenP = clamp(Math.round(+p.screenP), 3, 14);
      if (p.ramp === 'custom' || PostFX.RAMPS[p.ramp]) post.ramp = p.ramp;
      if (typeof p.customRamp === 'string') post.customRamp = PostFX.sanitizeRamp(p.customRamp);
      if (PostFX.FONTS.some((x) => x[0] === p.font)) post.font = p.font;
      if (PostFX.HALFTONE_SHAPES.some((x) => x[0] === p.shape)) post.shape = p.shape;
      if (isFinite(+p.gain)) post.gain = clamp(+p.gain, 40, 140);
      if (isFinite(+p.rot)) post.rot = clamp(+p.rot, 0, 90);
      if (typeof p.palette === 'string') post.palette = p.palette;
      post.paletteOn = !!p.paletteOn;
      post.sh = PostFX.sanitizeHex(p.sh, post.sh);
      post.mid = PostFX.sanitizeHex(p.mid, post.mid);
      post.li = PostFX.sanitizeHex(p.li, post.li);
      post.bgColor = PostFX.sanitizeHex(p.bgColor, post.bgColor);
      post.useMid = !!p.useMid;
      post.gradInk = !!p.gradInk;
      if (isFinite(+p.mix)) post.mix = clamp(+p.mix, 0, 100);
      if (isFinite(+p.bright)) post.bright = clamp(+p.bright, -100, 100);
      if (isFinite(+p.contrast)) post.contrast = clamp(+p.contrast, -100, 100);
      if (isFinite(+p.gamma)) post.gamma = clamp(+p.gamma, 0.4, 2.5);
      if (isFinite(+p.black)) post.black = clamp(+p.black, 0, 60);
      if (isFinite(+p.white)) post.white = clamp(+p.white, 40, 100);
      if (isFinite(+p.blur)) post.blur = clamp(Math.round(+p.blur), 0, 6);
      if (isFinite(+p.sharp)) post.sharp = clamp(+p.sharp, 0, 100);
      if (isFinite(+p.edge)) post.edge = clamp(+p.edge, 0, 100);
      if (isFinite(+p.noise)) post.noise = clamp(+p.noise, 0, 100);
      post.invert = !!p.invert;
      post.auto = !!p.auto;
      if (isFinite(+p.scan)) post.scan = clamp(+p.scan, 0, 100);
      if (isFinite(+p.grain)) post.grain = clamp(+p.grain, 0, 100);
      if (isFinite(+p.vig)) post.vig = clamp(+p.vig, 0, 100);
      if (isFinite(+p.glow)) post.glow = clamp(+p.glow, 0, 100);
      if (PostFX.SYMMETRIES.some((x) => x[0] === p.symmetry)) post.symmetry = p.symmetry;
      if (isFinite(+p.zoom)) post.zoom = clamp(+p.zoom, 60, 160);
    }

    buildLayerRack();
    buildLfoEditor();
    syncLfoUI();
    syncPostUI();
    selectLayer(0);
    time = 0;
    redrawAll();
  }

  function exportDims() {
    const k = $('#expSize').value;
    if (k === 'stage') return [Math.max(1920, W), Math.max(1080, H)];
    return k.split('x').map(Number);
  }

  function downloadHDFromCanvas(outCv, fmtType, ew, eh) {
    const mime = fmtType === 'jpeg' ? 'image/jpeg' : fmtType === 'webp' ? 'image/webp' : 'image/png';
    const ext = fmtType === 'jpeg' ? 'jpg' : fmtType;
    const a = document.createElement('a');
    a.href = outCv.toDataURL(mime, 0.96);
    a.download = `omniesfera-${ew}x${eh}.${ext}`;
    a.click();
    msg(`Frame HD capturado (${ew}×${eh})`);
  }

  function exportImage() {
    const snap = createFrozenSnapshot();
    const [ew, eh] = exportDims();
    const outCv = renderFrozenHD(snap, ew, eh);
    downloadHDFromCanvas(outCv, $('#expFmt').value, ew, eh);
  }

  function exportTxt() {
    const snap = createFrozenSnapshot();
    const [ew, eh] = exportDims();
    const outCv = renderFrozenHD(snap, ew, eh);
    const { cols, rows, text } = exportPostRenderer.exportAsciiText(outCv, ew, eh, snap.post);
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = `omniesfera-${cols}x${rows}.txt`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    msg(`ASCII ${cols}×${rows} exportado`);
  }

  $('#bExportImg').onclick = exportImage;
  $('#bExportTxt').onclick = exportTxt;

  /* ---------- modal ---------- */
  const modal = $('#modal');
  function openModal(kind) {
    const act = $('#mAct');
    act.replaceChildren();
    const mk = (txt, fn, cls) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'hw-btn' + (cls ? ' ' + cls : '');
      b.textContent = txt;
      b.onclick = fn;
      act.appendChild(b);
      return b;
    };
    const ta = $('#mText'), img = $('#mImg');
    if (kind === 'frame') {
      const snap = createFrozenSnapshot();
      const aspect = snap.refW / (snap.refH || 1);
      const is169 = Math.abs(aspect - 16 / 9) < 0.02;
      const ew = is169 ? 1920 : (aspect >= 1 ? Math.max(1920, snap.refW) : 1080);
      const eh = is169 ? 1080 : (aspect >= 1 ? Math.round(ew / aspect) : clamp(Math.round(ew / aspect), 1080, 1920));
      const outCv = renderFrozenHD(snap, ew, eh);
      const dataUrl = outCv.toDataURL('image/png');

      $('#mTitle').textContent = `Frame HD exacto · ${ew} × ${eh}`;
      $('#mHelp').textContent = 'Generado directamente desde código al instante de captura, sin movimiento ni pérdida de detalle.';
      ta.hidden = true; img.hidden = false;
      img.src = dataUrl;
      mk('Descargar PNG', () => downloadHDFromCanvas(outCv, 'png', ew, eh), 'primary');
      mk('JPG', () => downloadHDFromCanvas(outCv, 'jpeg', ew, eh));
      mk('WEBP', () => downloadHDFromCanvas(outCv, 'webp', ew, eh));
    } else {
      $('#mTitle').textContent = 'Proyecto JSON';
      $('#mHelp').textContent = 'Copiá el JSON o pegá uno para cargar tu escena.';
      ta.hidden = false; img.hidden = true; ta.value = serialize();
      mk('Copiar', () => {
        ta.select();
        try { navigator.clipboard.writeText(ta.value).then(() => msg('JSON copiado')).catch(() => msg('Ctrl+C')); }
        catch (_) { msg('Ctrl+C'); }
      });
      mk('Abrir .json', () => $('#file').click());
      mk('Cargar', () => {
        try { loadProject(ta.value); modal.hidden = true; msg('Proyecto cargado'); }
        catch (_) { msg('JSON inválido'); }
      }, 'primary');
    }
    mk('Cerrar', () => { modal.hidden = true; });
    modal.hidden = false;
  }
  $('#file').onchange = (e) => {
    const f = e.target.files[0]; if (!f) return;
    if (Sec) {
      const chk = Sec.validateJsonFile(f);
      if (!chk.ok) { msg(chk.reason); e.target.value = ''; return; }
    }
    const r = new FileReader(); r.onload = () => { $('#mText').value = String(r.result || '').slice(0, Sec ? Sec.MAX_PROJECT_BYTES : 524288); };
    r.readAsText(f); e.target.value = '';
  };
  modal.addEventListener('pointerdown', (e) => { if (e.target === modal) modal.hidden = true; });
  $('#bProject').onclick = () => openModal('project');
  $('#bFrame').onclick = () => openModal('frame');
  $('#bRandom').onclick = randomize;
  $('#bUndo').onclick = undoRandom;

  let msgT;
  function msg(t) {
    const m = $('#msg'); m.textContent = t;
    clearTimeout(msgT);
    msgT = setTimeout(() => { m.textContent = ''; }, 3200);
  }

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      modal.hidden = true;
      if (isFull || isExpanded) { isFull = false; isExpanded = false; syncFullscreenUI(); }
    }
    const tag = (e.target.tagName || '').toLowerCase();
    if (['input', 'textarea', 'select'].includes(tag)) return;
    if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
    else if (e.key === 'e' || e.key === 'E') { e.preventDefault(); toggleExpand(); }
    else if (e.key === 'f' || e.key === 'F') { e.preventDefault(); toggleFullscreen(); }
    else if (e.key === 'h' || e.key === 'H') { e.preventDefault(); toggleZen(); }
    else if (e.key >= '1' && e.key <= '4') selectLayer(+e.key - 1);
  });

  /* ---------- boot ---------- */
  initIcons();
  const pSel = $('#presetSel');
  const pNone = document.createElement('option'); pNone.value = ''; pNone.textContent = 'Personalizado';
  pSel.appendChild(pNone);
  PRESET_NAMES.forEach((name) => {
    const o = document.createElement('option'); o.value = name; o.textContent = name;
    pSel.appendChild(o);
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'preset-btn'; b.textContent = name;
    b.onclick = () => applyPreset(name);
    $('#presetGrid').appendChild(b);
  });

  Object.keys(CHARSETS).forEach((k) => {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = k;
    b.onclick = () => { $('#data').value = CHARSETS[k]; parseData(CHARSETS[k]); };
    $('#charsets').appendChild(b);
  });
  $('#data').addEventListener('input', (e) => parseData(e.target.value));

  /* Sincronizar botón FPS inicial (30 fps automático en móvil lite, 60 fps en escritorio) */
  $$('#fpsSeg button').forEach((x) => x.classList.toggle('on', +x.dataset.fps === fps));

  parseData($('#data').value);
  buildPostAndOpticsUI();
  buildLayerKnobs();
  sel = 0;
  applyPreset('Respiración');
  layers[0].auto.distort = [{ t: 0, v: 30 }, { t: 8, v: 85 }, { t: 18, v: 25 }, { t: 30, v: 60 }];
  layers[0].auto.hue = [{ t: 0, v: 140 }, { t: 15, v: 300 }, { t: 30, v: 140 }];
  layers[0].fx = [{ t: 0, e: 'flow' }, { t: 10, e: 'wave' }, { t: 20, e: 'plasma' }];
  buildLanes();
  fit();
  redrawAll();

  /* Cachear referencias DOM para evitar querySelector a 60Hz */
  const elClock = $('#clock');
  const elPlayhead = $('#playhead');
  const elTlPane = $('#mpane-tl');
  const elLoad = $('#load');
  const elCpuBox = elLoad.parentElement;
  const elCpuBar = $('#cpuBar');
  const elHud = $('#hud');

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) last = performance.now();
  });

  let last = 0, ema = 0, acc = 0, uiAcc = 0, lastClockTxt = '';
  function frame(ts) {
    requestAnimationFrame(frame);
    if (!W || !H) return;
    const effFps = Math.max(15, Math.round(fps / paceDiv));
    const iv = 1000 / effFps;
    const el = ts - last;
    if (el < iv - 1) return;
    last = ts - (el % iv);
    const dt = Math.min(el / 1000, 0.1);
    const t0 = performance.now();

    if (playing) {
      time += dt;
      if (time >= dur) {
        if (loop) time -= dur;
        else { time = dur; setPlay(false); }
      }
      applyAuto(time);
    }
    computeEff(dt);
    for (let i = 0; i < layers.length; i++) {
      const L = layers[i];
      const R_ = L.eff;
      L.t += (dt * R_.speed) / 100 * 2.5;
      L.hp += dt * R_.cycle * 2.4;
      L.rot += (dt * R_.rotation) / 100 * 1.5;
    }

    renderSceneTo(ctx, masterCv, masterCtx, W, H);

    const cost = performance.now() - t0;
    /* Ataque rápido ante picos, recuperación suave para no oscilar */
    ema = cost > ema ? ema * 0.55 + cost * 0.45 : ema * 0.88 + cost * 0.12;
    const ratio = ema / iv;
    const spike = cost / iv;

    /* Gobernador por niveles con histéresis + pacing adaptativo (mantiene CPU < 200% incluso en móvil) */
    if ((ratio > 0.92 || spike > 1.35) && ts - lastTierChange > 260) {
      if (govTier < QUALITY_TIERS.length - 1) {
        govTier++;
        lastTierChange = ts;
      } else if (paceDiv < 2 && (ratio > 1.15 || spike > 1.5)) {
        paceDiv = 2;
        lastTierChange = ts;
      }
    } else if (ratio < 0.48 && ts - lastTierChange > 2400) {
      if (paceDiv > 1) {
        paceDiv = 1;
        lastTierChange = ts;
      } else if (govTier > 0) {
        govTier--;
        lastTierChange = ts;
      }
    }

    /* UI a ~20Hz y solo si es visible (en móvil compacto salta repintado SVG continuo) */
    if (ts - uiAcc >= 50) {
      uiAcc = ts;
      if (!isCompactMobileUI()) {
        syncLayerKnobs();
        if (!elTlPane.hidden) {
          const clk = fmt(time);
          if (clk !== lastClockTxt) {
            elClock.textContent = clk;
            lastClockTxt = clk;
          }
          elPlayhead.style.setProperty('--ph', time / dur);
          for (let i = 0; i < lanes.length; i++) {
            if (lanes[i].dirty) { lanes[i].dirty = false; drawLane(lanes[i]); }
          }
        }
        drawLfoScope(false);
      }
    }

    if (ts - acc > 180) {
      acc = ts;
      const pct = Math.round(ratio * 100);
      elLoad.textContent = pct + '%';
      elCpuBox.classList.toggle('warn', pct >= 60 && pct <= 90);
      elCpuBox.classList.toggle('hot', pct > 90);
      elCpuBar.style.width = clamp(pct, 0, 100) + '%';

      const activeNames = layers.filter((L) => L.on).map((L) => 'L' + (L.i + 1) + ' ' + FXNAME[L.effect]).join(' + ') || 'SIN CAPAS';
      const postTag = post.postMode === 'direct' ? (post.paletteOn ? post.palette : 'DIRECTO') : post.postMode.toUpperCase();
      const engTag = webgl && webgl.isReady() ? 'GPU' : '2D';
      const tierTag = govTier > 0 ? ` · T${govTier}` : '';
      elHud.textContent = `${activeNames} · ${postTag} · ${engTag} · ${W}×${H} · ${stageModeLabel}${tierTag} · ${effFps}fps`;
    }
  }
  requestAnimationFrame(frame);
})();
