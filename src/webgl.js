/* Motor GPU WebGL1 para OMNIESFERA:
   - Renderizado de glifos por lotes (1 draw call por capa activa, cero fillText).
   - Estelas por capa en FBO + los 6 modos de mezcla exactos.
   - Revelado Cianotipia (Directo, Dither, ASCII, Halftone), Paletas 2T/3T,
     Tono, Blur/Nitidez/Sobel, Glow GPU, Scanlines, Grano, Viñeta, Simetría y Zoom
     en shader de fragmentos (cero getImageData en tiempo real).
   - Compatible con WebGL1 (Xiaomi/Mali/Adreno, iOS Safari, Escritorio). */
(function (root) {
  'use strict';

  const MAX_QUADS = 4096;
  const FLOATS_PER_VERT = 8; // x, y, u, v, r, g, b, a
  const FLOATS_PER_QUAD = FLOATS_PER_VERT * 4;
  const ASPECT = 1 / 0.6;

  const PRECIS = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n';

  /* ---------- SHADERS ---------- */
  const GLYPH_VS = `
attribute vec2 aPos;
attribute vec2 aUv;
attribute vec4 aCol;
uniform vec2 uRes;
uniform vec2 uCenter;
uniform vec2 uRotCS;
varying vec2 vUv;
varying vec4 vCol;
void main() {
  vec2 d = aPos - uCenter;
  vec2 p = vec2(d.x * uRotCS.x - d.y * uRotCS.y, d.x * uRotCS.y + d.y * uRotCS.x) + uCenter;
  vec2 ndc = vec2((p.x / uRes.x) * 2.0 - 1.0, 1.0 - (p.y / uRes.y) * 2.0);
  gl_Position = vec4(ndc, 0.0, 1.0);
  vUv = aUv;
  vCol = aCol;
}`;

  const GLYPH_FS = PRECIS + `
uniform sampler2D uTex;
varying vec2 vUv;
varying vec4 vCol;
void main() {
  float m = texture2D(uTex, vUv).a;
  if (m < 0.02) discard;
  gl_FragColor = vec4(vCol.rgb, vCol.a * m);
}`;

  const QUAD_VS = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

  const SOLID_FS = PRECIS + `
uniform vec4 uColor;
void main() {
  gl_FragColor = uColor;
}`;

  const COPY_FS = PRECIS + `
uniform sampler2D uTex;
uniform float uAlpha;
varying vec2 vUv;
void main() {
  gl_FragColor = texture2D(uTex, vUv) * uAlpha;
}`;

  const BLEND_FS = PRECIS + `
uniform sampler2D uDst;
uniform sampler2D uSrc;
uniform float uAlpha;
uniform int uMode; // 0=difference, 1=exclusion, 2=overlay
varying vec2 vUv;
void main() {
  vec3 d = texture2D(uDst, vUv).rgb;
  vec4 sRaw = texture2D(uSrc, vUv);
  float a = clamp(sRaw.a * uAlpha, 0.0, 1.0);
  vec3 s = sRaw.a > 0.001 ? clamp(sRaw.rgb / sRaw.a, 0.0, 1.0) : vec3(0.0);
  vec3 blended;
  if (uMode == 0) {
    blended = abs(d - s);
  } else if (uMode == 1) {
    blended = d + s - 2.0 * d * s;
  } else {
    vec3 lo = 2.0 * d * s;
    vec3 hi = 1.0 - 2.0 * (1.0 - d) * (1.0 - s);
    blended = mix(lo, hi, step(0.5, d));
  }
  gl_FragColor = vec4(mix(d, blended, a), 1.0);
}`;

  const BLUR_FS = PRECIS + `
uniform sampler2D uTex;
uniform vec2 uTexel;
varying vec2 vUv;
void main() {
  vec4 c = texture2D(uTex, vUv) * 0.28;
  c += texture2D(uTex, vUv + vec2(uTexel.x, 0.0)) * 0.14;
  c += texture2D(uTex, vUv - vec2(uTexel.x, 0.0)) * 0.14;
  c += texture2D(uTex, vUv + vec2(0.0, uTexel.y)) * 0.14;
  c += texture2D(uTex, vUv - vec2(0.0, uTexel.y)) * 0.14;
  c += texture2D(uTex, vUv + uTexel) * 0.04;
  c += texture2D(uTex, vUv - uTexel) * 0.04;
  c += texture2D(uTex, vUv + vec2(uTexel.x, -uTexel.y)) * 0.04;
  c += texture2D(uTex, vUv + vec2(-uTexel.x, uTexel.y)) * 0.04;
  gl_FragColor = c;
}`;

  const POST_FS = PRECIS + `
uniform sampler2D uScene;
uniform sampler2D uGlowTex;
uniform sampler2D uAsciiTex;
uniform vec2 uRes;
uniform float uZoom;
uniform int uSym;        // 0=none, 1=mirror-x, 2=mirror-y, 3=quad
uniform int uPostMode;   // 0=direct, 1=dither, 2=ascii, 3=halftone
uniform vec2 uGrid;      // cols, rows
uniform int uAlgo;       // 0=bayer4, 1=bayer8, 2=dots, 3=noise, 4=thresh
uniform float uLevels;
uniform float uScreenP;
uniform float uRampLen;
uniform int uHtShape;    // 0=dot, 1=square, 2=diamond, 3=line
uniform float uGain;
uniform vec2 uHtRotCS;
uniform float uPaletteOn;
uniform vec3 uSh;
uniform vec3 uMid;
uniform vec3 uLi;
uniform vec3 uBg;
uniform float uUseMid;
uniform float uGradInk;
uniform float uMix;
uniform float uLighterInk;
uniform float uBright;
uniform float uContrast;
uniform float uInvGamma;
uniform float uBlack;
uniform float uWhite;
uniform float uBlur;
uniform float uSharp;
uniform float uEdge;
uniform float uNoise;
uniform float uInvert;
uniform float uAuto;
uniform float uScan;
uniform float uGrain;
uniform float uVig;
uniform float uGlow;
uniform float uSeed;
varying vec2 vUv;

float luma(vec3 c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float bayer2(vec2 a) {
  a = mod(floor(a), 2.0);
  return fract(a.x * 0.5 + a.y * a.y * 0.75);
}
float bayer4(vec2 a) {
  return (bayer2(a * 0.5) * 0.25 + bayer2(a)) + 0.03125;
}
float bayer8(vec2 a) {
  return (bayer4(a * 0.5) * 0.25 + bayer2(a)) + 0.0078125;
}

vec2 applyOptics(vec2 uv) {
  vec2 p = uv;
  if (uSym == 1) {
    if (p.x > 0.5) p.x = 1.0 - p.x;
  } else if (uSym == 2) {
    if (p.y < 0.5) p.y = 1.0 - p.y;
  } else if (uSym == 3) {
    if (p.x > 0.5) p.x = 1.0 - p.x;
    if (p.y < 0.5) p.y = 1.0 - p.y;
  }
  if (abs(uZoom - 1.0) > 0.004) {
    p = (p - 0.5) / uZoom + 0.5;
  }
  return p;
}

vec3 sampleSceneSafe(vec2 uv) {
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return uBg;
  return texture2D(uScene, uv).rgb;
}

vec3 sampleFiltered(vec2 uv, vec2 stepUv, out float outL) {
  vec3 c = sampleSceneSafe(uv);
  float baseL = luma(c);
  float curL = baseL;

  if (uBlur > 0.5) {
    vec2 bStep = stepUv * uBlur;
    float s = baseL;
    s += luma(sampleSceneSafe(uv + vec2(bStep.x, 0.0)));
    s += luma(sampleSceneSafe(uv - vec2(bStep.x, 0.0)));
    s += luma(sampleSceneSafe(uv + vec2(0.0, bStep.y)));
    s += luma(sampleSceneSafe(uv - vec2(0.0, bStep.y)));
    s += luma(sampleSceneSafe(uv + bStep));
    s += luma(sampleSceneSafe(uv - bStep));
    s += luma(sampleSceneSafe(uv + vec2(bStep.x, -bStep.y)));
    s += luma(sampleSceneSafe(uv + vec2(-bStep.x, bStep.y)));
    curL = s / 9.0;
  }

  if (uSharp > 0.005) {
    float avg = (
      luma(sampleSceneSafe(uv + vec2(stepUv.x, 0.0))) +
      luma(sampleSceneSafe(uv - vec2(stepUv.x, 0.0))) +
      luma(sampleSceneSafe(uv + vec2(0.0, stepUv.y))) +
      luma(sampleSceneSafe(uv - vec2(0.0, stepUv.y)))
    ) * 0.25;
    curL = curL + (uSharp * 2.4) * (curL - avg);
  }

  if (uEdge > 0.005) {
    float tl = luma(sampleSceneSafe(uv + vec2(-stepUv.x, stepUv.y)));
    float tc = luma(sampleSceneSafe(uv + vec2(0.0, stepUv.y)));
    float tr = luma(sampleSceneSafe(uv + vec2(stepUv.x, stepUv.y)));
    float ml = luma(sampleSceneSafe(uv + vec2(-stepUv.x, 0.0)));
    float mr = luma(sampleSceneSafe(uv + vec2(stepUv.x, 0.0)));
    float bl = luma(sampleSceneSafe(uv + vec2(-stepUv.x, -stepUv.y)));
    float bc = luma(sampleSceneSafe(uv + vec2(0.0, -stepUv.y)));
    float br = luma(sampleSceneSafe(uv + vec2(stepUv.x, -stepUv.y)));
    float gx = -tl - 2.0 * ml - bl + tr + 2.0 * mr + br;
    float gy = -tl - 2.0 * tc - tr + bl + 2.0 * bc + br;
    float mag = min(1.0, length(vec2(gx, gy)) * 0.7);
    curL += (uEdge * 1.5) * mag;
  }

  float v = (curL - uBlack) / max(0.02, uWhite - uBlack) + uBright;
  float ct = uContrast * (uAuto > 0.5 ? 1.22 : 1.0);
  v = (v - 0.5) * ct + 0.5;
  v = clamp(v, 0.0, 1.0);
  if (v > 0.0 && v < 1.0 && abs(uInvGamma - 1.0) > 0.005) {
    v = pow(v, uInvGamma);
  }
  if (uInvert > 0.5) v = 1.0 - v;
  if (uNoise > 0.005) {
    v = clamp(v + (hash12(floor(uv * uGrid) + uSeed) - 0.5) * uNoise, 0.0, 1.0);
  }
  outL = v;
  return c;
}

vec3 evalPalette(float t) {
  if (uUseMid > 0.5) {
    if (t < 0.5) return mix(uSh, uMid, t * 2.0);
    return mix(uMid, uLi, (t - 0.5) * 2.0);
  }
  return mix(uSh, uLi, t);
}

void main() {
  vec2 optUv = applyOptics(vUv);
  vec2 texel = 1.0 / max(uRes, vec2(1.0));
  vec3 col;

  if (uPostMode == 0) {
    float adjL;
    vec3 src = sampleFiltered(optUv, texel * 1.5, adjL);
    if (uPaletteOn > 0.5) {
      vec3 pal = evalPalette(adjL);
      col = mix(pal, src, uMix);
    } else {
      float b0 = luma(src);
      if (abs(uBright) < 0.002 && abs(uContrast - 1.0) < 0.002 && abs(uInvGamma - 1.0) < 0.002 &&
          uBlack < 0.002 && uWhite > 0.998 && uBlur < 0.5 && uSharp < 0.005 &&
          uEdge < 0.005 && uNoise < 0.005 && uInvert < 0.5 && uAuto < 0.5) {
        col = src;
      } else {
        float ratio = b0 > 0.004 ? adjL / b0 : 0.0;
        float addV = b0 <= 0.004 ? adjL : 0.0;
        col = clamp(src * ratio + vec3(addV), 0.0, 1.0);
      }
    }
  } else if (uPostMode == 1) {
    vec2 cellIdx = floor(vUv * uGrid);
    vec2 cellUv = applyOptics((cellIdx + 0.5) / uGrid);
    float adjL;
    vec3 src = sampleFiltered(cellUv, 1.0 / max(uGrid, vec2(1.0)), adjL);
    float t;
    if (uAlgo == 0) {
      t = bayer4(cellIdx);
    } else if (uAlgo == 1) {
      t = bayer8(cellIdx);
    } else if (uAlgo == 2) {
      float tw = 6.2831853 / max(2.0, uScreenP);
      float u = (cellIdx.x + cellIdx.y) * 0.7071;
      float w = (cellIdx.x - cellIdx.y) * 0.7071;
      t = 0.5 - 0.25 * (cos(u * tw) + cos(w * tw));
    } else if (uAlgo == 3) {
      t = hash12(cellIdx + uSeed * 1.37);
    } else {
      t = 0.5;
    }
    float k = max(1.0, uLevels - 1.0);
    float val = adjL * k;
    float fl = floor(val);
    float q = clamp((fl + step(t, val - fl)) / k, 0.0, 1.0);
    vec3 pal = evalPalette(q);
    col = mix(pal, src, uMix * q);
  } else if (uPostMode == 2) {
    vec2 cellCoord = vUv * uGrid;
    vec2 cellIdx = floor(cellCoord);
    vec2 localUv = fract(cellCoord);
    vec2 cellUv = applyOptics((cellIdx + 0.5) / uGrid);
    float adjL;
    vec3 src = sampleFiltered(cellUv, 1.0 / max(uGrid, vec2(1.0)), adjL);
    float v = uLighterInk > 0.5 ? adjL : (1.0 - adjL);
    float rIdx = min(uRampLen - 1.0, floor(v * uRampLen));
    vec2 atlasUv = vec2((rIdx + localUv.x) / max(1.0, uRampLen), 1.0 - localUv.y);
    float mask = texture2D(uAsciiTex, atlasUv).a;
    vec3 ink = uGradInk > 0.5 ? evalPalette(adjL) : uLi;
    ink = mix(ink, src, uMix);
    col = mix(uSh, ink, mask);
  } else {
    float cs = uRes.x / max(1.0, uGrid.x);
    vec2 px = vUv * uRes - uRes * 0.5;
    float co = uHtRotCS.x;
    float si = uHtRotCS.y;
    vec2 rotP = vec2(px.x * co + px.y * si, -px.x * si + px.y * co);
    vec2 cellIdx = floor(rotP / cs + 0.5);
    vec2 cellCenterRot = cellIdx * cs;
    vec2 cellCenterPx = vec2(cellCenterRot.x * co - cellCenterRot.y * si, cellCenterRot.x * si + cellCenterRot.y * co) + uRes * 0.5;
    vec2 cellUv = applyOptics(clamp(cellCenterPx / uRes, 0.0, 1.0));
    float adjL;
    vec3 src = sampleFiltered(cellUv, 1.0 / max(uGrid, vec2(1.0)), adjL);
    float d = uLighterInk > 0.5 ? adjL : (1.0 - adjL);
    vec2 loc = (rotP - cellCenterRot) / cs; // -0.5..0.5
    float inside = 0.0;
    if (d >= 0.03) {
      float aa = 1.2 / max(4.0, cs);
      if (uHtShape == 0) {
        float r = 0.56 * sqrt(d) * uGain;
        inside = 1.0 - smoothstep(r - aa, r + aa, length(loc));
      } else if (uHtShape == 1) {
        float h = 0.54 * sqrt(d) * uGain;
        float dist = max(abs(loc.x), abs(loc.y));
        inside = 1.0 - smoothstep(h - aa, h + aa, dist);
      } else if (uHtShape == 2) {
        float h = 0.58 * sqrt(d) * uGain;
        float dist = (abs(loc.x) + abs(loc.y)) * 0.7071;
        inside = 1.0 - smoothstep(h - aa, h + aa, dist);
      } else {
        float hh = 0.5 * d * uGain;
        inside = (1.0 - smoothstep(0.52 - aa, 0.52 + aa, abs(loc.x))) *
                 (1.0 - smoothstep(hh - aa, hh + aa, abs(loc.y)));
      }
    }
    vec3 ink = uGradInk > 0.5 ? evalPalette(adjL) : uLi;
    ink = mix(ink, src, uMix);
    col = mix(uSh, ink, inside);
  }

  /* Overlays en el mismo pase GPU */
  if (uGlow > 0.005) {
    vec3 gCol = texture2D(uGlowTex, applyOptics(vUv)).rgb;
    if (uPaletteOn > 0.5) {
      float gl = luma(gCol);
      gCol = mix(evalPalette(gl) * gl * 1.45, gCol, uMix);
    }
    col = min(vec3(1.0), col + gCol * (uGlow * 0.62));
  }
  if (uScan > 0.005) {
    float pitch = max(2.0, floor(uRes.x / 320.0 + 0.5));
    float stripe = step(pitch, mod(gl_FragCoord.y, pitch * 2.0));
    col *= mix(1.0, 1.0 - uScan * 0.52, stripe);
  }
  if (uGrain > 0.005) {
    float g = hash12(floor(gl_FragCoord.xy * 0.85) + uSeed * 3.1) - 0.5;
    col = clamp(col + vec3(g * uGrain * 0.35), 0.0, 1.0);
  }
  if (uVig > 0.005) {
    vec2 dv = (vUv - 0.5) * 2.0;
    float r = length(dv);
    float vAmt = smoothstep(0.55, 1.42, r) * (uVig * 0.85);
    col *= (1.0 - vAmt);
  }

  gl_FragColor = vec4(col, 1.0);
}`;

  /* ---------- UTILIDADES ---------- */
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  function hexToRgb01(hex, fallback) {
    const h = typeof hex === 'string' && /^#[0-9a-fA-F]{6}$/.test(hex.trim()) ? hex.trim() : (fallback || '#000000');
    const n = parseInt(h.slice(1), 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }

  /* Conversión rápida HSL -> RGB (h en grados, s=0.88, l en 0..1) */
  function hslToRgb01(hDeg, s, l) {
    const h = (((hDeg % 360) + 360) % 360) / 60;
    const c = (1 - Math.abs(2 * l - 1)) * s;
    const x = c * (1 - Math.abs((h % 2) - 1));
    const m = l - c * 0.5;
    let r = 0, g = 0, b = 0;
    if (h < 1) { r = c; g = x; }
    else if (h < 2) { r = x; g = c; }
    else if (h < 3) { g = c; b = x; }
    else if (h < 4) { g = x; b = c; }
    else if (h < 5) { r = x; b = c; }
    else { r = c; b = x; }
    return [r + m, g + m, b + m];
  }

  function compileShader(gl, type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  }

  function createProgram(gl, vsSrc, fsSrc) {
    const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
    if (!vs || !fs) return null;
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      return null;
    }
    return prog;
  }

  function createTexture(gl, w, h, linear = true) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    const filt = linear ? gl.LINEAR : gl.NEAREST;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filt);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filt);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (w > 0 && h > 0) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    }
    return tex;
  }

  function createFbo(gl, w, h) {
    const tex = createTexture(gl, w, h, true);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { fbo, tex, w, h };
  }

  function resizeFbo(gl, target, w, h) {
    if (target.w === w && target.h === h) return;
    target.w = w;
    target.h = h;
    gl.bindTexture(gl.TEXTURE_2D, target.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  function create(canvas) {
    let gl = null;
    try {
      const opts = {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        premultipliedAlpha: true,
        preserveDrawingBuffer: false,
        powerPreference: 'default',
      };
      gl = canvas.getContext('webgl', opts) || canvas.getContext('experimental-webgl', opts);
    } catch (_) {
      return null;
    }
    if (!gl) return null;

    const pGlyph = createProgram(gl, GLYPH_VS, GLYPH_FS);
    const pSolid = createProgram(gl, QUAD_VS, SOLID_FS);
    const pCopy = createProgram(gl, QUAD_VS, COPY_FS);
    const pBlend = createProgram(gl, QUAD_VS, BLEND_FS);
    const pBlur = createProgram(gl, QUAD_VS, BLUR_FS);
    const pPost = createProgram(gl, QUAD_VS, POST_FS);
    if (!pGlyph || !pSolid || !pCopy || !pBlend || !pBlur || !pPost) return null;

    /* Buffers pre-asignados (cero GC por cuadro) */
    const quadBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

    const verts = new Float32Array(MAX_QUADS * FLOATS_PER_QUAD);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, verts.byteLength, gl.DYNAMIC_DRAW);

    const indices = new Uint16Array(MAX_QUADS * 6);
    for (let i = 0; i < MAX_QUADS; i++) {
      const v = i * 4;
      const o = i * 6;
      indices[o] = v;
      indices[o + 1] = v + 1;
      indices[o + 2] = v + 2;
      indices[o + 3] = v + 2;
      indices[o + 4] = v + 1;
      indices[o + 5] = v + 3;
    }
    const ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);

    /* Ubicaciones cacheadas */
    const locG = {
      aPos: gl.getAttribLocation(pGlyph, 'aPos'),
      aUv: gl.getAttribLocation(pGlyph, 'aUv'),
      aCol: gl.getAttribLocation(pGlyph, 'aCol'),
      uRes: gl.getUniformLocation(pGlyph, 'uRes'),
      uCenter: gl.getUniformLocation(pGlyph, 'uCenter'),
      uRotCS: gl.getUniformLocation(pGlyph, 'uRotCS'),
      uTex: gl.getUniformLocation(pGlyph, 'uTex'),
    };
    const locS = {
      aPos: gl.getAttribLocation(pSolid, 'aPos'),
      uColor: gl.getUniformLocation(pSolid, 'uColor'),
    };
    const locC = {
      aPos: gl.getAttribLocation(pCopy, 'aPos'),
      uTex: gl.getUniformLocation(pCopy, 'uTex'),
      uAlpha: gl.getUniformLocation(pCopy, 'uAlpha'),
    };
    const locB = {
      aPos: gl.getAttribLocation(pBlend, 'aPos'),
      uDst: gl.getUniformLocation(pBlend, 'uDst'),
      uSrc: gl.getUniformLocation(pBlend, 'uSrc'),
      uAlpha: gl.getUniformLocation(pBlend, 'uAlpha'),
      uMode: gl.getUniformLocation(pBlend, 'uMode'),
    };
    const locBl = {
      aPos: gl.getAttribLocation(pBlur, 'aPos'),
      uTex: gl.getUniformLocation(pBlur, 'uTex'),
      uTexel: gl.getUniformLocation(pBlur, 'uTexel'),
    };
    const locP = {};
    [
      'uScene', 'uGlowTex', 'uAsciiTex', 'uRes', 'uZoom', 'uSym', 'uPostMode',
      'uGrid', 'uAlgo', 'uLevels', 'uScreenP', 'uRampLen', 'uHtShape', 'uGain',
      'uHtRotCS', 'uPaletteOn', 'uSh', 'uMid', 'uLi', 'uBg', 'uUseMid',
      'uGradInk', 'uMix', 'uLighterInk', 'uBright', 'uContrast', 'uInvGamma',
      'uBlack', 'uWhite', 'uBlur', 'uSharp', 'uEdge', 'uNoise', 'uInvert',
      'uAuto', 'uScan', 'uGrain', 'uVig', 'uGlow', 'uSeed',
    ].forEach((name) => { locP[name] = gl.getUniformLocation(pPost, name); });
    locP.aPos = gl.getAttribLocation(pPost, 'aPos');

    /* Texturas y FBOs */
    const glyphTex = createTexture(gl, 0, 0, true);
    const asciiTex = createTexture(gl, 0, 0, true);
    const layerFbos = [null, null, null, null];
    let compA = null;
    let compB = null;
    let glowA = null;
    let glowB = null;

    /* Atlas 2D temporales para subir a GPU una sola vez cuando cambia fuente/charset */
    const atlasCv = document.createElement('canvas');
    const atlasCtx = atlasCv.getContext('2d');
    let glyphKey = '';
    let glyphCols = 1;
    let glyphToCol = new Int16Array(0);

    const asciiCv = document.createElement('canvas');
    const asciiCtx = asciiCv.getContext('2d');
    let asciiKey = '';
    let asciiRampLen = 1;

    let displayW = 640;
    let displayH = 360;
    let fboW = 640;
    let fboH = 360;
    let contextLost = false;

    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      contextLost = true;
    });
    canvas.addEventListener('webglcontextrestored', () => {
      contextLost = false;
    });

    function ensureSizes(dw, dh, fw, fh) {
      displayW = Math.max(1, dw);
      displayH = Math.max(1, dh);
      if (canvas.width !== displayW || canvas.height !== displayH) {
        canvas.width = displayW;
        canvas.height = displayH;
      }
      fboW = Math.max(64, fw);
      fboH = Math.max(64, fh);
      if (!compA) compA = createFbo(gl, fboW, fboH);
      else resizeFbo(gl, compA, fboW, fboH);
      if (!compB) compB = createFbo(gl, fboW, fboH);
      else resizeFbo(gl, compB, fboW, fboH);
      const gw = Math.max(48, Math.min(160, Math.round(fboW / 6)));
      const gh = Math.max(27, Math.min(160, Math.round(fboH / 6)));
      if (!glowA) glowA = createFbo(gl, gw, gh);
      else resizeFbo(gl, glowA, gw, gh);
      if (!glowB) glowB = createFbo(gl, gw, gh);
      else resizeFbo(gl, glowB, gw, gh);
      for (let i = 0; i < 4; i++) {
        if (layerFbos[i]) resizeFbo(gl, layerFbos[i], fboW, fboH);
      }
    }

    function ensureGlyphAtlas(glyphs, fontStackStr) {
      const uniq = [];
      const map = new Map();
      const n = glyphs.length;
      if (glyphToCol.length !== n) glyphToCol = new Int16Array(n);
      for (let i = 0; i < n; i++) {
        const ch = glyphs[i];
        let col = map.get(ch);
        if (col === undefined) {
          if (uniq.length >= 64) {
            col = i % uniq.length;
          } else {
            col = uniq.length;
            uniq.push(ch);
            map.set(ch, col);
          }
        }
        glyphToCol[i] = col;
      }
      const key = `${uniq.join('')}|${fontStackStr}`;
      if (key === glyphKey) return;
      glyphKey = key;
      glyphCols = Math.max(1, uniq.length);
      const cell = 56;
      atlasCv.width = glyphCols * cell;
      atlasCv.height = cell;
      atlasCtx.clearRect(0, 0, atlasCv.width, atlasCv.height);
      atlasCtx.font = `600 ${Math.round(cell * 0.84)}px ${fontStackStr}`;
      atlasCtx.textAlign = 'center';
      atlasCtx.textBaseline = 'middle';
      atlasCtx.fillStyle = '#ffffff';
      const py = cell * 0.52;
      for (let i = 0; i < glyphCols; i++) {
        atlasCtx.fillText(uniq[i], (i + 0.5) * cell, py);
      }
      gl.bindTexture(gl.TEXTURE_2D, glyphTex);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlasCv);
    }

    function ensureAsciiAtlas(rampStr, fontStackStr) {
      const key = `${rampStr}|${fontStackStr}`;
      if (key === asciiKey) return;
      asciiKey = key;
      const chars = Array.from(rampStr);
      asciiRampLen = Math.max(1, chars.length);
      const cw = 28;
      const ch = 44;
      asciiCv.width = asciiRampLen * cw;
      asciiCv.height = ch;
      asciiCtx.clearRect(0, 0, asciiCv.width, asciiCv.height);
      asciiCtx.font = `600 ${Math.round(ch * 0.86)}px ${fontStackStr}`;
      asciiCtx.textAlign = 'center';
      asciiCtx.textBaseline = 'middle';
      asciiCtx.fillStyle = '#ffffff';
      const py = ch * 0.53;
      for (let i = 0; i < asciiRampLen; i++) {
        if (chars[i] !== ' ') asciiCtx.fillText(chars[i], (i + 0.5) * cw, py);
      }
      gl.bindTexture(gl.TEXTURE_2D, asciiTex);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, asciiCv);
    }

    function drawFullQuad(aPosLoc) {
      gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
      gl.enableVertexAttribArray(aPosLoc);
      gl.vertexAttribPointer(aPosLoc, 2, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    /* Estado de lote de capa activa */
    let quadCount = 0;
    let curLayerIdx = 0;
    let curTrail = 55;
    let curRot = 0;

    function beginLayer(layerIdx, trail, rot) {
      curLayerIdx = layerIdx;
      curTrail = trail;
      curRot = rot;
      quadCount = 0;
      if (!layerFbos[layerIdx]) {
        layerFbos[layerIdx] = createFbo(gl, fboW, fboH);
      }
    }

    function pushGlyph(glyphIdx, x, y, drawSz, hueDeg, lightPct, alpha) {
      if (quadCount >= MAX_QUADS || alpha < 0.04 || drawSz < 2) return;
      const gn = glyphToCol.length || 1;
      const idx = ((glyphIdx | 0) % gn + gn) % gn;
      const col = glyphToCol[idx];
      const u0 = col / glyphCols;
      const u1 = (col + 1) / glyphCols;
      const box = drawSz * 1.24;
      const half = box * 0.5;
      const x0 = x - half;
      const x1 = x + half;
      const y0 = y - half;
      const y1 = y + half;

      const rgb = hslToRgb01(hueDeg, 0.88, clamp(lightPct, 18, 92) / 100);
      const r = rgb[0], g = rgb[1], b = rgb[2], a = clamp(alpha, 0, 1);

      let o = quadCount * FLOATS_PER_QUAD;
      // v0 (top-left)
      verts[o++] = x0; verts[o++] = y0; verts[o++] = u0; verts[o++] = 0;
      verts[o++] = r;  verts[o++] = g;  verts[o++] = b;  verts[o++] = a;
      // v1 (top-right)
      verts[o++] = x1; verts[o++] = y0; verts[o++] = u1; verts[o++] = 0;
      verts[o++] = r;  verts[o++] = g;  verts[o++] = b;  verts[o++] = a;
      // v2 (bottom-left)
      verts[o++] = x0; verts[o++] = y1; verts[o++] = u0; verts[o++] = 1;
      verts[o++] = r;  verts[o++] = g;  verts[o++] = b;  verts[o++] = a;
      // v3 (bottom-right)
      verts[o++] = x1; verts[o++] = y1; verts[o++] = u1; verts[o++] = 1;
      verts[o++] = r;  verts[o++] = g;  verts[o++] = b;  verts[o++] = a;
      quadCount++;
    }

    function endLayer() {
      const target = layerFbos[curLayerIdx];
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
      gl.viewport(0, 0, fboW, fboH);

      /* Estela / limpieza en GPU */
      if (curTrail <= 4) {
        gl.disable(gl.BLEND);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
      } else {
        gl.enable(gl.BLEND);
        gl.blendEquation(gl.FUNC_ADD);
        gl.blendFunc(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
        gl.useProgram(pSolid);
        gl.uniform4f(locS.uColor, 0, 0, 0, clamp(1 - curTrail / 100, 0.02, 1));
        drawFullQuad(locS.aPos);
      }

      if (quadCount > 0) {
        gl.enable(gl.BLEND);
        gl.blendEquation(gl.FUNC_ADD);
        gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.useProgram(pGlyph);
        gl.uniform2f(locG.uRes, fboW, fboH);
        gl.uniform2f(locG.uCenter, fboW * 0.5, fboH * 0.5);
        gl.uniform2f(locG.uRotCS, Math.cos(curRot), Math.sin(curRot));
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, glyphTex);
        gl.uniform1i(locG.uTex, 0);

        gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, verts.subarray(0, quadCount * FLOATS_PER_QUAD));
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);

        const stride = FLOATS_PER_VERT * 4;
        gl.enableVertexAttribArray(locG.aPos);
        gl.vertexAttribPointer(locG.aPos, 2, gl.FLOAT, false, stride, 0);
        gl.enableVertexAttribArray(locG.aUv);
        gl.vertexAttribPointer(locG.aUv, 2, gl.FLOAT, false, stride, 8);
        gl.enableVertexAttribArray(locG.aCol);
        gl.vertexAttribPointer(locG.aCol, 4, gl.FLOAT, false, stride, 16);

        gl.drawElements(gl.TRIANGLES, quadCount * 6, gl.UNSIGNED_SHORT, 0);

        gl.disableVertexAttribArray(locG.aUv);
        gl.disableVertexAttribArray(locG.aCol);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    function compositeAndPost(layers, post, PostFX, colScale, skipGlow, isLite) {
      /* 1. Componer capas activas en compA (con ping-pong a compB solo para diff/excl/overlay) */
      let dst = compA;
      let alt = compB;
      const bg = hexToRgb01(post.bgColor, '#000000');

      gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo);
      gl.viewport(0, 0, fboW, fboH);
      gl.disable(gl.BLEND);
      gl.clearColor(bg[0], bg[1], bg[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT);

      for (let i = 0; i < layers.length; i++) {
        const L = layers[i];
        if (!L.on || !layerFbos[i]) continue;
        const alpha = clamp(L.eff.opacity / 100, 0, 1);
        if (alpha <= 0.005) continue;

        const blend = L.blend;
        if (blend === 'difference' || blend === 'exclusion' || blend === 'overlay') {
          gl.bindFramebuffer(gl.FRAMEBUFFER, alt.fbo);
          gl.viewport(0, 0, fboW, fboH);
          gl.disable(gl.BLEND);
          gl.useProgram(pBlend);
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, dst.tex);
          gl.uniform1i(locB.uDst, 0);
          gl.activeTexture(gl.TEXTURE1);
          gl.bindTexture(gl.TEXTURE_2D, layerFbos[i].tex);
          gl.uniform1i(locB.uSrc, 1);
          gl.uniform1f(locB.uAlpha, alpha);
          gl.uniform1i(locB.uMode, blend === 'difference' ? 0 : blend === 'exclusion' ? 1 : 2);
          drawFullQuad(locB.aPos);
          const tmp = dst; dst = alt; alt = tmp;
        } else {
          gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo);
          gl.viewport(0, 0, fboW, fboH);
          gl.enable(gl.BLEND);
          gl.blendEquation(gl.FUNC_ADD);
          if (blend === 'lighter') {
            gl.blendFunc(gl.ONE, gl.ONE);
          } else if (blend === 'screen') {
            gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_COLOR);
          } else {
            gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
          }
          gl.useProgram(pCopy);
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, layerFbos[i].tex);
          gl.uniform1i(locC.uTex, 0);
          gl.uniform1f(locC.uAlpha, alpha);
          drawFullQuad(locC.aPos);
        }
      }

      /* 2. Bloom GPU ultraliviano (solo si glow > 0 y no saltado) */
      const useGlow = post.glow > 0 && !skipGlow;
      let glowSrcTex = dst.tex;
      if (useGlow) {
        gl.disable(gl.BLEND);
        gl.useProgram(pBlur);
        gl.bindFramebuffer(gl.FRAMEBUFFER, glowA.fbo);
        gl.viewport(0, 0, glowA.w, glowA.h);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, dst.tex);
        gl.uniform1i(locBl.uTex, 0);
        gl.uniform2f(locBl.uTexel, 2.0 / glowA.w, 2.0 / glowA.h);
        drawFullQuad(locBl.aPos);

        gl.bindFramebuffer(gl.FRAMEBUFFER, glowB.fbo);
        gl.viewport(0, 0, glowB.w, glowB.h);
        gl.bindTexture(gl.TEXTURE_2D, glowA.tex);
        gl.uniform2f(locBl.uTexel, 3.0 / glowB.w, 3.0 / glowB.h);
        drawFullQuad(locBl.aPos);
        glowSrcTex = glowB.tex;
      }

      /* 3. Pase final Uber-PostFX directo a la pantalla (#cv) */
      const pm = post.postMode || 'direct';
      const pmIdx = pm === 'dither' ? 1 : pm === 'ascii' ? 2 : pm === 'halftone' ? 3 : 0;
      if (pmIdx === 2) {
        ensureAsciiAtlas(PostFX.getRamp(post), PostFX.fontStack(post.font));
      }

      const maxCols = isLite
        ? { direct: 180, dither: 180, ascii: 68, halftone: 64 }[pm]
        : { direct: 260, dither: 360, ascii: 180, halftone: 160 }[pm];
      const cols = clamp(
        pm === 'direct' ? maxCols : Math.min(maxCols, Math.round((post.cols[pm] || 120) * colScale)),
        16,
        360
      );
      const rows = Math.max(1, Math.round((cols * displayH) / displayW / (pm === 'ascii' ? ASPECT : 1)));

      const algoMap = { bayer4: 0, bayer8: 1, atkinson: 1, fs: 1, dots: 2, noise: 3, thresh: 4 };
      const htMap = { dot: 0, square: 1, diamond: 2, line: 3 };
      const symMap = { none: 0, 'mirror-x': 1, 'mirror-y': 2, quad: 3 };

      const sh = hexToRgb01(post.sh, '#1c1cb0');
      const mid = hexToRgb01(post.mid, '#4a4ad8');
      const li = hexToRgb01(post.li, '#c7c9d8');
      const lighterInk = (0.2126 * li[0] + 0.7152 * li[1] + 0.0722 * li[2]) >=
                         (0.2126 * sh[0] + 0.7152 * sh[1] + 0.0722 * sh[2]);
      const contrastMul = post.contrast >= 0 ? 1 + post.contrast / 50 : 1 + post.contrast / 110;
      const htRad = ((post.rot || 0) * Math.PI) / 180;

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, displayW, displayH);
      gl.disable(gl.BLEND);
      gl.useProgram(pPost);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, dst.tex);
      gl.uniform1i(locP.uScene, 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, glowSrcTex);
      gl.uniform1i(locP.uGlowTex, 1);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, asciiTex);
      gl.uniform1i(locP.uAsciiTex, 2);

      gl.uniform2f(locP.uRes, displayW, displayH);
      gl.uniform1f(locP.uZoom, clamp(post.zoom || 100, 60, 160) / 100);
      gl.uniform1i(locP.uSym, symMap[post.symmetry] || 0);
      gl.uniform1i(locP.uPostMode, pmIdx);
      gl.uniform2f(locP.uGrid, cols, rows);
      gl.uniform1i(locP.uAlgo, algoMap[post.algo] != null ? algoMap[post.algo] : 1);
      gl.uniform1f(locP.uLevels, clamp(Math.round(post.levels || 2), 2, 6));
      gl.uniform1f(locP.uScreenP, clamp(post.screenP || 6, 3, 14));
      gl.uniform1f(locP.uRampLen, asciiRampLen);
      gl.uniform1i(locP.uHtShape, htMap[post.shape] || 0);
      gl.uniform1f(locP.uGain, (post.gain || 100) / 100);
      gl.uniform2f(locP.uHtRotCS, Math.cos(htRad), Math.sin(htRad));
      gl.uniform1f(locP.uPaletteOn, post.paletteOn ? 1 : 0);
      gl.uniform3f(locP.uSh, sh[0], sh[1], sh[2]);
      gl.uniform3f(locP.uMid, mid[0], mid[1], mid[2]);
      gl.uniform3f(locP.uLi, li[0], li[1], li[2]);
      gl.uniform3f(locP.uBg, bg[0], bg[1], bg[2]);
      gl.uniform1f(locP.uUseMid, post.useMid ? 1 : 0);
      gl.uniform1f(locP.uGradInk, post.gradInk ? 1 : 0);
      gl.uniform1f(locP.uMix, (post.mix || 0) / 100);
      gl.uniform1f(locP.uLighterInk, lighterInk ? 1 : 0);
      gl.uniform1f(locP.uBright, (post.bright || 0) / 100);
      gl.uniform1f(locP.uContrast, contrastMul);
      gl.uniform1f(locP.uInvGamma, 1 / Math.max(0.1, post.gamma || 1));
      gl.uniform1f(locP.uBlack, (post.black || 0) / 100);
      gl.uniform1f(locP.uWhite, (post.white || 100) / 100);
      gl.uniform1f(locP.uBlur, isLite ? Math.min(2, post.blur || 0) : (post.blur || 0));
      gl.uniform1f(locP.uSharp, (post.sharp || 0) / 100);
      gl.uniform1f(locP.uEdge, (post.edge || 0) / 100);
      gl.uniform1f(locP.uNoise, (post.noise || 0) / 100);
      gl.uniform1f(locP.uInvert, post.invert ? 1 : 0);
      gl.uniform1f(locP.uAuto, post.auto ? 1 : 0);
      gl.uniform1f(locP.uScan, (post.scan || 0) / 100);
      gl.uniform1f(locP.uGrain, (post.grain || 0) / 100);
      gl.uniform1f(locP.uVig, (post.vig || 0) / 100);
      gl.uniform1f(locP.uGlow, useGlow ? (post.glow || 0) / 100 : 0);
      gl.uniform1f(locP.uSeed, (post.seed || 7) * 0.13);

      drawFullQuad(locP.aPos);
    }

    return {
      isReady() { return !contextLost; },
      ensureSizes,
      ensureGlyphAtlas,
      beginLayer,
      pushGlyph,
      endLayer,
      compositeAndPost,
    };
  }

  const api = { create, hslToRgb01, hexToRgb01, MAX_QUADS };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SynthWebGL = api;
})(this);
