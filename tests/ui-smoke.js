/**
 * Ujian asap UI dengan Playwright menggunakan preview-server (backend mock).
 *   node tests/ui-smoke.js [folderScreenshot]
 */
'use strict';
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const PORT = 8790;
process.argv[2] = process.argv[2] || '';
const shots = process.argv[2] || path.join(__dirname, '..', 'screenshots');
fs.mkdirSync(shots, { recursive: true });

const { server } = (function () { const argv = process.argv; argv[2] = String(PORT); return require('./preview-server'); })();
const BASE = 'http://localhost:' + PORT;
const errors = [];

function track(page, label) {
  page.on('pageerror', (e) => errors.push(label + ' pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(label + ' console: ' + m.text()); });
}
async function shot(page, name) { await page.screenshot({ path: path.join(shots, name + '.png'), fullPage: true }); }
async function waitIdle(page) { await page.waitForTimeout(150); await page.waitForFunction(() => !document.querySelector('.loading')); }
const tomorrow = () => { const d = new Date(Date.now() + 8 * 3600e3 + 86400e3); return d.toISOString().slice(0, 10); };

(async () => {
  const browser = await chromium.launch();
  try {
    // ---------------- Setup (desktop)
    const desk = await browser.newContext({ viewport: { width: 1366, height: 900 } });
    const a = await desk.newPage(); track(a, 'admin');
    await a.goto(BASE);
    await a.waitForSelector('text=First-Time Setup');
    await shot(a, '01-setup-step1');
    await a.fill('[name=schoolName]', 'SMK Mengkarak');
    await a.fill('[name=district]', 'Bera');
    await a.selectOption('[name=state]', 'Pahang');
    await a.fill('[name=schoolMotto]', 'Ilmu Pelita Hidup');
    await a.click('text=Seterusnya');
    await a.waitForSelector('[name=opStart]');
    await a.click('text=Seterusnya');
    await a.waitForSelector('[name=setupCode]');
    await a.fill('[name=fullName]', 'Admin Satu');
    await a.fill('[name=phone]', '0191111111');
    await a.fill('[name=email]', 'admin@moe.edu.my');
    await a.fill('[name=password]', 'Admin1234');
    await a.fill('[name=confirm]', 'Admin1234');
    await a.fill('[name=setupCode]', 'KOD-UJIAN-123');
    await a.click('text=Lengkapkan Setup');
    await a.waitForSelector('text=Health check');
    await shot(a, '02-setup-health');
    await a.click('text=Pergi ke log masuk');
    await a.waitForSelector('[name=phone]');
    await shot(a, '03-login-desktop');
    await a.fill('[name=phone]', '0191111111');
    await a.fill('[name=password]', 'Admin1234');
    await a.click('button[type=submit]');
    await a.waitForSelector('h1:text("Dashboard")');
    await waitIdle(a);
    await shot(a, '04-admin-dashboard');

    // Bilik
    await a.click('.nav-item[data-view=rooms]');
    await a.waitForSelector('h1:text("Bilik")');
    await a.click('text=Tambah bilik');
    await a.fill('#room-form [name=name]', 'Makmal Komputer 1');
    await a.fill('#room-form [name=location]', 'Blok B');
    await a.fill('#room-form [name=capacity]', '40');
    await a.check('#room-form input[value=Komputer]');
    await a.click('[data-act=roomSaveBtn]');
    await a.waitForSelector('text=Makmal Komputer 1');
    await waitIdle(a);
    await shot(a, '05-admin-rooms');

    // ---------------- Pendaftaran USER (mobile)
    const mob = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const u = await mob.newPage(); track(u, 'user');
    await u.goto(BASE);
    await u.waitForSelector('text=Daftar akaun baharu');
    await shot(u, '10-login-mobile');
    await u.click('text=Daftar akaun baharu');
    await u.fill('[name=fullName]', 'Cikgu Aminah binti Ali');
    await u.fill('[name=phone]', '0123456789');
    await u.fill('[name=email]', 'aminah@gmail.com');
    await u.fill('[name=password]', 'Guru12345');
    await u.fill('[name=confirm]', 'Guru12345');
    await u.click('button[type=submit]');
    await u.waitForSelector('text=Pendaftaran diterima');
    const outbox = await (await u.request.get(BASE + '/__outbox')).json();
    const link = outbox.map((m) => m.body).join('\n').match(/action=verify&token=([0-9a-f]{64})/);
    await u.goto(BASE + '/?action=verify&token=' + link[1]);
    await u.waitForSelector('text=Sahkan Emel Saya');
    await u.click('text=Sahkan Emel Saya');
    await u.waitForSelector('text=Emel anda telah disahkan');
    await u.fill('[name=phone]', '0123456789');
    await u.fill('[name=password]', 'Guru12345');
    await u.click('button[type=submit]');
    await u.waitForSelector('text=Selamat datang');
    await waitIdle(u);
    await shot(u, '11-user-home-mobile');

    // Tempah
    await u.click('.nav-item[data-view=book]');
    await u.waitForSelector('.slot');
    await u.click('.date-pill:nth-child(2)');
    await u.waitForSelector('.slot.AVAILABLE');
    await u.click('.slot[data-i="3"]');
    await u.click('.slot[data-i="6"]');
    await u.waitForSelector('.sel-bar');
    await shot(u, '12-user-book-mobile');
    await u.click('text=Teruskan');
    await u.fill('#bk-form [name=programName]', 'Kelas Pemulihan Matematik');
    await u.fill('#bk-form [name=purpose]', 'Kelas tambahan untuk murid tingkatan 2');
    await u.click('[data-act=bkSubmitBtn]');
    await u.waitForSelector('text=Tempahan berjaya');
    await shot(u, '13-user-book-success');
    await u.click('#modal-foot >> text=Senarai tempahan');
    await u.waitForSelector('h1:text("Tempahan saya")');
    await waitIdle(u);
    await shot(u, '14-user-mine-mobile');

    // ---------------- ADMIN: tempah bagi pihak & lihat grid
    await a.click('.nav-item.desk-only[data-view=book]');
    await a.waitForSelector('.slot');
    await a.click('.date-pill:nth-child(2)');
    await a.waitForSelector('.slot.BOOKED');
    await a.click('.slot[data-i="10"]');
    await a.click('.slot[data-i="11"]');
    await a.click('text=Teruskan');
    await a.fill('#bk-user-q', 'Aminah');
    await a.click('[data-act=bkFindUser]');
    await a.waitForSelector('text=Cikgu Aminah binti Ali');
    await a.click('label:has-text("Cikgu Aminah binti Ali") input');
    await a.fill('#bk-form [name=programName]', 'Mesyuarat PIBG');
    await a.fill('#bk-form [name=purpose]', 'Mesyuarat agung');
    await a.click('[data-act=bkSubmitBtn]');
    await a.waitForSelector('text=Tempahan berjaya');
    await a.click('[data-act=closeModal]');
    await waitIdle(a);
    await shot(a, '20-admin-book-desktop');

    // Sekatan bertindih
    await a.click('.nav-item.desk-only[data-view=blocks]');
    await a.waitForSelector('#block-form');
    await a.fill('#block-form [name=startDate]', tomorrow());
    await a.fill('#block-form [name=endDate]', tomorrow());
    await a.check('#block-form [name=wholeDay]');
    await a.fill('#block-form [name=reason]', 'Majlis Hari Guru');
    await a.click('#block-form button[type=submit]');
    await a.waitForSelector('text=Tempahan bertindih');
    await shot(a, '21-admin-block-conflicts');
    await a.click('[data-act=blockCancelAll]');
    await a.click('[data-act=confirmOk]');
    await a.waitForSelector('text=Sekatan disimpan');
    await waitIdle(a);
    await shot(a, '22-admin-blocks');

    // Pengguna, laporan, audit, backup, tetapan
    await a.click('.nav-item[data-view=users]');
    await a.waitForSelector('text=Cikgu Aminah binti Ali');
    await a.click('text=Cikgu Aminah binti Ali');
    await a.waitForSelector('text=Sejarah tempahan');
    await shot(a, '23-admin-user-detail');
    await a.click('[data-act=closeModal]');
    await a.click('.nav-item.desk-only[data-view=reports]');
    await a.waitForSelector('#rp-form');
    await a.selectOption('#rp-form [name=period]', 'monthly');
    await a.fill('#rp-form [name=date]', tomorrow());
    await a.click('#rp-form button[type=submit]');
    await a.waitForSelector('#rp-out .card');
    await shot(a, '24-admin-report');
    await a.click('.nav-item.desk-only[data-view=audit]');
    await a.waitForSelector('h1:text("Audit Log")');
    await shot(a, '25-admin-audit');
    await a.click('.nav-item.desk-only[data-view=backup]');
    await a.waitForSelector('h1:text("Backup & Restore")');
    await a.click('[data-act=backupNow]');
    await a.waitForSelector('text=Backup berjaya');
    await waitIdle(a);
    await shot(a, '26-admin-backup');
    await a.click('.nav-item.desk-only[data-view=settings]');
    await a.waitForSelector('h1:text("Tetapan")');
    await a.click('[data-act=healthCheck]');
    await a.waitForSelector('#health-out .health');
    await shot(a, '27-admin-settings');

    // Mobile: notifikasi USER (pembatalan oleh sekatan) dan menu ADMIN mobile
    await u.click('.app-header [data-view=notifications]');
    await u.waitForSelector('h1:text("Notifikasi")');
    await waitIdle(u);
    await shot(u, '15-user-notifications');
    const am = await mob.newPage(); track(am, 'admin-mobile');
    await am.goto(BASE);
    await am.fill('[name=phone]', '0191111111');
    await am.fill('[name=password]', 'Admin1234');
    await am.click('button[type=submit]');
    await am.waitForSelector('h1:text("Dashboard")');
    await waitIdle(am);
    await shot(am, '30-admin-dashboard-mobile');
    await am.click('.nav-item[data-view=more]');
    await am.waitForSelector('.menu-grid');
    await shot(am, '31-admin-more-mobile');

    // Mod gelap
    await u.click('[data-act=toggleTheme]');
    await u.click('.nav-item[data-view=book]');
    await u.waitForSelector('.slot');
    await shot(u, '16-user-book-dark');

    // Tablet
    const tab = await browser.newContext({ viewport: { width: 820, height: 1180 } });
    const t = await tab.newPage(); track(t, 'tablet');
    await t.goto(BASE);
    await t.fill('[name=phone]', '0123456789');
    await t.fill('[name=password]', 'Guru12345');
    await t.click('button[type=submit]');
    await t.waitForSelector('text=Selamat datang');
    await t.click('.nav-item[data-view=book]');
    await t.waitForSelector('.slot');
    await shot(t, '40-user-book-tablet');
  } catch (e) {
    errors.push('SCRIPT: ' + (e && e.stack || e));
  } finally {
    await browser.close();
    server.close();
  }
  if (errors.length) { console.log('RALAT:\n' + errors.join('\n')); process.exit(1); }
  console.log('UI smoke test lulus. Screenshot di ' + shots);
})();
