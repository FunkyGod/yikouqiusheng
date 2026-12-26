#!/usr/bin/env node
// 移动端竖屏适配自测：node scripts/mobile-check.mjs [baseUrl]
// 覆盖：多尺寸竖屏铺满/不溢出/安全区、横屏引导与自动暂停、全屏与退出、触摸手势防护、
//       DPR 上限、音频解锁、PWA manifest/SW 注册与离线缓存。
import { chromium } from 'playwright-core';
import { mkdirSync, existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const base = process.argv[2] || 'http://127.0.0.1:4391/';
const outDir = '.scratch/mobile';
mkdirSync(outDir, { recursive: true });
const chromePaths = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'];
const executablePath = chromePaths.find((p) => existsSync(p));
const browser = await chromium.launch({
  executablePath,
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'],
});
const results = [];
const ok = (name, pass, detail = '') => {
  results.push({ name, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'} | ${name}${detail ? ' | ' + detail : ''}`);
};

async function open(viewport, dpr = 2, touch = true) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: dpr, isMobile: touch, hasTouch: touch });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('Failed to load resource')) errors.push(m.text());
  });
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__app && window.__app.vfx && window.__app.foodView, null, { timeout: 25000 });
  await page.waitForTimeout(700);
  return { page, ctx, errors };
}

const rect = (page, sel) =>
  page.evaluate((s) => {
    const el = document.querySelector(s);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1), right: +r.right.toFixed(1), bottom: +r.bottom.toFixed(1) };
  }, sel);

// ── 1) 多尺寸竖屏布局检查 ─────────────────────────────────
const viewports = [
  [360, 640],
  [390, 844],
  [412, 915],
  [320, 568],
];
for (const [w, h] of viewports) {
  const { page, ctx, errors } = await open({ width: w, height: h }, 2, true);
  const layout = await page.evaluate(() => {
    const st = document.getElementById('stage').getBoundingClientRect();
    return {
      iw: window.innerWidth, ih: window.innerHeight,
      sw: +st.width.toFixed(1), sh: +st.height.toFixed(1),
      docScrollW: document.documentElement.scrollWidth, bodyScrollW: document.body.scrollWidth,
      stageScrollW: document.getElementById('stage').scrollWidth, stageClientW: document.getElementById('stage').clientWidth,
      dpr: window.__app.scene.renderer.getPixelRatio(),
    };
  });
  ok(`${w}×${h} 画布铺满竖屏`, Math.abs(layout.sw - w) <= 1 && Math.abs(layout.sh - h) <= 1, `stage=${layout.sw}×${layout.sh}, viewport=${w}×${h}`);
  ok(`${w}×${h} 无横向溢出`, layout.docScrollW <= w && layout.bodyScrollW <= w && layout.stageScrollW <= layout.stageClientW + 1, `scrollW doc=${layout.docScrollW} body=${layout.bodyScrollW} stage=${layout.stageScrollW}/${layout.stageClientW}`);
  const r = {
    title: await rect(page, '.title'),
    howto: await rect(page, '.howto'),
    btn: await rect(page, '#btn-start'),
    best: await rect(page, '.best-line'),
    toggles: await rect(page, '.toggle-row'),
  };
  const inView = (b) => b && b.y >= -0.5 && b.bottom <= h + 0.5 && b.x >= -0.5 && b.right <= w + 0.5;
  ok(`${w}×${h} 开始界面元素均在屏内且按钮可点`, inView(r.title) && inView(r.howto) && inView(r.btn) && inView(r.best) && inView(r.toggles) && r.btn.h >= 44, `title.y=${r.title?.y}, howto=${r.howto?.y}..${r.howto?.bottom}, btn=${r.btn?.y}..${r.btn?.bottom} (h=${r.btn?.h}), toggles.bottom=${r.toggles?.bottom}`);
  await page.screenshot({ path: join(outDir, `start-${w}x${h}.png`) });

  // 进入对局检查 HUD 与底部栏
  await page.tap('#btn-start');
  await page.waitForFunction(() => window.__app.sim && window.__app.sim.elapsed > 0.25, null, { timeout: 10000 });
  await page.waitForTimeout(900);
  const hud = await page.evaluate(() => {
    const R = (sel) => { const el = document.querySelector(sel); if (!el) return null; const r = el.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width, h: r.height }; };
    const left = R('.hud-left'), timer = R('.hud-timer'), right = R('.hud-right'), bottom = R('.hud-bottom'), dash = R('#cd-dash'), jump = R('#cd-jump'), tut = R('.tutorial');
    return { left, timer, right, bottom, dash, jump, tut, iw: window.innerWidth, ih: window.innerHeight, dpr: window.__app.scene.renderer.getPixelRatio(), state: window.__app.state, audio: window.__app.audio.ctx?.state };
  });
  const overlap = (a, b) => a && b && a.l < b.r - 1 && a.r > b.l + 1 && a.t < b.b - 1 && a.b > b.t + 1;
  ok(`${w}×${h} HUD 顶部三列不重叠且不出屏`, hud.left && hud.timer && hud.right && !overlap(hud.left, hud.timer) && !overlap(hud.timer, hud.right) && !overlap(hud.left, hud.right) && hud.left.l >= 0 && hud.right.r <= w + 0.5 && hud.right.t >= 0, `left=${hud.left.l.toFixed(0)}..${hud.left.r.toFixed(0)}, timer=${hud.timer.l.toFixed(0)}..${hud.timer.r.toFixed(0)}, right=${hud.right.l.toFixed(0)}..${hud.right.r.toFixed(0)} (iw=${w})`);
  ok(`${w}×${h} 底部冷却栏在屏内且图标完整`, hud.bottom && hud.bottom.b <= h + 0.5 && hud.bottom.b >= h - 1 && hud.dash.l >= 0 && hud.jump.r <= w && hud.dash.h >= 30, `bottom=${hud.bottom.t.toFixed(0)}..${hud.bottom.b.toFixed(0)} (ih=${h}), dash=${hud.dash.w.toFixed(0)}px, jump.right=${hud.jump.r.toFixed(0)}`);
  ok(`${w}×${h} 教学提示在屏内`, !hud.tut || (hud.tut.t >= 0 && hud.tut.b <= h && hud.tut.l >= 0 && hud.tut.r <= w), hud.tut ? `tut=${hud.tut.l.toFixed(0)},${hud.tut.t.toFixed(0)}..${hud.tut.r.toFixed(0)},${hud.tut.b.toFixed(0)}` : '无提示');
  ok(`${w}×${h} 像素比受限（dpr=${layout.dpr} → 实际 ${hud.dpr}）且音频已解锁`, hud.dpr <= 2 && hud.dpr <= layout.dpr && hud.audio === 'running', `renderer dpr=${hud.dpr}, audio=${hud.audio}`);
  await page.screenshot({ path: join(outDir, `play-${w}x${h}.png`) });

  // 暂停界面按钮均在屏内
  await page.tap('#btn-pause');
  await page.waitForTimeout(350);
  const pause = { panel: await rect(page, '.panel'), resume: await rect(page, '#btn-resume'), home: await rect(page, '#btn-home') };
  ok(`${w}×${h} 暂停面板与按钮在屏内`, pause.panel && pause.panel.y >= 0 && pause.panel.bottom <= h && pause.resume.h >= 44 && pause.home.bottom <= h, `panel=${pause.panel?.y}..${pause.panel?.bottom}, resume.h=${pause.resume?.h}`);
  await page.screenshot({ path: join(outDir, `pause-${w}x${h}.png`) });
  ok(`${w}×${h} 无 JS 报错`, errors.length === 0, errors.slice(0, 2).join('; '));
  await ctx.close();
}

// ── 2) 安全区避让（模拟刘海 47px / 底部手势条 34px）──────────
{
  const { page, ctx, errors } = await open({ width: 390, height: 844 }, 2, true);
  await page.evaluate(() => {
    const st = document.getElementById('stage');
    st.style.setProperty('--safe-top', '47px');
    st.style.setProperty('--safe-bottom', '34px');
  });
  await page.waitForTimeout(120);
  const safeStart = await page.evaluate(() => {
    const t = document.querySelector('.title').getBoundingClientRect();
    const b = document.querySelector('#btn-start').getBoundingClientRect();
    const tg = document.querySelector('.toggle-row').getBoundingClientRect();
    return { titleTop: t.top, btnBottom: b.bottom, toggleBottom: tg.bottom, ih: window.innerHeight };
  });
  ok('安全区（开始界面）：标题避开刘海、底部按钮/开关避开手势条', safeStart.titleTop >= 47 && safeStart.toggleBottom <= 844 - 34 + 1, `titleTop=${safeStart.titleTop.toFixed(1)} (需≥47), toggleBottom=${safeStart.toggleBottom.toFixed(1)} (需≤${844 - 34})`);
  await page.screenshot({ path: join(outDir, 'safe-start.png') });
  await page.tap('#btn-start');
  await page.waitForFunction(() => window.__app.sim && window.__app.sim.elapsed > 0.2, null, { timeout: 10000 });
  await page.waitForTimeout(500);
  const safeHud = await page.evaluate(() => {
    const R = (sel) => document.querySelector(sel).getBoundingClientRect();
    const score = R('#hud-score'), pause = R('#btn-pause'), cd = R('#cd-dash'), bottom = R('.hud-bottom');
    return { scoreTop: score.top, pauseTop: pause.top, cdBottom: cd.bottom, bottomBottom: bottom.bottom, ih: window.innerHeight };
  });
  ok('安全区（局内 HUD）：分数/暂停避开刘海，冷却图标在底部手势条上方', safeHud.scoreTop >= 47 && safeHud.pauseTop >= 47 && safeHud.cdBottom <= 844 - 34 + 1, `scoreTop=${safeHud.scoreTop.toFixed(1)}, pauseTop=${safeHud.pauseTop.toFixed(1)}, cdBottom=${safeHud.cdBottom.toFixed(1)} (需≤${844 - 34})`);
  await page.screenshot({ path: join(outDir, 'safe-hud.png') });
  ok('安全区检查无 JS 报错', errors.length === 0, errors.slice(0, 2).join('; '));
  await ctx.close();
}

// ── 3) 横屏引导 + 自动暂停 + 转回竖屏恢复 ───────────────────
{
  const { page, ctx, errors } = await open({ width: 390, height: 844 }, 2, true);
  const hiddenInPortrait = await page.evaluate(() => document.getElementById('rotate-overlay').classList.contains('hidden'));
  ok('竖屏时不显示横屏引导', hiddenInPortrait === true, '');
  await page.tap('#btn-start');
  await page.waitForFunction(() => window.__app.sim && window.__app.sim.elapsed > 0.25, null, { timeout: 10000 });
  // 旋转到横屏
  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForTimeout(600);
  const land = await page.evaluate(() => ({ hidden: document.getElementById('rotate-overlay').classList.contains('hidden'), text: document.getElementById('rotate-overlay').innerText.replace(/\s+/g, ' ').trim(), state: window.__app.state, overlayRect: (() => { const r = document.getElementById('rotate-overlay').getBoundingClientRect(); return { w: r.width, h: r.height }; })() }));
  ok('横屏时显示“请竖屏游玩”引导并覆盖全屏', land.hidden === false && land.text.includes('请竖屏游玩') && land.overlayRect.w === 844 && land.overlayRect.h === 390, JSON.stringify(land));
  ok('横屏旋转时正在进行的对局自动暂停', land.state === 'paused', `state=${land.state}`);
  await page.screenshot({ path: join(outDir, 'landscape-rotate.png') });
  // 转回竖屏
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(500);
  const back = await page.evaluate(() => ({ hidden: document.getElementById('rotate-overlay').classList.contains('hidden'), state: window.__app.state, pauseVisible: !document.getElementById('screen-pause').classList.contains('hidden') }));
  ok('转回竖屏：引导消失并停在暂停界面（可点继续）', back.hidden === true && back.state === 'paused' && back.pauseVisible === true, JSON.stringify(back));
  await page.tap('#btn-resume');
  await page.waitForTimeout(300);
  const resumed = await page.evaluate(() => window.__app.state);
  ok('转回竖屏后点“继续”恢复对局', resumed === 'playing', `state=${resumed}`);
  ok('横屏/竖屏切换无 JS 报错', errors.length === 0, errors.slice(0, 2).join('; '));
  await ctx.close();
}

// ── 4) 全屏请求与退出、触摸防护、PWA ─────────────────────────
{
  const { page, ctx, errors } = await open({ width: 390, height: 844 }, 3, true); // dpr=3 验证像素比上限
  const meta = await page.evaluate(() => {
    const m = document.querySelector('meta[name=viewport]').content;
    const cs = getComputedStyle(document.body);
    const st = getComputedStyle(document.getElementById('stage'));
    return { m, touchAction: cs.touchAction, overscroll: cs.overscrollBehavior, userSelect: cs.userSelect, stageTouch: st.touchAction, htmlOverscroll: getComputedStyle(document.documentElement).overscrollBehavior };
  });
  ok('viewport-fit=cover 且禁止缩放（user-scalable=no / maximum-scale=1）', /viewport-fit=cover/.test(meta.m) && /user-scalable=no/.test(meta.m) && /maximum-scale=1/.test(meta.m), meta.m);
  ok('CSS 禁止下拉/橡皮筋/选中（touch-action:none, overscroll-behavior:none, user-select:none）', meta.touchAction === 'none' && meta.overscroll === 'none' && meta.userSelect === 'none' && meta.stageTouch === 'none', JSON.stringify(meta));
  // contextmenu / dblclick 被阻止
  const prevented = await page.evaluate(() => {
    const ev1 = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    const ev2 = new MouseEvent('dblclick', { bubbles: true, cancelable: true });
    document.body.dispatchEvent(ev1);
    document.body.dispatchEvent(ev2);
    return { ctx: ev1.defaultPrevented, dbl: ev2.defaultPrevented };
  });
  ok('长按菜单 / 双击缩放事件被阻止', prevented.ctx === true && prevented.dbl === true, JSON.stringify(prevented));
  // dpr=3 → renderer 像素比受限
  const dprInfo = await page.evaluate(() => ({ device: window.devicePixelRatio, renderer: window.__app.scene.renderer.getPixelRatio(), maxDpr: window.__app.maxDpr, lowEnd: window.__app.lowEnd }));
  ok('dpr=3 设备像素比受限（≤2，低端机 ≤1.5）', dprInfo.renderer <= 2 && dprInfo.renderer <= dprInfo.maxDpr, JSON.stringify(dprInfo));
  // 全屏请求
  await page.tap('#btn-start');
  await page.waitForFunction(() => window.__app.sim && window.__app.sim.elapsed > 0.2, null, { timeout: 10000 });
  await page.waitForTimeout(500);
  const fs = await page.evaluate(() => ({ fs: !!document.fullscreenElement, state: window.__app.state, audio: window.__app.audio.ctx?.state }));
  ok('点击开始后尝试进入全屏（支持则进入，不支持不报错）', fs.state === 'playing' && fs.audio === 'running', `fullscreenElement=${fs.fs}, audio=${fs.audio}`);
  // 暂停后：全屏按钮按状态显示；退出全屏按钮可点击
  await page.tap('#btn-pause');
  await page.waitForTimeout(350);
  const fsBtn = await page.evaluate(() => ({ hidden: document.getElementById('btn-fullscreen').classList.contains('hidden'), isFs: window.__app.isFullscreen }));
  ok('暂停面板“退出全屏”按钮状态与全屏状态一致', fsBtn.hidden === !fsBtn.isFs, JSON.stringify(fsBtn));
  if (fs.fs) {
    await page.tap('#btn-fullscreen');
    await page.waitForTimeout(400);
    const after = await page.evaluate(() => ({ fs: !!document.fullscreenElement, hidden: document.getElementById('btn-fullscreen').classList.contains('hidden') }));
    ok('点击“退出全屏”后退出全屏', after.fs === false && after.hidden === true, JSON.stringify(after));
  } else {
    ok('无全屏 API 时静默降级（不显示退出全屏按钮）', fsBtn.hidden === true, 'headless 环境未授予全屏');
  }
  // 返回主页会退出全屏（若在）
  await page.tap('#btn-home');
  await page.waitForTimeout(300);
  ok('返回主页后回到开始界面', await page.evaluate(() => window.__app.state === 'menu' && !document.getElementById('screen-start').classList.contains('hidden')), '');

  // PWA：manifest + 图标 + SW
  const pwa = await page.evaluate(async () => {
    const link = document.querySelector('link[rel=manifest]');
    const href = link ? link.href : '';
    const mf = href ? await (await fetch(href)).json() : null;
    const icons = [];
    if (mf) for (const ic of mf.icons || []) { const r = await fetch(new URL(ic.src, href)); icons.push({ src: ic.src, status: r.status, type: r.headers.get('content-type') }); }
    const swRes = await fetch('sw.js');
    let sw = { supported: 'serviceWorker' in navigator, secure: window.isSecureContext, controller: !!navigator.serviceWorker?.controller, reg: false, cache: [] };
    if (sw.supported && sw.secure) {
      try {
        const reg = await navigator.serviceWorker.ready;
        sw.reg = !!reg && !!reg.active;
        sw.scope = reg.scope;
        await new Promise((r) => setTimeout(r, 600));
        sw.cache = await caches.keys();
        sw.controller = !!navigator.serviceWorker.controller;
      } catch (e) { sw.error = String(e); }
    }
    return { href, mf: mf ? { name: mf.name, short_name: mf.short_name, orientation: mf.orientation, display: mf.display, start_url: mf.start_url, theme_color: mf.theme_color, bg: mf.background_color, icons: mf.icons?.length } : null, icons, swStatus: swRes.status, sw };
  });
  ok('PWA manifest：orientation=portrait / display=fullscreen / start_url / theme_color', pwa.mf && pwa.mf.orientation === 'portrait' && /fullscreen|standalone/.test(pwa.mf.display) && pwa.mf.start_url === './' && pwa.mf.theme_color === '#0e2429' && pwa.mf.icons >= 3, JSON.stringify(pwa.mf));
  ok('manifest 图标均可访问（192/512/maskable）', pwa.icons.length >= 3 && pwa.icons.every((i) => i.status === 200 && /png/.test(i.type || '')), JSON.stringify(pwa.icons));
  ok('sw.js 可访问且 Service Worker 已注册激活、缓存已建立', pwa.swStatus === 200 && pwa.sw.reg === true && pwa.sw.cache.some((k) => k.startsWith('onebite-')), JSON.stringify(pwa.sw));
  ok('PWA/全屏检查无 JS 报错', errors.length === 0, errors.slice(0, 3).join('; '));
  await ctx.close();
}

// ── 5) 离线可玩（SW 缓存后断开网络重载）──────────────────────
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__app && window.__app.vfx, null, { timeout: 25000 });
  await page.waitForFunction(() => navigator.serviceWorker && navigator.serviceWorker.ready.then(() => true), null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(1500);
  // 触发一次资源缓存（打开对局让模型/音频/脚本都走一遍）
  await page.tap('#btn-start');
  await page.waitForFunction(() => window.__app.sim && window.__app.sim.elapsed > 1.2, null, { timeout: 10000 });
  await page.waitForTimeout(800);
  const counts = await page.evaluate(async () => {
    const out = [];
    for (const k of await caches.keys()) {
      const c = await caches.open(k);
      out.push((await c.keys()).length);
    }
    return out;
  });
  await ctx.setOffline(true);
  let offlineOk = false;
  let offlineErr = '';
  try {
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 15000 });
    await page.waitForFunction(() => window.__app && window.__app.foodView, null, { timeout: 15000 });
    offlineOk = true;
  } catch (e) {
    offlineErr = String(e).slice(0, 120);
  }
  ok('Service Worker 缓存建立且断网后可重新加载进入游戏', offlineOk && counts.some((c) => c > 20), `缓存条目=${counts.join(',')}${offlineErr ? ', err=' + offlineErr : ''}`);
  await ctx.close();
}

await browser.close();
const passed = results.filter((r) => r.pass).length;
console.log(`\n==== 移动端竖屏适配自测: ${passed}/${results.length} 通过 ====`);
writeFileSync(join(outDir, 'mobile-report.json'), JSON.stringify({ at: new Date().toISOString(), results }, null, 2));
process.exit(passed === results.length ? 0 : 1);
