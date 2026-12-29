const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Sec = require('../src/security.js');

const ROOT = path.resolve(__dirname, '..');

test('safeParseProject bloquea polución de prototipos y límites excesivos', () => {
  const malicious = '{"v":3,"__proto__":{"polluted":true},"constructor":{"prototype":{"x":1}},"layers":[]}';
  const parsed = Sec.safeParseProject(malicious);
  assert.equal(({}).polluted, undefined);
  assert.equal(Object.prototype.hasOwnProperty.call(parsed, '__proto__'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(parsed, 'constructor'), false);

  assert.throws(() => Sec.safeParseProject(''), /vacío/i);
  assert.throws(() => Sec.safeParseProject('x'.repeat(Sec.MAX_PROJECT_BYTES + 1)), /límite/i);
  assert.throws(() => Sec.safeParseProject('[]'), /inválido/i);
});

test('validateJsonFile exige tamaño seguro y extensión .json', () => {
  assert.equal(Sec.validateJsonFile({ name: 'escena.json', size: 1024, type: 'application/json' }).ok, true);
  assert.equal(Sec.validateJsonFile({ name: 'escena.json', size: 0 }).ok, false);
  assert.equal(Sec.validateJsonFile({ name: 'escena.json', size: Sec.MAX_PROJECT_BYTES + 1 }).ok, false);
  assert.equal(Sec.validateJsonFile({ name: 'payload.html', size: 100, type: 'text/html' }).ok, false);
});

test('saneamiento de colores, rampas, datos y nombres de archivo', () => {
  assert.equal(Sec.sanitizeHexColor('#1C1CB0', '#000000'), '#1c1cb0');
  assert.equal(Sec.sanitizeHexColor('expression(alert(1))', '#000000'), '#000000');
  assert.equal(Sec.sanitizeRamp('abc\u0000\u0007def'), 'abcdef');
  assert.equal(Sec.sanitizeDataStr('01\u0000\u0008'), '01');
  assert.equal(Sec.sanitizeFilename('../../etc/passwd.json'), 'passwd');
  assert.equal(Sec.sanitizeFilename('CON.png'), 'synth-visual');
});

test('auditoría estática: CSP estricto, sin eval/innerHTML/red ni rutas locales expuestas', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.match(html, /http-equiv="Content-Security-Policy"/);
  assert.match(html, /default-src 'none'/);
  assert.match(html, /connect-src 'none'/);
  assert.match(html, /object-src 'none'/);
  assert.match(html, /script-src 'self'/);
  assert.doesNotMatch(html, /\bstyle="/);
  assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)/);

  const srcDir = path.join(ROOT, 'src');
  for (const file of fs.readdirSync(srcDir)) {
    const code = fs.readFileSync(path.join(srcDir, file), 'utf8');
    assert.doesNotMatch(code, /\beval\s*\(/, `${file} usa eval`);
    assert.doesNotMatch(code, /new\s+Function\b/, `${file} usa new Function`);
    assert.doesNotMatch(code, /\.innerHTML\s*=/, `${file} asigna innerHTML`);
    assert.doesNotMatch(code, /\.outerHTML\s*=/, `${file} asigna outerHTML`);
    assert.doesNotMatch(code, /insertAdjacentHTML/, `${file} usa insertAdjacentHTML`);
    assert.doesNotMatch(code, /\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon/, `${file} abre red`);
    assert.doesNotMatch(code, /[A-Z]:\\\\|\/Users\/|127\.0\.0\.1|localhost/, `${file} expone ruta local`);
  }
});
