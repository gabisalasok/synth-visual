/* Random de la escena completa + revelado Cianotipia, con topes para no saturar CPU/GPU.
   Los controles manuales conservan su rango completo: los topes valen solo para Random. */
(function (root) {
  'use strict';

  const LIMITS = {
    maxLayers: 3,
    lfoRate: [0.02, 1.2],
    lfoDepth: [5, 60],
    params: {
      density: [15, 65],
      speed: [5, 70],
      distort: [0, 90],
      rotation: [-50, 50],
      scale: [10, 30],
      pulse: [0, 70],
      hue: [0, 360],
      cycle: [0, 60],
      trail: [15, 85],
      chaos: [0, 40],
      opacity: [30, 100],
    },
    post: {
      cols: { dither: [90, 210], ascii: [40, 104], halftone: [32, 88] },
      levels: [2, 5],
      screenP: [4, 10],
      gain: [65, 130],
      rot: [0, 90],
      mix: [0, 80],
      bright: [-20, 25],
      contrast: [-10, 45],
      gamma: [0.7, 1.5],
      black: [0, 20],
      white: [75, 100],
      blur: [0, 2],
      sharp: [0, 55],
      edge: [0, 60],
      noise: [0, 25],
      scan: [0, 50],
      grain: [0, 45],
      vig: [0, 55],
      glow: [0, 45],
      zoom: [85, 125],
    },
  };

  /* Parámetros que aumentan el coste: la modulación no puede pasar su tope. */
  const COSTLY = ['density', 'scale'];

  function scene(o, rnd = Math.random) {
    const int = ([a, b]) => a + Math.floor(rnd() * (b - a + 1));
    const flt = ([a, b], dec = 2) => +(a + rnd() * (b - a)).toFixed(dec);
    const pick = (list) => list[Math.floor(rnd() * list.length)];
    const value = (id) => int(LIMITS.params[id]);

    const count = 1 + Math.floor(rnd() * LIMITS.maxLayers);
    const order = [0, 1, 2, 3]
      .map((i) => [rnd(), i])
      .sort((a, b) => a[0] - b[0])
      .map((p) => p[1]);
    const active = order.slice(0, count).sort((a, b) => a - b);

    const layers = o.layers.map((old, i) => {
      const params = {};
      o.params.forEach((p) => {
        params[p.id] = value(p.id);
      });
      /* La capa inferior se dibuja sobre fondo: overlay la dejaría invisible. */
      const bottom = i === active[0];
      if (bottom) params.opacity = int([80, 100]);
      const blend = pick(bottom ? o.blends.filter((b) => b !== 'overlay') : o.blends);
      const auto = {};
      Object.entries(old.auto || {}).forEach(([id, pts]) => {
        auto[id] = pts.map((q) => ({ t: q.t, v: value(id) }));
      });
      const fx = (old.fx || []).map((q) => ({ t: q.t, e: pick(o.effects) }));
      return { on: active.includes(i), effect: pick(o.effects), blend, params, auto, fx };
    });

    const lfos = [0, 1, 2, 3].map(() => {
      const li = pick(active);
      const p = pick(o.params);
      let depth = int(LIMITS.lfoDepth);
      if (COSTLY.includes(p.id)) {
        const L = layers[li];
        const peak = Math.max(L.params[p.id], ...(L.auto[p.id] || []).map((q) => q.v));
        const room = ((LIMITS.params[p.id][1] - peak) / ((p.max - p.min) / 2)) * 100;
        depth = Math.max(0, Math.min(depth, Math.floor(room / 4)));
      }
      return {
        on: rnd() < 0.5,
        shape: pick(o.shapes),
        rate: flt(LIMITS.lfoRate, 2),
        depth,
        target: li + '|' + p.id,
      };
    });

    const palList = o.palettes || [['Cianotipia', '#1c1cb0', '#c7c9d8', null]];
    const pal = pick(palList);
    const postModes = o.postModes || ['direct', 'dither', 'ascii', 'halftone'];
    const postMode = pick(postModes);
    const PL = LIMITS.post;

    const post = {
      postMode,
      cols: {
        dither: int(PL.cols.dither),
        ascii: int(PL.cols.ascii),
        halftone: int(PL.cols.halftone),
      },
      algo: pick(o.algos || ['atkinson', 'fs', 'bayer4', 'bayer8', 'dots', 'noise', 'thresh']),
      levels: int(PL.levels),
      screenP: int(PL.screenP),
      ramp: pick(o.ramps || ['classic', 'detailed', 'blocks', 'minimal', 'symbols']),
      font: pick(o.fonts || ['IBM Plex Mono', 'JetBrains Mono', 'Space Mono', 'ui-monospace']),
      shape: pick(o.shapesHt || ['dot', 'square', 'diamond', 'line']),
      gain: int(PL.gain),
      rot: int(PL.rot),
      palette: pal[0],
      paletteOn: postMode !== 'direct' ? true : rnd() < 0.65,
      sh: pal[1],
      li: pal[2],
      mid: pal[3] || pal[1],
      useMid: !!pal[3] && rnd() < 0.8,
      mix: int(PL.mix),
      gradInk: rnd() < 0.5,
      seed: 1 + Math.floor(rnd() * 999),
      bright: int(PL.bright),
      contrast: int(PL.contrast),
      gamma: +(Math.round(flt(PL.gamma, 2) * 20) / 20).toFixed(2),
      black: int(PL.black),
      white: int(PL.white),
      blur: rnd() < 0.35 ? int(PL.blur) : 0,
      sharp: int(PL.sharp),
      edge: rnd() < 0.45 ? int(PL.edge) : 0,
      noise: rnd() < 0.45 ? int(PL.noise) : 0,
      invert: rnd() < 0.18,
      auto: rnd() < 0.35,
      scan: rnd() < 0.55 ? int(PL.scan) : 0,
      grain: rnd() < 0.55 ? int(PL.grain) : 0,
      vig: int(PL.vig),
      glow: rnd() < 0.5 ? int(PL.glow) : 0,
      symmetry: pick(o.symmetries || ['none', 'mirror-x', 'mirror-y', 'quad']),
      zoom: int(PL.zoom),
    };

    return {
      layers,
      lfos,
      data: pick(o.charsets),
      mode: pick(['linear', 'smooth', 'step']),
      post,
    };
  }

  const api = { LIMITS, scene };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SynthRandom = api;
})(this);
