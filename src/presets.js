/* Presets combinados: escena generativa (capas + LFOs) + revelado Cianotipia. */
(function (root) {
  'use strict';

  const PRESETS = Object.freeze({
    'Respiración': {
      L: [
        { e: 'flow', p: { density: 45, speed: 30, distort: 45, hue: 150, cycle: 15, trail: 62 } },
        { e: 'mandala', b: 'screen', p: { density: 40, speed: 20, scale: 18, hue: 300, cycle: 10, trail: 78, opacity: 70 } },
      ],
      F: [
        { on: 1, shape: 'sine', rate: 0.12, depth: 40, target: '0|distort' },
        { on: 1, shape: 'tri', rate: 0.07, depth: 55, target: '1|hue' },
      ],
      post: { postMode: 'direct', paletteOn: false, contrast: 0, vig: 15, glow: 15 },
    },
    'Cianotipia Fractal': {
      L: [
        { e: 'fractal', p: { density: 52, speed: 26, distort: 50, hue: 210, cycle: 10, trail: 72, scale: 20 } },
        { e: 'orbit', b: 'screen', p: { density: 35, speed: 22, hue: 195, cycle: 12, trail: 68, opacity: 60 } },
      ],
      F: [
        { on: 1, shape: 'sine', rate: 0.1, depth: 45, target: '0|distort' },
        { on: 1, shape: 'tri', rate: 0.05, depth: 30, target: '0|rotation' },
      ],
      post: { postMode: 'dither', algo: 'atkinson', levels: 2, palette: 'Cianotipia', paletteOn: true, contrast: 22, grain: 14, vig: 20 },
    },
    'Riso Mandala': {
      L: [
        { e: 'mandala', p: { density: 48, speed: 24, distort: 40, hue: 330, cycle: 18, trail: 76, scale: 22 } },
        { e: 'kaleido', b: 'screen', p: { density: 38, speed: 28, hue: 260, cycle: 15, trail: 74, opacity: 65 } },
      ],
      F: [{ on: 1, shape: 'sine', rate: 0.08, depth: 45, target: '0|rotation' }],
      post: { postMode: 'halftone', shape: 'dot', gain: 108, rot: 45, palette: 'Rosa riso', paletteOn: true, gradInk: true, contrast: 18, vig: 18 },
    },
    'Fósforo Matrix': {
      L: [
        { e: 'matrix', p: { density: 54, speed: 52, distort: 25, hue: 135, cycle: 8, trail: 55, scale: 18, chaos: 10 } },
        { e: 'wave', b: 'screen', p: { density: 32, speed: 25, hue: 150, trail: 60, opacity: 45 } },
      ],
      F: [{ on: 1, shape: 'rand', rate: 0.85, depth: 25, target: '0|chaos' }],
      post: { postMode: 'ascii', ramp: 'blocks', palette: 'Fósforo', paletteOn: true, scan: 38, glow: 35, contrast: 20 },
    },
    'Azul Prusia': {
      L: [
        { e: 'terrain', p: { density: 58, speed: 38, distort: 55, hue: 200, cycle: 8, trail: 36, scale: 24 } },
        { e: 'ripple', b: 'screen', p: { density: 38, speed: 28, hue: 220, cycle: 10, trail: 75, opacity: 55 } },
      ],
      F: [{ on: 1, shape: 'tri', rate: 0.06, depth: 50, target: '0|distort' }],
      post: { postMode: 'dither', algo: 'bayer4', levels: 3, palette: 'Azul Prusia', paletteOn: true, contrast: 18, grain: 10 },
    },
    'Tinta sobre papel': {
      L: [
        { e: 'lissa', p: { density: 60, speed: 28, distort: 48, hue: 235, cycle: 12, trail: 82, scale: 18 } },
        { e: 'spiral', b: 'screen', p: { density: 34, speed: 22, hue: 215, trail: 70, opacity: 50 } },
      ],
      F: [{ on: 1, shape: 'sine', rate: 0.09, depth: 55, target: '0|distort' }],
      post: { postMode: 'halftone', shape: 'line', gain: 96, rot: 30, palette: 'Tinta sobre papel', paletteOn: true, invert: false, contrast: 24, grain: 16 },
    },
    'Túnel ácido': {
      L: [
        { e: 'tunnel', p: { density: 56, speed: 50, distort: 35, hue: 20, cycle: 45, trail: 70, scale: 20 } },
        { e: 'vortex', b: 'screen', p: { density: 34, speed: 40, hue: 200, cycle: 30, trail: 80, opacity: 60 } },
      ],
      F: [{ on: 1, shape: 'sine', rate: 0.2, depth: 35, target: '0|rotation' }],
      post: { postMode: 'direct', paletteOn: false, symmetry: 'quad', glow: 28, contrast: 10, vig: 24 },
    },
    'Lluvia sucia': {
      L: [
        { e: 'matrix', p: { density: 55, speed: 60, hue: 130, cycle: 6, trail: 50, scale: 18, chaos: 12 } },
        { e: 'plasma', b: 'overlay', p: { density: 30, speed: 20, hue: 280, cycle: 20, trail: 20, opacity: 45 } },
      ],
      F: [{ on: 1, shape: 'rand', rate: 1.1, depth: 30, target: '0|chaos' }],
      post: { postMode: 'dither', algo: 'noise', levels: 2, palette: 'Ámbar', paletteOn: true, scan: 30, grain: 25, edge: 25 },
    },
  });

  const api = { PRESETS };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SynthPresets = api;
})(this);
