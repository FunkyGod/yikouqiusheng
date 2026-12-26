import { CONFIG, stageAt } from '../src/core/config';
import { FIXED_DT, GameSim, dist, distPointSegment } from '../src/core/sim';
import type { AttackKind, FoodType, SimEvent } from '../src/core/types';

export { FIXED_DT };

/** 测试用：拿到 sim 的私有成员（不改变生产代码的封装） */
export function internals(sim: GameSim): any {
  return sim as any;
}

/** 关闭自动调度，便于单刀/单食物单元测试 */
export function silenceScheduler(sim: GameSim): void {
  const s = internals(sim);
  s.scriptIdx = 999;
  s.nextAttackTime = 1e9;
}

/** 手工放入一个未落刀的攻击 */
export function injectAttack(
  sim: GameSim,
  kind: AttackKind,
  x: number,
  z: number,
  windup: number,
): any {
  const now = sim.elapsed;
  const a = {
    id: 9000 + Math.floor(now * 1000),
    kind,
    x,
    z,
    startAt: now,
    windup,
    impactAt: now + windup,
    stage: stageAt(now).stage,
    combo: null,
    kindIndex: 1,
    resolved: false,
  };
  internals(sim).attacks.push(a);
  sim.attackLog.push({
    kind,
    startAt: a.startAt,
    impactAt: a.impactAt,
    x: a.x,
    z: a.z,
    windup,
    stage: a.stage,
    combo: false,
  });
  return a;
}

/** 在指定位置放一份已落地食物（仅用于拾取规则测试） */
export function placeFood(sim: GameSim, type: FoodType, x: number, z: number): void {
  internals(sim).food = {
    id: 12345,
    type,
    x,
    z,
    state: 'active',
    spawnAt: sim.elapsed - 1,
    landAt: sim.elapsed - 0.5,
    expiresAt: Infinity,
  };
  internals(sim).nextFoodAt = 1e9; // 防止自动刷新干扰
}

/** 直接结算一次攻击（单元测试用） */
export function resolveAttackDirect(sim: GameSim, a: any): void {
  internals(sim).resolveAttack(a, sim.elapsed);
}

function inBounds(x: number, z: number, margin = 0): boolean {
  const f = CONFIG.forage;
  return x >= f.minX + margin && x <= f.maxX - margin && z >= f.minZ + margin && z <= f.maxZ - margin;
}

/** 选择 16 方向中评分最高的可行方向 */
function bestDirection(
  bx: number,
  bz: number,
  probeDist: number,
  score: (x: number, z: number) => number,
): { dx: number; dz: number } {
  let best = { dx: 0, dz: 1, score: -Infinity };
  for (let i = 0; i < 16; i++) {
    const ang = (i / 16) * Math.PI * 2;
    const dx = Math.cos(ang);
    const dz = Math.sin(ang);
    const ex = bx + dx * probeDist;
    const ez = bz + dz * probeDist;
    let s = score(ex, ez);
    if (!inBounds(ex, ez)) s -= 10000;
    if (s > best.score) best = { dx, dz, score: s };
  }
  return best;
}

export interface DodgeBotOptions {
  reaction?: number;
  hearts?: number;
}

/**
 * 公平性测试机器人（验收 #5）：0.25 秒反应，只用奔跑，看到预警后朝最快脱离危险区的方向跑。
 * 不吃食物、不冲刺、不扑跃。
 */
export function runDodgeBot(seed: number, opts: DodgeBotOptions = {}) {
  const reaction = opts.reaction ?? 0.25;
  const sim = new GameSim({ seed });
  sim.bird.hearts = opts.hearts ?? 3;
  const seenAt = new Map<number, number>();
  let dirX = 0;
  let dirZ = 0;
  let reacting = false;
  const events: SimEvent[] = [];

  while (sim.state === 'running' && sim.elapsed < 61) {
    const now = sim.elapsed;
    const a = sim.attacks.find((at) => !at.resolved);
    if (a) {
      if (!seenAt.has(a.id)) seenAt.set(a.id, now);
      const seenTime = seenAt.get(a.id)!;
      if (now - seenTime >= reaction) {
        if (a.kind === 'slow') {
          const d = bestDirection(sim.bird.x, sim.bird.z, CONFIG.slowRadius + 2, (x, z) =>
            dist(x, z, a.x, a.z),
          );
          dirX = d.dx;
          dirZ = d.dz;
        } else {
          const ax = CONFIG.forkAnchor.x;
          const az = CONFIG.forkAnchor.z;
          const d = bestDirection(sim.bird.x, sim.bird.z, 12, (x, z) =>
            distPointSegment(x, z, ax, az, a.x, a.z),
          );
          dirX = d.dx;
          dirZ = d.dz;
        }
        reacting = true;
      }
    } else {
      reacting = false;
    }

    if (reacting) sim.setMove(dirX, dirZ, 1);
    else sim.clearMove();

    sim.advance(FIXED_DT);
    events.push(...sim.drainEvents());
  }
  return { sim, events };
}

/**
 * 贪吃机器人：始终朝当前食物跑（不躲刀、不冲刺不扑跃），用于食物轮换 / 完整 60 秒局测试。
 */
export function runGreedyBot(seed: number, opts: { hearts?: number } = {}) {
  const sim = new GameSim({ seed });
  sim.bird.hearts = opts.hearts ?? 99;
  const events: SimEvent[] = [];
  while (sim.state === 'running' && sim.elapsed < 61) {
    const f = sim.food;
    if (f) {
      const dx = f.x - sim.bird.x;
      const dz = f.z - sim.bird.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.5) sim.setMove(dx, dz, 1);
      else sim.clearMove();
    } else {
      sim.clearMove();
    }
    sim.advance(FIXED_DT);
    events.push(...sim.drainEvents());
  }
  return { sim, events };
}

/** 完全不动的机器人 */
export function runIdleBot(seed: number) {
  const sim = new GameSim({ seed });
  const events: SimEvent[] = [];
  while (sim.state === 'running' && sim.elapsed < 61) {
    sim.advance(FIXED_DT);
    events.push(...sim.drainEvents());
  }
  return { sim, events };
}
