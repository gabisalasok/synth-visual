const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const { LIMITS, estimateCost, scene } = require('../src/random.js');
const PostFX = require('../src/postfx.js');

const app = fs.readFileSync(__dirname + '/../src/app.js', 'utf8');
const params = [...app.matchAll(/\{\s*id:\s*'(\w+)',\s*name:\s*'\w+',\s*full:\s*'[^']+',\s*min:\s*(-?\d+),\s*max:\s*(\d+)/g)]
  .map((m) => ({ id: m[1], min: +m[2], max: +m[3] }));

const input = () => ({
  params,
  effects: ['flow', 'tunnel', 'spiral', 'fractal', 'kaleido', 'lissa', 'matrix'],
  blends: ['lighter', 'screen', 'overlay'],
  shapes: ['sine', 'tri', 'square', 'saw', 'rand'],
  charsets: ['01', 'ab', '█▓▒░'],
  palettes: PostFX.PALETTES,
  algos: PostFX.DITHER_ALGOS.map((x) => x[0]),
  shapesHt: PostFX.HALFTONE_SHAPES.map((x) => x[0]),
  ramps: Object.keys(PostFX.RAMPS),
  fonts: PostFX.FONTS.map((x) => x[0]),
  symmetries: PostFX.SYMMETRIES.map((x) => x[0]),
  duration: 30,
  layers: [0, 1, 2, 3].map(() => ({ auto: { density: [{ t: 0, v: 100 }] }, fx: [{ t: 1, e: 'flow' }] })),
});

test('cada parámetro tiene un tope dentro del rango del fader', () => {
  assert.strictEqual(params.length, 11);
  for (const p of params) {
    const [lo, hi] = LIMITS.params[p.id];
    assert.ok(lo >= p.min && hi <= p.max, p.id);
  }
});

test('respeta los topes y el presupuesto de CPU/GPU en 3000 escenas', () => {
  for (let n = 0; n < 3000; n++) {
    const s = scene(input());
    const on = s.layers.filter((l) => l.on);
    assert.ok(on.length >= 1 && on.length <= LIMITS.maxLayers);
    assert.notStrictEqual(on[0].blend, 'overlay');
    assert.ok(s.estimatedCost <= LIMITS.maxCost, `cost ${s.estimatedCost}`);
    assert.ok(estimateCost(s) <= LIMITS.maxCost);

    s.layers.forEach((L, i) => {
      for (const p of params) {
        const [lo, hi] = LIMITS.params[p.id];
        assert.ok(L.params[p.id] >= lo && L.params[p.id] <= hi, p.id);
        if (p.id !== 'density' && p.id !== 'scale') continue;
        const swing = s.lfos
          .filter((f) => f.target === i + '|' + p.id)
          .reduce((a, f) => a + (f.depth / 100) * ((p.max - p.min) / 2), 0);
        const peak = Math.max(L.params[p.id], ...(L.auto[p.id] || []).map((q) => q.v));
        assert.ok(peak + swing <= hi + 1e-9, p.id);
      }
    });

    const p = s.post;
    assert.ok(p.cols.dither >= LIMITS.post.cols.dither[0] && p.cols.dither <= LIMITS.post.cols.dither[1]);
    assert.ok(p.cols.ascii >= LIMITS.post.cols.ascii[0] && p.cols.ascii <= LIMITS.post.cols.ascii[1]);
    assert.ok(p.cols.halftone >= LIMITS.post.cols.halftone[0] && p.cols.halftone <= LIMITS.post.cols.halftone[1]);
    assert.ok(p.blur >= 0 && p.blur <= LIMITS.post.blur[1]);
    assert.ok(p.zoom >= LIMITS.post.zoom[0] && p.zoom <= LIMITS.post.zoom[1]);
  }
});

test('cambia todos los valores de synth y de Cianotipia', () => {
  const seen = {};
  const add = (k, v) => (seen[k] ||= new Set()).add(v);
  for (let n = 0; n < 300; n++) {
    const s = scene(input());
    add('data', s.data);
    add('mode', s.mode);
    s.layers.forEach((L, i) => {
      add('on' + i, L.on);
      add('effect' + i, L.effect);
      params.forEach((p) => add(p.id + i, L.params[p.id]));
    });
    s.lfos.forEach((f, i) => {
      add('lfoOn' + i, f.on);
      add('rate' + i, f.rate);
      add('target' + i, f.target);
    });
    add('postMode', s.post.postMode);
    add('algo', s.post.algo);
    add('palette', s.post.palette);
    add('symmetry', s.post.symmetry);
    add('contrast', s.post.contrast);
    add('scan', s.post.scan);
    add('glow', s.post.glow);
  }
  for (const [k, v] of Object.entries(seen)) assert.ok(v.size > 1, k);
});

test('modo lite (móvil) respeta el presupuesto reducido en 1000 escenas', () => {
  for (let n = 0; n < 1000; n++) {
    const s = scene({ ...input(), lite: true });
    assert.ok(s.estimatedCost <= LIMITS.liteMaxCost, `lite cost ${s.estimatedCost}`);
    assert.ok(estimateCost(s) <= LIMITS.liteMaxCost);
  }
});
