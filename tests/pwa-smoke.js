/**
 * Ujian asap PWA (folder pwa/) dengan Playwright + backend mock melalui doPost.
 *   node tests/pwa-smoke.js [folderScreenshot]
 * Semak: manifest, service worker, login melalui fetch, pautan emel (token dibuang dari URL),
 * mod offline (app shell dari cache), dan tiada ralat konsol (termasuk pelanggaran CSP).
 */
'use strict';
const { chromium, devices } = require('playwright');
const path = require('path');
const fs = require('fs');
const assert = require('assert');

const PORT = 8791;
const shots = process.argv[2] || path.join(__dirname, '..', 'screenshots');
fs.mkdirSync(shots, { recursive: true });
process.argv[2] = String(PORT);
const { server, env } = require('./preview-server');
const BASE = 'http://localhost:' + PORT;
const errors = [];

function track(page, label) {
  page.on('pageerror', (e) => errors.push(label + ' pageerror: ' + e.message));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const t = m.text();
    if (/ERR_INTERNET_DISCONNECTED|Failed to load resource/.test(t)) return; // dijangka semasa offline
    errors.push(label + ' console: ' + t);
  });
}
async function shot(page, name) { await page.screenshot({ path: path.join(shots, name + '.png'), fullPage: true }); }

(async () => {
  const browser = await chromium.launch();
  try {
    // Setup melalui API (sama seperti wizard)
    env.api('setup.complete', '', {
      setupCode: 'KOD-UJIAN-123',
      school: { schoolName: 'SMK Mengkarak', district: 'Bera', state: 'Pahang', schoolMotto: 'Ilmu Pelita Hidup' },
      opStart: '07:30', opEnd: '18:00', allowedDomains: '', initialRooms: ['Bilik Seminar'],
      admin: { fullName: 'Admin Satu', phone: '0191111111', email: 'admin@moe.edu.my', password: 'Admin1234', confirm: 'Admin1234' }
    });
    env.run(`setSetting_('PwaUrl', ${JSON.stringify(BASE + '/pwa/')}, 'TEST')`);

    const ctx = await browser.newContext({ ...devices['Pixel 7'] });
    const p = await ctx.newPage(); track(p, 'pwa');

    // 1. Muat PWA, manifest & service worker
    await p.goto(BASE + '/pwa/');
    await p.waitForSelector('[name=phone]');
    const man = await p.evaluate(async () => (await fetch(document.querySelector('link[rel=manifest]').href)).json());
    assert.strictEqual(man.display, 'standalone');
    assert.ok(man.icons.some((i) => i.purpose === 'maskable'));
    await p.evaluate(() => navigator.serviceWorker.ready);
    await p.reload();
    await p.waitForSelector('[name=phone]');
    assert.ok(await p.evaluate(() => !!navigator.serviceWorker.controller), 'SW mesti mengawal halaman');
    assert.ok(await p.isVisible('text=Install app') || await p.isVisible('text=Pasang aplikasi'), 'panduan pasang dipaparkan');
    await shot(p, 'pwa-01-login');
    console.log('  ✓ Manifest, service worker dan halaman login PWA');

    // 2. Login melalui fetch -> doPost
    await p.fill('[name=phone]', '0191111111');
    await p.fill('[name=password]', 'Admin1234');
    await p.click('button[type=submit]');
    await p.waitForSelector('h1:text("Dashboard")');
    await p.waitForFunction(() => !document.querySelector('.loading'));
    await shot(p, 'pwa-02-dashboard');
    console.log('  ✓ Login ADMIN dan dashboard melalui API JSON');

    // 3. Pautan emel reset -> PWA; token dibuang dari URL
    env.api('auth.forgot', '', { email: 'admin@moe.edu.my' });
    const mail = env.outbox[env.outbox.length - 1].body;
    const link = mail.match(/https?:\/\/\S+action=reset&token=[0-9a-f]{64}/)[0];
    assert.ok(link.startsWith(BASE + '/pwa/?'), 'pautan emel mesti ke PWA: ' + link);
    const p2 = await ctx.newPage(); track(p2, 'reset');
    await p2.goto(link);
    await p2.waitForSelector('[name=confirm]');
    assert.ok(!p2.url().includes('token='), 'token mesti dibuang dari URL: ' + p2.url());
    await shot(p2, 'pwa-03-reset');
    await p2.fill('[name=password]', 'Baharu1234');
    await p2.fill('[name=confirm]', 'Baharu1234');
    await p2.click('button[type=submit]');
    await p2.waitForSelector('[name=phone]');
    await p2.fill('[name=phone]', '0191111111');
    await p2.fill('[name=password]', 'Baharu1234');
    await p2.click('button[type=submit]');
    await p2.waitForSelector('h1:text("Dashboard")');
    await p2.close();
    console.log('  ✓ Pautan reset dibuka dalam PWA, token dibuang dari URL, kata laluan baharu berfungsi');

    // 4. Offline: app shell dari cache, bar offline, mesej jelas
    await ctx.setOffline(true);
    await p.reload();
    await p.waitForSelector('#offline-bar');
    await p.waitForSelector('text=Tiada sambungan internet');
    await shot(p, 'pwa-04-offline');
    await ctx.setOffline(false);
    await p.click('[data-act=reload]');
    await p.waitForSelector('[name=phone], h1:text("Dashboard")');
    assert.ok(!(await p.$('#offline-bar')), 'bar offline hilang bila dalam talian');
    console.log('  ✓ Offline: app shell dimuat dari cache; pulih bila dalam talian');

    // 5. Tetapan PWA dalam panel ADMIN
    if (!(await p.$('h1:text("Dashboard")'))) {
      await p.fill('[name=phone]', '0191111111');
      await p.fill('[name=password]', 'Baharu1234');
      await p.click('button[type=submit]');
      await p.waitForSelector('h1:text("Dashboard")');
    }
    await p.evaluate(() => go('settings'));
    await p.waitForSelector('text=Aplikasi (PWA)');
    await p.fill('[name=pwaUrl]', 'http://tak-sah');
    await p.click('text=Simpan URL PWA');
    await p.waitForSelector('text=URL PWA tidak sah');
    console.log('  ✓ Tetapan URL PWA dalam panel ADMIN');

    if (errors.length) throw new Error('Ralat konsol/halaman:\n' + errors.join('\n'));
    console.log('\nPWA: semua semakan lulus. Screenshot: ' + shots);
  } catch (e) {
    console.error('GAGAL:', e && e.message || e);
    if (errors.length) console.error(errors.join('\n'));
    process.exitCode = 1;
  } finally {
    await browser.close();
    server.close();
  }
})();
