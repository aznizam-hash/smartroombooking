/**
 * Pelayan pratonton tempatan: menghidangkan Index.html sebenar dengan
 * google.script.run palsu yang memanggil backend (mock) melalui HTTP.
 * Untuk ujian UI sahaja — bukan untuk produksi.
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
