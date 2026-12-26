// 适配包无头手机验收：node tools/verify-adapter.mjs <目录> [入口]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const DIR = path.resolve(process.argv[2] || '.');
const ENTRY = process.argv[3] || 'index.html';
const CHROME = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find((p) => fs.existsSync(p));
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.json': 'application/json',
  '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.glb': 'model/gltf-binary', '.webmanifest': 'application/manifest+json',
};
const server = http.createServer((req, res) => {
  let p = decodeURIComponent((req.url || '/').split('?')[0]);
  if (p === '/') p = '/' + ENTRY;
  const file = path.join(DIR, p);
  if (!file.startsWith(DIR) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404); res.end('not found'); return;
  }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const browser = await chromium.launch({
  executablePath: CHROME, headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio', '--autoplay-policy=no-user-gesture-required'],
});
let ok = true;
const errors = [];
for (const [w, h] of [[390, 844], [320, 568]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${w}x${h}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${w}x${h} console: ${m.text()}`); });
  const check = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + `[${w}x${h}] ` + msg); if (!cond) ok = false; };
  await page.goto(`http://127.0.0.1:${port}/${ENTRY}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__app && window.__app.foodView && window.__app.sim !== undefined, null, { timeout: 40000 });
  await page.waitForTimeout(800);
  const mode = () => page.evaluate(() => window.__app?.state);
  check((await mode()) === 'menu', 'menu ready');
  await page.tap('#btn-start');
  await page.waitForFunction(() => window.__app.sim && window.__app.sim.elapsed > 0.2, null, { timeout: 10000 });
  const st = () => page.evaluate(() => { const s = window.__app.sim; return { x: s.bird.x, z: s.bird.z, dashes: s.stats.dashes, jumps: s.stats.jumps, elapsed: s.elapsed, state: window.__app.state, hearts: s.bird.hearts }; });
  const s0 = await st();
  const cdp = await ctx.newCDPSession(page);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' || type === 'touchCancel' ? [] : [{ x, y, id: 1 }] });
  await touch('touchStart', w / 2, h * 0.7);
  for (let i = 1; i <= 6; i++) { await touch('touchMove', w / 2 + i * 6, h * 0.7); await page.waitForTimeout(20); }
  await page.waitForTimeout(400);
  const s1 = await st();
  check(s1.x > s0.x + 3, `drag moves bird (${s0.x.toFixed(1)} -> ${s1.x.toFixed(1)})`);
  for (let i = 7; i <= 14; i++) { await touch('touchMove', w / 2 + i * 6, h * 0.7); await page.waitForTimeout(16); }
  await page.waitForTimeout(120);
  const s2 = await st();
  check(s2.dashes >= 1, `outer-ring drag triggers dash (dashes=${s2.dashes})`);
  await touch('touchEnd', 0, 0);
  await page.waitForTimeout(250);
  const beforeJ = (await st()).jumps;
  await page.touchscreen.tap(w / 2, h * 0.66);
  await page.waitForTimeout(150);
  const afterJ = await st();
  check(afterJ.jumps === beforeJ + 1, `tap triggers hop (jumps=${afterJ.jumps})`);
  await page.tap('#btn-pause');
  await page.waitForTimeout(120);
  const p0 = await st();
  await page.waitForTimeout(500);
  const p1 = await st();
  check(p1.state === 'paused' && Math.abs(p1.elapsed - p0.elapsed) < 0.03, 'pause freezes timer');
  await page.tap('#btn-resume');
  await page.waitForTimeout(150);
  check((await mode()) === 'playing', 'resume returns to playing');
  // 挂机等待失败结算
  await page.waitForFunction(() => window.__app.state === 'result', null, { timeout: 45000, polling: 150 });
  await page.waitForTimeout(900);
  const r = await page.evaluate(() => ({ reason: window.__app.sim.result?.reason, title: document.getElementById('result-title')?.textContent }));
  check(r.reason === 'fail' && r.title.includes('被赶下桌'), `fail result screen (${r.reason}, ${r.title})`);
  await page.tap('#btn-again');
  await page.waitForTimeout(350);
  const again = await st();
  check(again.state === 'playing' && again.elapsed < 1.5 && again.hearts === 3, 'play again starts a fresh round');
  await ctx.close();
}
console.log('errors:', errors.join('\n') || '(none)');
console.log(ok && !errors.length ? 'ADAPTER OK' : 'ADAPTER FAILED');
await browser.close();
server.close();
process.exit(ok && !errors.length ? 0 : 1);
