/*
 * Regenerates the social preview (site/assets/img/og.jpg) and the
 * apple-touch-icon from the live simulation, using Playwright + Chromium.
 *
 *   python3 -m http.server 8765 --directory site &
 *   node tools/render-images.cjs http://127.0.0.1:8765/
 */
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');

const base = process.argv[2] || 'http://127.0.0.1:8765/';
const out = path.join(__dirname, '..', 'site', 'assets', 'img');
fs.mkdirSync(out, { recursive: true });

(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

  // Social card: 1200×630, the organism after it has grown a while.
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  await page.goto(base, { waitUntil: 'load' });
  await page.waitForTimeout(1500);
  await page.addStyleTag({ content: '.page { padding-top: 120px !important; } .prose p:not(:first-child), .colophon { display: none !important; } .prose p { animation: none !important; }' });
  await page.evaluate(() => window.physarum.pause());
  for (let i = 0; i < 900; i += 50) await page.evaluate(() => window.physarum.grow(50));
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(out, 'og.jpg'), type: 'jpeg', quality: 88 });

  // Home-screen icon from the favicon.
  const svg = fs.readFileSync(path.join(__dirname, '..', 'site', 'favicon.svg'), 'utf8').replace('rx="14"', 'rx="0"');
  const icon = await browser.newPage({ viewport: { width: 180, height: 180 }, deviceScaleFactor: 1 });
  await icon.setContent(`<style>html,body{margin:0;background:#0b0a08}svg{width:180px;height:180px;display:block}</style>${svg}`);
  await icon.screenshot({ path: path.join(out, 'apple-touch-icon.png') });

  await browser.close();
  console.log('wrote', path.join(out, 'og.jpg'), 'and apple-touch-icon.png');
})();
