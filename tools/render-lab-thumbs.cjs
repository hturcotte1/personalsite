// Renders the thumbnails on the design lab index (site/lab/thumbs/*.jpg).
// Serve site/ on :8765 first:  python3 -m http.server 8765 --directory site
const { chromium } = require('playwright');
const path = require('path');
const OUT = path.join(__dirname, '..', 'site', 'lab', 'thumbs');
const BASE = 'http://127.0.0.1:8765/';
const SHOTS = [
  ['draft', 'lab/draft/?clean', async (p) => p.waitForTimeout(11000), { width: 760, height: 475 }],
  ['helios', 'lab/helios/?clean&t=09:30', async (p) => p.waitForTimeout(2500)],
  ['transcription', 'lab/transcription/?clean', async (p) => p.waitForTimeout(1900)],
  ['manifest', 'lab/manifest/?clean', async (p) => p.waitForTimeout(4200)],
  ['marginalia', 'lab/marginalia/?clean', async (p) => p.waitForTimeout(5200)],
  ['billboard', 'lab/billboard/?clean', async (p) => p.waitForTimeout(2200)],
  // last: the WebGL fast-forward keeps the GPU busy for a while afterwards
  ['physarum', '', async (p) => { await p.waitForTimeout(800); await p.evaluate(() => { window.physarum?.grow(900); window.physarum?.pause(); }); await p.waitForTimeout(600); }],
];
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const only = process.argv[2] ? process.argv[2].split(',') : null;
  for (const [name, url, ready, viewport = { width: 1280, height: 800 }] of SHOTS) {
    if (only && !only.includes(name)) continue;
    const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, colorScheme: 'light' });
    const page = await ctx.newPage();
    await page.goto(BASE + url, { waitUntil: 'load' });
    await ready(page);
    // captured at the viewport size, then scaled to 800×500 for the cards
    const png = await page.screenshot({ type: 'png' });
    const small = await ctx.newPage();
    await small.setViewportSize({ width: 800, height: 500 });
    await small.setContent(`<style>html,body{margin:0}img{width:800px;height:500px;display:block}</style><img src="data:image/png;base64,${png.toString('base64')}">`);
    await small.screenshot({ path: path.join(OUT, `${name}.jpg`), type: 'jpeg', quality: 80 });
    console.log('wrote', name);
    await ctx.close();
  }
  await browser.close();
})();
