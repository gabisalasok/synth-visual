/* Random de la escena completa + revelado Cianotipia con presupuesto de recursos (CPU/GPU).
   Evita que la combinación aleatoria dispare el LOAD por encima del límite seguro (~75%).
   Los controles manuales conservan su rango completo: los topes valen solo para Random. */
(function (root) {
  'use strict';

  const FX_WEIGHT = {
    flow: 1.0,
    wave: 1.0,
    grid: 1.0,
    plasma: 1.05,
    matrix: 1.0,
    orbit: 1.1,
    tunnel: 1.35,
    spiral: 1.45,
    particle: 1.4,
    terrain: 1.35,
    vortex: 1.45,
    fractal: 1.95,
    kaleido: 1.8,
    mandala: 1.65,
    lissa: 1.95,
    ripple: 1.75,
  };

  const LIGHT_FX = ['flow', 'wave', 'grid', 'plasma', 'matrix', 'orbit'];

  const LIMITS = {
    maxLayers: 3,
    maxCost: 52,
    liteMaxCost: 38,
    lfoRate: [0.02, 1.2],
    lfoDepth: [5, 55],
    params: {
      density: [15, 52],
      speed: [5, 70],
      distort: [0, 90],
      rotation: [-50, 50],
      scale: [12, 28],
      pulse: [0, 70],
      hue: [0, 360],
      cycle: [0, 60],
      trail: [15, 85],
      chaos: [0, 40],
      opacity: [30, 100],
    },
    post: {
      cols: { dither: [64, 140], ascii: [24, 42], halftone: [20, 40] },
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
      glow: [0, 40],
      zoom: [85, 125],
    },
  };

  const COSTLY = ['density', 'scale'];

  function estimateCost(s) {
    let cost = 0;

    (s.layers || []).forEach((L) => {
      if (!L.on) return;
      const w = FX_WEIGHT[L.effect] || 1.25;
      const d = ((L.params && L.params.density) || 40) / 100;
      const sc = ((L.params && L.params.scale) || 20) / 48;
      cost += 9.5 * w * (0.45 + 0.8 * d) * (0.7 + 0.35 * sc);
    });

    (s.lfos || []).forEach((l) => {
      if (!l.on) return;
      const targetParam = String(l.target || '').split('|')[1];
      cost += COSTLY.includes(targetParam) ? 5.5 : 2.5;
    });

    const p = s.post || {};
    const pm = p.postMode || 'direct';
    if (pm === 'dither') {
      const c = (p.cols && p.cols.dither) || 120;
      cost += 10 + (c / LIMITS.post.cols.dither[1]) * 12;
    } else if (pm === 'ascii') {
      const c = (p.cols && p.cols.ascii) || 36;
      cost += 18 + (c / LIMITS.post.cols.ascii[1]) * 22;
    } else if (pm === 'halftone') {
      const c = (p.cols && p.cols.halftone) || 36;
      cost += 16 + (c / LIMITS.post.cols.halftone[1]) * 22;
    } else {
      cost += 4;
    }

    if (p.blur > 0) cost += 6;
    if (p.sharp > 0) cost += 5;
    if (p.edge > 0) cost += 5;
    if (p.glow > 0) cost += 10;
    if (p.grain > 0) cost += 6;
    if (p.scan > 0) cost += 3;
    if (p.symmetry && p.symmetry !== 'none') cost += 4;
    if (pm === 'direct' && (p.paletteOn || p.contrast !== 0 || p.bright !== 0 || p.auto || p.invert)) {
      cost += 5;
    }

    return Math.round(cost);
  }

  function balanceBudget(res, lightPool, rnd, budgetCap) {
    const cap = budgetCap || LIMITS.maxCost;
    let guard = 0;
    while (estimateCost(res) > cap && guard++ < 28) {
      const p = res.post;
      if (p.glow > 0) {
        p.glow = 0;
        continue;
      }
      if (p.blur > 0 || p.sharp > 0 || p.edge > 0) {
        p.blur = 0;
        p.sharp = 0;
        p.edge = 0;
        continue;
      }
      if (p.grain > 0) {
        p.grain = 0;
        continue;
      }
      if (p.scan > 0 || (p.symmetry && p.symmetry !== 'none')) {
        p.scan = 0;
        p.symmetry = 'none';
        continue;
      }
      const onLayers = res.layers.filter((L) => L.on);
      if (onLayers.length > 2) {
        onLayers[onLayers.length - 1].on = false;
        continue;
      }
      if (p.postMode !== 'direct' && p.cols[p.postMode] > LIMITS.post.cols[p.postMode][0]) {
        p.cols[p.postMode] = Math.max(
          LIMITS.post.cols[p.postMode][0],
          Math.floor(p.cols[p.postMode] * 0.78)
        );
        continue;
      }
      const heavyLayer = onLayers.find((L) => (FX_WEIGHT[L.effect] || 1) > 1.3);
      if (heavyLayer && lightPool.length) {
        heavyLayer.effect = lightPool[Math.floor(rnd() * lightPool.length)];
        continue;
      }
      if (onLayers.length > 1) {
        onLayers[onLayers.length - 1].on = false;
        continue;
      }
      if (p.postMode === 'ascii' || p.postMode === 'halftone') {
        p.postMode = 'dither';
        p.cols.dither = LIMITS.post.cols.dither[0];
        continue;
      }
      onLayers.forEach((L) => {
        L.params.density = Math.max(LIMITS.params.density[0], Math.round(L.params.density * 0.75));
      });
      res.lfos.forEach((l) => {
        l.on = false;
      });
    }
    return estimateCost(res);
  }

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
        on: rnd() < 0.48,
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
      blur: rnd() < 0.3 ? int(PL.blur) : 0,
      sharp: rnd() < 0.4 ? int(PL.sharp) : 0,
      edge: rnd() < 0.4 ? int(PL.edge) : 0,
      noise: rnd() < 0.4 ? int(PL.noise) : 0,
      invert: rnd() < 0.18,
      auto: rnd() < 0.35,
      scan: rnd() < 0.45 ? int(PL.scan) : 0,
      grain: rnd() < 0.45 ? int(PL.grain) : 0,
      vig: int(PL.vig),
      glow: rnd() < 0.4 ? int(PL.glow) : 0,
      symmetry: pick(o.symmetries || ['none', 'mirror-x', 'mirror-y', 'quad']),
      zoom: int(PL.zoom),
    };

    const res = {
      layers,
      lfos,
      data: pick(o.charsets),
      mode: pick(['linear', 'smooth', 'step']),
      post,
    };
    const lightPool = o.effects.filter((e) => LIGHT_FX.includes(e));
    const budgetCap = o.lite ? LIMITS.liteMaxCost : LIMITS.maxCost;
    res.estimatedCost = balanceBudget(res, lightPool.length ? lightPool : o.effects, rnd, budgetCap);
    return res;
  }

  const api = { LIMITS, FX_WEIGHT, estimateCost, scene };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SynthRandom = api;
})(this);
