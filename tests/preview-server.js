/**
 * Pelayan pratonton tempatan: menghidangkan Index.html sebenar dengan
 * google.script.run palsu yang memanggil backend (mock) melalui HTTP.
 * Untuk ujian UI sahaja — bukan untuk produksi.
 *
 * Juga menghidangkan PWA (folder pwa/) di /pwa/ dengan config.js yang
 * menghala ke /exec (meniru doPost Apps Script).
 *
 *   node tests/preview-server.js [port]
 */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');
const { createContext } = require('./gas-mock');

const DIR = path.join(__dirname, '..', 'apps-script');
const PWA = path.join(__dirname, '..', 'pwa');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const env = createContext({ quiet: true });
env.props.set('SETUP_CODE', process.env.SETUP_CODE || 'KOD-UJIAN-123');

const shim = `<script>
window.google = { script: { run: (function make(ok, fail) {
  return {
    withSuccessHandler: function (f) { return make(f, fail); },
    withFailureHandler: function (f) { return make(ok, f); },
    api: function (action, token, payload) {
      fetch('/api', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: action, token: token, payload: payload }) })
        .then(function (r) { return r.json(); }).then(function (d) { ok && ok(d); }).catch(function (e) { fail && fail(e); });
    }
  };
})() } };
</script>`;

function page(query) {
  const boot = {};
  const action = query.get('action');
  if (['verify', 'reset', 'invite'].includes(action) && query.get('token')) {
    boot.tokenAction = action;
    boot.token = query.get('token');
    boot.tokenInfo = env.run(`tokenPreview_(${JSON.stringify(action)}, ${JSON.stringify(boot.token)})`);
  }
  let html = fs.readFileSync(path.join(DIR, 'Index.html'), 'utf8');
  html = html.replace(/<\?!= include_\('(\w+)'\); \?>/g, (m, name) => fs.readFileSync(path.join(DIR, name + '.html'), 'utf8'));
  html = html.replace('<?!= bootJson ?>', JSON.stringify(boot).replace(/</g, '\\u003c'));
  html = html.replace('<head>', '<head><meta name="viewport" content="width=device-width, initial-scale=1">' + shim);
  return html;
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (req.method === 'POST' && url.pathname === '/api') {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      const { action, token, payload } = JSON.parse(body || '{}');
      const out = env.api(action, token, payload);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(out));
    });
    return;
  }
  if (req.method === 'POST' && url.pathname === '/exec') {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      const out = env.run(`doPost({ postData: { contents: ${JSON.stringify(body)} } })`);
      res.writeHead(200, { 'Content-Type': out.mime });
      res.end(out.getContent());
    });
    return;
  }
  if (url.pathname === '/pwa') { res.writeHead(301, { Location: '/pwa/' + url.search }); res.end(); return; }
  if (url.pathname.startsWith('/pwa/')) {
    if (url.pathname === '/pwa/config.js') {
      res.writeHead(200, { 'Content-Type': MIME['.js'], 'Cache-Control': 'no-store' });
      res.end("window.SRB_CONFIG = { apiUrl: '/exec' };");
      return;
    }
    const rel = url.pathname.slice(5) || 'index.html';
    const file = path.normalize(path.join(PWA, rel));
    if (!file.startsWith(PWA) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      if (!fs.existsSync(file) && !path.extname(rel)) { res.writeHead(200, { 'Content-Type': MIME['.html'] }); res.end(fs.readFileSync(path.join(PWA, 'index.html'))); return; }
      if (fs.existsSync(file) && fs.statSync(file).isDirectory()) { res.writeHead(200, { 'Content-Type': MIME['.html'] }); res.end(fs.readFileSync(path.join(PWA, 'index.html'))); return; }
      res.writeHead(404); res.end('404'); return;
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(fs.readFileSync(file));
    return;
  }
  if (url.pathname === '/__outbox') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(env.outbox.map((m) => ({ to: m.to, subject: m.subject, body: m.body }))));
    return;
  }
  if (url.pathname === '/__email') {
    const i = Number(url.searchParams.get('i'));
    const m = env.outbox[i < 0 ? env.outbox.length + i : i];
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(m ? m.htmlBody : 'tiada');
    return;
  }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(page(url.searchParams));
});

const port = Number(process.argv[2]) || 8787;
server.listen(port, () => console.log('Pratonton: http://localhost:' + port));
module.exports = { server, env };
