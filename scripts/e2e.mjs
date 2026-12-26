#!/usr/bin/env node
// 端到端自测：node scripts/e2e.mjs [baseUrl]
// 需要本机 Chrome/Edge（playwright-core）。覆盖：竖屏渲染、触摸输入（拖动/推外圈冲刺/轻点扑跃）、
// 暂停恢复、完整 60 秒对局（键盘机器人）、提前失败、再来一局、结算界面与截图。
import { chromium } from 'playwright-core';
import { mkdirSync, existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const base = process.argv[2] || 'http://127.0.0.1:4391/';
const outDir = process.argv[3] || '.scratch/e2e';
mkdirSync(outDir, { recursive: true });
const chromePaths = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'];
const executablePath = chromePaths.find((p) => existsSync(p));
const browser = await chromium.launch({
  executablePath,
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling'],
});

const results = [];
const ok = (name, pass, detail = '') => {
  results.push({ name, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'} | ${name}${detail ? ' | ' + detail : ''}`);
};

async function newPage(viewport, mobile = true) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('Failed to load resource')) errors.push(m.text()); });
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__app && window.__app.foodView, null, { timeout: 20000 });
  await page.waitForTimeout(600);
  return { page, ctx, errors };
}

const simState = (page) =>
  page.evaluate(() => {
    const a = window.__app; const s = a.sim;
    if (!s) return null;
    const b = s.bird;
    return {
      state: a.state, elapsed: s.elapsed, timeLeft: s.timeLeft, score: s.score, eaten: s.stats.eaten, flavors: s.flavorsSeen,
      hearts: b.hearts, combo: b.combo, x: b.x, z: b.z, action: b.action, dashes: s.stats.dashes, jumps: s.stats.jumps,
      invuln: b.invuln, ended: s.state, reason: s.result?.reason, duration: s.result?.duration, total: s.result?.total,
      attacks: s.attacks.map((at) => ({ kind: at.kind, x: at.x, z: at.z, startAt: at.startAt, impactAt: at.impactAt, windup: at.windup })),
      food: s.food ? { x: s.food.x, z: s.food.z, state: s.food.state, type: s.food.type } : null,
      dashCd: s.dashCooldownLeft, jumpCd: s.jumpCooldownLeft,
    };
  });

// ── 1) 触摸输入测试（390×844 手机竖屏）────────────────────
{
  const { page, ctx, errors } = await newPage({ width: 390, height: 844 }, true);
  await page.screenshot({ path: join(outDir, '01-start-390x844.png') });
  await page.tap('#btn-start');
  await page.waitForFunction(() => window.__app.sim && window.__app.sim.elapsed > 0.2, null, { timeout: 8000 });
  const t0 = await simState(page);
  // 1a) 拖动奔跑：在屏幕下半区按住向右拖
  const cdp = await ctx.newCDPSession(page);
  const touch = async (type, x, y) => {
    await cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' || type === 'touchCancel' ? [] : [{ x, y, id: 1 }],
    });
  };
  await touch('touchStart', 195, 640);
  for (let i = 1; i <= 6; i++) { await touch('touchMove', 195 + i * 10, 640); await page.waitForTimeout(20); }
  await page.waitForTimeout(450);
  const t1 = await simState(page);
  ok('拖动奔跑：向右拖动后小鸟 x 增大', t1.x > t0.x + 5, `x ${t0.x.toFixed(1)} → ${t1.x.toFixed(1)}`);
  // 1b) 推外圈冲刺：继续拖到 ≥13% 屏宽（51px）
  for (let i = 7; i <= 12; i++) { await touch('touchMove', 195 + i * 10, 640); await page.waitForTimeout(16); }
  await page.waitForTimeout(120);
  const t2 = await simState(page);
  ok('推外圈冲刺：触发 1 次冲刺', t2.dashes === 1, `dashes=${t2.dashes}, action=${t2.action}`);
  await page.screenshot({ path: join(outDir, '02-dash.png') });
  await touch('touchEnd', 0, 0);
  await page.waitForTimeout(300);
  // 1c) 轻点桌面扑跃：点在觅食区（屏幕中部偏下，鸟的右上方）
  const before = await simState(page);
  await page.touchscreen.tap(195, 560);
  await page.waitForTimeout(120);
  const after = await simState(page);
  ok('轻点扑跃：触发 1 次扑跃', after.jumps === 1, `jumps=${after.jumps}, action=${after.action}`);
  // 1d) 轻点 HUD 区域不触发扑跃
  await page.waitForTimeout(4200); // 等扑跃冷却结束
  await page.touchscreen.tap(300, 30);
  await page.waitForTimeout(150);
  const afterHud = await simState(page);
  ok('轻点 HUD 区域不触发扑跃', afterHud.jumps === 1, `jumps=${afterHud.jumps}`);
  ok('触摸输入阶段无 JS 报错', errors.length === 0, errors.slice(0, 2).join('; '));
  await ctx.close();
}

// ── 2) 暂停/恢复 + 提前失败 + 再来一局（360×640）──────────
{
  const { page, ctx, errors } = await newPage({ width: 360, height: 640 }, true);
  await page.screenshot({ path: join(outDir, '03-start-360x640.png') });
  await page.tap('#btn-start');
  await page.waitForFunction(() => window.__app.sim && window.__app.sim.elapsed > 0.3, null, { timeout: 8000 });
  await page.waitForTimeout(300);
  // 暂停
  await page.tap('#btn-pause');
  await page.waitForTimeout(150);
  const p0 = await simState(page);
  await page.waitForTimeout(700);
  const p1 = await simState(page);
  ok('暂停：计时停止', p1.state === 'paused' && Math.abs(p1.elapsed - p0.elapsed) < 0.02, `elapsed ${p0.elapsed.toFixed(2)} → ${p1.elapsed.toFixed(2)}`);
  await page.screenshot({ path: join(outDir, '04-pause.png') });
  await page.tap('#btn-resume');
  await page.waitForTimeout(120);
  const p2 = await simState(page);
  ok('恢复：给 0.5 秒无敌 + 1.0 秒不出刀宽限', p2.state === 'playing' && p2.invuln >= 0.3, `invuln=${p2.invuln.toFixed(2)}`);
  // 挂机等被赶下桌（约 9.4 秒）
  await page.waitForFunction(() => window.__app.state === 'result', null, { timeout: 30000, polling: 100 });
  const r = await simState(page);
  await page.waitForTimeout(1400);
  await page.screenshot({ path: join(outDir, '05-result-fail.png') });
  const title = await page.textContent('#result-title');
  ok('挂机 3 心归零：提前结算 <60s', r.reason === 'fail' && r.duration < 60 && title.includes('被赶下桌'), `reason=${r.reason}, duration=${r.duration.toFixed(2)}s, title=${title}`);
  // 再来一局
  await page.tap('#btn-again');
  await page.waitForTimeout(400);
  const again = await simState(page);
  ok('再来一局：立即开始新对局', again.state === 'playing' && again.elapsed < 2 && again.hearts === 3 && again.score === 0, `elapsed=${again.elapsed.toFixed(2)}`);
  ok('暂停/失败流程无 JS 报错', errors.length === 0, errors.slice(0, 2).join('; '));
  await ctx.close();
}

// ── 3) 完整 60 秒对局：键盘机器人（360×640，dpr=1 提速）─────
{
  const ctx = await browser.newContext({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__app && window.__app.foodView, null, { timeout: 20000 });
  await page.click('#btn-start');
  await page.waitForFunction(() => window.__app.sim && window.__app.sim.elapsed > 0.1, null, { timeout: 8000 });

  // 机器人在页面内运行：每 40ms 读取 sim，计算方向并直接调用输入层同款接口（键盘由另一段脚本验证）
  await page.evaluate(() => {
    const a = window.__app;
    const keys = new Set();
    const fire = (type, code) => window.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true }));
    const setKeys = (want) => {
      for (const k of Array.from(keys)) if (!want.has(k)) { keys.delete(k); fire('keyup', k); }
      for (const k of want) if (!keys.has(k)) { keys.add(k); fire('keydown', k); }
    };
    window.__bot = { seen: new Map(), jumps: 0, dashes: 0, shots: [] };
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
          // 选最快脱离方向（16 方向采样）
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
          // 快刀：落点前 0.15 秒原地扑跃（空中免疫）
          if (atk.kind === 'fast' && tLeft <= 0.17 && tLeft > 0.05 && sim.jumpCooldownLeft <= 0 && inZone) {
            setKeys(new Set()); fire('keydown', 'Space'); fire('keyup', 'Space'); window.__bot.jumps++;
            setTimeout(tick, 40); return;
          }
          // 慢刀：来不及且冲刺就绪 → Shift 冲刺
          if (atk.kind === 'slow' && inZone && sim.dashCooldownLeft <= 0 && tLeft < 0.5 && Math.hypot(b.x - atk.x, b.z - atk.z) > 18) {
            setKeys(new Set()); fire('keydown', 'ShiftLeft'); fire('keyup', 'ShiftLeft'); window.__bot.dashes++;
            setTimeout(tick, 40); return;
          }
        } else if (sim.food) {
          // 安全：去吃食物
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

  // 等待对局结束（最多 150 秒真实时间，软件渲染下 dt 上限 0.1 会让对局略慢于真实时间）
  const marks = { last10: false, retract: false };
  const startReal = Date.now();
  let last = null;
  while (Date.now() - startReal < 170000) {
    const st = await simState(page);
    last = st;
    if (st && !marks.last10 && st.timeLeft <= 10) {
      marks.last10 = true;
      await page.screenshot({ path: join(outDir, '06-last10s.png') });
      console.log('  [mark] last10 at elapsed', st.elapsed.toFixed(2), 'score', st.score, 'hearts', st.hearts);
    }
    if (st && !marks.retract && st.elapsed >= 59.0) {
      marks.retract = true;
      await page.screenshot({ path: join(outDir, '07-retract.png') });
    }
    if (st && st.state === 'result') break;
    await page.waitForTimeout(120);
  }
  const endReal = (Date.now() - startReal) / 1000;
  await page.waitForTimeout(1600);
  await page.screenshot({ path: join(outDir, '08-result-win.png') });
  const r = await page.evaluate(() => {
    const a = window.__app; const res = a.sim.result; const title = document.getElementById('result-title').textContent;
    return { res, title, state: a.state, best: a.best, badgeHidden: document.getElementById('result-badge').classList.contains('hidden'), resultScoreText: document.getElementById('result-score').textContent };
  });
  const bot = await page.evaluate(() => window.__bot);
  ok('完整 60 秒对局：准时在 60.0 秒结算', r.res && r.res.reason === 'timeup' && Math.abs(r.res.duration - 60) < 0.01 && r.state === 'result', `reason=${r.res?.reason}, duration=${r.res?.duration}, real=${endReal.toFixed(1)}s`);
  ok('结算标题为“撑到收桌！”', r.title.includes('撑到收桌'), r.title);
  ok('得分/拾取/口味/连击生效', r.res.eaten >= 8 && r.res.total > 0 && r.res.flavors >= 3, `eaten=${r.res.eaten}, flavors=${r.res.flavors}/4, total=${r.res.total}, maxCombo=${r.res.maxCombo}, hits=${r.res.hits}, dodges=${r.res.cleanDodges}, jumpOvers=${r.res.jumpOvers}`);
  ok('收桌奖励 = 剩余心 ×50', r.res.tableBonus === r.res.heartsLeft * 50, `hearts=${r.res.heartsLeft}, tableBonus=${r.res.tableBonus}`);
  ok('最终分 = 食物分+闪避奖励+全口味奖励+收桌奖励', r.res.total === r.res.foodScore + r.res.dodgeBonus + r.res.allFlavorBonus + r.res.tableBonus, `${r.res.foodScore}+${r.res.dodgeBonus}+${r.res.allFlavorBonus}+${r.res.tableBonus}=${r.res.total}`);
  ok('结算分数滚动结束显示最终分', Number(r.resultScoreText) === r.res.total, `UI=${r.resultScoreText} vs ${r.res.total}`);
  ok('本地最高分已保存', r.best >= r.res.total, `best=${r.best}`);
  ok('完整对局无 JS 报错', errors.length === 0, errors.slice(0, 3).join('; '));
  console.log('  bot:', JSON.stringify({ jumps: bot.jumps, dashes: bot.dashes }), 'marks:', JSON.stringify(marks));
  // 再来一局
  await page.click('#btn-again');
  await page.waitForTimeout(500);
  const again = await simState(page);
  ok('结算后“再来一局” <1 秒进入新对局', again.state === 'playing' && again.elapsed < 1.5 && again.hearts === 3, `elapsed=${again.elapsed.toFixed(2)}`);
  await ctx.close();
}

// ── 4) 桌面宽屏（1280×720）冒烟 ────────────────────────────
{
  const { page, ctx, errors } = await newPage({ width: 1280, height: 720 }, false);
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(outDir, '09-desktop-start.png') });
  const box = await page.evaluate(() => { const r = document.getElementById('stage').getBoundingClientRect(); return { w: r.width, h: r.height }; });
  ok('桌面宽屏：舞台保持 9:16 居中', Math.abs(box.w / box.h - 9 / 16) < 0.01, `${box.w}x${box.h}`);
  await page.click('#btn-start');
  await page.waitForFunction(() => window.__app.sim && window.__app.sim.elapsed > 0.4, null, { timeout: 8000 });
  await page.keyboard.down('KeyA');
  await page.waitForTimeout(500);
  await page.keyboard.up('KeyA');
  const s = await simState(page);
  ok('键盘：A 键向左移动', s.x < 49, `x=${s.x.toFixed(1)}`);
  await page.keyboard.press('Space');
  await page.waitForTimeout(120);
  const s2 = await simState(page);
  ok('键盘：空格扑跃', s2.jumps === 1, `jumps=${s2.jumps}`);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  const s3 = await simState(page);
  ok('键盘：Esc 暂停', s3.state === 'paused', `state=${s3.state}`);
  ok('桌面端无 JS 报错', errors.length === 0, errors.slice(0, 2).join('; '));
  await ctx.close();
}

await browser.close();
const passed = results.filter((r) => r.pass).length;
console.log(`\n==== E2E 汇总: ${passed}/${results.length} 通过 ====`);
writeFileSync(join(outDir, 'e2e-report.json'), JSON.stringify({ at: new Date().toISOString(), results }, null, 2));
process.exit(passed === results.length ? 0 : 1);
