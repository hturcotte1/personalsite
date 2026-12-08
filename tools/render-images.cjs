/*
 * Regenerates the social preview (site/assets/img/og.jpg) from the homepage and the
 * apple-touch-icon from the favicon, using Playwright + Chromium.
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
  const browser = await chromium.launch();

  // Social card: 1200×630, the finished document (reduced motion skips straight to the end).
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1, reducedMotion: 'reduce', colorScheme: 'light' });
  const page = await ctx.newPage();
  await page.goto(base, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.addStyleTag({ content: `
    main { padding-top: 112px !important; max-width: 60ch !important; }
    body { font-size: 24px !important; }
    #doc h1 { font-size: 44px !important; margin-bottom: .9em !important; }
    #doc p:nth-of-type(n+2) { display: none !important; }
    .bar { font-size: 15px !important; height: 56px !important; }
    .bar .count, .bar .status, .bar button { display: none !important; }
    #doc p:first-of-type::after { content: ""; display: inline-block; width: 3px; height: 1.15em; margin-left: 6px; vertical-align: -.2em; background: #2f54eb; border-radius: 1px; }
  ` });
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(out, 'og.jpg'), type: 'jpeg', quality: 88 });

  // Home-screen icon from the favicon.
  const svg = fs.readFileSync(path.join(__dirname, '..', 'site', 'favicon.svg'), 'utf8').replace('rx="14"', 'rx="0"');
  const icon = await browser.newPage({ viewport: { width: 180, height: 180 }, deviceScaleFactor: 1 });
  await icon.setContent(`<style>html,body{margin:0;background:#1c1c1a}svg{width:180px;height:180px;display:block}</style>${svg}`);
  await icon.screenshot({ path: path.join(out, 'apple-touch-icon.png') });

  await browser.close();
  console.log('wrote', path.join(out, 'og.jpg'), 'and apple-touch-icon.png');
})();
