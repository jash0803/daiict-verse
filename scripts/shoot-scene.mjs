// Render a set of scene screenshots for look/realism work.
// Usage: node scripts/shoot-scene.mjs <outDir> [name=query ...]
// Each name=query is rendered as <outDir>/<name>.png, where query is the URL query (e.g. "view=-60,30,60&angle=eye&hour=12").
// Without shots a default set is used: eye-level + aerial at 07, 12, 18, 22h.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium } from 'playwright-core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [outArg, ...rest] = process.argv.slice(2);
if (!outArg) { console.error('Usage: node scripts/shoot-scene.mjs <outDir> [name=query ...]'); process.exit(1); }
const out = path.resolve(ROOT, outArg);
const EYE = 'view=-60,-20,70&angle=eye', AIR = 'view=-110,40,90&angle=oblique';
const shots = rest.length
  ? rest.map((s) => { const i = s.indexOf('='); return [s.slice(0, i), s.slice(i + 1)]; })
  : [7.25, 12, 18.25, 22].flatMap((h) => [[`eye-${h}`, `${EYE}&hour=${h}`], [`air-${h}`, `${AIR}&hour=${h}`]]);

const chrome = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'];
let exe = process.env.CHROME_PATH;
for (const p of chrome) { if (exe) break; try { await fs.access(p); exe = p; } catch {} }
const server = await createServer({ root: ROOT, logLevel: 'error', server: { port: 0 } });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let failed = false;
try {
  await fs.mkdir(out, { recursive: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('favicon')) errors.push(m.text()); });
  for (const [name, q] of shots) {
    await page.goto(`${url}?${q}`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.__ready === true, null, { timeout: 90000 });
    await page.waitForTimeout(300);
    const file = path.join(out, `${name}.png`);
    await page.screenshot({ path: file });
    const st = await page.evaluate(() => window.__stats);
    console.log(`✓ ${path.relative(ROOT, file)}  (${st?.calls} calls, ${Math.round((st?.triangles ?? 0) / 1000)}k tris)`);
  }
  if (errors.length) { failed = true; console.error('Console errors:\n' + [...new Set(errors)].join('\n')); }
} finally {
  await browser.close();
  await server.close();
}
process.exit(failed ? 1 : 0);
