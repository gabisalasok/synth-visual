const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const { LIMITS, scene } = require('../src/random.js');

const app = fs.readFileSync(__dirname + '/../src/app.js', 'utf8');
const params = [...app.matchAll(/\{id:'(\w+)',name:'\w+',full:'[^']+',min:(-?\d+),max:(\d+)/g)]
  .map(m => ({ id: m[1], min: +m[2], max: +m[3] }));
const input = () => ({
  params, effects: ['a', 'b', 'c'], blends: ['lighter', 'overlay'], shapes: ['sine'], charsets: ['01', 'ab'], duration: 30,
  layers: [0, 1, 2, 3].map(() => ({ auto: { density: [{ t: 0, v: 100 }] }, fx: [{ t: 1, e: 'a' }] }))
});

test('cada parámetro tiene un tope dentro del rango del fader', () => {
  assert.strictEqual(params.length, 11);
  for (const p of params) {
    const [lo, hi] = LIMITS.params[p.id];
    assert.ok(lo >= p.min && hi <= p.max, p.id);
  }
});

test('respeta los topes, también con LFO y automatización', () => {
  for (let n = 0; n < 3000; n++) {
    const s = scene(input());
    const on = s.layers.filter(l => l.on);
    assert.ok(on.length >= 1 && on.length <= LIMITS.maxLayers);
    assert.notStrictEqual(on[0].blend, 'overlay');
    s.layers.forEach((L, i) => {
      for (const p of params) {
        const [lo, hi] = LIMITS.params[p.id];
        assert.ok(L.params[p.id] >= lo && L.params[p.id] <= hi, p.id);
        if (p.id !== 'density' && p.id !== 'scale') continue;
        const swing = s.lfos.filter(f => f.target === i + '|' + p.id)
          .reduce((a, f) => a + f.depth / 100 * (p.max - p.min) / 2, 0);
        const peak = Math.max(L.params[p.id], ...(L.auto[p.id] || []).map(q => q.v));
        assert.ok(peak + swing <= hi + 1e-9, p.id);
      }
    });
  }
});

test('cambia todos los valores', () => {
  const seen = {};
  const add = (k, v) => (seen[k] ||= new Set()).add(v);
  for (let n = 0; n < 300; n++) {
    const s = scene(input());
    add('data', s.data); add('mode', s.mode);
    s.layers.forEach((L, i) => {
      add('on' + i, L.on); add('effect' + i, L.effect);
      params.forEach(p => add(p.id + i, L.params[p.id]));
    });
    s.lfos.forEach((f, i) => { add('lfoOn' + i, f.on); add('rate' + i, f.rate); add('target' + i, f.target); });
  }
  for (const [k, v] of Object.entries(seen)) assert.ok(v.size > 1, k);
});
