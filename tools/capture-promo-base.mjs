// 捕获全幅游戏场景底图（无 UI），用于 TapTap 宣传图后期合成
// node tools/capture-promo-base.mjs <宽> <高> <输出png> [baseUrl]
import { chromium } from 'playwright-core';
import { existsSync } from 'node:fs';

const w = Number(process.argv[2] || 1920);
const h = Number(process.argv[3] || 1080);
const out = process.argv[4] || 'dist/taptap-platform/materials/base-1920x1080.png';
const base = process.argv[5] || 'http://127.0.0.1:4391/';
const chromePaths = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'];
const executablePath = chromePaths.find((p) => existsSync(p));
const browser = await chromium.launch({
  executablePath, headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio'],
});
const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, isMobile: false, hasTouch: false });
const page = await ctx.newPage();
await page.goto(base, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__app && window.__app.foodView, null, { timeout: 30000 });
await page.waitForTimeout(1000);
await page.evaluate(([W, H]) => {
  for (const sel of ['#screen-start', '#screen-pause', '#screen-result', '#hud', '#loading', '#fx-layer', '#joy-layer', '#vignette', '#warm-vignette', '#rotate-overlay']) {
    const el = document.querySelector(sel);
    if (el) el.style.display = 'none';
  }
  const a = window.__app;
  const st = document.getElementById('stage');
  st.style.width = W + 'px'; st.style.height = H + 'px';
  st.style.setProperty('--u', (W / 100) + 'px');
  document.getElementById('viewport').style.background = '#0e2429';
  a.stageW = W; a.stageH = H;
  a.scene.resize(W, H);
  if (a.fakeMenuFood) { a.fakeMenuFood.x = 66; a.fakeMenuFood.z = 58; }
  if (a.vfx) a.vfx.setViewport(H);
}, [w, h]);
await page.waitForTimeout(700);
await page.screenshot({ path: out });
console.log('captured', out, w + 'x' + h);
await browser.close();
