// 录制 21s 真实游戏画面（780x1688，无浏览器 UI），供 TapTap 实机录屏上传
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const base = process.argv[2] || 'http://127.0.0.1:4391/';
const ROOT = process.cwd();
const OUT = path.join(ROOT, 'dist', 'taptap-platform', 'video-frames');
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
const chromePaths = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'];
const executablePath = chromePaths.find((p) => fs.existsSync(p));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch({
  executablePath, headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio', '--hide-scrollbars', '--disable-background-timer-throttling'],
});
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(base, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__app && window.__app.foodView, null, { timeout: 30000 });
await sleep(900);
await page.tap('#btn-start');
await page.waitForFunction(() => window.__app.sim && window.__app.sim.elapsed > 0.15, null, { timeout: 10000 });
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

const cdp = await ctx.newCDPSession(page);
await cdp.send('Page.enable');
const frames = [];
let done = false;
cdp.on('Page.screencastFrame', async (ev) => {
  try {
    if (!done) frames.push({ t: ev.metadata.timestamp, buf: Buffer.from(ev.data, 'base64') });
    await cdp.send('Page.screencastFrameAck', { sessionId: ev.sessionId });
  } catch {}
});
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: 780, maxHeight: 1688, everyFrame: true });
const t0 = Date.now();
while (Date.now() - t0 < 21500) await sleep(100);
done = true;
await cdp.send('Page.stopScreencast');
await sleep(300);

const meta = [];
let prev = null;
for (let i = 0; i < frames.length; i++) {
  const f = frames[i];
  if (prev === null) prev = f.t;
  const dur = Math.max(0.01, f.t - prev);
  prev = f.t;
  const name = `frame_${String(i).padStart(4, '0')}.jpg`;
  fs.writeFileSync(path.join(OUT, name), f.buf);
  meta.push({ name, dur });
}
const total = meta.reduce((a, b) => a + b.dur, 0);
fs.writeFileSync(path.join(OUT, 'meta.json'), JSON.stringify({ total, count: meta.length, meta }, null, 1));
const lines = [];
for (const m of meta) { lines.push(`file '${m.name}'`); lines.push(`duration ${m.dur.toFixed(4)}`); }
lines.push(`file '${meta[meta.length - 1].name}'`);
fs.writeFileSync(path.join(OUT, 'list.txt'), lines.join('\n') + '\n');
console.log(JSON.stringify({ frames: meta.length, seconds: +total.toFixed(2), errors }));
await browser.close();
