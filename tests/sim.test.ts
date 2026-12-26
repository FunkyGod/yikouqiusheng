import { describe, expect, it } from 'vitest';
import { CONFIG, STAGES, stageAt } from '../src/core/config';
import { FIXED_DT, GameSim, dist, distPointSegment } from '../src/core/sim';
import type { FoodType, SimEvent } from '../src/core/types';
import {
  injectAttack,
  internals,
  placeFood,
  resolveAttackDirect,
  runDodgeBot,
  runGreedyBot,
  runIdleBot,
  silenceScheduler,
} from './helpers';

function stepUntil(sim: GameSim, t: number): SimEvent[] {
  const events: SimEvent[] = [];
  while (sim.elapsed < t - 1e-9 && sim.state === 'running') {
    sim.advance(FIXED_DT);
    events.push(...sim.drainEvents());
  }
  return events;
}

describe('验收 #1 时间轴与结束', () => {
  it('完全不动：3 心被打光，提前结算 (<60s)', () => {
    const { sim } = runIdleBot(12345);
    expect(sim.state).toBe('ended');
    expect(sim.result!.reason).toBe('fail');
    expect(sim.result!.duration).toBeLessThan(60);
    expect(sim.result!.heartsLeft).toBe(0);
    expect(sim.result!.hits).toBe(3);
    expect(sim.result!.tableBonus).toBe(0);
    // 前 10 秒脚本：2.2 慢刀 → 5.2 快刀 → 8.0 慢刀，三刀全中
    const starts = sim.attackLog.slice(0, 3).map((a) => a.kind);
    expect(starts).toEqual(['slow', 'fast', 'slow']);
    expect(sim.attackLog[0].startAt).toBeCloseTo(2.2, 2);
    expect(sim.attackLog[1].startAt).toBeCloseTo(5.2, 2);
    expect(sim.attackLog[2].startAt).toBeCloseTo(8.0, 2);
  });

  it('躲刀机器人：20 局都能在 60.0 秒准时结算，58.5 后无新刀、57.5 后无新食物、59.8 前全部落完', () => {
    let totalAttacks = 0;
    const stageCounts = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < 20; i++) {
      const { sim } = runDodgeBot(1000 + i * 7919);
      const r = sim.result!;
      expect(r.reason).toBe('timeup');
      expect(r.duration).toBe(60.0);
      expect(r.heartsLeft).toBe(3);
      expect(r.tableBonus).toBe(150);
      expect(r.hits).toBe(0);
      expect(r.comboCount).toBe(0); // MVP 默认关闭双刀合击（P1）
      const lastStart = Math.max(...sim.attackLog.map((a) => a.startAt));
      const lastImpact = Math.max(...sim.attackLog.map((a) => a.impactAt));
      expect(lastStart).toBeLessThanOrEqual(CONFIG.stopAttackAt + 1e-6);
      expect(lastImpact).toBeLessThanOrEqual(59.9);
      expect(lastImpact).toBeLessThanOrEqual(60.0);
      const lastFoodSpawn = Math.max(...sim.foodLog.map((f) => f.spawnAt));
      expect(lastFoodSpawn).toBeLessThan(CONFIG.stopFoodAt + 1e-6);
      // 前 10 秒脚本：慢 2.2 / 快 5.2 / 慢 8.0 / 过渡快 10.5（S1 前摇 0.72）
      expect(sim.attackLog.slice(0, 4).map((a) => a.kind)).toEqual(['slow', 'fast', 'slow', 'fast']);
      expect(sim.attackLog[3].startAt).toBeCloseTo(10.5, 2);
      expect(sim.attackLog[3].windup).toBeCloseTo(0.72, 6);
      // 10.5 秒后直到 12.2 秒才重新起随机刀
      expect(sim.attackLog[4].startAt).toBeGreaterThanOrEqual(CONFIG.randomStartAt - 1e-6);
      // 同类型不三连
      for (let k = 2; k < sim.attackLog.length; k++) {
        const trio = [sim.attackLog[k - 2].kind, sim.attackLog[k - 1].kind, sim.attackLog[k].kind];
        expect(trio[0] === trio[1] && trio[1] === trio[2]).toBe(false);
      }
      // 58.5 后不再起手
      expect(sim.attackLog.every((a) => a.startAt <= CONFIG.stopAttackAt + 1e-6)).toBe(true);
      totalAttacks += sim.attackLog.length;
      for (const a of sim.attackLog) stageCounts[a.stage]++;
    }
    const avg = totalAttacks / 20;
    // 无合击时总刀数约 37 刀（文档：合击被跳过时 37–40 刀）
    expect(avg).toBeGreaterThanOrEqual(35);
    expect(avg).toBeLessThanOrEqual(40);
    // S0 固定 3 刀（2.2/5.2/8.0；10.5 的过渡快刀属于 S1）
    expect(stageCounts[0] / 20).toBeCloseTo(3, 5);
    // S1–S5 每段都有攻击，且后段更密
    for (let k = 1; k < 6; k++) expect(stageCounts[k] / 20).toBeGreaterThanOrEqual(5.5);
  });
});

describe('验收 #5 公平性：0.25 秒反应、只奔跑可 100% 躲单刀', () => {
  it('S0–S5 每个阶段 × 快/慢 × 100 次（共 1200 次），全部躲开', () => {
    let idx = 0;
    const perStage: Record<string, { total: number; dodged: number }> = {};
    for (const st of STAGES) {
      for (const kind of ['fast', 'slow'] as const) {
        const windup = kind === 'fast' ? st.fastWindup : st.slowWindup;
        const key = `S${st.stage}-${kind}`;
        perStage[key] = { total: 0, dodged: 0 };
        for (let i = 0; i < 100; i++) {
          idx++;
          const sim = new GameSim({ seed: 5000 + idx });
          silenceScheduler(sim);
          // 放到该阶段内（S5：50.6–51.8s，落刀仍在 57.5s 前）
          const t0 = st.startAt + 0.6 + (i % 5) * 0.3;
          internals(sim).elapsed = t0;
          internals(sim).currentStage = st.stage;
          // 小鸟随机落在觅食区内
          const rng = internals(sim).rng;
          sim.bird.x = rng.range(CONFIG.forage.minX + 2, CONFIG.forage.maxX - 2);
          sim.bird.z = rng.range(CONFIG.forage.minZ + 2, CONFIG.forage.maxZ - 2);
          // 最坏情况：目标 = 小鸟当前位置（站在圈心/线上）
          injectAttack(sim, kind, sim.bird.x, sim.bird.z, windup);

          let dirX = 0;
          let dirZ = 0;
          let started = false;
          const startAt = sim.elapsed;
          while (sim.state === 'running' && sim.attacks.length > 0 && sim.elapsed < startAt + windup + 0.1) {
            const a = sim.attacks[0];
            if (!started && sim.elapsed - startAt >= 0.25) {
              started = true;
              if (kind === 'slow') {
                // 16 方向里选一个不出界、且 30 单位后离圆心最远的（跑出红圈）
                let best = { dx: 0, dz: 1, s: -1 };
                for (let k = 0; k < 16; k++) {
                  const ang = (k / 16) * Math.PI * 2;
                  const cx = Math.cos(ang);
                  const cz = Math.sin(ang);
                  const ex = sim.bird.x + cx * 30;
                  const ez = sim.bird.z + cz * 30;
                  if (ex < CONFIG.forage.minX || ex > CONFIG.forage.maxX || ez < CONFIG.forage.minZ || ez > CONFIG.forage.maxZ) continue;
                  const sc = dist(ex, ez, a.x, a.z);
                  if (sc > best.s) best = { dx: cx, dz: cz, s: sc };
                }
                dirX = best.dx;
                dirZ = best.dz;
              } else {
                // 快刀：16 方向里选 12 单位后离线段最远的
                const ax = CONFIG.forkAnchor.x;
                const az = CONFIG.forkAnchor.z;
                let best = { dx: 0, dz: 1, s: -1 };
                for (let k = 0; k < 16; k++) {
                  const ang = (k / 16) * Math.PI * 2;
                  const cx = Math.cos(ang);
                  const cz = Math.sin(ang);
                  const ex = sim.bird.x + cx * 12;
                  const ez = sim.bird.z + cz * 12;
                  if (ex < CONFIG.forage.minX || ex > CONFIG.forage.maxX || ez < CONFIG.forage.minZ || ez > CONFIG.forage.maxZ) continue;
                  const abx = a.x - ax;
                  const abz = a.z - az;
                  const len2 = abx * abx + abz * abz || 1;
                  let t = ((ex - ax) * abx + (ez - az) * abz) / len2;
                  t = Math.max(0, Math.min(1, t));
                  const sc = Math.hypot(ex - (ax + abx * t), ez - (az + abz * t));
                  if (sc > best.s) best = { dx: cx, dz: cz, s: sc };
                }
                dirX = best.dx;
                dirZ = best.dz;
              }
            }
            if (started) sim.setMove(dirX, dirZ, 1);
            sim.advance(FIXED_DT);
            sim.drainEvents();
          }
          const log = sim.attackLog[sim.attackLog.length - 1];
          perStage[key].total++;
          if (log.result === 'miss') perStage[key].dodged++;
          expect(log.result, `${key} #${i}`).toBe('miss');
        }
      }
    }
    // 1200 次全部 100% 躲避
    for (const [k, v] of Object.entries(perStage)) {
      expect(v.dodged, k).toBe(100);
      expect(v.total, k).toBe(100);
    }
  });

  it('前摇理论下限：S0–S5 各阶段前摇 ≥ 理论下限（快刀 0.40s / 慢刀 0.84s），最低值 0.55 / 1.10 不再降', () => {
    for (const st of STAGES) {
      expect(st.fastWindup).toBeGreaterThanOrEqual(0.40);
      expect(st.slowWindup).toBeGreaterThanOrEqual(0.84);
    }
    expect(STAGES[5].fastWindup).toBe(0.55);
    expect(STAGES[5].slowWindup).toBe(1.10);
  });
});

describe('验收 #6 扑跃规则', () => {
  it('快刀：空中 0.05–0.30 秒免疫；窗口外命中', () => {
    // 空中 0.15 秒 → 免疫
    {
      const sim = new GameSim({ seed: 1 });
      silenceScheduler(sim);
      sim.bird.x = 50;
      sim.bird.z = 60;
      sim.bird.action = 'jump';
      sim.bird.actionStartAt = sim.elapsed - 0.15;
      sim.bird.actionT = 0.15;
      sim.bird.toX = 50;
      sim.bird.toZ = 60;
      const a = injectAttack(sim, 'fast', 50, 60, 0.01);
      resolveAttackDirect(sim, a);
      expect(sim.attackLog[sim.attackLog.length - 1].result).toBe('jumpOver');
      expect(sim.bird.hearts).toBe(3);
      expect(sim.stats.jumpOvers).toBe(1);
      expect(sim.stats.cleanDodges).toBe(1);
    }
    // 起跳前 0.04 秒（尚未离地）→ 命中
    {
      const sim = new GameSim({ seed: 1 });
      silenceScheduler(sim);
      sim.bird.x = 50;
      sim.bird.z = 60;
      sim.bird.action = 'jump';
      sim.bird.actionT = 0.04;
      sim.bird.actionStartAt = sim.elapsed - 0.04;
      const a = injectAttack(sim, 'fast', 50, 60, 0.01);
      resolveAttackDirect(sim, a);
      expect(sim.attackLog[sim.attackLog.length - 1].result).toBe('hit');
      expect(sim.bird.hearts).toBe(2);
    }
    // 0.31 秒（落地阶段）→ 命中
    {
      const sim = new GameSim({ seed: 1 });
      silenceScheduler(sim);
      sim.bird.x = 50;
      sim.bird.z = 60;
      sim.bird.action = 'jump';
      sim.bird.actionT = 0.31;
      sim.bird.actionStartAt = sim.elapsed - 0.31;
      const a = injectAttack(sim, 'fast', 50, 60, 0.01);
      resolveAttackDirect(sim, a);
      expect(sim.attackLog[sim.attackLog.length - 1].result).toBe('hit');
    }
  });

  it('慢刀：空中照样命中（不免疫）', () => {
    const sim = new GameSim({ seed: 1 });
    silenceScheduler(sim);
    sim.bird.x = 50;
    sim.bird.z = 60;
    sim.bird.action = 'jump';
    sim.bird.actionT = 0.15;
    sim.bird.actionStartAt = sim.elapsed - 0.15;
    const a = injectAttack(sim, 'slow', 50, 60, 0.01);
    resolveAttackDirect(sim, a);
    expect(sim.attackLog[sim.attackLog.length - 1].result).toBe('hit');
    expect(sim.bird.hearts).toBe(2);
  });

  it('慢刀圆：r<=28 命中，r>28 安全（标记=判定）', () => {
    for (const [r, expectHit] of [
      [0, true],
      [27.9, true],
      [28.0, true],
      [28.05, false],
      [40, false],
    ] as const) {
      const sim = new GameSim({ seed: 1 });
      silenceScheduler(sim);
      sim.bird.x = 50 + r;
      sim.bird.z = 50;
      const a = injectAttack(sim, 'slow', 50, 50, 0.01);
      resolveAttackDirect(sim, a);
      expect(sim.attackLog[sim.attackLog.length - 1].result === 'hit', `r=${r}`).toBe(expectHit);
    }
  });

  it('快刀胶囊：半宽 7，垂距 <=7 命中、>7 安全；锚点外延同样判定', () => {
    const anchor = CONFIG.forkAnchor;
    const target = { x: 50, z: 70 };
    const dx = target.x - anchor.x;
    const dz = target.z - anchor.z;
    const len = Math.hypot(dx, dz);
    const nx = -dz / len;
    const nz = dx / len;
    for (const [off, expectHit] of [
      [0, true],
      [6.9, true],
      [7.0, true],
      [7.1, false],
      [-7.1, false],
      [-30, false],
    ] as const) {
      const sim = new GameSim({ seed: 1 });
      silenceScheduler(sim);
      sim.bird.x = 50 + nx * off;
      sim.bird.z = 70 + nz * off;
      const a = injectAttack(sim, 'fast', target.x, target.z, 0.01);
      resolveAttackDirect(sim, a);
      expect(sim.attackLog[sim.attackLog.length - 1].result === 'hit', `off=${off}`).toBe(expectHit);
    }
    // 线段中点垂距
    {
      const sim = new GameSim({ seed: 1 });
      silenceScheduler(sim);
      sim.bird.x = (anchor.x + target.x) / 2 + nx * 7.1;
      sim.bird.z = (anchor.z + target.z) / 2 + nz * 7.1;
      const a = injectAttack(sim, 'fast', target.x, target.z, 0.01);
      resolveAttackDirect(sim, a);
      expect(sim.attackLog[sim.attackLog.length - 1].result).toBe('miss');
    }
  });

  it('冲刺没有无敌帧：落刀瞬间在圈内就中，动作被取消，冷却从此刻起算', () => {
    const sim = new GameSim({ seed: 3 });
    silenceScheduler(sim);
    sim.bird.x = 50;
    sim.bird.z = 50;
    // 落刀发生在冲刺途中（0.10s < 0.18s）→ 命中、动作取消、冷却从落刀时刻起算
    const a = injectAttack(sim, 'slow', 50, 50, 0.10);
    expect(sim.pressDash(0, 1)).toBe(true);
    stepUntil(sim, a.impactAt + 0.01);
    expect(sim.attackLog[sim.attackLog.length - 1].result).toBe('hit');
    expect(sim.bird.hearts).toBe(2);
    expect(sim.bird.action).toBe('ground');
    expect(sim.bird.dashReadyAt).toBeGreaterThanOrEqual(a.impactAt + CONFIG.dashCooldown - 0.02);
    expect(sim.bird.dashReadyAt).toBeLessThanOrEqual(a.impactAt + CONFIG.dashCooldown + 0.02);
  });
});

describe('验收 #7 冲刺不万能：22 < 28', () => {
  it('从慢刀圈心只冲刺一次（不接奔跑）：冲刺结束仍在圈内 6 单位，落刀命中', () => {
    const sim = new GameSim({ seed: 4 });
    silenceScheduler(sim);
    sim.bird.x = 50;
    sim.bird.z = 50;
    const a = injectAttack(sim, 'slow', 50, 50, 1.0);
    sim.pressDash(0, 1);
    stepUntil(sim, a.impactAt - 0.2);
    // 冲刺已结束：位移 22，距圆心 22，仍在半径 28 内（差 6）
    expect(sim.bird.action).toBe('ground');
    const moved = dist(sim.bird.x, sim.bird.z, 50, 50);
    expect(moved).toBeCloseTo(22, 1);
    expect(CONFIG.slowRadius - moved).toBeCloseTo(6, 1);
    stepUntil(sim, a.impactAt + 0.02);
    expect(sim.attackLog[sim.attackLog.length - 1].result).toBe('hit');
    expect(sim.bird.hearts).toBe(2);
  });

  it('冲刺 + 补跑 6 单位可以逃出红圈', () => {
    const sim = new GameSim({ seed: 4 });
    silenceScheduler(sim);
    sim.bird.x = 50;
    sim.bird.z = 50;
    const a = injectAttack(sim, 'slow', 50, 50, 1.0);
    sim.pressDash(0, 1);
    stepUntil(sim, a.impactAt - 0.6);
    sim.setMove(0, 1, 1);
    stepUntil(sim, a.impactAt + 0.02);
    expect(sim.attackLog[sim.attackLog.length - 1].result).toBe('miss');
    expect(sim.bird.hearts).toBe(3);
  });
});

describe('验收 #8 食物规则', () => {
  it('奔跑接触即吃（半径 10），不吃超出的', () => {
    const sim = new GameSim({ seed: 5 });
    silenceScheduler(sim);
    sim.bird.x = 30;
    sim.bird.z = 50;
    placeFood(sim, 'crumb', 30, 60.2); // 10.2 外
    sim.advance(FIXED_DT);
    expect(sim.stats.eaten).toBe(0);
    sim.bird.z = 50.2;
    const ev = stepUntil(sim, sim.elapsed + 2 * FIXED_DT);
    expect(sim.stats.eaten).toBe(1);
    const eat = ev.find((e) => e.type === 'eat') as any;
    expect(eat.via).toBe('run');
    expect(eat.points).toBe(10);
  });

  it('冲刺穿过食物但落点 >10：不得分；落点 <=10：得分', () => {
    // 穿过不得分：起点 x=20 → 冲刺 22 → 终点 x=42；食物在 x=30（途中距离 0，落点距离 12）
    {
      const sim = new GameSim({ seed: 6 });
      silenceScheduler(sim);
      sim.bird.x = 20;
      sim.bird.z = 50;
      placeFood(sim, 'crumb', 30, 50);
      sim.pressDash(1, 0);
      stepUntil(sim, sim.elapsed + 0.3);
      expect(sim.bird.x).toBeCloseTo(42, 1);
      expect(sim.stats.eaten).toBe(0);
    }
    // 落点在 10 内：食物 x=36，终点 42 → 距 6 → 落地瞬间吃
    {
      const sim = new GameSim({ seed: 6 });
      silenceScheduler(sim);
      sim.bird.x = 20;
      sim.bird.z = 50;
      placeFood(sim, 'crumb', 36, 50);
      sim.pressDash(1, 0);
      const ev = stepUntil(sim, sim.elapsed + 0.3);
      expect(sim.stats.eaten).toBe(1);
      expect((ev.find((e) => e.type === 'eat') as any).via).toBe('dash');
    }
  });

  it('扑跃越过食物不判定；落在 10 内才吃；空中不能吃', () => {
    // 越过：起点 (30,50) → 跳 18 到 (30,68)；食物在 (30,55) 途中距离 0，落点距离 13
    {
      const sim = new GameSim({ seed: 7 });
      silenceScheduler(sim);
      sim.bird.x = 30;
      sim.bird.z = 50;
      placeFood(sim, 'crumb', 30, 55);
      sim.pressJump(30, 68);
      stepUntil(sim, sim.elapsed + 0.5);
      expect(sim.bird.z).toBeCloseTo(68, 1);
      expect(sim.stats.eaten).toBe(0);
    }
    // 落点在 10 内：直接点食物（食物在 16 单位内）
    {
      const sim = new GameSim({ seed: 7 });
      silenceScheduler(sim);
      sim.bird.x = 30;
      sim.bird.z = 50;
      placeFood(sim, 'rice', 30, 64);
      sim.pressJump(30, 64);
      const ev = stepUntil(sim, sim.elapsed + 0.5);
      expect(sim.stats.eaten).toBe(1);
      expect((ev.find((e) => e.type === 'eat') as any).via).toBe('jump');
      expect(sim.bird.z).toBeCloseTo(64, 1);
    }
    // 最远 18：点在 40 单位外只跳 18
    {
      const sim = new GameSim({ seed: 7 });
      silenceScheduler(sim);
      sim.bird.x = 30;
      sim.bird.z = 20;
      placeFood(sim, 'crumb', 30, 80);
      sim.pressJump(30, 80);
      stepUntil(sim, sim.elapsed + 0.5);
      expect(sim.bird.z).toBeCloseTo(38, 1);
    }
  });

  it('同帧先判攻击再判食物：落刀与落地/拾取同帧时，被击中则食物消失、不得分', () => {
    // 冲刺落点有食物，落刀与冲刺结束同一帧
    const sim = new GameSim({ seed: 8 });
    silenceScheduler(sim);
    sim.bird.x = 50;
    sim.bird.z = 50;
    // 冲刺 0.18 秒后落在 (50,72)；食物在落点 (50,72)
    placeFood(sim, 'golden', 50, 72);
    // 攻击 0.18 秒后落在冲刺路径上（目标为起手位置附近，半径 28 覆盖整条路径）
    injectAttack(sim, 'slow', 50, 60, CONFIG.dashDuration);
    sim.pressDash(0, 1);
    const ev = stepUntil(sim, sim.elapsed + 0.3);
    expect(sim.attackLog[sim.attackLog.length - 1].result).toBe('hit');
    expect(sim.stats.eaten).toBe(0);
    expect(sim.food).toBeNull();
    expect(sim.stats.foodScore).toBe(0);
    expect(ev.some((e) => e.type === 'foodDestroyed')).toBe(true);
    expect(ev.some((e) => e.type === 'eat')).toBe(false);
  });

  it('被击中：当前食物立刻消失，0.8 秒后刷新下一份', () => {
    const sim = new GameSim({ seed: 9 });
    silenceScheduler(sim);
    sim.bird.x = 50;
    sim.bird.z = 50;
    placeFood(sim, 'rice', 70, 70);
    const hitAt = sim.elapsed + 0.05;
    injectAttack(sim, 'slow', 50, 50, 0.05);
    const ev = stepUntil(sim, hitAt + 0.1);
    expect(sim.food).toBeNull();
    expect(ev.some((e) => e.type === 'foodDestroyed')).toBe(true);
    expect(sim.bird.hearts).toBe(2);
    expect(sim.bird.invuln).toBeGreaterThan(0.4);
    // 0.8 秒后刷新（落地还需 0.35 秒）
    const ev2 = stepUntil(sim, hitAt + 0.79);
    expect(sim.food).toBeNull();
    stepUntil(sim, hitAt + 0.85);
    expect(sim.food).not.toBeNull();
    expect(sim.food!.state).toBe('falling');
  });
});

describe('验收 #9 冷却与输入缓冲', () => {
  it('冲刺：0.18 秒位移 22，冷却 2.2 秒（从结束起算）；冷却中按键不触发', () => {
    const sim = new GameSim({ seed: 10 });
    silenceScheduler(sim);
    sim.bird.x = 50;
    sim.bird.z = 50;
    sim.pressDash(1, 0);
    stepUntil(sim, 0.17);
    expect(sim.bird.action).toBe('dash');
    stepUntil(sim, 0.19);
    expect(sim.bird.action).toBe('ground');
    expect(sim.bird.x).toBeCloseTo(72, 1);
    const readyAt = sim.bird.dashReadyAt;
    expect(readyAt).toBeGreaterThan(0.18 + 2.2 - 0.02);
    // 冷却中（结束 + 1 秒）按键不触发
    stepUntil(sim, 1.2);
    expect(sim.pressDash(1, 0)).toBe(false);
    expect(sim.bird.action).toBe('ground');
    // 冷却结束后再按可触发
    stepUntil(sim, readyAt + 0.02);
    expect(sim.pressDash(-1, 0)).toBe(true);
  });

  it('扑跃：0.35 秒位移 18，冷却 3.5 秒（从落地起算）；冷却中按键不触发', () => {
    const sim = new GameSim({ seed: 11 });
    silenceScheduler(sim);
    sim.bird.x = 50;
    sim.bird.z = 40;
    sim.pressJump(50, 58);
    stepUntil(sim, 0.34);
    expect(sim.bird.action).toBe('jump');
    stepUntil(sim, 0.37);
    expect(sim.bird.action).toBe('ground');
    expect(sim.bird.z).toBeCloseTo(58, 1);
    const readyAt = sim.bird.jumpReadyAt;
    expect(readyAt).toBeGreaterThan(0.35 + 3.5 - 0.02);
    stepUntil(sim, 1.5);
    expect(sim.pressJump(50, 50)).toBe(false);
    expect(sim.bird.action).toBe('ground');
    stepUntil(sim, readyAt + 0.02);
    expect(sim.pressJump(50, 50)).toBe(true);
  });

  it('0.1 秒输入缓冲：冷却结束前 0.08 秒按下冲刺 → 冷却一结束立刻触发', () => {
    const sim = new GameSim({ seed: 12 });
    silenceScheduler(sim);
    sim.bird.x = 50;
    sim.bird.z = 50;
    sim.pressDash(1, 0);
    stepUntil(sim, 0.19); // 冲刺结束
    const readyAt = sim.bird.dashReadyAt;
    stepUntil(sim, readyAt - 0.08);
    expect(sim.pressDash(-1, 0)).toBe(false);
    const events = stepUntil(sim, readyAt + 0.06);
    const dashEv = events.find((e) => e.type === 'dashStart') as any;
    expect(dashEv).toBeTruthy();
    expect(sim.bird.action).toBe('dash');
    // 触发时刻应等于冷却结束时刻（±1 步）
    const actualTrigger = sim.bird.actionStartAt;
    expect(Math.abs(actualTrigger - readyAt)).toBeLessThanOrEqual(FIXED_DT * 1.5);
  });

  it('超过 0.1 秒的提前按键不缓存', () => {
    const sim = new GameSim({ seed: 13 });
    silenceScheduler(sim);
    sim.bird.x = 50;
    sim.bird.z = 50;
    sim.pressDash(1, 0);
    stepUntil(sim, 0.19);
    const readyAt = sim.bird.dashReadyAt;
    stepUntil(sim, readyAt - 0.4);
    sim.pressDash(-1, 0);
    stepUntil(sim, readyAt + 0.15);
    expect(sim.bird.action).toBe('ground');
  });

  it('动作互斥：冲刺中不能扑跃，扑跃中不能冲刺', () => {
    const sim = new GameSim({ seed: 14 });
    silenceScheduler(sim);
    sim.bird.x = 50;
    sim.bird.z = 50;
    sim.pressDash(1, 0);
    sim.advance(FIXED_DT);
    expect(sim.pressJump(50, 60)).toBe(false);
    stepUntil(sim, 0.3);
    sim.pressJump(50, 50);
    sim.advance(FIXED_DT);
    expect(sim.bird.action).toBe('jump');
    expect(sim.pressDash(1, 0)).toBe(false);
    stepUntil(sim, 0.75);
    expect(sim.stats.dashes).toBe(1);
    expect(sim.stats.jumps).toBe(1);
  });

  it('边界：夹在 x 10–90 / z 8–90，不越界', () => {
    const sim = new GameSim({ seed: 15 });
    silenceScheduler(sim);
    sim.bird.x = 88;
    sim.bird.z = 88;
    sim.setMove(1, 1, 1);
    stepUntil(sim, 0.8);
    expect(sim.bird.x).toBeLessThanOrEqual(90);
    expect(sim.bird.z).toBeLessThanOrEqual(90);
    expect(sim.bird.x).toBeCloseTo(90, 1);
    expect(sim.bird.z).toBeCloseTo(90, 1);
    // 冲刺到边界提前停
    sim.bird.x = 85;
    sim.bird.z = 50;
    sim.clearMove();
    sim.advance(FIXED_DT);
    sim.pressDash(1, 0);
    stepUntil(sim, sim.elapsed + 0.3);
    expect(sim.bird.x).toBeCloseTo(90, 1);
    expect(sim.stats.dashes).toBe(1);
  });
});

describe('验收 #10 食物轮换与保底', () => {
  it('100 局贪吃机器人（不提前失败）：4 种口味前 12 份内齐、无三连、金蛋糕 ≥12s、≤2 次、每局至少 1 次、绝不刷在危险区', () => {
    const foodOrder: FoodType[] = ['crumb', 'biscuit', 'rice', 'golden'];
    let totalFallback = 0;
    for (let i = 0; i < 100; i++) {
      const seed = 20000 + i * 104729;
      const sim = new GameSim({ seed });
      sim.bird.hearts = 99;
      const spawned: { type: FoodType; at: number }[] = [];
      let fallbackCount = 0;
      let insideHazard = 0;
      let respawnAfterHit: { time: number } | null = null;
      let hitTimes: number[] = [];
      let events: SimEvent[] = [];
      while (sim.state === 'running' && sim.elapsed < 61) {
        // 贪吃：朝食物跑
        const f = sim.food;
        if (f) {
          const dx = f.x - sim.bird.x;
          const dz = f.z - sim.bird.z;
          if (Math.hypot(dx, dz) > 0.5) sim.setMove(dx, dz, 1);
          else sim.clearMove();
        } else sim.clearMove();
        sim.advance(FIXED_DT);
        events = sim.drainEvents();
        for (const e of events) {
          if (e.type === 'foodSpawn') {
            const spawnT = sim.elapsed;
            spawned.push({ type: e.food.type, at: spawnT });
            // 刷新时不得在任何“刷新当刻已存在”的危险区内（同帧稍后起手的新刀不算）
            for (const a of sim.attackLog) {
              if (a.startAt <= spawnT - 1e-6 && a.impactAt > spawnT + 1e-6) {
                const inside =
                  a.kind === 'slow'
                    ? dist(e.food.x, e.food.z, a.x, a.z) <= CONFIG.slowRadius - 0.01
                    : distPointSegment(e.food.x, e.food.z, CONFIG.forkAnchor.x, CONFIG.forkAnchor.z, a.x, a.z) <=
                      CONFIG.fastHalfWidth - 0.01;
                if (inside) insideHazard++;
              }
            }
          }
          if (e.type === 'hit') hitTimes.push(sim.elapsed);
          if (e.type === 'foodSpawn' && hitTimes.length > 0) {
            const lastHit = hitTimes[hitTimes.length - 1];
            if (sim.elapsed - lastHit >= 0.79 && sim.elapsed - lastHit <= 0.86) {
              respawnAfterHit = { time: sim.elapsed - lastHit };
            }
          }
        }
      }
      expect(sim.result!.reason).toBe('timeup');
      expect(sim.result!.duration).toBe(60);
      fallbackCount = sim.stats.foodFallbackCount;
      totalFallback += fallbackCount;
      // 1) 4 种口味：前 12 份内必齐（金蛋糕 12 秒时间闸：第一份金蛋糕 = 12 秒后的首次刷新）
      const firstGoldenIdx = spawned.findIndex((s) => s.type === 'golden');
      expect(firstGoldenIdx, `seed=${seed}`).toBeGreaterThanOrEqual(3);
      expect(firstGoldenIdx, `seed=${seed} 前 12 份: ${spawned.slice(0, 12).map((s) => s.type).join(',')}`).toBeLessThanOrEqual(11);
      expect(new Set(spawned.slice(0, firstGoldenIdx + 1).map((s) => s.type)).size).toBe(4);
      // 金蛋糕不得早于 12 秒出现
      for (const s of spawned) {
        if (s.type === 'golden') expect(s.at, `seed=${seed} 金蛋糕过早`).toBeGreaterThanOrEqual(12 - 1e-6);
      }
      // 2) 无连续 3 份同类型
      for (let k = 2; k < spawned.length; k++) {
        const trio = [spawned[k - 2].type, spawned[k - 1].type, spawned[k].type];
        expect(trio[0] === trio[1] && trio[1] === trio[2], `seed=${seed} idx=${k}`).toBe(false);
      }
      // 3) 金蛋糕：≥9s、≤2 次、每局至少 1 次
      const goldens = spawned.filter((s) => s.type === 'golden');
      expect(goldens.length, `seed=${seed}`).toBeGreaterThanOrEqual(1);
      expect(goldens.length).toBeLessThanOrEqual(2);
      for (const g of goldens) expect(g.at).toBeGreaterThanOrEqual(12 - 1e-6);
      // 4) 前 3 份固定
      expect(spawned.slice(0, 3).map((s) => s.type)).toEqual(['crumb', 'biscuit', 'rice']);
      // 5) 绝不刷在危险区
      expect(insideHazard, `seed=${seed} 危险区内刷新 ${insideHazard} 次`).toBe(0);
      // 6) 金蛋糕只允许 2 次：间隔合理（不强制）
    }
    // 兜底网格搜索只在极端情况下使用
    expect(totalFallback / 100).toBeLessThan(0.2);
    expect(foodOrder.length).toBe(4);
  });

  it('无干扰贪吃（关攻击）：每 7 份至少 1 份稀有+、4 种口味前 12 份内齐、金蛋糕 ≥12 秒且 ≤2 次、无三连', () => {
    for (let i = 0; i < 30; i++) {
      const seed = 77000 + i * 31337;
      const sim = new GameSim({ seed });
      silenceScheduler(sim);
      sim.bird.hearts = 99;
      const spawned: { type: FoodType; at: number }[] = [];
      while (sim.state === 'running' && sim.elapsed < 61) {
        const f = sim.food;
        if (f) {
          const dx = f.x - sim.bird.x;
          const dz = f.z - sim.bird.z;
          if (Math.hypot(dx, dz) > 0.5) sim.setMove(dx, dz, 1);
          else sim.clearMove();
        } else sim.clearMove();
        sim.advance(FIXED_DT);
        for (const e of sim.drainEvents()) {
          if (e.type === 'foodSpawn') spawned.push({ type: e.food.type, at: sim.elapsed });
        }
      }
      expect(sim.result!.reason).toBe('timeup');
      // 稀有保底：金蛋糕未达 2 次上限前，连续非稀有不超过 6 份（sinceRare >= 6 强制稀有）
      let goldenSeen = 0;
      let sinceRare = 0;
      for (let k = 3; k < spawned.length; k++) {
        if (spawned[k].type === 'golden') {
          goldenSeen++;
          sinceRare = 0;
        } else if (goldenSeen < 2) {
          sinceRare++;
          // sinceRare >= 6 强制稀有；若该份落在 12 秒时间闸之前，稀有保底顺延到下一份（最迟第 8 份）
          if (sinceRare > 6) {
            expect(spawned[k].at, `seed=${seed} k=${k} 稀有保底被时间闸顺延时应早于 12 秒`).toBeLessThan(12.0);
          }
        }
      }
      // 无三连
      for (let k = 2; k < spawned.length; k++) {
        const trio = [spawned[k - 2].type, spawned[k - 1].type, spawned[k].type];
        expect(trio[0] === trio[1] && trio[1] === trio[2], `seed=${seed} idx=${k}`).toBe(false);
      }
      // 金蛋糕：≥12 秒、至少 1 份、最多 2 份
      const goldens = spawned.filter((s) => s.type === 'golden');
      expect(goldens.length).toBeGreaterThanOrEqual(1);
      expect(goldens.length).toBeLessThanOrEqual(2);
      for (const g of goldens) expect(g.at).toBeGreaterThanOrEqual(12 - 1e-6);
      // 4 种口味：前 12 份内必齐（12 秒时间闸后第一份即金蛋糕）
      const firstGoldenIdx = spawned.findIndex((s) => s.type === 'golden');
      expect(firstGoldenIdx).toBeLessThanOrEqual(11);
      expect(new Set(spawned.slice(0, firstGoldenIdx + 1).map((s) => s.type)).size).toBe(4);
      // 前 3 份固定
      expect(spawned.slice(0, 3).map((s) => s.type)).toEqual(['crumb', 'biscuit', 'rice']);
    }
  });

  it('金蛋糕：50 秒保底（未出过则强制）、12 秒前不出、最多 2 次', () => {
    const sim = new GameSim({ seed: 42 });
    const s = internals(sim);
    s.foodIndex = 10;
    s.seen = new Set(['crumb', 'biscuit', 'rice']);
    s.sinceNew = 0;
    s.sinceRare = 0;
    s.repeatCount = 1;
    s.lastType = 'crumb';
    s.goldenCount = 0;
    // 12 秒前：即使稀有保底也不出金蛋糕
    s.sinceRare = 10;
    for (const tEarly of [8.0, 10.5, 11.9]) {
      for (let i = 0; i < 30; i++) {
        const t = s.pickFoodType(tEarly);
        expect(t).not.toBe('golden');
      }
    }
    // 12 秒起：稀有保底生效，强制金蛋糕
    expect(s.pickFoodType(12.0)).toBe('golden');
    // 50 秒且没出过 → 强制金蛋糕
    expect(s.pickFoodType(50.0)).toBe('golden');
    // 已出过 2 次 → 不再出
    s.goldenCount = 2;
    s.sinceRare = 10;
    for (let i = 0; i < 50; i++) {
      expect(s.pickFoodType(52.0)).not.toBe('golden');
    }
  });

  it('不三连 + 新口味保底 + 被击中后优先没吃过的', () => {
    const sim = new GameSim({ seed: 43 });
    const s = internals(sim);
    s.foodIndex = 10;
    s.seen = new Set(['crumb', 'biscuit', 'rice']);
    s.sinceNew = 0;
    s.sinceRare = 0;
    s.lastType = 'crumb';
    s.repeatCount = 2;
    s.goldenCount = 2; // 排除金蛋糕干扰
    for (let i = 0; i < 50; i++) {
      expect(s.pickFoodType(30)).not.toBe('crumb');
    }
    // 新口味保底：见过 2 种，sinceNew=3 → 下一份必须是没吃过的（金蛋糕被上限排除后只剩 rice）
    s.seen = new Set(['crumb', 'biscuit']);
    s.sinceNew = 3;
    s.repeatCount = 1;
    for (let i = 0; i < 20; i++) {
      expect(s.pickFoodType(30)).toBe('rice');
    }
    // 被击中补偿：所有类型都见过、sinceNew=0、无稀有保底、不触发不三连 → 优先 eatCount 最少
    s.seen = new Set(['crumb', 'biscuit', 'rice', 'golden']);
    s.sinceNew = 0;
    s.sinceRare = 0;
    s.repeatCount = 1;
    s.lastType = 'crumb';
    s.goldenCount = 2;
    s.eatCount = { crumb: 5, biscuit: 2, rice: 4, golden: 1 };
    s.hitLost = true;
    for (let i = 0; i < 20; i++) {
      expect(s.pickFoodType(30)).toBe('biscuit');
    }
    s.hitLost = false;
  });

  it('金蛋糕：4.5 秒过期，0.30 秒后刷新下一份', () => {
    const sim = new GameSim({ seed: 44 });
    silenceScheduler(sim);
    sim.bird.x = 50;
    sim.bird.z = 78;
    placeFood(sim, 'golden', 20, 20);
    const f = sim.food!;
    const s = internals(sim);
    // 让过期时间从现在起 4.5 秒
    f.expiresAt = sim.elapsed + CONFIG.food.goldenLife;
    const t0 = sim.elapsed;
    stepUntil(sim, t0 + 4.45);
    expect(sim.food).not.toBeNull();
    const ev = stepUntil(sim, t0 + 4.52);
    expect(ev.some((e) => e.type === 'foodExpire')).toBe(true);
    expect(sim.food).toBeNull();
    // 过期后 0.30 秒（即 4.80 秒）才刷新下一份
    stepUntil(sim, t0 + 4.78);
    expect(sim.food).toBeNull();
    stepUntil(sim, t0 + 4.84);
    expect(sim.food).not.toBeNull();
    expect(s.foodLog.length).toBeGreaterThan(0);
  });
});

describe('得分与连击（§6.4）', () => {
  it('按策划示例计分：面包屑 10 → 饼干屑 ×1.1=16 → 3 次干净躲避 ×1.2=12 → 米粒 ×1.2=30 → 被击中清零', () => {
    const sim = new GameSim({ seed: 50 });
    silenceScheduler(sim);
    sim.bird.x = 50;
    sim.bird.z = 50;
    // 1) 面包屑：combo 0 → ×1.0 → 10
    placeFood(sim, 'crumb', 50, 50);
    sim.advance(FIXED_DT);
    sim.drainEvents();
    expect(sim.stats.foodScore).toBe(10);
    expect(sim.bird.combo).toBe(1);
    // 2) 饼干屑：combo 1 → ×1.1 → 16
    placeFood(sim, 'biscuit', 50, 50);
    sim.advance(FIXED_DT);
    sim.drainEvents();
    expect(sim.stats.foodScore).toBe(26);
    expect(sim.bird.combo).toBe(2);
    // 3) 连续 3 次干净躲避：×1.2 → +12
    for (let i = 0; i < 3; i++) {
      const a = injectAttack(sim, 'slow', 10, 10, 0.02);
      stepUntil(sim, a.impactAt + 0.01);
    }
    expect(sim.stats.dodgeBonus).toBe(12);
    expect(sim.bird.dodgeStreak).toBe(0);
    expect(sim.stats.cleanDodges).toBe(3);
    // 4) 米粒：combo 2 → ×1.2 → 30
    placeFood(sim, 'rice', 50, 50);
    const ev = stepUntil(sim, sim.elapsed + 2 * FIXED_DT);
    const eatEv = ev.find((e) => e.type === 'eat') as any;
    expect(eatEv.points).toBe(30);
    expect(eatEv.mult).toBeCloseTo(1.2, 5);
    expect(sim.stats.foodScore).toBe(56);
    expect(sim.bird.combo).toBe(3);
    // 5) 吃齐 3 种还差金蛋糕 → 无全口味奖励
    expect(sim.stats.allFlavorBonus).toBe(0);
    // 6) 被击中：心 -1，连击清零，分数不扣
    const scoreBefore = sim.stats.total;
    const a = injectAttack(sim, 'slow', 50, 50, 0.02);
    stepUntil(sim, a.impactAt + 0.01);
    expect(sim.bird.hearts).toBe(2);
    expect(sim.bird.combo).toBe(0);
    expect(sim.stats.total).toBe(scoreBefore);
  });

  it('连击上限 ×2.5；吃齐 4 种 +100；收桌奖励 剩余心 ×50', () => {
    const sim = new GameSim({ seed: 51 });
    silenceScheduler(sim);
    sim.bird.x = 50;
    sim.bird.z = 50;
    const types: FoodType[] = ['crumb', 'biscuit', 'rice', 'golden'];
    for (let i = 0; i < 15; i++) {
      placeFood(sim, types[i % 4], 50, 50);
      sim.advance(FIXED_DT);
      sim.drainEvents();
    }
    expect(sim.bird.combo).toBe(15);
    expect(sim.multiplier).toBeCloseTo(2.5, 5);
    expect(sim.stats.allFlavorBonus).toBe(100);
    const before = sim.stats.foodScore;
    placeFood(sim, 'golden', 50, 50);
    const ev = stepUntil(sim, sim.elapsed + 2 * FIXED_DT);
    const eatEv = ev.find((e) => e.type === 'eat') as any;
    expect(eatEv.points).toBe(250);
    expect(sim.stats.foodScore - before).toBe(250);
    expect(sim.bird.combo).toBe(15); // 不再增加
    // 结束：时间到 + 剩余心
    sim.endRun('timeup');
    expect(sim.result!.tableBonus).toBe(150);
    expect(sim.result!.total).toBe(
      sim.result!.foodScore + sim.result!.dodgeBonus + sim.result!.allFlavorBonus + sim.result!.tableBonus,
    );
    expect(sim.result!.duration).toBe(60);
  });

  it('连击里程碑 5/10/15 只在首次到达时触发一次（15 后封顶不再重复）', () => {
    const sim = new GameSim({ seed: 54 });
    silenceScheduler(sim);
    sim.bird.x = 50;
    sim.bird.z = 50;
    const milestones: number[] = [];
    for (let i = 0; i < 20; i++) {
      placeFood(sim, 'crumb', 50, 50);
      sim.advance(FIXED_DT);
      for (const e of sim.drainEvents()) if (e.type === 'comboMilestone') milestones.push(e.combo);
    }
    expect(sim.bird.combo).toBe(15);
    expect(milestones).toEqual([5, 10, 15]);
  });

  it('吃新口味/全口味事件只触发一次', () => {
    const sim = new GameSim({ seed: 52 });
    silenceScheduler(sim);
    sim.bird.x = 50;
    sim.bird.z = 50;
    let allEvents = 0;
    for (const t of ['crumb', 'biscuit', 'rice', 'golden', 'crumb', 'golden'] as FoodType[]) {
      placeFood(sim, t, 50, 50);
      for (const e of stepUntil(sim, sim.elapsed + 2 * FIXED_DT)) {
        if (e.type === 'allFlavors') allEvents++;
      }
    }
    expect(allEvents).toBe(1);
  });

  it('躲避奖励每 3 次触发并清零；被击中清零躲避计数', () => {
    const sim = new GameSim({ seed: 53 });
    silenceScheduler(sim);
    sim.bird.x = 50;
    sim.bird.z = 50;
    for (let i = 0; i < 5; i++) {
      const a = injectAttack(sim, 'slow', 10, 10, 0.02);
      stepUntil(sim, a.impactAt + 0.01);
    }
    expect(sim.stats.dodgeBonus).toBe(10);
    expect(sim.bird.dodgeStreak).toBe(2);
    // 被击中
    const a = injectAttack(sim, 'slow', 50, 50, 0.02);
    stepUntil(sim, a.impactAt + 0.01);
    expect(sim.bird.dodgeStreak).toBe(0);
    expect(sim.stats.dodgeBonus).toBe(10);
  });
});

describe('暂停/恢复保护与无敌期', () => {
  it('暂停时计时停止；恢复后 1.0 秒不出新刀 + 0.5 秒无敌', () => {
    const sim = new GameSim({ seed: 60 });
    silenceScheduler(sim);
    sim.bird.hearts = 99;
    // 跑到 12.2 秒随机段后，打开随机调度
    stepUntil(sim, 12.25);
    internals(sim).nextAttackTime = 0;
    sim.advance(FIXED_DT);
    expect(sim.attackLog.length).toBe(1);
    // 等这一刀落完，再暂停
    stepUntil(sim, 13.9);
    sim.pause();
    const tPaused = sim.elapsed;
    sim.advance(2.0);
    expect(sim.elapsed).toBe(tPaused);
    sim.resume();
    expect(sim.bird.invuln).toBeGreaterThanOrEqual(0.5 - 1e-9);
    const resumeAt = sim.elapsed;
    const before = sim.attackLog.length;
    stepUntil(sim, resumeAt + 0.98);
    expect(sim.attackLog.length).toBe(before); // 1.0 秒宽限内无新起手
    stepUntil(sim, resumeAt + 2.2);
    expect(sim.attackLog.length).toBeGreaterThan(before);
    expect(sim.attackLog[before].startAt).toBeGreaterThanOrEqual(resumeAt + 1.0 - 1e-6);
  });

  it('无敌期间不开始新攻击', () => {
    const sim = new GameSim({ seed: 61 });
    silenceScheduler(sim);
    sim.bird.x = 50;
    sim.bird.z = 50;
    sim.bird.hearts = 99;
    // 进入随机段并手动开启调度
    internals(sim).elapsed = 12.25;
    internals(sim).currentStage = 1;
    internals(sim).nextAttackTime = 0;
    sim.bird.invuln = 0.6;
    stepUntil(sim, 12.75);
    expect(sim.attackLog.length).toBe(0);
    stepUntil(sim, 13.0);
    expect(sim.attackLog.length).toBe(1);
  });
});

// ──────────────────────────────────────────────────────────────
// v0.4：S0–S5 六段难度递进（验收 #16 / #17 + 合击 P1 预留）
// ──────────────────────────────────────────────────────────────
describe('验收 #16 难度递进 S0–S5：阶段参数、刀数与时间轴', () => {
  it('阶段表与 §9.5 一致（前摇/间隔/冷却/食物刷新/合击冷却/起止时间）', () => {
    expect(STAGES.map((s) => s.fastWindup)).toEqual([0.75, 0.72, 0.68, 0.64, 0.6, 0.55]);
    expect(STAGES.map((s) => s.slowWindup)).toEqual([1.4, 1.36, 1.3, 1.24, 1.18, 1.1]);
    expect(STAGES.map((s) => s.attackInterval)).toEqual([1.9, 1.7, 1.55, 1.4, 1.25, 1.0]);
    expect(STAGES.map((s) => s.fastCooldown)).toEqual([1.2, 1.05, 0.95, 0.85, 0.8, 0.75]);
    expect(STAGES.map((s) => s.slowCooldown)).toEqual([2.4, 2.1, 1.9, 1.75, 1.6, 1.5]);
    expect(STAGES.map((s) => s.foodRespawn)).toEqual([0.7, 0.65, 0.6, 0.55, 0.55, 0.55]);
    expect(STAGES.map((s) => s.comboCooldown)).toEqual([null, null, null, 12, 9, 7]);
    expect(STAGES.map((s) => s.startAt)).toEqual([0, 10, 20, 30, 40, 50]);
    expect(STAGES.map((s) => s.endAt)).toEqual([10, 20, 30, 40, 50, 58.5]);
    // 边界：每 10 秒一档，S5 = 50–58.5s
    expect([0, 9.99, 10, 19.99, 20, 29.99, 30, 39.99, 40, 49.99, 50, 58.49, 59.9].map((t) => stageAt(t).stage)).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 5]);
    // 合击固定参数（P1 预留）
    expect(CONFIG.combo.enabled).toBe(false); // MVP 默认关闭
    expect(CONFIG.combo.slowWindup).toBe(1.3);
    expect(CONFIG.combo.fastWindup).toBe(0.55);
    expect(CONFIG.combo.fastDelay).toBe(0.4);
    expect(CONFIG.combo.fastOffset).toBe(24);
    expect(CONFIG.combo.nextAttackAfter).toBe(1.75);
    expect(CONFIG.combo.unlockAt).toBe(30);
    expect(CONFIG.randomStartAt).toBe(12.2);
    expect(CONFIG.stopAttackAt).toBe(58.5);
    expect(CONFIG.stopFoodAt).toBe(57.5);
    expect(CONFIG.duration).toBe(60.0);
  });

  it('固定脚本 20 局（MVP 默认关闭合击）：S0–S5 参数与 9.5 表一致，刀数 3/6/6/7/8/7（共 37 刀），58.5s 后无新起手', () => {
    const totals = [0, 0, 0, 0, 0, 0];
    const windupViolations: string[] = [];
    const intervalViolations: string[] = [];
    const cooldownViolations: string[] = [];
    const stageViolations: string[] = [];
    for (let i = 0; i < 20; i++) {
      const { sim } = runDodgeBot(20000 + i * 7919);
      const log = sim.attackLog;
      expect(sim.result!.reason).toBe('timeup');
      expect(sim.stats.comboCount).toBe(0);
      expect(log.every((a) => !a.combo)).toBe(true);
      for (const a of log) {
        const st = STAGES[a.stage];
        if (a.startAt < st.startAt - 1e-6 || a.startAt > st.endAt + 1e-6) stageViolations.push(`seed${i} start=${a.startAt} stage=${a.stage}`);
        expect(stageAt(a.startAt).stage).toBe(a.stage);
        const expectW = a.kind === 'fast' ? st.fastWindup : st.slowWindup;
        if (Math.abs(a.windup - expectW) > 1e-6) windupViolations.push(`seed${i} ${a.kind}@${a.startAt.toFixed(2)} S${a.stage} w=${a.windup}`);
        totals[a.stage]++;
      }
      for (let k = 1; k < log.length; k++) {
        const prev = log[k - 1];
        const cur = log[k];
        if (prev.stage !== cur.stage) continue;
        // 起手间隔 ≥ attackInterval（随机段）
        if (cur.startAt > CONFIG.randomStartAt + 0.05 && cur.startAt - prev.startAt < STAGES[cur.stage].attackInterval - 0.02) {
          intervalViolations.push(`seed${i} gap ${prev.startAt.toFixed(2)}→${cur.startAt.toFixed(2)} S${cur.stage}`);
        }
        // 同类型相邻：前一次落刀 → 后一次起手 ≥ 冷却（从落刀后起算）
        if (prev.kind === cur.kind) {
          const cd = prev.kind === 'fast' ? STAGES[prev.stage].fastCooldown : STAGES[prev.stage].slowCooldown;
          if (cur.startAt - prev.impactAt < cd - 0.02) {
            cooldownViolations.push(`seed${i} ${prev.kind} impact ${prev.impactAt.toFixed(2)} → start ${cur.startAt.toFixed(2)} cd ${cd} S${prev.stage}`);
          }
        }
      }
      expect(log.every((a) => a.startAt <= CONFIG.stopAttackAt + 1e-6)).toBe(true);
    }
    // 每阶段平均刀数：合击关闭时 3 / 6 / 6 / 7 / 8 / 7（合计 37 刀，符合文档“合击被跳过时约 37–40 刀”）
    expect(totals.map((t) => t / 20)).toEqual([3, 6, 6, 7, 8, 7]);
    expect(windupViolations).toEqual([]);
    expect(intervalViolations).toEqual([]);
    expect(cooldownViolations).toEqual([]);
    expect(stageViolations).toEqual([]);
  });

  it('前 10 秒脚本 + 10.5 过渡快刀（S1 前摇 0.72）+ 12.2 起随机', () => {
    const { sim } = runDodgeBot(424242);
    const first = sim.attackLog.slice(0, 5);
    expect(first.slice(0, 4).map((a) => [a.kind, +a.startAt.toFixed(2), +a.windup.toFixed(2)])).toEqual([
      ['slow', 2.2, 1.4],
      ['fast', 5.2, 0.75],
      ['slow', 8.0, 1.4],
      ['fast', 10.5, 0.72],
    ]);
    expect(first[3].stage).toBe(1);
    expect(first[4].startAt).toBeGreaterThanOrEqual(12.2 - 1e-6);
    expect(first[4].stage).toBe(1);
  });

  it('食物刷新随阶段变化：0.70 / 0.65 / 0.60 / 0.55 / 0.55 / 0.55 秒', () => {
    for (const st of STAGES) {
      const sim = new GameSim({ seed: 77 });
      silenceScheduler(sim);
      sim.bird.x = 50;
      sim.bird.z = 50;
      internals(sim).elapsed = st.startAt + 5.0;
      internals(sim).currentStage = st.stage;
      placeFood(sim, 'crumb', 50, 50);
      sim.advance(FIXED_DT);
      sim.drainEvents();
      const eatAt = sim.elapsed;
      stepUntil(sim, eatAt + st.foodRespawn - 0.04);
      expect(sim.food, `S${st.stage} 刷新过早`).toBeNull();
      stepUntil(sim, eatAt + st.foodRespawn + 0.04);
      expect(sim.food, `S${st.stage} 刷新过晚`).not.toBeNull();
    }
  });

  it('难度随时间递增（量化）：前后半段刀数 / 平均起手间隔 / 前摇对比', () => {
    let firstHalfAttacks = 0;
    let secondHalfAttacks = 0;
    const perStageStarts: number[][] = STAGES.map(() => []);
    const perStageFastW: number[] = [];
    const perStageSlowW: number[] = [];
    for (let i = 0; i < 20; i++) {
      const { sim } = runDodgeBot(31000 + i * 4441);
      for (const a of sim.attackLog) {
        if (a.startAt < 30) firstHalfAttacks++;
        else secondHalfAttacks++;
        perStageStarts[a.stage].push(a.startAt);
      }
    }
    const avgGap = (starts: number[], startAt: number, endAt: number) => {
      const s = starts.filter((t) => t >= startAt && t < endAt).sort((a, b) => a - b);
      if (s.length < 2) return 0;
      let sum = 0;
      for (let k = 1; k < s.length; k++) sum += s[k] - s[k - 1];
      return sum / (s.length - 1);
    };
    const gaps = perStageStarts.map((s, idx) => avgGap(s, STAGES[idx].startAt, STAGES[idx].endAt));
    // 后半段（30–58.5s）刀数明显多于前半段（0–30s）：20 局平均前半段 15 刀、后半段 22 刀
    expect(firstHalfAttacks / 20).toBeCloseTo(15, 5);
    expect(secondHalfAttacks / 20).toBeCloseTo(22, 5);
    // 各阶段平均起手间隔总体递减：S0 最大、S5 最小
    expect(gaps[0]).toBeGreaterThan(gaps[1]);
    expect(gaps[1]).toBeGreaterThan(gaps[2]);
    expect(gaps[2]).toBeGreaterThan(gaps[3]);
    expect(gaps[3]).toBeGreaterThan(gaps[4]);
    expect(gaps[4]).toBeGreaterThan(gaps[5]);
    expect(gaps[5]).toBeLessThan(1.5);
    // 各阶段前摇严格递减
    for (let k = 1; k < STAGES.length; k++) {
      expect(STAGES[k].fastWindup).toBeLessThan(STAGES[k - 1].fastWindup);
      expect(STAGES[k].slowWindup).toBeLessThan(STAGES[k - 1].slowWindup);
      expect(STAGES[k].attackInterval).toBeLessThanOrEqual(STAGES[k - 1].attackInterval);
    }
    void perStageFastW;
    void perStageSlowW;
  });
});

describe('验收 #17 后段身法预期（S5：50–58.5s）', () => {
  /** 在 S5 阶段对站桩小鸟发起一次单刀，按指定反应时间与身法操作，返回落刀结果 */
  const runS5 = (kind: 'fast' | 'slow', reaction: number, mode: 'run' | 'jump' | 'dashRun'): string => {
    const sim = new GameSim({ seed: 42 });
    silenceScheduler(sim);
    sim.bird.x = 50;
    sim.bird.z = 50;
    internals(sim).elapsed = 50.6;
    internals(sim).currentStage = 5;
    const windup = kind === 'fast' ? 0.55 : 1.10;
    const a = injectAttack(sim, kind, 50, 50, windup);
    // 快刀：沿线段 (64,0)→(50,50) 的垂直方向侧移；慢刀：朝 +x 直线跑出红圈（50→90 有 40 单位空间）
    let dirX = 1;
    let dirZ = 0;
    if (kind === 'fast') {
      const len = Math.hypot(14, 50);
      dirX = 50 / len;
      dirZ = 14 / len;
      if (50 + dirX * 12 > 90 || 50 + dirZ * 12 > 90) {
        dirX = -dirX;
        dirZ = -dirZ;
      }
    }
    let started = false;
    let jumped = false;
    const startAt = sim.elapsed;
    while (sim.state === 'running' && sim.attacks.length > 0 && sim.elapsed < startAt + windup + 0.15) {
      const t = sim.elapsed - startAt;
      if (!started && t >= reaction) {
        started = true;
        if (mode === 'dashRun') sim.pressDash(dirX, dirZ);
        sim.setMove(dirX, dirZ, 1);
      }
      if (mode === 'jump' && !jumped && sim.elapsed >= a.impactAt - 0.15) {
        jumped = true;
        sim.clearMove();
        sim.pressJump(sim.bird.x, sim.bird.z); // 原地起跳（空中免疫快刀）
      }
      sim.advance(FIXED_DT);
      sim.drainEvents();
    }
    return sim.attackLog[sim.attackLog.length - 1].result ?? 'unresolved';
  };

  it('0.45s 反应只跑：S5 快刀（前摇 0.55）来不及 → 被击中；落点前 0.15s 原地扑跃 → 免疫（越过）', () => {
    expect(runS5('fast', 0.45, 'run')).toBe('hit');
    expect(runS5('fast', 0.45, 'jump')).toBe('jumpOver');
  });

  it('0.60s 反应只跑：S5 慢刀（前摇 1.10）来不及 → 被击中；冲刺 22 单位 + 补跑 → 逃出红圈', () => {
    expect(runS5('slow', 0.60, 'run')).toBe('hit');
    expect(runS5('slow', 0.60, 'dashRun')).toBe('miss');
  });

  it('0.25s 反应只跑：S5 快刀 / 慢刀均能躲开（公平性下限仍满足）', () => {
    expect(runS5('fast', 0.25, 'run')).toBe('miss');
    expect(runS5('slow', 0.25, 'run')).toBe('miss');
  });

  it('S5 慢刀纯跑 0.60s 失败的位置证据：落刀时距圆心 <28；冲刺+跑后 >28', () => {
    // 0.60s 反应只跑：落刀瞬间距圆心约 22.1（<28）
    const sim = new GameSim({ seed: 43 });
    silenceScheduler(sim);
    sim.bird.x = 50;
    sim.bird.z = 50;
    internals(sim).elapsed = 50.6;
    const a = injectAttack(sim, 'slow', 50, 50, 1.10);
    let moved = false;
    while (sim.state === 'running' && sim.attacks.length > 0) {
      if (!moved && sim.elapsed - 50.6 >= 0.60) {
        moved = true;
        sim.setMove(1, 0, 1);
      }
      sim.advance(FIXED_DT);
      sim.drainEvents();
    }
    expect(sim.attackLog[sim.attackLog.length - 1].result).toBe('hit');
    expect(dist(sim.bird.x, sim.bird.z, a.x, a.z)).toBeLessThan(28);
    void a;
  });
});

describe('P1 双刀合击：参数/接口预留（默认关闭；启用后可验证）', () => {
  it('默认关闭：跑完整局不触发合击、不产生双预警', () => {
    const { sim } = runDodgeBot(515151);
    expect(sim.stats.comboCount).toBe(0);
    expect(sim.attackLog.every((a) => !a.combo)).toBe(true);
    expect(sim.result!.comboCount).toBe(0);
  });

  it('偏移方向与安全侧空间检查（单元）：两侧空间不足时放弃合击，向更空一侧偏移 24', () => {
    const sim = new GameSim({ seed: 1 });
    const dirFn = (x: number) => internals(sim).chooseComboOffsetDir(x);
    expect(dirFn(12)).toBe(0); // 太靠左：两侧都不满足
    expect(dirFn(20)).toBe(0);
    expect(dirFn(30)).toBe(0); // 左偏需 x≥34；右偏需左侧≥32（x≥42）
    expect(dirFn(70)).toBe(0); // 太靠右：两侧都不满足
    expect(dirFn(80)).toBe(0);
    expect(dirFn(45)).toBe(1); // 右侧更空 → 向右偏移 24（左侧余 35≥32）
    expect(dirFn(50)).toBe(1); // 对称时取右
    expect(dirFn(55)).toBe(-1); // 左侧更空 → 向左偏移 24（右侧余 35≥32）
    expect(dirFn(42)).toBe(1);
    expect(dirFn(58)).toBe(-1);
  });

  it('启用后（仅测试内打开开关）：S3 起约 3 次合击（~30.3/43.6/55.8s），固定 1.30/0.55s、间隔 0.35s、合击后 1.75s 再起普通刀，刀数 3/6/6/8/8/7', () => {
    (CONFIG.combo as any).enabled = true;
    try {
      let comboTotal = 0;
      const counts = [0, 0, 0, 0, 0, 0];
      const comboTimes: number[] = [];
      for (let i = 0; i < 20; i++) {
        const { sim } = runDodgeBot(9000 + i * 131);
        expect(sim.stats.hits).toBe(0);
        const log = sim.attackLog;
        for (const a of log) counts[a.stage]++;
        comboTotal += sim.stats.comboCount;
        const combos = log.filter((a) => a.combo);
        expect(combos.length).toBe(sim.stats.comboCount * 2);
        for (let k = 0; k < combos.length; k += 2) {
          const slow = combos[k];
          const fast = combos[k + 1];
          expect(slow.kind).toBe('slow');
          expect(fast.kind).toBe('fast');
          expect(slow.windup).toBeCloseTo(1.3, 6);
          expect(fast.windup).toBeCloseTo(0.55, 6);
          expect(fast.startAt - slow.startAt).toBeCloseTo(0.4, 2);
          expect(slow.impactAt - fast.impactAt).toBeCloseTo(0.35, 6);
          expect(slow.startAt).toBeGreaterThanOrEqual(30 - 1e-6);
          expect(slow.startAt).toBeLessThanOrEqual(58.5 + 1e-6);
          expect(slow.impactAt).toBeLessThanOrEqual(59.8 + 1e-6);
          expect(slow.stage).toBeGreaterThanOrEqual(3);
          comboTimes.push(slow.startAt);
          // 合击后 nextAttackTime = 合击起手 + 1.75（之后还要等可用手冷却，因此下一刀 ≥ 1.75s）
          const next = log.find((a) => a.startAt > slow.startAt + 0.01 && !a.combo);
          expect(next!.startAt).toBeGreaterThanOrEqual(slow.startAt + 1.75 - 0.02);
          // 快刀落点在慢刀目标侧向偏移方向（24 单位 + 期间小鸟移动量）内
          expect(Math.abs(fast.x - slow.x)).toBeGreaterThan(12);
        }
        expect(log.every((a) => a.startAt <= CONFIG.stopAttackAt + 1e-6)).toBe(true);
      }
      expect(comboTotal / 20).toBe(3);
      expect(counts.map((c) => c / 20)).toEqual([3, 6, 6, 8, 8, 7]);
      // 触发时刻约 30.3 / 43.6 / 55.8 秒（受普通刀占用顺延；文档约 30/43/52s）
      const avgTimes = [0, 1, 2].map((k) => comboTimes.filter((_, i) => i % 3 === k).reduce((s, v) => s + v, 0) / 20);
      expect(avgTimes[0]).toBeGreaterThan(30);
      expect(avgTimes[0]).toBeLessThan(31.5);
      expect(avgTimes[1]).toBeGreaterThan(42);
      expect(avgTimes[1]).toBeLessThan(45);
      expect(avgTimes[2]).toBeGreaterThan(52);
      expect(avgTimes[2]).toBeLessThan(57);
    } finally {
      (CONFIG.combo as any).enabled = false;
    }
  });

  it('启用后：0.25 秒反应向安全侧（较窄一侧）跑，合击 100% 躲开', () => {
    (CONFIG.combo as any).enabled = true;
    try {
      let comboAttacks = 0;
      let hits = 0;
      for (let i = 0; i < 20; i++) {
        const sim = new GameSim({ seed: 9000 + i * 131 });
        sim.bird.hearts = 99;
        // 机器人：有合击慢刀在途且无快刀时，反应 0.25s 后朝“空间较小的一侧”（= 快刀不会封的安全侧）跑；平时站桩
        let seenAt = -1;
        let dir = 0;
        while (sim.state === 'running' && sim.elapsed < 61) {
          const comboSlow = sim.attacks.find((a) => a.combo === 'slow' && !a.resolved);
          const anyCombo = sim.attacks.some((a) => a.combo);
          if (comboSlow) {
            if (seenAt < 0) seenAt = sim.elapsed;
            if (dir === 0 && sim.elapsed - seenAt >= 0.25) {
              // 快刀向“更空一侧”偏移 → 安全侧 = 当前空间较小的一侧
              const spaceLeft = sim.bird.x - CONFIG.forage.minX;
              const spaceRight = CONFIG.forage.maxX - sim.bird.x;
              dir = spaceLeft <= spaceRight ? -1 : 1;
            }
            if (dir !== 0) sim.setMove(dir, 0, 1);
          } else if (!anyCombo) {
            sim.clearMove();
            if (seenAt >= 0 && sim.attacks.length === 0) {
              seenAt = -1;
              dir = 0;
            }
          }
          sim.advance(FIXED_DT);
          for (const e of sim.drainEvents()) {
            if (e.type === 'attackImpact' && e.attack.combo) {
              comboAttacks++;
              if (e.result === 'hit') hits++;
            }
          }
        }
      }
      expect(comboAttacks).toBeGreaterThan(0);
      expect(hits).toBe(0);
    } finally {
      (CONFIG.combo as any).enabled = false;
    }
  });
});
