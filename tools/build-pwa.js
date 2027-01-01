/**
 * Bina frontend PWA (folder pwa/) daripada kod frontend Apps Script yang sama.
 * Satu sumber kod: apps-script/Styles.html + Js*.html. Jangan ubah pwa/app.* secara manual.
 *
 *   node tools/build-pwa.js          -> tulis pwa/
 *   node tools/build-pwa.js --check  -> gagal jika pwa/ tidak sepadan dengan sumber
 *
 * pwa/config.js TIDAK ditulis ganti jika sudah wujud (fail khusus sekolah).
 */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'apps-script');
const PWA_SRC = path.join(__dirname, 'pwa');
const OUT = path.join(ROOT, 'pwa');
const JS_PARTS = ['JsCore', 'JsAuth', 'JsUser', 'JsAdmin'];
const ICONS = ['icon-192.png', 'icon-512.png', 'maskable-512.png', 'apple-touch-icon.png', 'favicon-32.png'];

function read(p) { return fs.readFileSync(p, 'utf8'); }
function inner(html, tag) {
  const re = new RegExp('<' + tag + '[^>]*>([\\s\\S]*?)</' + tag + '>', 'g');
  const out = [];
  let m;
  while ((m = re.exec(html))) out.push(m[1].trim());
  if (!out.length) throw new Error('Tiada <' + tag + '> ditemui');
  return out.join('\n');
}

function build() {
  const files = {};
  files['app.css'] = '/* Dijana oleh tools/build-pwa.js daripada apps-script/Styles.html */\n' + inner(read(path.join(SRC, 'Styles.html')), 'style') + '\n';
  files['app.js'] = '/* Dijana oleh tools/build-pwa.js daripada apps-script/Js*.html */\n' +
    JS_PARTS.map(function (n) { return '// ---- ' + n + '\n' + inner(read(path.join(SRC, n + '.html')), 'script'); }).join('\n\n') +
    '\n\n// ---- PWA\n' +
    "if ('serviceWorker' in navigator && IS_PWA) { window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function (e) { console.warn('SW', e); }); }); }\n" +
    'App.start();\n';

  // Markup badan diambil daripada Index.html (tanpa skrip/templat server)
  const index = read(path.join(SRC, 'Index.html'));
  const body = inner(index, 'body').replace(/<script[\s\S]*?<\/script>/g, '').replace(/<\?[\s\S]*?\?>/g, '').replace(/\n\s*\n/g, '\n').trim();
  const csp = [
    "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:",
    "connect-src 'self' https://script.google.com https://script.googleusercontent.com",
    "manifest-src 'self'", "worker-src 'self'", "object-src 'none'", "base-uri 'none'", "form-action 'none'"
  ].join('; ');
  files['index.html'] = [
    '<!DOCTYPE html>',
    '<html lang="ms">',
    '<head>',
    '  <meta charset="utf-8">',
    '  <!-- Dijana oleh tools/build-pwa.js. Jangan ubah secara manual. -->',
    '  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">',
    '  <meta http-equiv="Content-Security-Policy" content="' + csp + '">',
    '  <meta name="referrer" content="no-referrer">',
    '  <meta name="theme-color" content="#203A32">',
    '  <meta name="apple-mobile-web-app-capable" content="yes">',
    '  <meta name="mobile-web-app-capable" content="yes">',
    '  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">',
    '  <meta name="apple-mobile-web-app-title" content="Tempah Bilik">',
    '  <title>SMART ROOM BOOKING</title>',
    '  <link rel="manifest" href="manifest.webmanifest">',
    '  <link rel="icon" type="image/png" sizes="32x32" href="icons/favicon-32.png">',
    '  <link rel="apple-touch-icon" href="icons/apple-touch-icon.png">',
    '  <link rel="stylesheet" href="app.css">',
    '</head>',
    '<body>',
    '  ' + body,
    '  <script src="config.js"></script>',
    '  <script src="app.js"></script>',
    '</body>',
    '</html>',
    ''
  ].join('\n');
  files['manifest.webmanifest'] = read(path.join(PWA_SRC, 'manifest.webmanifest'));

  const shell = ['./', './index.html', './app.css', './app.js', './config.js', './manifest.webmanifest'].concat(ICONS.map(function (i) { return './icons/' + i; }));
  const h = crypto.createHash('sha256');
  ['index.html', 'app.css', 'app.js', 'manifest.webmanifest'].forEach(function (k) { h.update(files[k]); });
  ICONS.forEach(function (i) { h.update(fs.readFileSync(path.join(PWA_SRC, 'icons', i))); });
  const version = h.digest('hex').slice(0, 12);
  files['sw.js'] = read(path.join(PWA_SRC, 'sw.js')).replace("'__VERSION__'", JSON.stringify(version)).replace('__SHELL__', JSON.stringify(shell));
  return { files: files, version: version };
}

function main() {
  const check = process.argv.indexOf('--check') >= 0;
  const r = build();
  const stale = [];
  Object.keys(r.files).forEach(function (name) {
    const p = path.join(OUT, name);
    const cur = fs.existsSync(p) ? read(p) : null;
    if (cur !== r.files[name]) stale.push(name);
  });
  ICONS.forEach(function (i) {
    const a = path.join(PWA_SRC, 'icons', i), b = path.join(OUT, 'icons', i);
    if (!fs.existsSync(b) || !fs.readFileSync(a).equals(fs.readFileSync(b))) stale.push('icons/' + i);
  });
  if (!fs.existsSync(path.join(OUT, 'config.js'))) stale.push('config.js');

  if (check) {
    if (stale.length) { console.error('pwa/ tidak terkini: ' + stale.join(', ') + '\nJalankan: node tools/build-pwa.js'); process.exit(1); }
    console.log('pwa/ terkini (versi ' + r.version + ')');
    return;
  }
  fs.mkdirSync(path.join(OUT, 'icons'), { recursive: true });
  Object.keys(r.files).forEach(function (name) { fs.writeFileSync(path.join(OUT, name), r.files[name]); });
  ICONS.forEach(function (i) { fs.copyFileSync(path.join(PWA_SRC, 'icons', i), path.join(OUT, 'icons', i)); });
  if (!fs.existsSync(path.join(OUT, 'config.js'))) fs.copyFileSync(path.join(PWA_SRC, 'config.example.js'), path.join(OUT, 'config.js'));
  console.log('PWA dibina dalam pwa/ (versi ' + r.version + ')' + (stale.length ? ': ' + stale.join(', ') : ', tiada perubahan'));
}

if (require.main === module) main();
module.exports = { build: build };
