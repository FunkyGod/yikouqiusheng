// 用真实机器人游玩并截图：node tools/capture-shots.mjs [baseUrl] [outDir]
import { chromium } from 'playwright-core';
import { mkdirSync, existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const base = process.argv[2] || 'http://127.0.0.1:4391/';
const outDir = process.argv[3] || '.scratch/capture';
mkdirSync(outDir, { recursive: true });
const chromePaths = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'];
const executablePath = chromePaths.find((p) => existsSync(p));
const browser = await chromium.launch({
  executablePath,
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling'],
});
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('Failed to load resource')) errors.push(m.text()); });
await page.goto(base, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__app && window.__app.foodView, null, { timeout: 30000 });
await page.waitForTimeout(900);
await page.screenshot({ path: join(outDir, '00-start.png') });
await page.tap('#btn-start');
await page.waitForFunction(() => window.__app.sim && window.__app.sim.elapsed > 0.1, null, { timeout: 10000 });
await page.evaluate(() => {
  const a = window.__app;
  const keys = new Set();
  const fire = (type, code) => window.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true }));
  const setKeys = (want) => {
    for (const k of Array.from(keys)) if (!want.has(k)) { keys.delete(k); fire('keyup', k); }
    for (const k of want) if (!keys.has(k)) { keys.add(k); fire('keydown', k); }
  };
  const distSeg = (px, pz, ax, az, bx, bz) => {
    const abx = bx - ax, abz = bz - az; const l2 = abx * abx + abz * abz || 1;
    let t = ((px - ax) * abx + (pz - az) * abz) / l2; t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - (ax + abx * t), pz - (az + abz * t));
  };
  const tick = () => {
    const sim = a.sim;
    if (!sim || a.state !== 'playing') { setKeys(new Set()); if (a.state !== 'result') setTimeout(tick, 40); return; }
    const b = sim.bird;
    const atk = sim.attacks.find((x) => !x.resolved);
    const want = new Set();
    let dirX = 0, dirZ = 0;
    if (atk) {
      const tLeft = atk.impactAt - sim.elapsed;
      const inZone = atk.kind === 'slow'
        ? Math.hypot(b.x - atk.x, b.z - atk.z) <= 28
        : distSeg(b.x, b.z, 64, 0, atk.x, atk.z) <= 7;
      if (inZone || tLeft < 0.5) {
        let best = null;
        for (let i = 0; i < 16; i++) {
          const ang = (i / 16) * Math.PI * 2;
          const cx = Math.cos(ang), cz = Math.sin(ang);
          const ex = b.x + cx * 14, ez = b.z + cz * 14;
          if (ex < 11 || ex > 89 || ez < 9 || ez > 89) continue;
          const s = atk.kind === 'slow' ? Math.hypot(ex - atk.x, ez - atk.z) : distSeg(ex, ez, 64, 0, atk.x, atk.z);
          if (!best || s > best.s) best = { cx, cz, s };
        }
        if (best) { dirX = best.cx; dirZ = best.cz; }
        if (atk.kind === 'fast' && tLeft <= 0.17 && tLeft > 0.05 && sim.jumpCooldownLeft <= 0 && inZone) {
          setKeys(new Set()); fire('keydown', 'Space'); fire('keyup', 'Space');
          setTimeout(tick, 40); return;
        }
        if (atk.kind === 'slow' && inZone && sim.dashCooldownLeft <= 0 && tLeft < 0.5 && Math.hypot(b.x - atk.x, b.z - atk.z) > 18) {
          setKeys(new Set()); fire('keydown', 'ShiftLeft'); fire('keyup', 'ShiftLeft');
          setTimeout(tick, 40); return;
        }
      } else if (sim.food) {
        const dx = sim.food.x - b.x, dz = sim.food.z - b.z; const l = Math.hypot(dx, dz) || 1; dirX = dx / l; dirZ = dz / l;
      }
    } else if (sim.food) {
      const dx = sim.food.x - b.x, dz = sim.food.z - b.z; const l = Math.hypot(dx, dz) || 1; dirX = dx / l; dirZ = dz / l;
    }
    if (dirX < -0.38) want.add('KeyA');
    if (dirX > 0.38) want.add('KeyD');
    if (dirZ < -0.38) want.add('KeyW');
    if (dirZ > 0.38) want.add('KeyS');
    setKeys(want);
    setTimeout(tick, 40);
  };
  setTimeout(tick, 40);
});

const shots = [1.6, 4.0, 7.0, 10.5, 14.0, 18.0, 22.0, 27.0, 33.0, 40.0, 47.0, 53.0, 57.5];
let idx = 1;
const t0 = Date.now();
let shotI = 0;
let lastState = null;
while (Date.now() - t0 < 170000) {
  const st = await page.evaluate(() => {
    const a = window.__app; const s = a.sim;
    return s ? { state: a.state, elapsed: s.elapsed, score: s.score, hearts: s.bird.hearts, attacks: s.attacks.length, reason: s.result?.reason } : null;
  });
  lastState = st;
  if (st && st.state === 'result') break;
  if (st && shotI < shots.length && st.elapsed >= shots[shotI]) {
    const name = `${String(idx).padStart(2, '0')}-play-${shots[shotI].toFixed(1)}s.png`;
    await page.screenshot({ path: join(outDir, name) });
    console.log('shot', name, 'score', st.score, 'hearts', st.hearts);
    idx++; shotI++;
  }
  await page.waitForTimeout(80);
}
await page.waitForTimeout(1900);
await page.screenshot({ path: join(outDir, '90-result.png') });
const final = await page.evaluate(() => {
  const a = window.__app; const r = a.sim?.result;
  return { state: a.state, result: r, best: a.best, title: document.getElementById('result-title')?.textContent };
});
console.log(JSON.stringify({ final, errors, lastState }, null, 2));
writeFileSync(join(outDir, 'report.json'), JSON.stringify({ final, errors }, null, 2));
await browser.close();
