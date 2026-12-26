// 生成 TapTap Play 封面：600×800 WebP（干净主视觉，无文字/UI）
import { chromium } from 'playwright-core';
import { existsSync } from 'node:fs';

const base = process.argv[2] || 'http://127.0.0.1:4391/';
const out = process.argv[3] || 'dist/taptap-play/cover.png';
const chromePaths = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'];
const executablePath = chromePaths.find((p) => existsSync(p));
const browser = await chromium.launch({
  executablePath,
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio'],
});
const ctx = await browser.newContext({ viewport: { width: 600, height: 1066 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
await page.goto(base, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__app && window.__app.foodView, null, { timeout: 30000 });
await page.waitForTimeout(1200);
await page.evaluate(() => {
  for (const sel of ['#screen-start', '#screen-pause', '#screen-result', '#hud', '#loading', '#fx-layer', '#joy-layer', '#vignette', '#warm-vignette', '#rotate-overlay']) {
    const el = document.querySelector(sel);
    if (el) el.style.display = 'none';
  }
  // 让团子位于桌面中央偏下、食物位于右侧，画面更完整
  const a = window.__app;
  if (a.fakeMenuFood) { a.fakeMenuFood.x = 68; a.fakeMenuFood.z = 58; }
  a.scene && a.scene.resize(600, 1066);
});
await page.waitForTimeout(600);
await page.screenshot({ path: out });
console.log('cover ->', out);
await browser.close();
