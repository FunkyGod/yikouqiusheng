// 捕获宽幅 3D 场景（自定义相机），用于宣传图
// node tools/capture-promo-camera.mjs <宽> <高> <输出png> <camY> <camZ> <lookY> <lookZ> <fov> [baseUrl]
import { chromium } from 'playwright-core';
import { existsSync } from 'node:fs';
const [w, h] = [Number(process.argv[2] || 1920), Number(process.argv[3] || 1080)];
const out = process.argv[4] || '.scratch/promo-base.png';
const camY = Number(process.argv[5] || 12), camZ = Number(process.argv[6] || 22);
const lookY = Number(process.argv[7] || 3), lookZ = Number(process.argv[8] || -2), fov = Number(process.argv[9] || 42);
const base = process.argv[10] || 'http://127.0.0.1:4391/';
const chromePaths = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'];
const executablePath = chromePaths.find((p) => existsSync(p));
const browser = await chromium.launch({ executablePath, headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio'] });
const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, isMobile: false, hasTouch: false });
const page = await ctx.newPage();
await page.goto(base, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__app && window.__app.foodView, null, { timeout: 30000 });
await page.waitForTimeout(1000);
await page.evaluate(([W, H, cy, cz, ly, lz, fv]) => {
  for (const sel of ['#screen-start', '#screen-pause', '#screen-result', '#hud', '#loading', '#fx-layer', '#joy-layer', '#vignette', '#warm-vignette', '#rotate-overlay']) {
    const el = document.querySelector(sel); if (el) el.style.display = 'none';
  }
  const a = window.__app;
  const st = document.getElementById('stage');
  st.style.width = W + 'px'; st.style.height = H + 'px';
  document.getElementById('viewport').style.background = '#0e2429';
  a.stageW = W; a.stageH = H;
  a.scene.resize(W, H);
  const cam = a.scene.camera;
  cam.fov = fv; cam.aspect = W / H; cam.position.set(0, cy, cz); cam.lookAt(0, ly, lz);
  cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  if (a.fakeMenuFood) { a.fakeMenuFood.x = 64; a.fakeMenuFood.z = 58; }
}, [w, h, camY, camZ, lookY, lookZ, fov]);
await page.waitForTimeout(800);
// 再次锁定相机（避免 resize/动画改动）
await page.evaluate(([W, H, cy, cz, ly, lz, fv]) => {
  const a = window.__app; const cam = a.scene.camera;
  cam.fov = fv; cam.aspect = W / H; cam.position.set(0, cy, cz); cam.lookAt(0, ly, lz);
  cam.updateProjectionMatrix(); cam.updateMatrixWorld();
}, [w, h, camY, camZ, lookY, lookZ, fov]);
await page.waitForTimeout(120);
await page.screenshot({ path: out });
console.log('captured', out);
await browser.close();
