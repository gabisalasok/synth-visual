const test = require('node:test');
const assert = require('node:assert/strict');
const WGL = require('../src/webgl.js');

test('SynthWebGL: hslToRgb01 y hexToRgb01 convierten colores con precisión', () => {
  const red = WGL.hslToRgb01(0, 1, 0.5);
  assert.ok(Math.abs(red[0] - 1) < 1e-6 && Math.abs(red[1]) < 1e-6 && Math.abs(red[2]) < 1e-6);

  const green = WGL.hslToRgb01(120, 1, 0.5);
  assert.ok(Math.abs(green[0]) < 1e-6 && Math.abs(green[1] - 1) < 1e-6 && Math.abs(green[2]) < 1e-6);

  const blue = WGL.hslToRgb01(-120, 1, 0.5);
  assert.ok(Math.abs(blue[0]) < 1e-6 && Math.abs(blue[1]) < 1e-6 && Math.abs(blue[2] - 1) < 1e-6);

  const hex = WGL.hexToRgb01('#ff8000', '#000000');
  assert.ok(Math.abs(hex[0] - 1) < 1e-6);
  assert.ok(Math.abs(hex[1] - 128 / 255) < 1e-6);
  assert.ok(Math.abs(hex[2]) < 1e-6);

  const fb = WGL.hexToRgb01('invalid', '#ffffff');
  assert.deepEqual(fb, [1, 1, 1]);
});

test('SynthWebGL: create devuelve null si el canvas no soporta WebGL', () => {
  const fakeCanvas = { getContext: () => null };
  assert.equal(WGL.create(fakeCanvas), null);
});
