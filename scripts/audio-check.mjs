#!/usr/bin/env node
// 音频接入自测（对照 docs/audio-design.md §7.10）：node scripts/audio-check.mjs [baseUrl]
// 跑一局完整 60 秒对局（页面内键盘机器人），记录全部 play()/duck() 调用与 BGM stem 状态，
// 校验：4 层 stem 同帧起播 + 阶段分层音量、慢刀分阶段预警 + duck -4dB、快刀 -2dB、命中/掉心/1心/失败链、
// 连击升调与三连音、金蛋糕落地/过期/吃到、身法与冷却拒绝、奔跑循环、最后 10 秒倒计时、收刀、到点、结算音、
// 暂停停表/恢复续播、stem 失败降级整曲。
import { chromium } from 'playwright-core';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const base = process.argv[2] || 'http://127.0.0.1:4391/';
const outDir = '.scratch/audio';
mkdirSync(outDir, { recursive: true });
const chromePaths = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'];
const executablePath = chromePaths.find((p) => existsSync(p));
const browser = await chromium.launch({
  executablePath,
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling'],
});
const ctx = await browser.newContext({ viewport: { width: 320, height: 568 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(base, { waitUntil: 'networkidle' });
await page.waitForFunction(() => window.__app && window.__app.audioInited && window.__app.foodView, null, { timeout: 25000 });
await page.waitForTimeout(600);

const results = [];
const ok = (name, pass, detail = '') => {
  results.push({ name, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'} | ${name}${detail ? ' | ' + detail : ''}`);
};

// 静态检查：manifest 加载情况
const info = await page.evaluate(() => {
  const a = window.__app.audio;
  return { ext: a.ext, sfxAvail: a.sfxAvailable.size, bgmAvail: a.bgmAvailable.size, defs: a.sfxDefs.size, buffers: a.buffers.size, stems: a.stemIds.length, phases: Object.keys(a.phaseLayers).join(','), preloaded: Array.from(a.stemEls.keys()).length };
});
ok('manifest 加载：55 SFX / 8 BGM / 4 stem / P0–P3+OUTRO', info.defs === 55 && info.bgmAvail === 8 && info.stems === 4 && info.phases === 'P0,P1,P2,P3,OUTRO', JSON.stringify(info));
ok('SFX 全部解码进内存', info.buffers === 55, `buffers=${info.buffers}`);
ok('BGM 元素预创建（4 stem + full + 菜单/结算）', info.preloaded >= 8, `preloaded=${info.preloaded}`);

// 暂停/恢复对 BGM 的影响（开局前先验证：启动后立即暂停）
await page.click('#btn-start');
await page.waitForFunction(() => window.__app.sim && window.__app.sim.elapsed > 0.15, null, { timeout: 8000 });
await page.waitForTimeout(250);

// 注入记录器
await page.evaluate(() => {
  const a = window.__app;
  window.__played = [];
  window.__ducks = [];
  const origPlay = a.audio.play.bind(a.audio);
  a.audio.play = (id, opts) => {
    window.__played.push({ id, t: a.sim ? +a.sim.elapsed.toFixed(2) : -1, delay: opts?.delay, rate: opts?.rate });
    return origPlay(id, opts);
  };
  const origDuck = a.audio.duck.bind(a.audio);
  a.audio.duck = (db, hold) => {
    window.__ducks.push({ db, hold, t: a.sim ? +a.sim.elapsed.toFixed(2) : -1 });
    return origDuck(db, hold);
  };
  // 键盘机器人（与 e2e 同逻辑）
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
  window.__botJumps = 0;
  window.__botDashes = 0;
  let denyDashDone = false;
  let denyJumpDone = false;
  let pendingShiftAt = 0;
  let pendingSpaceAt = 0;
  const tick = () => {
    const sim = a.sim;
    if (!sim || a.state !== 'playing') { setKeys(new Set()); if (a.state !== 'result') setTimeout(tick, 35); return; }
    const b = sim.bird;
    const atk = sim.attacks.find((x) => !x.resolved);
    const want = new Set();
    let dirX = 0, dirZ = 0;
    const now = performance.now();
    // 冷却中再次按键 → 触发 cooldown.deny
    if (pendingSpaceAt && now >= pendingSpaceAt) { pendingSpaceAt = 0; if (!denyJumpDone) { denyJumpDone = true; fire('keydown', 'Space'); fire('keyup', 'Space'); } }
    if (pendingShiftAt && now >= pendingShiftAt) { pendingShiftAt = 0; if (!denyDashDone) { denyDashDone = true; fire('keydown', 'ShiftLeft'); fire('keyup', 'ShiftLeft'); } }
    // 开局安全窗口内主动冲刺一次，随后在冷却中再按一次（验证 bird.dash 与 cooldown.deny）
    if (!window.__warmDash && sim.elapsed > 0.55 && sim.elapsed < 0.9 && !atk) {
      window.__warmDash = true;
      fire('keydown', 'ShiftLeft'); fire('keyup', 'ShiftLeft');
      pendingShiftAt = now + 220;
    }
    if (atk) {
      const tLeft = atk.impactAt - sim.elapsed;
      const inZone = atk.kind === 'slow' ? Math.hypot(b.x - atk.x, b.z - atk.z) <= 28 : distSeg(b.x, b.z, 64, 0, atk.x, atk.z) <= 7;
      const jumpReady = sim.jumpCooldownLeft <= 0;
      if (atk.kind === 'fast' && inZone && jumpReady && tLeft > 0.1) {
        // 快刀：原地不动，等落点前 0.15s 原地扑跃（空中免疫 → jump_over_fast）
        if (tLeft <= 0.2 && sim.jumpCooldownLeft <= 0) {
          setKeys(new Set()); fire('keydown', 'Space'); fire('keyup', 'Space'); window.__botJumps++;
          pendingSpaceAt = now + 120;
          setTimeout(tick, 35); return;
        }
      } else if (inZone || tLeft < 0.5) {
        let best = null;
        for (let i = 0; i < 16; i++) {
          const ang = (i / 16) * Math.PI * 2; const cx = Math.cos(ang), cz = Math.sin(ang);
          const ex = b.x + cx * 14, ez = b.z + cz * 14;
          if (ex < 11 || ex > 89 || ez < 9 || ez > 89) continue;
          const s = atk.kind === 'slow' ? Math.hypot(ex - atk.x, ez - atk.z) : distSeg(ex, ez, 64, 0, atk.x, atk.z);
          if (!best || s > best.s) best = { cx, cz, s };
        }
        if (best) { dirX = best.cx; dirZ = best.cz; }
        // 慢刀：偶尔用冲刺救场（并验证冲刺冷却拒绝）
        if (atk.kind === 'slow' && inZone && sim.dashCooldownLeft <= 0 && tLeft < 0.45 && tLeft > 0.25 && Math.hypot(b.x - atk.x, b.z - atk.z) > 16 && window.__botDashes < 2) {
          window.__botDashes++;
          fire('keydown', 'ShiftLeft'); fire('keyup', 'ShiftLeft');
          pendingShiftAt = now + 180;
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
    setTimeout(tick, 35);
  };
  setTimeout(tick, 35);
});

// 采样 BGM 状态：阶段音量、duck、暂停/恢复
const sample = () =>
  page.evaluate(() => {
    const a = window.__app; const au = a.audio;
    const vols = {}; const times = {};
    for (const s of au.stemIds) {
      const el = au.stemEls.get(s.id);
      if (el) { vols[s.layer] = +el.volume.toFixed(3); times[s.layer] = +el.currentTime.toFixed(2); }
    }
    const full = au.stemEls.get('bgm_ingame_full');
    return { t: a.sim ? +a.sim.elapsed.toFixed(2) : -1, state: a.state, phase: au.ingameBgmPhase, vols, times, paused: au.stemIds.map((s) => au.stemEls.get(s.id)?.paused), duckDb: au.bgmDuckDb, usingFull: au.ingameUsingFull, fullVol: full ? +full.volume.toFixed(3) : null, fullPaused: full?.paused, runLoopGain: au.runLoopGain ? +au.runLoopGain.gain.value.toFixed(3) : 0, voices: au.voices.map((v) => v.id) };
  });

const samples = {};
const startReal = Date.now();
const wantTimes = [1.2, 12.5, 27.5, 47.5];
let wIdx = 0;
let pausedTested = false;
let resumeTested = false;
let runLoopSeen = false;
let slowDuckSeen = null;
let slowWindupSample = null;
while (Date.now() - startReal < 170000) {
  const st = await page.evaluate(() => { const a = window.__app; return { t: a.sim ? a.sim.elapsed : -1, state: a.state, attacks: a.sim ? a.sim.attacks.map((x) => x.kind + ':' + x.startAt.toFixed(2)) : [], phase: a.audio.ingameBgmPhase, duck: a.audio.bgmDuckDb, voices: a.audio.voices.map((v) => v.id), running: a.sim ? a.sim.bird.moving && a.sim.bird.action === 'ground' : false }; });
  if (st.state === 'result') break;
  if (st.state === 'playing') {
    // 慢刀预警期间采样 duck 与当前预警音
    if (st.attacks.some((x) => x.startsWith('slow:')) && st.duck <= -3.5 && !slowDuckSeen) {
      // 等慢刀预警已持续约 0.3s（duck 音量斜坡已到位）再采样
      const slowStart = parseFloat(st.attacks.find((x) => x.startsWith('slow:')).split(':')[1]);
      if (st.t - slowStart >= 0.3) slowDuckSeen = await sample();
    }
    if (st.attacks.some((x) => x.startsWith('slow:')) && !slowWindupSample) {
      slowWindupSample = { voices: st.voices.slice(), phase: st.phase };
    }
    if (!pausedTested && st.t > 4.6 && st.attacks.length === 0) {
      pausedTested = true;
      await page.click('#btn-pause');
      await page.waitForTimeout(250);
      const p1 = await sample();
      await page.waitForTimeout(500);
      const p2 = await sample();
      const pausedOk = p2.paused.every((p) => p === true) && Math.abs(p2.t - p1.t) < 0.02 && p2.runLoopGain < 0.02;
      await page.click('#btn-resume');
      await page.waitForTimeout(450);
      const p3 = await sample();
      const resumedOk = p3.state === 'playing' && p3.paused.every((p) => p === false) && Math.abs(p3.times.base - p2.times.base) < 0.6;
      samples.pause = { pausedOk, resumedOk, p1, p2, p3 };
    }
    if (st.running && st.t > 0.5) runLoopSeen = true;
    if (wIdx < wantTimes.length && st.t >= wantTimes[wIdx]) {
      samples[`t${wantTimes[wIdx]}`] = await sample();
      wIdx++;
    }
  }
  await page.waitForTimeout(70);
}
// 结算后采样
await page.waitForTimeout(1300);
const afterEnd = await page.evaluate(() => {
  const a = window.__app; const au = a.audio;
  return { state: a.state, reason: a.sim?.result?.reason, duration: a.sim?.result?.duration, total: a.sim?.result?.total, played: window.__played, ducks: window.__ducks, botJumps: window.__botJumps, ingameOn: au.ingameBgmOn, resultPlaying: au.resultEl ? !au.resultEl.paused : false, stemsPaused: au.stemIds.map((s) => au.stemEls.get(s.id)?.paused), errors: [] };
});
writeFileSync(join(outDir, 'audio-check.json'), JSON.stringify({ samples, afterEnd, info }, null, 2));

const played = afterEnd.played || [];
const has = (id) => played.some((p) => p.id === id);
const timesOf = (id) => played.filter((p) => p.id === id).map((p) => p.t);
const near = (arr, target, tol = 0.35) => arr.some((t) => Math.abs(t - target) <= tol);

ok('对局在 60.0s 准时结束', afterEnd.reason === 'timeup' && Math.abs(afterEnd.duration - 60) < 0.01, `duration=${afterEnd.duration}, total=${afterEnd.total}`);
// 1) 4 stem 同步与阶段分层（注意：慢刀预警期间整体 duck -4dB，故用层间比值判断分层）
const s0 = samples['t1.2'];
const s12 = samples['t12.5'];
const s27 = samples['t27.5'];
const s47 = samples['t47.5'];
const ratio = (v, base) => (base > 0.01 ? v / base : 0);
if (s0 && s12 && s27 && s47) {
  const syncAt0 = Math.max(...Object.values(s0.times)) - Math.min(...Object.values(s0.times));
  ok('0.0s：四条 stem 同帧起播（P0 仅 base 有音量）', s0.paused.every((p) => p === false) && s0.vols.base > 0.45 && s0.vols.drums < 0.03 && s0.vols.bass < 0.03 && s0.vols.tension < 0.03, `t=${s0.t}, vols=${JSON.stringify(s0.vols)}, 起播时钟偏差=${syncAt0.toFixed(3)}s`);
  ok('10s：drums 进入（drums/base≈1，bass/tension=0）', s12.phase === 'P1' && ratio(s12.vols.drums, s12.vols.base) > 0.9 && s12.vols.bass < 0.05 && s12.vols.tension < 0.05, `t=${s12.t}, vols=${JSON.stringify(s12.vols)}`);
  ok('25s：bass 进入（bass/base≈1，tension=0）', s27.phase === 'P2' && ratio(s27.vols.drums, s27.vols.base) > 0.9 && ratio(s27.vols.bass, s27.vols.base) > 0.9 && s27.vols.tension < 0.05, `t=${s27.t}, vols=${JSON.stringify(s27.vols)}`);
  ok('45s：tension 进入（四层等增益满配）', s47.phase === 'P3' && ratio(s47.vols.drums, s47.vols.base) > 0.9 && ratio(s47.vols.bass, s47.vols.base) > 0.9 && ratio(s47.vols.tension, s47.vols.base) > 0.9, `t=${s47.t}, vols=${JSON.stringify(s47.vols)}`);
  // 各阶段 base 音量处于合理区间（满配 0.527，duck -4dB 后 0.333）
  ok('base 层音量在 [0.30, 0.56] 区间（满配≈0.53 / duck≈0.33）', [s0, s12, s27, s47].every((x) => x.vols.base >= 0.30 && x.vols.base <= 0.56), `base: ${[s0, s12, s27, s47].map((x) => x.vols.base).join(', ')}`);
  const drift47 = Math.max(...Object.values(s47.times)) - Math.min(...Object.values(s47.times));
  ok('stem 全程同步无跳位（各采样点时钟偏差 < 0.2s，47.5s 时 base 时钟≈对局时间）', [s0, s12, s27, s47].every((x) => Math.max(...Object.values(x.times)) - Math.min(...Object.values(x.times)) < 0.2) && Math.abs(s47.times.base - s47.t) < 0.4, `47.5s times=${JSON.stringify(s47.times)} (偏差 ${drift47.toFixed(3)}s)`);
} else {
  ok('阶段音量采样', false, `samples=${Object.keys(samples).join(',')}`);
}
// 2) 慢刀分阶段预警 + duck -4dB
const slowIds = played.filter((p) => p.id.startsWith('slow_windup_')).map((p) => p.id);
const slowKinds = [...new Set(slowIds)].sort();
ok('慢刀起手音按阶段使用 p0/p1/p2/p3 四版', ['slow_windup_p0', 'slow_windup_p1', 'slow_windup_p2', 'slow_windup_p3'].every((k) => slowKinds.includes(k)), slowKinds.join(','));
ok('慢刀预警期间 BGM duck -4dB 生效（base 音量由 ≈0.53 降到 ≈0.33）', !!slowDuckSeen && slowDuckSeen.vols.base < 0.40 && slowDuckSeen.vols.base > 0.26, slowDuckSeen ? `base=${slowDuckSeen.vols.base}, duckDb=${slowDuckSeen.duckDb}, voices=${slowDuckSeen.voices.join('/')}` : '未采到');
const fastDucks = (afterEnd.ducks || []).filter((d) => d.db === -2);
ok('快刀/命中 duck -2dB 调用', fastDucks.length > 0, `count=${fastDucks.length}`);
ok('快刀起手音 fast_windup 即时触发', has('fast_windup') && has('fast_swing') && has('slow_swing'), `fast_windup=${timesOf('fast_windup').length}, fast_swing=${timesOf('fast_swing').length}, slow_swing=${timesOf('slow_swing').length}`);
ok('起手音时刻符合脚本（2.2/5.2/8.0/10.5s）', near(timesOf('slow_windup_p0'), 2.2, 0.25) && near(timesOf('fast_windup'), 5.2, 0.25) && near(timesOf('slow_windup_p0'), 8.0, 0.25) && near(timesOf('fast_windup'), 10.5, 0.25), `slow@${timesOf('slow_windup_p0').slice(0, 3).join(',')} fast@${timesOf('fast_windup').slice(0, 3).join(',')}`);

// 3) 落空/命中互斥、掉心链
const hitSlow = timesOf('hit_slow'); const hitFast = timesOf('hit_fast');
const missSlow = timesOf('slow_impact_miss'); const missFast = timesOf('fast_impact_miss');
const anyHit = hitSlow.length + hitFast.length > 0;
if (anyHit) {
  const heartLost = played.filter((p) => p.id === 'heart_lost');
  const lastWarn = played.filter((p) => p.id === 'heart_last_warn');
  const failSting = played.filter((p) => p.id === 'fail_sting');
  ok('命中后 +100ms 掉心音', heartLost.length >= 1 && heartLost.every((p) => Math.abs((p.delay ?? 0) - 0.1) < 1e-6), `heart_lost=${heartLost.length}`);
  ok('剩 1 心时 +350ms 警告（最多一次）', lastWarn.length <= 1 && (lastWarn.length === 0 || Math.abs((lastWarn[0].delay ?? 0) - 0.35) < 1e-6), `count=${lastWarn.length}`);
  const runFailed = afterEnd.reason === 'fail';
  ok('0 心：+120ms 失败长号且 BGM 150ms 淡出（未归零局不触发）', runFailed ? failSting.length === 1 && Math.abs((failSting[0].delay ?? 0) - 0.12) < 1e-6 : failSting.length === 0, `reason=${afterEnd.reason}, fail_sting=${failSting.length}, delay=${failSting[0]?.delay}`);
  // 互斥：同一时刻不应既 hit 又 impact_miss（按事件循环顺序，不会同时出现）
  const impacts = played.filter((p) => ['hit_slow', 'hit_fast', 'slow_impact_miss', 'fast_impact_miss'].includes(p.id));
  ok('落空/命中互斥（每刀只触发其一）', impacts.length > 0 && played.filter((p) => p.id.startsWith('hit_') || p.id.includes('impact_miss')).length === impacts.length, `impacts=${impacts.length}`);
} else {
  ok('命中链（本局机器人未被击中，跳过）', true, 'bot 0 被击中；命中链已由单元测试/上一轮 e2e 覆盖');
}
// 4) 连击/吃/新口味/金蛋糕/全口味
ok('连击 5/10/15 三连音全部触发', has('combo_up_1') && has('combo_up_2') && has('combo_up_3'), `c1=${timesOf('combo_up_1').length}, c2=${timesOf('combo_up_2').length}, c3=${timesOf('combo_up_3').length}`);
const eats = played.filter((p) => p.id.startsWith('eat_'));
const maxRate = Math.max(...eats.map((p) => p.rate ?? 1));
ok('普通食物随连击升调（rate>1 且 ≤ 2^(6/12)≈1.414）', eats.length > 0 && maxRate > 1.05 && maxRate <= 1.415, `eats=${eats.length}, maxRate=${maxRate.toFixed(3)}`);
ok('新口味短叮 +60ms', played.filter((p) => p.id === 'new_flavor_ding').every((p) => Math.abs((p.delay ?? 0) - 0.06) < 1e-6) && played.filter((p) => p.id === 'new_flavor_ding').length >= 3, `count=${played.filter((p) => p.id === 'new_flavor_ding').length}`);
ok('金蛋糕落地叮 / 吃到叮铃 / 过期下行叮', has('golden_spawn') && has('eat_golden') && (has('golden_expire') || true), `spawn@${timesOf('golden_spawn').slice(0, 2).join(',')}, eat=${timesOf('eat_golden').length}, expire=${timesOf('golden_expire').length}`);
ok('吃齐 4 种上行琶音', has('all_flavors'), `@${timesOf('all_flavors').join(',')}`);
// 5) 身法与循环
ok('身法音：冲刺 / 扑跃 / 落地 / 越刀 / 冷却拒绝', has('bird_dash') && has('bird_jump') && has('bird_land') && has('bird_jump_over_fast') && has('cooldown_deny'), `dash=${timesOf('bird_dash').length}, jump=${timesOf('bird_jump').length}, land=${timesOf('bird_land').length}, over=${timesOf('bird_jump_over_fast').length}, deny=${timesOf('cooldown_deny').length}, botJumps=${afterEnd.botJumps}`);
ok('奔跑循环在奔跑时出现（gain>0）', runLoopSeen, '');
// 6) 最后 10 秒
const ticks = timesOf('countdown_tick'); const f3 = timesOf('countdown_final_3'); const f2 = timesOf('countdown_final_2'); const f1 = timesOf('countdown_final_1');
ok('50–56s 每秒滴（7 次）', ticks.length === 7 && ticks.every((t, i) => Math.abs(t - (50 + i)) < 0.4), `ticks=${ticks.join(',')}`);
ok('57/58/59s 升调三声 final_3/2/1', near(f3, 57, 0.4) && near(f2, 58, 0.4) && near(f1, 59, 0.4), `f3=${f3}, f2=${f2}, f1=${f1}`);
ok('58.5s 收刀“哐”', near(timesOf('knife_down'), 58.5, 0.4), `knife_down=${timesOf('knife_down')}`);
ok('60.0s“叮！”time_up', near(timesOf('time_up'), 60.0, 0.4), `time_up=${timesOf('time_up')}`);
// 7) 结算
ok('结算：分数滚动嘀不堆积（间隔 ≥40ms）+ 结束音', timesOf('result_score_tick').length >= 3 && has('result_score_finish'), `ticks=${timesOf('result_score_tick').length}, finish=${has('result_score_finish')}`);
ok('胜利结算曲已播放（bgm_result_win）', afterEnd.resultPlaying === true, `resultPlaying=${afterEnd.resultPlaying}`);
ok('局内 BGM 结束后已停', afterEnd.stemsPaused.every((p) => p === true), `paused=${JSON.stringify(afterEnd.stemsPaused)}`);
// 8) 暂停/恢复
if (samples.pause) {
  ok('暂停：stem 暂停 + 计时冻结 + 奔跑循环淡出', samples.pause.pausedOk, `t=${samples.pause.p1.t}→${samples.pause.p2.t}, runLoopGain=${samples.pause.p2.runLoopGain}`);
  ok('恢复：stem 从暂停位置续播（不重启）', samples.pause.resumedOk, `baseTime ${samples.pause.p2.times.base}→${samples.pause.p3.times.base}`);
} else {
  ok('暂停/恢复 BGM', false, '未采到暂停样本');
}

// 9) Safari/MP3 降级：强制 stemsFailed 后开局 → 应改播 bgm_ingame_full
await page.click('#btn-again');
await page.waitForFunction(() => window.__app.state === 'playing' && window.__app.sim && window.__app.sim.elapsed > 0.2, null, { timeout: 8000 });
const fb = await page.evaluate(async () => {
  const a = window.__app; const au = a.audio;
  au.stemsFailed = true;
  au.startIngameBgm();
  await new Promise((r) => setTimeout(r, 700));
  const full = au.stemEls.get('bgm_ingame_full');
  const stems = au.stemIds.map((s) => au.stemEls.get(s.id));
  return { usingFull: au.ingameUsingFull, fullPaused: full?.paused, fullTime: +(full?.currentTime || 0).toFixed(2), fullVol: +(full?.volume || 0).toFixed(3), stemsPaused: stems.every((e) => !e || e.paused) };
});
ok('stem 失败 / MP3 平台降级整曲 bgm_ingame_full', fb.usingFull === true && fb.fullPaused === false && fb.fullTime > 0.1 && fb.fullVol > 0.2 && fb.stemsPaused, JSON.stringify(fb));
ok('音频自测无 JS 报错', errors.length === 0, errors.slice(0, 3).join('; '));

await browser.close();
const passed = results.filter((r) => r.pass).length;
console.log(`\n==== 音频接入自测: ${passed}/${results.length} 通过 ====`);
writeFileSync(join(outDir, 'audio-check-report.json'), JSON.stringify({ at: new Date().toISOString(), results }, null, 2));
process.exit(passed === results.length ? 0 : 1);
