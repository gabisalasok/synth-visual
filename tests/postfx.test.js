const test = require('node:test');
const assert = require('node:assert');
const PostFX = require('../src/postfx.js');
const { PRESETS } = require('../src/presets.js');

test('paletas y presets combinados están completos y bien formados', () => {
  assert.strictEqual(PostFX.PALETTES.length, 8);
  for (const [name, sh, li, mid] of PostFX.PALETTES) {
    assert.ok(name.length > 0);
    assert.match(sh, /^#[0-9a-f]{6}$/i);
    assert.match(li, /^#[0-9a-f]{6}$/i);
    if (mid !== null) assert.match(mid, /^#[0-9a-f]{6}$/i);
  }
  assert.ok(Object.keys(PRESETS).length >= 8);
});

test('boxBlur, sobel y adjustLuminance mantienen rangos [0, 1]', () => {
  const w = 16;
  const h = 16;
  const n = w * h;
  const pool = PostFX.createBufferPool();
  PostFX.ensurePoolCapacity(pool, n);
  for (let i = 0; i < n; i++) pool.baseL[i] = (i % w) / (w - 1);

  const S = PostFX.createPostState();
  S.contrast = 35;
  S.sharp = 50;
  S.edge = 60;
  S.blur = 1;
  S.auto = true;
  PostFX.adjustLuminance(pool.baseL, pool.adjL, w, h, S, pool);

  for (let i = 0; i < n; i++) {
    assert.ok(Number.isFinite(pool.adjL[i]));
    assert.ok(pool.adjL[i] >= 0 && pool.adjL[i] <= 1);
  }
});

test('ditherQ cuantiza al número exacto de niveles', () => {
  const w = 12;
  const h = 12;
  const n = w * h;
  const pool = PostFX.createBufferPool();
  PostFX.ensurePoolCapacity(pool, n);
  for (let i = 0; i < n; i++) pool.adjL[i] = i / (n - 1);

  for (const [algo] of PostFX.DITHER_ALGOS) {
    const q = PostFX.ditherQ(pool.adjL, w, h, { algo, levels: 3, screenP: 6, seed: 7 }, pool);
    for (let i = 0; i < n; i++) {
      assert.ok(q[i] === 0 || q[i] === 0.5 || q[i] === 1, `${algo}: ${q[i]}`);
    }
  }
});

test('sanitizeHex y sanitizeRamp protegen contra entradas inválidas', () => {
  assert.strictEqual(PostFX.sanitizeHex('#1C1CB0', '#000000'), '#1c1cb0');
  assert.strictEqual(PostFX.sanitizeHex('javascript:alert(1)', '#000000'), '#000000');
  assert.strictEqual(PostFX.sanitizeRamp(''), PostFX.RAMPS.classic);
  assert.strictEqual(PostFX.sanitizeRamp(' .oO@'), ' .oO@');
});
