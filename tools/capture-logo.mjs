// 截取游戏标题 LOGO（透明背景 PNG），用于宣传图合成
import { chromium } from 'playwright-core';
import { existsSync } from 'node:fs';
const out = process.argv[2] || 'dist/taptap-platform/materials/logo.png';
const base = process.argv[3] || 'http://127.0.0.1:4391/';
const chromePaths = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'];
const executablePath = chromePaths.find((p) => existsSync(p));
const browser = await chromium.launch({ executablePath, headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio'] });
const ctx = await browser.newContext({ viewport: { width: 1400, height: 800 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
await page.goto(base, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__app && window.__app.foodView, null, { timeout: 30000 });
await page.waitForTimeout(700);
await page.evaluate(() => {
  const css = `html,body,#viewport,#stage,#screen-start,.start-top{background:transparent!important;box-shadow:none!important}`;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
  const stage = document.getElementById('stage');
  stage.style.width = '1400px'; stage.style.height = '800px'; stage.style.setProperty('--u', '14px');
  for (const sel of ['#screen-pause', '#screen-result', '#hud', '#loading', '#fx-layer', '#joy-layer', '#vignette', '#warm-vignette', '#rotate-overlay', '#game-canvas', '.start-mid', '.start-bottom', '.tagline']) {
    const el = document.querySelector(sel); if (el) el.style.display = 'none';
  }
  const wrap = document.querySelector('.title-wrap');
  wrap.style.padding = '20px 30px';
  wrap.style.display = 'inline-block';
  document.querySelector('.start-top').style.textAlign = 'left';
});
await page.waitForTimeout(300);
const el = await page.$('.title-wrap');
const box = await el.boundingBox();
await page.screenshot({ path: out, omitBackground: true, clip: { x: box.x, y: box.y, width: box.width, height: box.height } });
console.log('logo ->', out, box);
await browser.close();
