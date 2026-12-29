/* Controles de ciberseguridad y validación local para Synth Visual (cero red). */
(function (root) {
  'use strict';

  const MAX_PROJECT_BYTES = 512 * 1024; // 512 KB máx para proyectos JSON
  const MAX_DATA_LEN = 256;
  const MAX_AUTO_POINTS = 500;

  const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
  const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f]/g;
  const WINDOWS_RESERVED_RE = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;
  const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

  function sanitizeHexColor(value, fallback = '#000000') {
    return typeof value === 'string' && HEX_COLOR_RE.test(value.trim())
      ? value.trim().toLowerCase()
      : fallback;
  }

  function sanitizeRamp(value, fallback = ' .:-=+*#%@') {
    if (typeof value !== 'string') return fallback;
    const cleaned = value.replace(CONTROL_CHARS_RE, '').slice(0, 80);
    return cleaned.length >= 2 ? cleaned : fallback;
  }

  function sanitizeDataStr(value, fallback = 'ASCII SYNTH 2026 ~#@&%+=/') {
    if (typeof value !== 'string') return fallback;
    const cleaned = value.replace(CONTROL_CHARS_RE, '').slice(0, MAX_DATA_LEN);
    return cleaned.trim().length > 0 ? cleaned : fallback;
  }

  function sanitizeFilename(name, fallback = 'synth-visual') {
    const raw = String(name || '').split(/[\\/]/).pop() || '';
    const noExt = raw.replace(/\.[^.]+$/, '');
    const cleaned = noExt
      .replace(CONTROL_CHARS_RE, '')
      .replace(/[^\p{L}\p{N} _-]+/gu, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 40);
    if (!cleaned || WINDOWS_RESERVED_RE.test(cleaned)) return fallback;
    return cleaned;
  }

  function stripDangerousKeys(val, depth = 0) {
    if (depth > 8 || val === null || typeof val !== 'object') return val;
    if (Array.isArray(val)) return val.map((item) => stripDangerousKeys(item, depth + 1));
    const clean = Object.create(null);
    for (const key of Object.keys(val)) {
      if (FORBIDDEN_KEYS.has(key)) continue;
      clean[key] = stripDangerousKeys(val[key], depth + 1);
    }
    return clean;
  }

  function safeParseProject(text) {
    if (typeof text !== 'string' || text.length === 0) {
      throw new Error('Proyecto vacío');
    }
    if (text.length > MAX_PROJECT_BYTES) {
      throw new Error('El proyecto JSON supera el límite seguro de 512 KB');
    }
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Formato de proyecto inválido');
    }
    return stripDangerousKeys(parsed);
  }

  function validateJsonFile(file) {
    if (!file) return { ok: false, reason: 'No se seleccionó archivo.' };
    if (typeof file.size === 'number') {
      if (file.size <= 0) return { ok: false, reason: 'El archivo está vacío.' };
      if (file.size > MAX_PROJECT_BYTES) {
        return { ok: false, reason: 'El archivo supera el límite seguro de 512 KB.' };
      }
    }
    const name = String(file.name || '').toLowerCase();
    const type = String(file.type || '').toLowerCase();
    if (name && !name.endsWith('.json') && type && type !== 'application/json') {
      return { ok: false, reason: 'Solo se permiten archivos .json.' };
    }
    return { ok: true };
  }

  async function sha256Hex(input) {
    const subtle = root.crypto && root.crypto.subtle;
    if (!subtle) return '';
    let buffer;
    if (typeof input === 'string') buffer = new TextEncoder().encode(input);
    else if (input instanceof Uint8Array) buffer = input;
    else if (input instanceof ArrayBuffer) buffer = new Uint8Array(input);
    else return '';
    const hash = await subtle.digest('SHA-256', buffer);
    const view = new Uint8Array(hash);
    let hex = '';
    for (let i = 0; i < view.length; i++) hex += view[i].toString(16).padStart(2, '0');
    return hex;
  }

  const api = {
    MAX_PROJECT_BYTES,
    MAX_DATA_LEN,
    MAX_AUTO_POINTS,
    sanitizeHexColor,
    sanitizeRamp,
    sanitizeDataStr,
    sanitizeFilename,
    safeParseProject,
    validateJsonFile,
    sha256Hex,
  };

  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SynthSecurity = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
