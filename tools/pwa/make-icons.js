/**
 * Jana ikon PNG PWA daripada icon.svg (sekali sahaja, guna Playwright).
 *   node tools/pwa/make-icons.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const svg = fs.readFileSync(path.join(__dirname, 'icon.svg'), 'utf8');
const out = path.join(__dirname, 'icons');
// [fail, saiz, skala kandungan, bucu bulat]
const jobs = [
  ['icon-192.png', 192, 1, 0.22], ['icon-512.png', 512, 1, 0.22],
  ['maskable-512.png', 512, 0.78, 0], ['apple-touch-icon.png', 180, 0.9, 0], ['favicon-32.png', 32, 1, 0.2]
];
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  for (const [name, size, scale, radius] of jobs) {
    await page.setViewportSize({ width: size, height: size });
    const inner = Math.round(size * scale);
    await page.setContent(`<html><body style="margin:0;background:transparent"><div style="width:${size}px;height:${size}px;display:grid;place-items:center;background:#203A32;border-radius:${radius * size}px;overflow:hidden">` +
      `<div style="width:${inner}px;height:${inner}px">${svg.replace('<svg ', `<svg width="${inner}" height="${inner}" `)}</div></div></body></html>`);
    await page.screenshot({ path: path.join(out, name), omitBackground: true });
  }
  await browser.close();
  console.log('Ikon dijana dalam ' + out);
})();
