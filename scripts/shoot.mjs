// Render reference screenshots of one item (or any OSM building/area id, or "campus").
// Usage: npm run shoot -- <slug|osmId|campus> [--hour=11] [--angles=front,side,oblique,top] [--out=dir]
// Writes refs/buildings/<target>/render/<angle>.png and prints triangles / draw calls.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium } from 'playwright-core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const target = args.find((a) => !a.startsWith('--'));
const opt = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.split('=')[1] ?? d;
if (!target) {
  console.error('Usage: npm run shoot -- <slug|osmId|campus> [--hour=11] [--angles=front,side,oblique,top]');
  process.exit(1);
}
const hour = opt('hour', '11');
const angles = opt('angles', 'front,side,oblique,top').split(',');
const out = path.resolve(ROOT, opt('out', `refs/buildings/${target}/render`));

const CHROME_PATHS = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].filter(Boolean);
async function chromePath() {
  for (const p of CHROME_PATHS) { try { await fs.access(p); return p; } catch {} }
  throw new Error('Chrome not found. Set CHROME_PATH.');
}

const server = await createServer({ root: ROOT, logLevel: 'error', server: { port: 0 } });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch({
  executablePath: await chromePath(),
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
let failed = false;
try {
  await fs.mkdir(out, { recursive: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('favicon')) errors.push(m.text()); });
  for (const angle of angles) {
    await page.goto(`${url}?view=${encodeURIComponent(target)}&angle=${angle}&hour=${hour}`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.__ready === true, null, { timeout: 60000 });
    await page.waitForTimeout(400); // let textures (logos) settle
    const file = path.join(out, `${angle}.png`);
    await page.screenshot({ path: file });
    console.log(`✓ ${path.relative(ROOT, file)}`);
  }
  const info = await page.evaluate((t) => ({ item: window.__items?.[t] ?? null, frame: window.__stats ?? null }), target);
  if (info.item) console.log(`item "${target}": ${info.item.triangles} triangles, ${info.item.drawCalls} draw calls (budget ≤ 15000 / ≤ 6, props excluded)`);
  else console.log(`"${target}" is not a registered item module (showing the default OSM render).`);
  if (info.frame) console.log(`whole frame from this view: ${info.frame.calls} draw calls, ${info.frame.triangles} triangles`);
  if (errors.length) { failed = true; console.error('Console errors:\n' + errors.join('\n')); }
} finally {
  await browser.close();
  await server.close();
}
process.exit(failed ? 1 : 0);
