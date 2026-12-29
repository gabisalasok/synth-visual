/* Random de la escena completa, con topes para no saturar CPU/GPU.
   Los faders manuales siguen llegando a su máximo: los topes valen solo para Random. */
(function (root) {
  'use strict';
  const LIMITS = {
    maxLayers: 3,
    lfoRate: [0.02, 1.2],
    lfoDepth: [5, 60],
    params: {
      density: [15, 65], speed: [5, 70], distort: [0, 90], rotation: [-50, 50],
      scale: [10, 30], pulse: [0, 70], hue: [0, 360], cycle: [0, 60],
      trail: [15, 85], chaos: [0, 40], opacity: [30, 100]
    }
  };
  /* Parámetros que aumentan el coste: la modulación no puede pasar su tope. */
  const COSTLY = ['density', 'scale'];

  function scene(o, rnd = Math.random) {
    const int = ([a, b]) => a + Math.floor(rnd() * (b - a + 1));
    const pick = list => list[Math.floor(rnd() * list.length)];
    const value = id => int(LIMITS.params[id]);

    const count = 1 + Math.floor(rnd() * LIMITS.maxLayers);
    const order = [0, 1, 2, 3].map(i => [rnd(), i]).sort((a, b) => a[0] - b[0]).map(p => p[1]);
    const active = order.slice(0, count).sort((a, b) => a - b);

    const layers = o.layers.map((old, i) => {
      const params = {};
      o.params.forEach(p => { params[p.id] = value(p.id); });
      /* La capa de abajo se dibuja sobre negro: overlay la dejaría invisible. */
      const bottom = i === active[0];
      if (bottom) params.opacity = int([80, 100]);
      const blend = pick(bottom ? o.blends.filter(b => b !== 'overlay') : o.blends);
      /* La automatización ya dibujada conserva sus tiempos y recibe valores nuevos. */
      const auto = {};
      Object.entries(old.auto).forEach(([id, pts]) => {
        auto[id] = pts.map(q => ({ t: q.t, v: value(id) }));
      });
      const fx = old.fx.map(q => ({ t: q.t, e: pick(o.effects) }));
      return { on: active.includes(i), effect: pick(o.effects), blend, params, auto, fx };
    });

    const lfos = [0, 1, 2, 3].map(() => {
      const li = pick(active), p = pick(o.params);
      let depth = int(LIMITS.lfoDepth);
      if (COSTLY.includes(p.id)) {
        const L = layers[li];
        const peak = Math.max(L.params[p.id], ...(L.auto[p.id] || []).map(q => q.v));
        const room = (LIMITS.params[p.id][1] - peak) / ((p.max - p.min) / 2) * 100;
        /* Se reparte entre los 4 LFO, que pueden coincidir en el mismo destino. */
        depth = Math.max(0, Math.min(depth, Math.floor(room / 4)));
      }
      const [lo, hi] = LIMITS.lfoRate;
      return {
        on: rnd() < 0.5, shape: pick(o.shapes), rate: +(lo + rnd() * (hi - lo)).toFixed(2),
        depth, target: li + '|' + p.id
      };
    });

    return { layers, lfos, data: pick(o.charsets), mode: pick(['linear', 'smooth', 'step']) };
  }

  const api = { LIMITS, scene };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SynthRandom = api;
})(this);
