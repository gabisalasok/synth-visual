(() => {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;

  const PostFX = window.SynthPostFX;
  const { PRESETS } = window.SynthPresets;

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
  const COLORS = ['#34c759', '#ff2d55', '#0a84ff', '#ff9f0a'];
  const CHARSETS = {
    BLOQUES: '█▓▒░●○◆◇■□+x*·',
    BINARIO: '01',
    ASCII: 'ASCII SYNTH 2026 ~#@&%+=/',
    SÍMBOLOS: '+-*/=<>{}[]()|\\^~#@&%$',
  };

  let layers = [];
  let lfos = [];
  let post = PostFX.createPostState();
  let sel = 0;
  let dur = 30;
  let mode = 'linear';
  let snapOn = false;
  let playing = false;
  let rec = false;
  let loop = false;
  let time = 0;
  let fps = 60;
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
    dataStr = str;
    let g;
    const toks = str.trim().split(/[\s,;]+/).filter(Boolean);
    if (toks.length >= 2 && toks.every((t) => /^\d{1,5}$/.test(t))) {
      g = toks.map((n) => String.fromCodePoint(clamp(+n, 33, 65535)));
    } else {
      g = Array.from(str).filter((ch) => !/\s/.test(ch));
    }
    GL = g.length ? g : Array.from(CHARSETS.BLOQUES);
    GN = GL.length;
  }

  /* ---------- render ---------- */
  const cv = $('#cv');
  const ctx = cv.getContext('2d');
  const masterCv = document.createElement('canvas');
  const masterCtx = masterCv.getContext('2d');
  const postRenderer = PostFX.createRenderer();

  let W = 0;
  let H = 0;
  function fit() {
    const r = $('#stage').getBoundingClientRect();
    const nw = Math.max(0, Math.floor(r.width));
    const nh = Math.max(0, Math.floor(r.height));
    if (nw && nh && (W !== nw || H !== nh)) {
      W = nw;
      H = nh;
      cv.width = W;
      cv.height = H;
      masterCv.width = W;
      masterCv.height = H;
    }
  }
  new ResizeObserver(fit).observe($('#stage'));

  let R, T, D, DI, PU, SZ, HB, CH, CX, CY, LROT, cL, curSize, activeFont;
  function pick(i) { return GL[((i | 0) % GN + GN) % GN]; }
  function put(i, x, y, s, h, l, a) {
    if (CH > 0) {
      x += (Math.random() - 0.5) * CH;
      y += (Math.random() - 0.5) * CH;
    }
    const sz = Math.max(5, Math.round(s));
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
    let c = cell;
    while (((W + 2 * px) / c) * ((H + 2 * py) / c) > 14000) c *= 1.15;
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
      field(lerp(76, 20, D), (i, j, x, y) => {
        put(i + j + (T * 3 | 0), x + Math.sin(j * 0.35 + T) * DI * 0.7, y + Math.cos(i * 0.3 + T * 1.1) * DI * 0.7, sp(T * 2 + i + j), i * 4 + j * 4, 52 + Math.sin(T + i * 0.3) * 18, 1);
      });
    },
    tunnel() {
      const rings = 16, n = Math.round(6 + D * 26), maxR = Math.hypot(W, H) * 0.5;
      for (let k = 0; k < rings; k++) {
        const z = (k / rings + T * 0.12) % 1, r = z * z * maxR * 0.9 + 8;
        for (let j = 0; j < n; j++) {
          const a = (j / n) * TAU + k * 0.3 + T * 0.2, w = Math.sin(a * 3 + T * 2) * DI * 0.5 * z;
          put(k + j, CX + Math.cos(a) * (r + w), CY + Math.sin(a) * (r + w), SZ * (0.35 + z * 1.3) * (1 + Math.sin(T * 3 + j) * PU * 0.4), z * 200 + k * 5, 38 + z * 32, clamp(z * 1.6, 0, 1));
        }
      }
    },
    spiral() {
      const N = Math.round(120 + D * 900), R0 = Math.min(W, H) * 0.5;
      for (let i = 0; i < N; i++) {
        const p = i / N, a = p * TAU * 5 + T, r = p * R0 + Math.sin(T * 2 + p * 9) * DI * 0.5;
        put(i + (T * 4 | 0), CX + Math.cos(a) * r, CY + Math.sin(a) * r, SZ * (0.4 + p * 0.9) * (1 + Math.sin(T * 3 - p * 12) * PU * 0.5), p * 300, 50 + p * 20, 1 - p * 0.4);
      }
    },
    fractal() {
      const depth = D < 0.4 ? 4 : D < 0.8 ? 5 : 6, spread = 0.45 + (DI / 100) * 1.1, len0 = Math.min(W, H) * 0.13;
      const rec_ = (x, y, len, ang, dp) => {
        if (dp === 0) return;
        const ex = x + Math.cos(ang) * len, ey = y + Math.sin(ang) * len;
        put(dp + (T * 4 | 0), ex, ey, SZ * (0.4 + dp * 0.12) * (1 + Math.sin(T * 2 + dp) * PU * 0.4), dp * 50 + ang * 20, 45 + dp * 8, 1);
        for (let k = -1; k <= 1; k++) rec_(ex, ey, len * 0.56, ang + k * spread + Math.sin(T + dp) * 0.12, dp - 1);
      };
      for (let a = 0; a < 6; a++) rec_(CX, CY, len0 * (1 + Math.sin(T) * 0.15), (a / 6) * TAU + T * 0.15, depth);
    },
    particle() {
      const N = Math.round(100 + D * 800), R0 = Math.min(W, H) * 0.62;
      for (let i = 0; i < N; i++) {
        const life = (T * 0.18 + i * 0.61803) % 1, a = i * 2.39996 + T * 0.15 + Math.sin(T * 0.7 + i) * DI * 0.004, r = life * R0;
        put(i, CX + Math.cos(a) * r, CY + Math.sin(a) * r, SZ * (0.4 + life * 0.9) * (1 + Math.sin(T * 3 + i) * PU * 0.5), i * 3 + life * 120, 45 + life * 30, 1 - life);
      }
    },
    wave() {
      field(lerp(70, 22, D), (i, j, x, y) => {
        const w1 = Math.sin(i * 0.35 + T * 2) * DI * 0.6, w2 = Math.cos(j * 0.3 + T * 2.6) * DI * 0.4, w3 = Math.sin((i + j) * 0.15 + T) * DI * 0.3;
        put(i * j + (T * 5 | 0), x + w3 * 0.5, y + w1 + w2, sp(T + i + j), (w1 + w2) * 2 + i * 2, 50 + (w1 + w2) * 0.2, 1);
      });
    },
    kaleido() {
      const segs = 8, wedge = TAU / segs, n = Math.round(20 + D * 110), R0 = Math.min(W, H) * 0.48;
      for (let i = 0; i < n; i++) {
        const p = i / n, th = p * TAU * 1.5 + T * 0.3, a = Math.abs(((th % wedge) + wedge) % wedge - wedge / 2), r = R0 * (0.12 + p * 0.88) + Math.sin(T * 1.3 + p * 8) * DI * 0.6;
        for (let k = 0; k < segs; k++) for (let s = -1; s <= 1; s += 2) {
          const an = k * wedge + a * s;
          put(i + k, CX + Math.cos(an) * r, CY + Math.sin(an) * r, sp(T * 2 + i * 0.4), k * 45 + p * 90, 52 + p * 14, 1);
        }
      }
    },
    grid() {
      field(lerp(72, 22, D), (i, j, x, y) => {
        const dx = x - CX, dy = y - CY, d = Math.hypot(dx, dy) || 1, push = Math.sin(d * 0.018 - T * 2) * DI * 0.55;
        put((d / 22 | 0) + (T * 3 | 0), x + (dx / d) * push, y + (dy / d) * push, SZ * (1 + Math.sin(d * 0.02 - T * 2) * PU * 0.5), d * 0.35, 50 + Math.sin(d * 0.02 - T * 2) * 16, 1);
      });
    },
    orbit() {
      const base = Math.min(W, H) * 0.06;
      for (let o = 0; o < 7; o++) {
        const n = Math.round(6 + D * 24) + o * 2, r = base * (o + 1.2) + Math.sin(T + o) * DI * 0.4, dir = o % 2 ? 1 : -1;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU + T * dir * (0.5 + o * 0.12);
          put(i + o, CX + Math.cos(a) * r, CY + Math.sin(a) * r, SZ * (0.7 + Math.sin(T * 2 + o + i) * PU * 0.5), o * 40, 55, 1);
        }
      }
    },
    plasma() {
      const cell = lerp(44, 18, D);
      field(cell, (i, j, x, y) => {
        const v = Math.sin(i * 0.18 + T) + Math.sin(j * 0.16 + T * 0.7) + Math.sin((i + j) * 0.12 + T * 1.3) + Math.sin(Math.hypot(i - CX / cell, j - CY / cell) * 0.22 - T);
        put(Math.floor((v + 4) * 1.75), x + v * DI * 0.12, y + v * DI * 0.12, SZ * (1 + v * 0.12 * PU * 2), (v + 4) * 45, 35 + (v + 4) * 7, 1);
      });
    },
    matrix() {
      const cw = lerp(44, 18, D), cols = Math.ceil(W / cw) + 1, len = Math.round(8 + D * 12);
      for (let c = 0; c < cols; c++) {
        const h = hash(c + 1), head = (T * (120 + h * 160) + h * H * 5) % (H + len * cw), x = c * cw + Math.sin(T + c) * DI * 0.15;
        for (let k = 0; k < len; k++) {
          const y = head - k * cw * 0.9;
          if (y < -cw || y > H + cw) continue;
          put(c * 7 + k + (T * (5 + h * 8) | 0), x, y, SZ * (0.8 + PU * 0.3 * Math.sin(T * 3 + c)), c * 2, k === 0 ? 92 : 48, 1 - k / len);
        }
      }
    },
    mandala() {
      const R0 = Math.min(W, H) * 0.48;
      for (let k = 0; k < 9; k++) {
        const n = Math.round((8 + k * 5) * (0.5 + D * 0.8)), r = (R0 * (k + 1)) / 9 + Math.sin(T * 1.5 + k) * DI * 0.2;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU + T * 0.25 * (k % 2 ? 1 : -1), w = Math.sin(T * 2 + k + i * 0.7) * DI * 0.18;
          put(k + i, CX + Math.cos(a) * (r + w), CY + Math.sin(a) * (r + w), SZ * (1 - k * 0.04) * (1 + Math.sin(T * 3 + i) * PU * 0.4), a * 40 + k * 28, 45 + k * 3, 1);
        }
      }
    },
    vortex() {
      const n = Math.round(40 + D * 160), R0 = Math.min(W, H) * 0.55;
      for (let s = 0; s < 5; s++) {
        for (let i = 0; i < n; i++) {
          const p = i / n, a = p * TAU * 1.4 + (s / 5) * TAU + T * (s % 2 ? -0.8 : 0.8) + p * p * 3, r = Math.pow(p, 1.15) * R0 + Math.sin(T * 2 + s + p * 10) * DI * 0.3;
          put(i + s * 9, CX + Math.cos(a) * r, CY + Math.sin(a) * r, SZ * (0.4 + p * 0.8) * (1 + Math.sin(T * 2 + i * 0.1) * PU * 0.4), p * 360 + s * 72, 50 + p * 18, 1 - p * 0.5);
        }
      }
    },
    lissa() {
      const n = Math.round(150 + D * 600), A = W * 0.42, B = H * 0.42;
      for (let c = 0; c < 3; c++) {
        for (let i = 0; i < n; i++) {
          const u = (i / n) * TAU, x = CX + Math.sin(u * (3 + c) + T * 0.6) * A, y = CY + Math.sin(u * (2 + c + DI / 100) + T * 0.4 + c) * B;
          put(i + c, x, y, SZ * (0.9 + Math.sin(u * 3 + T * 3) * PU * 0.4), u * 50 + c * 100, 55, 0.9);
        }
      }
    },
    terrain() {
      const rows = 22, cols = Math.round(14 + D * 22), hz = H * 0.32, sc = T * 0.35, idx = Math.floor(sc), fr = sc - idx;
      for (let j = 0; j < rows; j++) {
        const z = (j + fr) / rows, wid = j - idx, base = hz + z * z * (H - hz);
        for (let i = 0; i < cols; i++) {
          const hgt = Math.sin(i * 0.55 + wid * 0.4 + T * 0.3) * 0.6 + Math.sin(i * 0.23 - wid * 0.7) * 0.4;
          put(i + wid, CX + (i / (cols - 1) - 0.5) * W * 1.6 * z, base - hgt * DI * 0.012 * H * z, SZ * (0.3 + z * 1.1), z * 160 + hgt * 40, 35 + z * 38 + hgt * 18, z);
        }
      }
    },
    ripple() {
      const R0 = Math.hypot(W, H) * 0.5;
      for (let c = 0; c < 3; c++) {
        const ox = CX + Math.sin(T * 0.4 + c * 2.1) * W * 0.25, oy = CY + Math.cos(T * 0.33 + c * 1.7) * H * 0.25;
        for (let k = 0; k < 9; k++) {
          const life = (k / 9 + T * 0.12 + c * 0.3) % 1, r = life * R0 * 0.6, n = clamp(Math.round((TAU * r) / lerp(46, 20, D)), 8, 120);
          for (let i = 0; i < n; i++) {
            const a = (i / n) * TAU + T * 0.2, rr = r + Math.sin(a * 4 + T * 3) * DI * 0.15;
            put(k + i, ox + Math.cos(a) * rr, oy + Math.sin(a) * rr, SZ * (1 + PU * 0.4 * Math.sin(T * 4 + k)), c * 110 + life * 90, 50, 1 - life);
          }
        }
      }
    },
  };

  function layerCanvas(L, cw, ch) {
    if (!L.cv || L.cv.width !== cw || L.cv.height !== ch) {
      L.cv = document.createElement('canvas');
      L.cv.width = cw;
      L.cv.height = ch;
      L.cx = L.cv.getContext('2d');
    }
    return L.cx;
  }

  function renderLayer(L, cw = W, ch = H) {
    const prevW = W, prevH = H;
    W = cw; H = ch;
    R = L.eff;
    T = L.t;
    D = R.density / 100;
    DI = R.distort;
    PU = R.pulse / 100;
    SZ = R.scale;
    HB = R.hue + L.hp;
    CH = R.chaos * 0.6;
    CX = W / 2;
    CY = H / 2;
    LROT = L.rot;
    activeFont = PostFX.fontStack(post.font);

    const c = layerCanvas(L, W, H);
    cL = c;
    c.globalCompositeOperation = 'destination-out';
    c.fillStyle = 'rgba(0,0,0,' + (1 - R.trail / 100) + ')';
    c.fillRect(0, 0, W, H);
    c.globalCompositeOperation = 'source-over';
    c.save();
    c.translate(CX, CY);
    c.rotate(L.rot);
    c.translate(-CX, -CY);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    curSize = 0;
    FX[L.effect]();
    c.restore();
    W = prevW; H = prevH;
  }

  function renderSceneTo(targetCtx, srcCv, srcCtx, cw, ch, colScale = 1) {
    srcCtx.globalCompositeOperation = 'source-over';
    srcCtx.globalAlpha = 1;
    srcCtx.fillStyle = post.bgColor || '#000000';
    srcCtx.fillRect(0, 0, cw, ch);

    layers.forEach((L) => {
      if (!L.on) return;
      renderLayer(L, cw, ch);
      srcCtx.globalAlpha = L.eff.opacity / 100;
      srcCtx.globalCompositeOperation = L.blend;
      srcCtx.drawImage(L.cv, 0, 0);
    });
    srcCtx.globalAlpha = 1;
    srcCtx.globalCompositeOperation = 'source-over';

    targetCtx.globalCompositeOperation = 'source-over';
    targetCtx.globalAlpha = 1;
    targetCtx.drawImage(srcCv, 0, 0);
    postRenderer.render(targetCtx, srcCv, cw, ch, post, colScale);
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
          if (L.i === sel) syncSelects();
          refreshChips();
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

  /* ---------- UI: tema, tabs y dock ---------- */
  const THEMES = ['auto', 'light', 'dark'];
  const THEME_LABEL = { auto: 'Auto', light: 'Claro', dark: 'Oscuro' };
  let theme = 'auto';
  try {
    const saved = localStorage.getItem('synth-visual-theme');
    if (THEMES.includes(saved)) theme = saved;
  } catch (_) {}

  function applyTheme(next) {
    theme = next;
    document.documentElement.dataset.theme = theme;
    $('#bTheme').textContent = THEME_LABEL[theme];
    try { localStorage.setItem('synth-visual-theme', theme); } catch (_) {}
  }
  $('#bTheme').onclick = () => {
    applyTheme(THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length]);
  };
  applyTheme(theme);

  let activeTab = 'layer';
  let tlDocked = false;
  const tlNode = $('#tl');

  function syncTimelinePlacement() {
    const isDesktop = window.innerWidth > 960;
    const dockSlot = $('#tlDock');
    const inlineSlot = $('#tlInlineSlot');
    if (activeTab === 'tl') {
      dockSlot.hidden = true;
      if (tlNode.parentElement !== inlineSlot) inlineSlot.appendChild(tlNode);
    } else if (isDesktop && tlDocked) {
      dockSlot.hidden = false;
      if (tlNode.parentElement !== dockSlot) dockSlot.appendChild(tlNode);
    } else {
      dockSlot.hidden = true;
      if (tlNode.parentElement !== inlineSlot) inlineSlot.appendChild(tlNode);
    }
    $('#bDockTl').classList.toggle('on', tlDocked);
    setTimeout(() => { fit(); redrawAll(); }, 0);
  }

  $('#bDockTl').onclick = () => {
    tlDocked = !tlDocked;
    if (tlDocked && activeTab === 'tl') selectTab('layer');
    else syncTimelinePlacement();
  };

  function selectTab(tab) {
    activeTab = tab;
    $$('#deckTabs button').forEach((b) => {
      const on = b.dataset.tab === tab;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', String(on));
    });
    $$('#deckPanes .pane').forEach((p) => { p.hidden = p.id !== 'pane-' + tab; });
    syncTimelinePlacement();
  }
  $('#deckTabs').onclick = (e) => {
    const b = e.target.closest('button');
    if (b) selectTab(b.dataset.tab);
  };
  window.addEventListener('resize', syncTimelinePlacement);

  /* ---------- UI: capas ---------- */
  function refreshChips() {
    const box = $('#chips');
    if (!box.children.length) {
      layers.forEach((L) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'chip';
        b.style.setProperty('--c', L.color);
        b.setAttribute('role', 'tab');
        const dot = document.createElement('i');
        dot.className = 'dot';
        dot.title = 'Activar o silenciar';
        const spn = document.createElement('span');
        spn.textContent = 'L' + (L.i + 1);
        const em = document.createElement('em');
        b.append(dot, spn, em);
        b.addEventListener('click', (e) => {
          if (e.target === dot) {
            L.on = !L.on;
            refreshChips();
            syncSelects();
          } else {
            selectLayer(L.i);
          }
        });
        box.appendChild(b);
      });
    }
    layers.forEach((L, i) => {
      const b = box.children[i];
      b.classList.toggle('off', !L.on);
      b.classList.toggle('sel', i === sel);
      b.setAttribute('aria-selected', String(i === sel));
      b.querySelector('em').textContent = FXNAME[L.effect];
    });
  }

  function syncSelects() {
    const L = layers[sel];
    $('#effSel').value = L.effect;
    $('#blendSel').value = L.blend;
    $('#layerOnSwitch').checked = L.on;
    $('#layerTitle').textContent = 'Capa L' + (L.i + 1);
    $('#tlLayer').textContent = 'L' + (L.i + 1);
    $('#tlLayer').style.color = L.color;
  }

  function selectLayer(i) {
    sel = clamp(i, 0, layers.length - 1);
    refreshChips();
    syncSelects();
    faders.forEach((f) => f.el.style.setProperty('--lc', layers[sel].color));
    buildLanes();
  }

  $('#layerOnSwitch').onchange = (e) => {
    layers[sel].on = e.target.checked;
    refreshChips();
  };

  /* ---------- UI: faders ---------- */
  let faders = [];
  function recordPoint(L, pid, v) {
    const pts = L.auto[pid] || (L.auto[pid] = []);
    for (let i = pts.length - 1; i >= 0; i--) if (Math.abs(pts[i].t - time) < 0.1) pts.splice(i, 1);
    pts.push({ t: time, v });
    pts.sort((a, b) => a.t - b.t);
    if (L.i === sel) markLane(pid);
  }
  function buildFaders() {
    const box = $('#faders');
    box.replaceChildren();
    faders = [];
    PARAMS.forEach((p) => {
      const el = document.createElement('div');
      el.className = 'fader';
      el.tabIndex = 0;
      el.setAttribute('role', 'slider');
      el.setAttribute('aria-label', p.full);
      el.setAttribute('aria-valuemin', p.min);
      el.setAttribute('aria-valuemax', p.max);

      const track = document.createElement('div');
      track.className = 'f-track';
      const fill = document.createElement('i'); fill.className = 'f-fill';
      const mod = document.createElement('i'); mod.className = 'f-mod';
      const thumb = document.createElement('i'); thumb.className = 'f-thumb';
      track.append(fill, mod, thumb);

      const name = document.createElement('b');
      name.className = 'f-name';
      name.textContent = p.name;

      const val = document.createElement('output');
      val.className = 'f-val';
      el.append(track, name, val);

      let grab = null;
      const commit = (v) => {
        v = Math.round(clamp(v, p.min, p.max));
        const L = layers[sel];
        L.params[p.id] = v;
        if (rec && playing) recordPoint(L, p.id, v);
      };
      const fromY = (e) => {
        const r = track.getBoundingClientRect();
        commit(p.min + clamp(1 - (e.clientY - r.top) / r.height, 0, 1) * (p.max - p.min));
      };
      el.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        el.setPointerCapture(e.pointerId);
        grab = sel + p.id;
        touch.add(grab);
        fromY(e);
        el.focus();
      });
      el.addEventListener('pointermove', (e) => { if (grab) fromY(e); });
      const end = () => { if (grab) { touch.delete(grab); grab = null; } };
      el.addEventListener('pointerup', end);
      el.addEventListener('pointercancel', end);
      el.addEventListener('dblclick', () => commit(p.def));
      el.addEventListener('wheel', (e) => {
        e.preventDefault();
        commit(layers[sel].params[p.id] + ((e.deltaY < 0 ? 1 : -1) * (p.max - p.min)) / 50);
      }, { passive: false });
      el.addEventListener('keydown', (e) => {
        const st = ((p.max - p.min) / 50) * (e.shiftKey ? 5 : 1);
        const cur = layers[sel].params[p.id];
        if (e.key === 'ArrowUp' || e.key === 'ArrowRight') { commit(cur + st); e.preventDefault(); }
        else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') { commit(cur - st); e.preventDefault(); }
        else if (e.key === 'Home') { commit(p.min); e.preventDefault(); }
        else if (e.key === 'End') { commit(p.max); e.preventDefault(); }
      });
      box.appendChild(el);
      faders.push({ p, el, val, last: '' });
    });
  }
  function syncFaders() {
    const L = layers[sel];
    faders.forEach((f) => {
      const p = f.p, b = L.params[p.id], e = L.eff[p.id], key = b + '|' + (e | 0);
      if (key === f.last) return;
      f.last = key;
      const span = p.max - p.min;
      f.el.style.setProperty('--p', (b - p.min) / span);
      f.el.style.setProperty('--m', clamp((e - p.min) / span, 0, 1));
      f.el.classList.toggle('modded', Math.abs(e - b) > 0.5);
      f.val.textContent = Math.round(b);
      f.el.setAttribute('aria-valuenow', Math.round(b));
    });
  }

  /* ---------- UI: Cianotipia y Aspecto ---------- */
  function buildPostUI() {
    PostFX.DITHER_ALGOS.forEach(([v, t]) => {
      const o = document.createElement('option');
      o.value = v; o.textContent = t;
      $('#fxAlgo').appendChild(o);
    });
    PostFX.FONTS.forEach(([v, t]) => {
      const o = document.createElement('option');
      o.value = v; o.textContent = t;
      $('#fxFont').appendChild(o);
    });
    PostFX.HALFTONE_SHAPES.forEach(([v, t]) => {
      const b = document.createElement('button');
      b.type = 'button'; b.dataset.shape = v; b.textContent = t;
      $('#htShapeSeg').appendChild(b);
    });
    PostFX.SYMMETRIES.forEach(([v, t]) => {
      const b = document.createElement('button');
      b.type = 'button'; b.dataset.sym = v; b.textContent = t;
      $('#symSeg').appendChild(b);
    });
    PostFX.EXPORT_SIZES.forEach(([v, t]) => {
      const o = document.createElement('option');
      o.value = v; o.textContent = t;
      $('#expSize').appendChild(o);
    });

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
        post.sh = sh;
        post.li = li;
        post.mid = mid || sh;
        post.useMid = !!mid;
        syncPostUI();
      };
      palBox.appendChild(b);
    });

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

    const bindRange = (id, key, fmtOut = (v) => String(v), onVal) => {
      const inp = $(id);
      inp.oninput = () => {
        const v = +inp.value;
        if (onVal) onVal(v);
        else post[key] = v;
        syncPostUI();
      };
      inp._fmt = fmtOut;
    };
    bindRange('#fxLevels', 'levels');
    bindRange('#fxScreenP', 'screenP', (v) => v + 'c');
    bindRange('#fxGain', 'gain', (v) => v + '%');
    bindRange('#fxRot', 'rot', (v) => v + '°');
    bindRange('#fxCols', null, (v) => v + 'col', (v) => {
      if (post.postMode !== 'direct') post.cols[post.postMode] = v;
    });
    bindRange('#fxMix', 'mix', (v) => v + '%');
    bindRange('#fxBright', 'bright');
    bindRange('#fxContrast', 'contrast');
    bindRange('#fxGamma', 'gamma', (v) => v.toFixed(2));
    bindRange('#fxBlack', 'black', (v) => v + '%');
    bindRange('#fxWhite', 'white', (v) => v + '%');
    bindRange('#fxBlur', 'blur');
    bindRange('#fxSharp', 'sharp');
    bindRange('#fxEdge', 'edge');
    bindRange('#fxNoise', 'noise');
    bindRange('#fxScan', 'scan');
    bindRange('#fxGrain', 'grain');
    bindRange('#fxVig', 'vig');
    bindRange('#fxGlow', 'glow');
    bindRange('#fxZoom', 'zoom', (v) => v + '%');
  }

  function syncPostUI() {
    const pm = post.postMode;
    $$('#postModeSeg button').forEach((b) => b.classList.toggle('on', b.dataset.pm === pm));
    $$('.mode-opts').forEach((el) => { el.hidden = el.dataset.for !== pm; });

    $('#rowScreenP').hidden = pm !== 'dither' || post.algo !== 'dots';
    $('#rowCustomRamp').hidden = pm !== 'ascii' || post.ramp !== 'custom';

    const colSpec = PostFX.COLS[pm];
    $('#rowCols').hidden = !colSpec;
    if (colSpec) {
      const colInp = $('#fxCols');
      colInp.min = colSpec[0];
      colInp.max = colSpec[1];
      colInp.step = colSpec[2];
      colInp.value = post.cols[pm];
      $('#oCols').textContent = post.cols[pm] + 'c';
    }

    $('#fxAlgo').value = post.algo;
    $('#fxLevels').value = post.levels; $('#oLevels').textContent = String(post.levels);
    $('#fxScreenP').value = post.screenP; $('#oScreenP').textContent = post.screenP + 'c';
    $('#fxRamp').value = post.ramp;
    $('#fxCustomRamp').value = post.customRamp;
    $('#fxFont').value = post.font;

    $$('#htShapeSeg button').forEach((b) => b.classList.toggle('on', b.dataset.shape === post.shape));
    $('#fxGain').value = post.gain; $('#oGain').textContent = post.gain + '%';
    $('#fxRot').value = post.rot; $('#oRot').textContent = post.rot + '°';

    $$('#palettes .pal-chip').forEach((b) => b.classList.toggle('on', post.paletteOn && b.dataset.pal === post.palette));
    $('#fxPaletteOn').checked = post.paletteOn;
    $('#fxSh').value = post.sh;
    $('#fxMid').value = post.mid;
    $('#fxLi').value = post.li;
    $('#fxUseMid').checked = post.useMid;
    $('#fxGradInk').checked = post.gradInk;
    $('#fxMix').value = post.mix; $('#oMix').textContent = post.mix + '%';

    $('#fxBright').value = post.bright; $('#oBright').textContent = String(post.bright);
    $('#fxContrast').value = post.contrast; $('#oContrast').textContent = String(post.contrast);
    $('#fxGamma').value = post.gamma; $('#oGamma').textContent = Number(post.gamma).toFixed(2);
    $('#fxBlack').value = post.black; $('#oBlack').textContent = post.black + '%';
    $('#fxWhite').value = post.white; $('#oWhite').textContent = post.white + '%';
    $('#fxAuto').checked = post.auto;
    $('#fxInvert').checked = post.invert;

    $('#fxBlur').value = post.blur; $('#oBlur').textContent = String(post.blur);
    $('#fxSharp').value = post.sharp; $('#oSharp').textContent = String(post.sharp);
    $('#fxEdge').value = post.edge; $('#oEdge').textContent = String(post.edge);
    $('#fxNoise').value = post.noise; $('#oNoise').textContent = String(post.noise);
    $('#fxScan').value = post.scan; $('#oScan').textContent = String(post.scan);
    $('#fxGrain').value = post.grain; $('#oGrain').textContent = String(post.grain);
    $('#fxVig').value = post.vig; $('#oVig').textContent = String(post.vig);
    $('#fxGlow').value = post.glow; $('#oGlow').textContent = String(post.glow);

    $$('#symSeg button').forEach((b) => b.classList.toggle('on', b.dataset.sym === post.symmetry));
    $('#fxZoom').value = post.zoom; $('#oZoom').textContent = post.zoom + '%';
    $('#fxBg').value = post.bgColor;

    $('#bExportTxt').hidden = pm !== 'ascii';
  }

  /* ---------- UI: LFOs ---------- */
  let lfoEls = [];
  function buildLfos() {
    const box = $('#lfos');
    box.replaceChildren();
    lfoEls = [];

    lfos.forEach((l, n) => {
      const d = document.createElement('div');
      d.className = 'lfo';

      const head = document.createElement('div');
      head.className = 'lfo-h';
      const title = document.createElement('b');
      title.textContent = 'LFO ' + (n + 1);
      const tgl = document.createElement('input');
      tgl.type = 'checkbox';
      tgl.className = 'ios-switch';
      tgl.setAttribute('aria-label', 'Activar LFO ' + (n + 1));
      head.append(title, tgl);

      const canvas = document.createElement('canvas');

      const row = document.createElement('div');
      row.className = 'lfo-r';
      const shSel = document.createElement('select');
      SHAPES.forEach((s) => {
        const o = document.createElement('option');
        o.value = s; o.textContent = s;
        shSel.appendChild(o);
      });
      const tgSel = document.createElement('select');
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
      row.append(shSel, tgSel);

      const makeSlider = (lblText, min, max, step) => {
        const lbl = document.createElement('label');
        lbl.className = 'sl';
        const spn = document.createElement('span'); spn.textContent = lblText;
        const inp = document.createElement('input');
        inp.type = 'range'; inp.min = min; inp.max = max; inp.step = step;
        const out = document.createElement('output');
        lbl.append(spn, inp, out);
        return { lbl, inp, out };
      };
      const rt = makeSlider('RATE', '0.02', '4', '0.01');
      const dp = makeSlider('DEPTH', '0', '100', '1');

      d.append(head, canvas, row, rt.lbl, dp.lbl);
      box.appendChild(d);

      const ui = () => {
        d.classList.toggle('off', !l.on);
        tgl.checked = !!l.on;
        shSel.value = l.shape;
        tgSel.value = l.target;
        rt.inp.value = l.rate;
        dp.inp.value = l.depth;
        rt.out.textContent = l.rate.toFixed(2) + 'Hz';
        dp.out.textContent = l.depth + '%';
      };
      tgl.onchange = () => { l.on = tgl.checked; ui(); };
      shSel.onchange = (e) => { l.shape = e.target.value; };
      tgSel.onchange = (e) => { l.target = e.target.value; };
      rt.inp.oninput = (e) => { l.rate = +e.target.value; rt.out.textContent = l.rate.toFixed(2) + 'Hz'; };
      dp.inp.oninput = (e) => { l.depth = +e.target.value; dp.out.textContent = l.depth + '%'; };

      ui();
      lfoEls.push({ l, d, cv: canvas, ui });
    });
  }

  function drawLfos() {
    const style = getComputedStyle(document.documentElement);
    const activeCol = style.getPropertyValue('--tint').trim() || '#0a84ff';
    const dimCol = style.getPropertyValue('--label3').trim() || '#8e8e93';
    const dotCol = style.getPropertyValue('--label').trim() || '#fff';

    lfoEls.forEach((o) => {
      const c = o.cv, w = c.clientWidth, h = c.clientHeight;
      if (!w || !h) return;
      const dpr = Math.min(devicePixelRatio || 1, 2);
      if (c.width !== w * dpr) { c.width = w * dpr; c.height = h * dpr; }
      const g = c.getContext('2d');
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      const l = o.l, save = l.ph;
      g.strokeStyle = l.on ? activeCol : dimCol;
      g.lineWidth = 1.6;
      g.beginPath();
      for (let x = 0; x <= w; x += 2) {
        l.ph = x / w;
        const y = h / 2 - lfoVal(l) * (h / 2 - 4);
        x ? g.lineTo(x, y) : g.moveTo(x, y);
      }
      g.stroke();
      l.ph = save;
      if (l.on) {
        g.fillStyle = dotCol;
        g.beginPath();
        g.arc(l.ph * w, h / 2 - lfoVal(l) * (h / 2 - 4), 3, 0, TAU);
        g.fill();
      }
    });
  }

  /* ---------- UI: timeline ---------- */
  let lanes = [];
  const rulerCv = $('#ruler');
  const fmt = (t) => {
    const m = Math.floor(t / 60), s = Math.floor(t % 60), d = Math.floor((t * 10) % 10);
    return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0') + '.' + d;
  };
  function gridStep() {
    const w = rulerCv.clientWidth || 600, pps = w / dur;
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
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
    }
  }
  function drawGrid(c, w, h, labels) {
    const st = gridStep();
    c.lineWidth = 1;
    const style = getComputedStyle(document.documentElement);
    const sepCol = style.getPropertyValue('--sep').trim() || 'rgba(128,128,128,0.2)';
    const lblCol = style.getPropertyValue('--label2').trim() || '#8e8e93';
    for (let t = 0; t <= dur + 0.001; t += st) {
      const x = Math.round((t / dur) * w) + 0.5;
      c.strokeStyle = sepCol;
      c.beginPath();
      c.moveTo(x, labels ? 12 : 0);
      c.lineTo(x, h);
      c.stroke();
      if (labels) {
        c.fillStyle = lblCol;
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
      g.font = '10px monospace';
      g.textBaseline = 'middle';
      pts.forEach((p, i) => {
        const x0 = (p.t / dur) * w, x1 = ((i < pts.length - 1 ? pts[i + 1].t : dur) / dur) * w;
        g.fillStyle = col + '26';
        g.fillRect(x0, 5, Math.max(1, x1 - x0), h - 10);
        g.fillStyle = col;
        g.fillRect(x0, 5, 2, h - 10);
        g.save();
        g.beginPath();
        g.rect(x0, 0, Math.max(0, x1 - x0 - 2), h);
        g.clip();
        g.fillText(FXNAME[p.e] || p.e, x0 + 7, h / 2);
        g.restore();
      });
    } else {
      const P = ln.def, ny = (v) => h - 5 - ((v - P.min) / (P.max - P.min)) * (h - 10);
      if (!pts.length) {
        g.fillStyle = 'rgba(142,142,147,0.6)';
        g.font = '10px monospace';
        g.textBaseline = 'middle';
        g.fillText('libre · click para dibujar', 8, h / 2);
        return;
      }
      g.beginPath();
      for (let x = 0; x <= w; x += 2) {
        const y = ny(evalNum(pts, (x / w) * dur));
        x ? g.lineTo(x, y) : g.moveTo(x, y);
      }
      g.strokeStyle = col;
      g.lineWidth = 1.6;
      g.stroke();
      g.lineTo(w, h);
      g.lineTo(0, h);
      g.fillStyle = col + '22';
      g.fill();
      pts.forEach((p) => {
        g.beginPath();
        g.arc((p.t / dur) * w, ny(p.v), 4, 0, TAU);
        g.fillStyle = col;
        g.fill();
      });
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
      const row = document.createElement('div');
      row.className = 'lane';
      const label = document.createElement('div');
      label.className = 'lane-label';
      label.style.setProperty('--lc', layers[sel].color);
      const spn = document.createElement('span');
      spn.textContent = def.name;
      const xBtn = document.createElement('button');
      xBtn.type = 'button';
      xBtn.className = 'x';
      xBtn.setAttribute('aria-label', 'Borrar lane ' + def.name);
      xBtn.textContent = '×';
      label.append(spn, xBtn);

      const cvWrap = document.createElement('div');
      cvWrap.className = 'lane-cv';
      const cvEl = document.createElement('canvas');
      cvWrap.appendChild(cvEl);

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
        pts.push(pt);
        pts.sort((a, b) => a.t - b.t);
        hit = pts.indexOf(pt);
        created = true;
      }
      drag = { pt: pts[hit], pts, created, moved: false, x0: e.clientX };
      c.setPointerCapture(e.pointerId);
      ln.dirty = true;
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
    $('#bPlay').textContent = v ? '❚❚ Pausa' : '▶ Play';
    $('#bPlayTop').textContent = v ? 'Pausa' : 'Play';
    $('#bPlayTop').classList.toggle('on', v);
    if (!v) setRec(false);
  }
  function setRec(v) {
    rec = v;
    $('#bRec').classList.toggle('on', v);
  }
  const togglePlay = () => { if (!playing && time >= dur) time = 0; setPlay(!playing); };
  $('#bPlay').onclick = togglePlay;
  $('#bPlayTop').onclick = togglePlay;
  $('#bStop').onclick = () => { setPlay(false); time = 0; applyAuto(0); };
  $('#bRec').onclick = () => { if (rec) { setRec(false); return; } if (time >= dur) time = 0; setPlay(true); setRec(true); };
  $('#bLoop').onclick = (e) => { loop = !loop; e.currentTarget.classList.toggle('on', loop); };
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
    fps = +b.dataset.fps;
    $$('#fpsSeg button').forEach((x) => x.classList.toggle('on', x === b));
  };

  /* ---------- presets / random / proyecto / export ---------- */
  function applyPreset(name) {
    const P = PRESETS[name];
    if (!P) return;
    layers = [0, 1, 2, 3].map(mkLayer);
    lfos = [0, 1, 2, 3].map(mkLfo);
    P.L.forEach((c, i) => {
      const L = layers[i];
      L.on = true;
      L.effect = c.e;
      L.blend = c.b || 'lighter';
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
          post.sh = pal[1];
          post.li = pal[2];
          post.mid = pal[3] || pal[1];
          post.useMid = !!pal[3];
        }
      }
    }
    buildLfos();
    syncPostUI();
    selectLayer(Math.min(sel, P.L.length - 1));
    msg('Preset: ' + name);
  }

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
    });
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
    lfoEls.forEach((o) => o.ui());
    syncPostUI();
    selectLayer(layers[sel].on ? sel : layers.findIndex((L) => L.on));
    msg('Combinación aleatoria');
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
      v: 3,
      duration: dur,
      mode,
      data: dataStr,
      post,
      layers: layers.map((L) => ({ on: L.on, effect: L.effect, blend: L.blend, params: L.params, auto: L.auto, fx: L.fx })),
      lfos: lfos.map((l) => ({ on: l.on, shape: l.shape, rate: l.rate, depth: l.depth, target: l.target })),
    }, null, 1);
  }

  function loadProject(txt) {
    const d = JSON.parse(txt);
    if (!d || !Array.isArray(d.layers)) throw new Error('Formato inválido');
    dur = clamp(Math.round(+d.duration) || 30, 5, 300);
    $('#dur').value = dur;
    setMode(['linear', 'smooth', 'step'].includes(d.mode) ? d.mode : 'linear');
    if (typeof d.data === 'string' && d.data) {
      $('#data').value = d.data;
      parseData(d.data);
    }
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
          L.auto[p.id] = a.map((q) => ({ t: clamp(+q.t || 0, 0, 300), v: clamp(+q.v || 0, p.min, p.max) })).sort((x, y) => x.t - y.t);
        }
      });
      if (Array.isArray(s.fx)) {
        L.fx = s.fx.filter((q) => EFFECTS.includes(q.e)).map((q) => ({ t: clamp(+q.t || 0, 0, 300), e: q.e })).sort((x, y) => x.t - y.t);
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

    buildLfos();
    syncPostUI();
    selectLayer(0);
    time = 0;
    redrawAll();
  }

  function exportDims() {
    const k = $('#expSize').value;
    if (k === 'stage') return [Math.max(16, W), Math.max(16, H)];
    const [w, h] = k.split('x').map(Number);
    return [w, h];
  }

  function exportImage() {
    const [ew, eh] = exportDims();
    const fmtType = $('#expFmt').value;
    const outCv = document.createElement('canvas');
    outCv.width = ew;
    outCv.height = eh;
    const outCtx = outCv.getContext('2d');
    const tmpCv = document.createElement('canvas');
    tmpCv.width = ew;
    tmpCv.height = eh;
    const tmpCtx = tmpCv.getContext('2d');

    const scale = W > 0 ? ew / W : 1;
    renderSceneTo(outCtx, tmpCv, tmpCtx, ew, eh, Math.max(1, scale * 0.85));

    const mime = fmtType === 'jpeg' ? 'image/jpeg' : fmtType === 'webp' ? 'image/webp' : 'image/png';
    const ext = fmtType === 'jpeg' ? 'jpg' : fmtType;
    const url = outCv.toDataURL(mime, 0.92);
    const a = document.createElement('a');
    a.href = url;
    a.download = `synth-visual-${ew}x${eh}.${ext}`;
    a.click();
    msg(`Exportado ${ew}×${eh} (${ext.toUpperCase()})`);
  }

  function exportTxt() {
    const [ew, eh] = exportDims();
    const tmpCv = document.createElement('canvas');
    tmpCv.width = ew;
    tmpCv.height = eh;
    const tmpCtx = tmpCv.getContext('2d');
    tmpCtx.fillStyle = post.bgColor || '#000000';
    tmpCtx.fillRect(0, 0, ew, eh);
    layers.forEach((L) => {
      if (!L.on) return;
      renderLayer(L, ew, eh);
      tmpCtx.globalAlpha = L.eff.opacity / 100;
      tmpCtx.globalCompositeOperation = L.blend;
      tmpCtx.drawImage(L.cv, 0, 0);
    });
    tmpCtx.globalAlpha = 1;
    tmpCtx.globalCompositeOperation = 'source-over';

    const { cols, rows, text } = postRenderer.exportAsciiText(tmpCv, ew, eh, post);
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `synth-visual-${cols}x${rows}.txt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    msg(`ASCII exportado (${cols}×${rows})`);
  }

  $('#bExportImg').onclick = exportImage;
  $('#bExportTxt').onclick = exportTxt;

  /* ---------- modal ---------- */
  const modal = $('#modal');
  function openModal(kind) {
    const act = $('#mAct');
    act.replaceChildren();
    modal.hidden = false;
    const mk = (txt, fn, cls) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'ios-btn' + (cls ? ' ' + cls : '');
      b.textContent = txt;
      b.onclick = fn;
      act.appendChild(b);
      return b;
    };
    const ta = $('#mText'), img = $('#mImg');
    if (kind === 'frame') {
      $('#mTitle').textContent = 'Frame capturado';
      $('#mHelp').textContent = 'Descargá el PNG al instante o guardalo desde acá.';
      ta.hidden = true;
      img.hidden = false;
      img.src = cv.toDataURL('image/png');
      mk('Descargar PNG', () => {
        const a = document.createElement('a');
        a.href = img.src;
        a.download = 'synth-visual.png';
        a.click();
      }, 'primary');
    } else {
      $('#mTitle').textContent = 'Proyecto JSON';
      $('#mHelp').textContent = 'Copiá el JSON para guardarlo o pegá uno para cargar tu escena.';
      ta.hidden = false;
      img.hidden = true;
      ta.value = serialize();
      mk('Copiar', () => {
        ta.select();
        try {
          navigator.clipboard.writeText(ta.value).then(() => msg('JSON copiado')).catch(() => msg('Seleccionado: Ctrl+C'));
        } catch (_) { msg('Seleccionado: Ctrl+C'); }
      });
      mk('Abrir .json', () => $('#file').click());
      mk('Cargar', () => {
        try { loadProject(ta.value); modal.hidden = true; msg('Proyecto cargado'); }
        catch (_) { msg('JSON inválido'); }
      }, 'primary');
    }
    mk('Cerrar', () => { modal.hidden = true; });
  }
  $('#file').onchange = (e) => {
    const f = e.target.files[0];
    if (!f) return;
    const r = new FileReader();
    r.onload = () => { $('#mText').value = r.result; };
    r.readAsText(f);
    e.target.value = '';
  };
  modal.addEventListener('pointerdown', (e) => { if (e.target === modal) modal.hidden = true; });
  $('#bProject').onclick = () => openModal('project');
  $('#bFrame').onclick = () => openModal('frame');
  $('#bRandom').onclick = randomize;
  $('#bUndo').onclick = undoRandom;

  let msgT;
  function msg(t) {
    const m = $('#msg');
    m.textContent = t;
    clearTimeout(msgT);
    msgT = setTimeout(() => { m.textContent = ''; }, 3200);
  }

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') modal.hidden = true;
    const tag = (e.target.tagName || '').toLowerCase();
    if (['input', 'textarea', 'select'].includes(tag) || e.target.classList.contains('fader')) return;
    if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
    else if (e.key >= '1' && e.key <= '4') selectLayer(+e.key - 1);
  });

  /* ---------- boot ---------- */
  EFFECTS.forEach((e) => {
    const o = document.createElement('option');
    o.value = e; o.textContent = FXNAME[e];
    $('#effSel').appendChild(o);
  });
  BLENDS.forEach(([val, lbl]) => {
    const o = document.createElement('option');
    o.value = val; o.textContent = lbl;
    $('#blendSel').appendChild(o);
  });
  Object.keys(PRESETS).forEach((name) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'preset-btn';
    b.textContent = name;
    b.onclick = () => applyPreset(name);
    $('#presetGrid').appendChild(b);
  });

  $('#effSel').onchange = (e) => {
    const L = layers[sel];
    L.effect = e.target.value;
    if (rec && playing) {
      L.fx = L.fx.filter((p) => Math.abs(p.t - time) > 0.1);
      L.fx.push({ t: time, e: L.effect });
      L.fx.sort((a, b) => a.t - b.t);
      markLane('__fx');
    }
    refreshChips();
  };
  $('#blendSel').onchange = (e) => { layers[sel].blend = e.target.value; };
  Object.keys(CHARSETS).forEach((k) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = k;
    b.onclick = () => { $('#data').value = CHARSETS[k]; parseData(CHARSETS[k]); };
    $('#charsets').appendChild(b);
  });
  $('#data').addEventListener('input', (e) => parseData(e.target.value));

  parseData($('#data').value);
  buildPostUI();
  buildFaders();
  sel = 0;
  applyPreset('Respiración');
  layers[0].auto.distort = [{ t: 0, v: 30 }, { t: 8, v: 85 }, { t: 18, v: 25 }, { t: 30, v: 60 }];
  layers[0].auto.hue = [{ t: 0, v: 140 }, { t: 15, v: 300 }, { t: 30, v: 140 }];
  layers[0].fx = [{ t: 0, e: 'flow' }, { t: 10, e: 'wave' }, { t: 20, e: 'plasma' }];
  buildLanes();
  syncTimelinePlacement();
  fit();
  redrawAll();

  let last = 0, ema = 0, acc = 0;
  function frame(ts) {
    requestAnimationFrame(frame);
    if (!W || !H) return;
    const iv = 1000 / fps, el = ts - last;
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
    layers.forEach((L) => {
      const R_ = L.eff;
      L.t += (dt * R_.speed) / 100 * 2.5;
      L.hp += dt * R_.cycle * 2.4;
      L.rot += (dt * R_.rotation) / 100 * 1.5;
    });

    renderSceneTo(ctx, masterCv, masterCtx, W, H, 1);

    const cost = performance.now() - t0;
    ema = ema * 0.9 + cost * 0.1;

    syncFaders();
    $('#clock').textContent = fmt(time);
    $('#playhead').style.setProperty('--ph', time / dur);
    lanes.forEach((l) => { if (l.dirty) { l.dirty = false; drawLane(l); } });
    drawLfos();

    if (ts - acc > 120) {
      acc = ts;
      const pct = Math.round((ema / iv) * 100);
      const ld = $('#load');
      ld.textContent = pct + '%';
      ld.classList.toggle('hot', pct > 90);
      const activeNames = layers.filter((L) => L.on).map((L) => 'L' + (L.i + 1) + ' ' + FXNAME[L.effect]).join(' + ') || 'SIN CAPAS';
      const postTag = post.postMode === 'direct' ? (post.paletteOn ? post.palette : 'DIRECTO') : post.postMode.toUpperCase();
      $('#hud').textContent = `${activeNames} · ${postTag} · ${fps}fps`;
    }
  }
  requestAnimationFrame(frame);
})();
