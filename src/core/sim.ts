import { CONFIG, STAGES, stageAt, type StageSpec } from './config';
import { Rng } from './rng';
import {
  FOOD_DEFS,
  FOOD_ORDER,
  type AttackKind,
  type AttackState,
  type BirdState,
  type FoodState,
  type FoodType,
  type RunEndReason,
  type RunResult,
  type SimEvent,
} from './types';

/** 固定逻辑步长：与渲染帧率解耦，保证不同设备上手感/判定一致。 */
export const FIXED_DT = 1 / 120;
const EPS = 1e-6;

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function dist(ax: number, az: number, bx: number, bz: number): number {
  return Math.hypot(ax - bx, az - bz);
}

/** 点到线段的距离（快刀胶囊判定核心） */
export function distPointSegment(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const abx = bx - ax;
  const abz = bz - az;
  const len2 = abx * abx + abz * abz;
  if (len2 < 1e-9) return Math.hypot(px - ax, pz - az);
  let t = ((px - ax) * abx + (pz - az) * abz) / len2;
  t = clamp(t, 0, 1);
  return Math.hypot(px - (ax + abx * t), pz - (az + abz * t));
}

/** 判定点是否在某个攻击的危险区内（标记 = 判定，同一组参数） */
export function inAttackZone(
  a: { kind: AttackKind; x: number; z: number },
  x: number,
  z: number,
): boolean {
  if (a.kind === 'slow') return dist(x, z, a.x, a.z) <= CONFIG.slowRadius + EPS;
  return (
    distPointSegment(x, z, CONFIG.forkAnchor.x, CONFIG.forkAnchor.z, a.x, a.z) <=
    CONFIG.fastHalfWidth + EPS
  );
}

function approach(cur: number, target: number, maxDelta: number): number {
  if (cur < target) return Math.min(cur + maxDelta, target);
  if (cur > target) return Math.max(cur - maxDelta, target);
  return target;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export interface SimOptions {
  seed?: number;
  /** 测试用：关闭无敌期限制/脚本等开关（默认全部按策划案） */
  autoStart?: boolean;
}

/**
 * 游戏逻辑模拟器（纯 TS，无 DOM）。
 * 负责：小鸟移动/身法、快慢刀调度与判定、食物轮换/保底/刷新、连击与得分、心数与结束。
 * 渲染层只读取状态并消费事件（drainEvents）。
 */
export class GameSim {
  readonly seed: number;
  readonly rng: Rng;
  elapsed = 0;
  state: 'running' | 'ended' = 'running';
  paused = false;
  private acc = 0;

  readonly bird: BirdState;
  /** 未落刀的预警（普通攻击最多 1 个） */
  attacks: AttackState[] = [];
  food: FoodState | null = null;
  events: SimEvent[] = [];
  result: RunResult | null = null;

  // 输入状态
  private moveDx = 0;
  private moveDz = 0;
  private moveMag = 0;
  private dashBuffer: { time: number; dx: number; dz: number } | null = null;
  private jumpBuffer: { time: number; tx: number; tz: number } | null = null;

  // 调度
  private scriptIdx = 0;
  private nextAttackTime = 0;
  private handReadyAt: Record<AttackKind, number> = { fast: 0, slow: 0 };
  private lastKind: AttackKind | null = null;
  private consecCount = 0;
  private kindCount: Record<AttackKind, number> = { fast: 0, slow: 0 };
  private attackSeq = 0;
  private currentStage = 0;
  private retractEmitted = false;
  // ── 双刀合击（P1，默认关闭；参数见 CONFIG.combo）──
  private comboCooldownUntil = 0;
  private comboCount = 0;
  private pendingCombo: { fastAt: number; slowX: number; slowZ: number; stage: StageSpec } | null = null;

  // 食物轮换状态（§6.2）
  private seen = new Set<FoodType>();
  private lastType: FoodType | null = null;
  private repeatCount = 0;
  /** 刷出序列层面的不三连护栏（吃到的状态按 §6.2 只在吃到时更新；这里保证玩家看到的连续 3 份不重样） */
  private lastSpawnType: FoodType | null = null;
  private spawnRepeat = 0;
  private sinceNew = 0;
  private sinceRare = 0;
  private goldenCount = 0;
  private eatCount: Record<FoodType, number> = { crumb: 0, biscuit: 0, rice: 0, golden: 0 };
  private spawnedByType: Record<FoodType, number> = { crumb: 0, biscuit: 0, rice: 0, golden: 0 };
  private hitLost = false;
  private foodIndex = 0;
  private foodSeq = 0;
  private nextFoodAt: number = CONFIG.food.firstSpawnAt;
  private foodRetryCount = 0;
  private foodFallbackCount = 0;
  /** 冲刺/扑跃刚落地的本帧标记：用于“先判攻击，再判拾取”的帧内顺序 */
  private landedVia: 'dash' | 'jump' | null = null;
  private landedAt = -1;

  // 得分 / 统计
  private foodScore = 0;
  private dodgeBonus = 0;
  private allFlavorBonus = 0;
  private allFlavorAwarded = false;
  private tableBonus = 0;
  private eaten = 0;
  private cleanDodges = 0;
  private jumpOvers = 0;
  private dashes = 0;
  private jumps = 0;
  private hits = 0;
  private attackCount = 0;
  private fastCount = 0;
  private slowCount = 0;
  /**
   * 调试/测试记录（§9.5 埋点）：每次攻击记录 stage / hand / windup / impactTime / target / hit / combo。
   * 供验收 #16（阶段参数与刀数）、#17（后段身法预期）的自动回放使用。
   */
  readonly attackLog: {
    kind: AttackKind;
    startAt: number;
    impactAt: number;
    x: number;
    z: number;
    windup: number;
    stage: number;
    combo: boolean;
    result?: string;
  }[] = [];
  readonly foodLog: { type: FoodType; spawnAt: number; eatenAt?: number; expiredAt?: number; destroyedAt?: number }[] = [];

  constructor(opts: SimOptions = {}) {
    this.seed = opts.seed ?? (Math.floor(Math.random() * 0xffffffff) >>> 0);
    this.rng = new Rng(this.seed);
    this.bird = {
      x: CONFIG.birdSpawn.x,
      z: CONFIG.birdSpawn.z,
      vx: 0,
      vz: 0,
      facing: 0,
      action: 'ground',
      actionStartAt: 0,
      actionEndAt: 0,
      actionT: 0,
      dashDirX: 0,
      dashDirZ: 1,
      fromX: CONFIG.birdSpawn.x,
      fromZ: CONFIG.birdSpawn.z,
      toX: CONFIG.birdSpawn.x,
      toZ: CONFIG.birdSpawn.z,
      jumpHeight: 0,
      invuln: 0,
      dashReadyAt: 0,
      jumpReadyAt: 0,
      hearts: CONFIG.hearts,
      combo: 0,
      maxCombo: 0,
      dodgeStreak: 0,
      shield: 0,
      hitCount: 0,
      lastHitAt: -10,
      moving: false,
    };
  }

  // ──────────────────────────────────────────────────────────
  // 公共查询
  // ──────────────────────────────────────────────────────────
  /** 当前难度阶段 S0–S5 */
  get stage(): StageSpec {
    return stageAt(this.elapsed);
  }
  /** 双刀合击冷却剩余（秒；未启用/未解锁时返回 0） */
  get comboCooldownLeft(): number {
    return Math.max(0, this.comboCooldownUntil - this.elapsed);
  }
  get pendingComboFastAt(): number | null {
    return this.pendingCombo ? this.pendingCombo.fastAt : null;
  }
  get timeLeft(): number {
    return Math.max(0, CONFIG.duration - this.elapsed);
  }
  get multiplier(): number {
    return 1 + CONFIG.comboStep * Math.min(this.bird.combo, CONFIG.comboMax);
  }
  get isAirborne(): boolean {
    const b = this.bird;
    return (
      b.action === 'jump' &&
      b.actionT >= CONFIG.jumpAirStart - EPS &&
      b.actionT <= CONFIG.jumpAirEnd + EPS
    );
  }
  get score(): number {
    return this.foodScore + this.dodgeBonus + this.allFlavorBonus + this.tableBonus;
  }
  get dashCooldownLeft(): number {
    return Math.max(0, this.bird.dashReadyAt - this.elapsed);
  }
  get jumpCooldownLeft(): number {
    return Math.max(0, this.bird.jumpReadyAt - this.elapsed);
  }
  get flavorsSeen(): number {
    return this.seen.size;
  }
  get goldenSpawned(): number {
    return this.goldenCount;
  }
  get stats() {
    return {
      foodScore: this.foodScore,
      dodgeBonus: this.dodgeBonus,
      allFlavorBonus: this.allFlavorBonus,
      tableBonus: this.tableBonus,
      total: this.score,
      eaten: this.eaten,
      seen: this.seen,
      maxCombo: this.bird.maxCombo,
      hits: this.hits,
      cleanDodges: this.cleanDodges,
      jumpOvers: this.jumpOvers,
      dashes: this.dashes,
      jumps: this.jumps,
      attackCount: this.attackCount,
      goldenCount: this.goldenCount,
      comboCount: this.comboCount,
      foodFallbackCount: this.foodFallbackCount,
      eatCount: { ...this.eatCount },
      spawnedByType: { ...this.spawnedByType },
    };
  }

  drainEvents(): SimEvent[] {
    if (this.events.length === 0) return [];
    const out = this.events;
    this.events = [];
    return out;
  }

  // ──────────────────────────────────────────────────────────
  // 输入接口（由 InputController 或测试机器人调用）
  // ──────────────────────────────────────────────────────────
  setMove(dx: number, dz: number, mag: number): void {
    const len = Math.hypot(dx, dz);
    if (len < 1e-6 || mag <= 0) {
      this.moveMag = 0;
      return;
    }
    this.moveDx = dx / len;
    this.moveDz = dz / len;
    this.moveMag = clamp(mag, 0, 1);
  }

  clearMove(): void {
    this.moveMag = 0;
  }

  /** 推外圈冲刺：返回是否立即触发 */
  pressDash(dx: number, dz: number): boolean {
    if (this.paused || this.state !== 'running') return false;
    let len = Math.hypot(dx, dz);
    if (len < 1e-6) {
      dx = Math.sin(this.bird.facing);
      dz = Math.cos(this.bird.facing);
      len = 1;
    }
    dx /= len;
    dz /= len;
    if (this.canDash()) {
      this.startDash(dx, dz, this.elapsed);
      return true;
    }
    this.dashBuffer = { time: this.elapsed, dx, dz };
    if (this.bird.action === 'ground') this.emit({ type: 'cooldownDeny', kind: 'dash' });
    return false;
  }

  /** 轻点扑跃到世界坐标 (tx, tz)：返回是否立即触发 */
  pressJump(tx: number, tz: number): boolean {
    if (this.paused || this.state !== 'running') return false;
    const b = this.bird;
    const dx = tx - b.x;
    const dz = tz - b.z;
    const d = Math.hypot(dx, dz);
    let toX: number;
    let toZ: number;
    if (d <= CONFIG.jumpMinDistanceForTap) {
      toX = b.x;
      toZ = b.z;
    } else {
      const reach = Math.min(d, CONFIG.jumpDistance);
      toX = b.x + (dx / d) * reach;
      toZ = b.z + (dz / d) * reach;
    }
    toX = clamp(toX, CONFIG.forage.minX, CONFIG.forage.maxX);
    toZ = clamp(toZ, CONFIG.forage.minZ, CONFIG.forage.maxZ);
    if (this.canJump()) {
      this.startJump(toX, toZ, this.elapsed);
      return true;
    }
    this.jumpBuffer = { time: this.elapsed, tx, tz };
    if (b.action === 'ground') this.emit({ type: 'cooldownDeny', kind: 'jump' });
    return false;
  }

  pause(): void {
    if (this.state === 'running') this.paused = true;
  }

  resume(): void {
    if (!this.paused) return;
    this.paused = false;
    this.acc = 0;
    // 暂停恢复保护：1.0 秒不出新刀 + 0.5 秒无敌（§4.4.2-9）
    this.nextAttackTime = Math.max(this.nextAttackTime, this.elapsed + CONFIG.pauseGraceNoAttack);
    this.bird.invuln = Math.max(this.bird.invuln, CONFIG.pauseGraceInvuln);
  }

  // ──────────────────────────────────────────────────────────
  // 主循环
  // ──────────────────────────────────────────────────────────
  /** 推进真实时间 dt（秒）；内部按 FIXED_DT 固定步长消化 */
  advance(dt: number): void {
    if (this.paused || this.state !== 'running') return;
    this.acc += Math.min(Math.max(dt, 0), 0.25);
    while (this.acc >= FIXED_DT - 1e-9 && this.state === 'running') {
      this.acc -= FIXED_DT;
      this.tick(FIXED_DT);
    }
    if ((this.state as string) === 'ended') this.acc = 0;
  }

  private emit(ev: SimEvent): void {
    this.events.push(ev);
  }

  private tick(h: number): void {
    this.elapsed += h;
    const now = this.elapsed;

    const b = this.bird;
    if (b.invuln > 0) b.invuln = Math.max(0, b.invuln - h);

    // 1) 小鸟移动
    this.updateBird(h, now);

    // 2) 攻击落刀判定（先判攻击）
    this.resolveImpacts(now);
    if ((this.state as string) === 'ended') return;

    // 3) 食物：落地 / 过期 / 拾取
    this.updateFood(now);
    if ((this.state as string) === 'ended') return;

    // 4) 新攻击调度
    this.schedule(now);

    // 5) 难度阶段切换（S0–S5）/ 收刀事件
    const st = stageAt(now);
    if (st.stage !== this.currentStage) {
      const prevStage = this.currentStage;
      this.currentStage = st.stage;
      this.emit({ type: 'stage', stage: st.stage, prevStage });
    }
    if (!this.retractEmitted && now >= CONFIG.stopAttackAt - EPS) {
      this.retractEmitted = true;
      this.emit({ type: 'retract' });
    }

    // 6) 60.0 秒硬截止
    if (now >= CONFIG.duration - EPS) {
      this.endRun('timeup');
    }
  }

  private canDash(): boolean {
    return this.bird.action === 'ground' && this.elapsed >= this.bird.dashReadyAt - EPS;
  }

  private canJump(): boolean {
    return this.bird.action === 'ground' && this.elapsed >= this.bird.jumpReadyAt - EPS;
  }

  private updateBird(h: number, now: number): void {
    const b = this.bird;
    const f = CONFIG.forage;
    b.moving = false;

    if (b.action === 'ground') {
      if (this.moveMag > 0) {
        const tx = this.moveDx * CONFIG.runSpeed * this.moveMag;
        const tz = this.moveDz * CONFIG.runSpeed * this.moveMag;
        b.vx = approach(b.vx, tx, CONFIG.runAccel * h);
        b.vz = approach(b.vz, tz, CONFIG.runAccel * h);
      } else {
        b.vx = approach(b.vx, 0, CONFIG.runDecel * h);
        b.vz = approach(b.vz, 0, CONFIG.runDecel * h);
      }
      const speed = Math.hypot(b.vx, b.vz);
      if (speed > 0.01) {
        b.x += b.vx * h;
        b.z += b.vz * h;
        // 边界：夹在觅食区，沿边滑动
        if (b.x < f.minX) {
          b.x = f.minX;
          if (b.vx < 0) b.vx = 0;
        } else if (b.x > f.maxX) {
          b.x = f.maxX;
          if (b.vx > 0) b.vx = 0;
        }
        if (b.z < f.minZ) {
          b.z = f.minZ;
          if (b.vz < 0) b.vz = 0;
        } else if (b.z > f.maxZ) {
          b.z = f.maxZ;
          if (b.vz > 0) b.vz = 0;
        }
        b.facing = Math.atan2(b.vx, b.vz);
        b.moving = true;
      } else if (this.moveMag > 0) {
        b.moving = true;
      }
    } else if (b.action === 'dash') {
      b.actionT = now - b.actionStartAt;
      const dur = Math.max(0.01, b.actionEndAt - b.actionStartAt);
      const frac = clamp(b.actionT / dur, 0, 1);
      b.x = lerp(b.fromX, b.toX, frac);
      b.z = lerp(b.fromZ, b.toZ, frac);
      b.moving = true;
      if (b.actionT >= dur - EPS) {
        b.x = b.toX;
        b.z = b.toZ;
        b.action = 'ground';
        b.actionT = dur;
        b.vx = 0;
        b.vz = 0;
        b.dashReadyAt = now + CONFIG.dashCooldown;
        this.emit({ type: 'dashEnd', x: b.x, z: b.z });
        this.landedVia = 'dash';
        this.landedAt = now;
      }
    } else if (b.action === 'jump') {
      b.actionT = now - b.actionStartAt;
      const dur = CONFIG.jumpDuration;
      const frac = clamp(b.actionT / dur, 0, 1);
      b.x = lerp(b.fromX, b.toX, frac);
      b.z = lerp(b.fromZ, b.toZ, frac);
      b.jumpHeight = Math.sin(Math.PI * frac);
      b.moving = true;
      if (b.actionT >= dur - EPS) {
        b.x = b.toX;
        b.z = b.toZ;
        b.jumpHeight = 0;
        b.action = 'ground';
        b.actionT = dur;
        b.vx = 0;
        b.vz = 0;
        b.jumpReadyAt = now + CONFIG.jumpCooldown;
        this.emit({ type: 'jumpLand', x: b.x, z: b.z });
        this.landedVia = 'jump';
        this.landedAt = now;
      }
    }

    // 输入缓冲：0.1 秒内的预输入在动作结束/冷却结束时立刻生效
    this.checkBuffers(now);
  }

  private checkBuffers(now: number): void {
    if (this.dashBuffer) {
      if (now - this.dashBuffer.time > CONFIG.inputBuffer + EPS) {
        this.dashBuffer = null;
      } else if (this.canDash()) {
        const d = this.dashBuffer;
        this.dashBuffer = null;
        this.startDash(d.dx, d.dz, now);
      }
    }
    if (this.jumpBuffer) {
      if (now - this.jumpBuffer.time > CONFIG.inputBuffer + EPS) {
        this.jumpBuffer = null;
      } else if (this.canJump()) {
        const j = this.jumpBuffer;
        this.jumpBuffer = null;
        this.pressJump(j.tx, j.tz);
      }
    }
  }

  private startDash(dx: number, dz: number, now: number): void {
    const b = this.bird;
    const f = CONFIG.forage;
    b.vx = 0;
    b.vz = 0;
    b.action = 'dash';
    b.actionStartAt = now;
    b.actionT = 0;
    b.dashDirX = dx;
    b.dashDirZ = dz;
    b.fromX = b.x;
    b.fromZ = b.z;
    const rawX = b.x + dx * CONFIG.dashDistance;
    const rawZ = b.z + dz * CONFIG.dashDistance;
    b.toX = clamp(rawX, f.minX, f.maxX);
    b.toZ = clamp(rawZ, f.minZ, f.maxZ);
    const actual = Math.hypot(b.toX - b.fromX, b.toZ - b.fromZ);
    const dur = Math.max(0.02, CONFIG.dashDuration * (actual / CONFIG.dashDistance));
    b.actionEndAt = now + dur;
    b.facing = Math.atan2(dx, dz);
    this.dashes++;
    this.emit({ type: 'dashStart', x: b.fromX, z: b.fromZ, dx, dz });
  }

  private startJump(toX: number, toZ: number, now: number): void {
    const b = this.bird;
    b.vx = 0;
    b.vz = 0;
    b.action = 'jump';
    b.actionStartAt = now;
    b.actionT = 0;
    b.fromX = b.x;
    b.fromZ = b.z;
    b.toX = toX;
    b.toZ = toZ;
    b.actionEndAt = now + CONFIG.jumpDuration;
    b.jumpHeight = 0;
    const dx = toX - b.x;
    const dz = toZ - b.z;
    if (Math.hypot(dx, dz) > 0.01) b.facing = Math.atan2(dx, dz);
    this.jumps++;
    this.emit({ type: 'jumpStart', fromX: b.fromX, fromZ: b.fromZ, toX, toZ });
  }

  /** 被击中：打断当前动作，冷却从此刻起算 */
  private cancelAction(now: number): void {
    const b = this.bird;
    if (b.action === 'dash') {
      b.dashReadyAt = now + CONFIG.dashCooldown;
    } else if (b.action === 'jump') {
      b.jumpReadyAt = now + CONFIG.jumpCooldown;
    }
    b.action = 'ground';
    b.actionT = 0;
    b.jumpHeight = 0;
    b.vx = 0;
    b.vz = 0;
    this.dashBuffer = null;
    this.jumpBuffer = null;
  }

  // ──────────────────────────────────────────────────────────
  // 攻击
  // ──────────────────────────────────────────────────────────
  private isInZone(a: AttackState, x: number, z: number): boolean {
    return inAttackZone(a, x, z);
  }

  private isSafeFromHazards(x: number, z: number, margin: number): boolean {
    for (const a of this.attacks) {
      if (a.resolved) continue;
      if (a.kind === 'slow') {
        if (dist(x, z, a.x, a.z) <= CONFIG.slowRadius + margin) return false;
      } else {
        if (
          distPointSegment(x, z, CONFIG.forkAnchor.x, CONFIG.forkAnchor.z, a.x, a.z) <=
          CONFIG.fastHalfWidth + margin
        ) {
          return false;
        }
      }
    }
    return true;
  }

  private isForcedSwitch(kind: AttackKind): boolean {
    return this.lastKind === kind && this.consecCount >= CONFIG.maxSameKindInRow;
  }

  private schedule(now: number): void {
    const b = this.bird;

    // 0) 双刀合击（P1，默认关闭）：慢刀起手 0.40s 后起快刀（同一时刻先做安全侧检查，失败则只保留慢刀单刀）
    if (this.pendingCombo && now >= this.pendingCombo.fastAt - EPS) {
      const pc = this.pendingCombo;
      this.pendingCombo = null;
      if (now < CONFIG.stopAttackAt - EPS) this.tryStartComboFast(pc, now);
    }

    // 1) 前 10 秒脚本化教学（4 刀：慢 2.2 / 快 5.2 / 慢 8.0 / 过渡快 10.5）
    //    10.5 秒的过渡快刀按 S1 的前摇 0.72 秒执行（stageAt(10.5) === S1）
    if (this.scriptIdx < CONFIG.script.length && now < CONFIG.stopAttackAt - EPS) {
      const item = CONFIG.script[this.scriptIdx];
      if (now >= item.time - EPS && b.invuln <= 0) {
        this.startAttack(item.kind, stageAt(now), now);
        this.scriptIdx++;
      }
    }

    // 2) 12.2 秒起按当前阶段 S1–S5 随机
    if (this.scriptIdx >= CONFIG.script.length && now >= CONFIG.randomStartAt - EPS) {
      if (
        now < CONFIG.stopAttackAt - EPS &&
        now >= this.nextAttackTime - EPS &&
        b.invuln <= 0 &&
        this.attacks.length === 0 &&
        !this.pendingCombo
      ) {
        const st = stageAt(now);
        // 双刀合击（P1，默认关闭）：S3 起解锁、30s 起、合击冷却 12/9/7s、须在 59.8s 前落完
        if (this.comboReady(st, now)) {
          if (this.tryStartDoubleCombo(st, now)) return;
        }
        const kinds: AttackKind[] = ['fast', 'slow'];
        const ready = kinds.filter(
          (k) => this.handReadyAt[k] <= now + EPS && !this.isForcedSwitch(k),
        );
        if (ready.length > 0) {
          let kind: AttackKind;
          if (ready.length === 2) {
            // 快慢交替：优先另一只手
            kind = this.lastKind === 'fast' ? 'slow' : 'fast';
          } else {
            kind = ready[0];
          }
          this.startAttack(kind, st, now);
        }
      }
    }
  }

  // ── 双刀合击（P1，默认关闭；CONFIG.combo.enabled = true 时启用）──────────
  private comboReady(st: StageSpec, now: number): boolean {
    const C = CONFIG.combo;
    if (!C.enabled) return false;
    if (st.stage < C.minStage || st.comboCooldown === null) return false;
    if (now < C.unlockAt - EPS) return false;
    if (now < this.comboCooldownUntil - EPS) return false;
    if (now + C.slowWindup > C.mustFinishBy + EPS) return false;
    // 合击会重新起算双手冷却（落刀后 + 阶段冷却 + 0.5/0.3s），因此不要求起手前双手已就绪
    return true;
  }

  /** 偏移方向选择：向“更空的一侧”偏移 24 单位，且反方向仍留 ≥32 单位空间；两侧都不够返回 0 */
  private chooseComboOffsetDir(x: number): 1 | -1 | 0 {
    const C = CONFIG.combo;
    const f = CONFIG.forage;
    const spaceRight = f.maxX - x;
    const spaceLeft = x - f.minX;
    const canRight = x + C.fastOffset <= f.maxX + EPS && spaceLeft >= C.oppositeMinSpace - EPS;
    const canLeft = x - C.fastOffset >= f.minX - EPS && spaceRight >= C.oppositeMinSpace - EPS;
    if (canRight && canLeft) return spaceRight >= spaceLeft ? 1 : -1;
    if (canRight) return 1;
    if (canLeft) return -1;
    return 0;
  }

  /** 慢刀起手：慢刀锁小鸟当前位置（前摇固定 1.30s），并登记 0.40s 后的快刀起手 */
  private tryStartDoubleCombo(st: StageSpec, now: number): boolean {
    const C = CONFIG.combo;
    const b = this.bird;
    if (this.chooseComboOffsetDir(b.x) === 0) return false; // 两侧空间都不够 → 放弃合击，回落普通单刀
    this.comboCooldownUntil = now + (st.comboCooldown ?? 0);
    this.pendingCombo = { fastAt: now + C.fastDelay, slowX: b.x, slowZ: b.z, stage: st };
    // 合击起手后 1.75 秒（1.30 落刀 + 0.45）才可再起普通刀
    this.startAttack('slow', st, now, {
      windup: C.slowWindup,
      x: b.x,
      z: b.z,
      combo: 'slow',
      cooldownAdd: C.postSlowCooldownAdd,
      nextAttackAfter: C.nextAttackAfter,
    });
    return true;
  }

  /**
   * 0.40s 后的快刀起手：快刀落点 = 小鸟当前位置向“更空的一侧”偏移 24；
   * 安全侧检查：以小鸟当前位置为圆心采样 16 个方向 × 26 单位，必须存在一点同时在红圈外、橙线外、
   * 且小鸟能在 0.95s 内到达（26/48 + 起步 ≈ 0.62s ≤ 0.95s，只需在觅食区内）。失败则放弃快刀（只留慢刀单刀）。
   */
  private tryStartComboFast(pc: { fastAt: number; slowX: number; slowZ: number; stage: StageSpec }, now: number): boolean {
    const C = CONFIG.combo;
    const b = this.bird;
    const f = CONFIG.forage;
    const dir = this.chooseComboOffsetDir(b.x);
    if (dir === 0) return false;
    const fastX = clamp(b.x + dir * C.fastOffset, f.minX, f.maxX);
    const fastZ = clamp(b.z, f.minZ, f.maxZ);
    // 安全侧检查
    const reachTime = C.safetySampleDist / CONFIG.runSpeed + CONFIG.runSpeed / CONFIG.runAccel;
    let safe = false;
    for (let i = 0; i < C.safetySampleDirs; i++) {
      const ang = (i / C.safetySampleDirs) * Math.PI * 2;
      const px = b.x + Math.cos(ang) * C.safetySampleDist;
      const pz = b.z + Math.sin(ang) * C.safetySampleDist;
      if (px < f.minX || px > f.maxX || pz < f.minZ || pz > f.maxZ) continue;
      if (dist(px, pz, pc.slowX, pc.slowZ) <= CONFIG.slowRadius + 2) continue;
      if (distPointSegment(px, pz, CONFIG.forkAnchor.x, CONFIG.forkAnchor.z, fastX, fastZ) <= CONFIG.fastHalfWidth + 2) continue;
      if (reachTime > C.safetyReachTime) continue;
      safe = true;
      break;
    }
    if (!safe) return false;
    this.comboCount++;
    this.startAttack('fast', pc.stage, now, {
      windup: C.fastWindup,
      x: fastX,
      z: fastZ,
      combo: 'fast',
      cooldownAdd: C.postFastCooldownAdd,
      keepNextAttack: true,
    });
    return true;
  }

  private startAttack(
    kind: AttackKind,
    st: StageSpec,
    now: number,
    opts: {
      windup?: number;
      x?: number;
      z?: number;
      combo?: 'slow' | 'fast' | null;
      cooldownAdd?: number;
      nextAttackAfter?: number;
      keepNextAttack?: boolean;
    } = {},
  ): AttackState {
    const b = this.bird;
    const windup = opts.windup ?? (kind === 'fast' ? st.fastWindup : st.slowWindup);
    const impactAt = now + windup;
    this.kindCount[kind]++;
    const a: AttackState = {
      id: ++this.attackSeq,
      kind,
      x: opts.x ?? b.x, // 起手瞬间锁定，之后不追踪
      z: opts.z ?? b.z,
      startAt: now,
      windup,
      impactAt,
      stage: st.stage,
      combo: opts.combo ?? null,
      kindIndex: this.kindCount[kind],
      resolved: false,
    };
    this.attacks.push(a);
    this.handReadyAt[kind] =
      impactAt + (kind === 'fast' ? st.fastCooldown : st.slowCooldown) + (opts.cooldownAdd ?? 0);
    if (opts.nextAttackAfter !== undefined) {
      this.nextAttackTime = now + opts.nextAttackAfter;
    } else if (!opts.keepNextAttack) {
      this.nextAttackTime = Math.max(now + st.attackInterval, now + windup + 0.15);
    }
    this.attackCount++;
    if (kind === 'fast') this.fastCount++;
    else this.slowCount++;
    if (this.lastKind === kind) this.consecCount++;
    else {
      this.lastKind = kind;
      this.consecCount = 1;
    }
    this.attackLog.push({
      kind,
      startAt: a.startAt,
      impactAt: a.impactAt,
      x: a.x,
      z: a.z,
      windup: a.windup,
      stage: a.stage,
      combo: a.combo !== null,
    });
    this.emit({ type: 'attackStart', attack: a, label: this.kindCount[kind] <= 3 });
    return a;
  }

  private resolveImpacts(now: number): void {
    if (this.attacks.length === 0) return;
    let anyResolved = false;
    for (const a of this.attacks) {
      if (a.resolved) continue;
      if (now >= a.impactAt - EPS) {
        this.resolveAttack(a, now);
        anyResolved = true;
        if (this.state === 'ended') break;
      }
    }
    if (anyResolved) {
      this.attacks = this.attacks.filter((a) => !a.resolved);
    }
  }

  private resolveAttack(a: AttackState, now: number): void {
    a.resolved = true;
    const b = this.bird;
    const inZone = this.isInZone(a, b.x, b.z);
    let result: 'miss' | 'hit' | 'shield' | 'jumpOver' = 'miss';
    let cleanDodge = false;

    if (b.invuln > 0) {
      // 无敌期：不受伤，也不算干净躲避
      result = 'miss';
    } else if (a.kind === 'fast' && this.isAirborne) {
      // 扑跃空中免快刀（唯一豁免）
      cleanDodge = true;
      if (inZone) {
        result = 'jumpOver';
        this.jumpOvers++;
      }
    } else if (inZone) {
      if (b.shield > 0) {
        b.shield = 0;
        b.invuln = CONFIG.invulnAfterShield;
        this.cancelAction(now);
        b.dodgeStreak = 0;
        result = 'shield';
        this.emit({ type: 'shieldBlock', x: b.x, z: b.z });
      } else {
        b.hearts -= 1;
        b.invuln = CONFIG.invulnAfterHit;
        this.cancelAction(now);
        b.combo = 0;
        b.dodgeStreak = 0;
        b.hitCount++;
        b.lastHitAt = now;
        this.hits++;
        // 当前食物立刻消失，0.8 秒后刷新
        this.hitLost = true;
        if (this.food) {
          const f = this.food;
          this.food = null;
          const log = this.foodLog[this.foodLog.length - 1];
          if (log && log.type === f.type && log.destroyedAt === undefined) log.destroyedAt = now;
          this.emit({ type: 'foodDestroyed', food: f });
        }
        this.nextFoodAt = now + CONFIG.food.hitRespawn;
        result = 'hit';
        this.emit({ type: 'hit', kind: a.kind, heartsLeft: b.hearts, x: b.x, z: b.z });
      }
    } else {
      cleanDodge = true;
    }

    if (cleanDodge) {
      b.dodgeStreak++;
      this.cleanDodges++;
      if (b.dodgeStreak >= CONFIG.dodgeRewardEvery) {
        const pts = Math.floor(CONFIG.dodgeRewardBase * this.multiplier + 1e-9);
        this.dodgeBonus += pts;
        b.dodgeStreak = 0;
        this.emit({ type: 'dodgeReward', points: pts, streak: CONFIG.dodgeRewardEvery });
      }
    }

    // 回填对应日志（按 impactAt 匹配最近一条未记结果的）
    for (let i = this.attackLog.length - 1; i >= 0; i--) {
      const l = this.attackLog[i];
      if (l.result === undefined && Math.abs(l.impactAt - a.impactAt) < 1e-6 && l.kind === a.kind) {
        l.result = result;
        break;
      }
    }
    this.emit({ type: 'attackImpact', attack: a, result, x: b.x, z: b.z, cleanDodge });

    if (b.hearts <= 0) {
      this.endRun('fail');
    }
  }

  // ──────────────────────────────────────────────────────────
  // 食物
  // ──────────────────────────────────────────────────────────
  private updateFood(now: number): void {
    const f = this.food;
    if (f) {
      if (f.state === 'falling' && now >= f.landAt - EPS) {
        f.state = 'active';
        if (f.type === 'golden') f.expiresAt = now + CONFIG.food.goldenLife;
        this.emit({ type: 'foodLanded', food: f });
      }
      if (f.state === 'active') {
        if (now >= f.expiresAt - EPS) {
          this.food = null;
          const log = this.foodLog[this.foodLog.length - 1];
          if (log && log.type === f.type && log.expiredAt === undefined && log.eatenAt === undefined) {
            log.expiredAt = now;
          }
          this.nextFoodAt = now + CONFIG.food.goldenAfterExpire;
          this.emit({ type: 'foodExpire', food: f });
        } else if (this.bird.action === 'ground') {
          // 拾取在攻击结算之后（同帧先判攻击）；冲刺/扑跃只在落地这一帧判定一次
          if (dist(this.bird.x, this.bird.z, f.x, f.z) <= CONFIG.eatRadius + EPS) {
            const via: 'run' | 'dash' | 'jump' =
              this.landedVia && Math.abs(now - this.landedAt) < EPS ? this.landedVia : 'run';
            this.eatFood(now, via);
          }
        }
      }
    } else if (now >= this.nextFoodAt - EPS && now < CONFIG.stopFoodAt - EPS) {
      this.spawnFood(now);
    }
    if (this.landedVia && Math.abs(now - this.landedAt) >= EPS) this.landedVia = null;
  }

  private findFoodPos(): { x: number; z: number } | null {
    const f = CONFIG.food;
    if (this.foodIndex === 0) {
      // 教学第一份：固定左前方，距出生点 22.6 单位
      return { x: f.firstPos.x, z: f.firstPos.z };
    }
    for (let i = 0; i < f.maxRandomTries; i++) {
      const x = this.rng.range(f.spawnMinX, f.spawnMaxX);
      const z = this.rng.range(f.spawnMinZ, f.spawnMaxZ);
      if (dist(x, z, this.bird.x, this.bird.z) < f.minDistToBird) continue;
      if (!this.isSafeFromHazards(x, z, f.hazardMargin)) continue;
      return { x, z };
    }
    return null;
  }

  /** 兜底网格搜索：绝不落在危险区内（先保 10 单位安全边，再逐步放宽到 1 单位） */
  private findFoodPosFallback(): { x: number; z: number } {
    const f = CONFIG.food;
    const margins = [f.hazardMargin, 6, 3, 1];
    const valid: { x: number; z: number; d: number }[] = [];
    for (const margin of margins) {
      valid.length = 0;
      for (let x = f.spawnMinX; x <= f.spawnMaxX + 1e-6; x += 2) {
        for (let z = f.spawnMinZ; z <= f.spawnMaxZ + 1e-6; z += 2) {
          if (!this.isSafeFromHazards(x, z, margin)) continue;
          valid.push({ x, z, d: dist(x, z, this.bird.x, this.bird.z) });
        }
      }
      if (valid.length > 0) {
        const far = valid.filter((p) => p.d >= f.minDistToBird);
        const pool = far.length > 0 ? far : valid;
        const p = this.rng.pick(pool);
        return { x: p.x, z: p.z };
      }
    }
    // 理论上不会到这里；退化到远离危险区中心的对角
    return { x: f.spawnMinX, z: f.spawnMinZ };
  }

  private spawnFood(now: number): void {
    const f = CONFIG.food;
    let pos = this.findFoodPos();
    if (!pos) {
      this.foodRetryCount++;
      if (this.foodRetryCount <= f.maxRetryBursts) {
        this.nextFoodAt = now + f.retryDelay;
        return;
      }
      pos = this.findFoodPosFallback();
      this.foodFallbackCount++;
    }
    this.foodRetryCount = 0;
    const type = this.pickFoodType(now);
    const food: FoodState = {
      id: ++this.foodSeq,
      type,
      x: pos.x,
      z: pos.z,
      state: 'falling',
      spawnAt: now,
      landAt: now + f.fallTime,
      expiresAt: Infinity,
    };
    this.food = food;
    this.foodIndex++;
    this.spawnedByType[type]++;
    if (type === 'golden') this.goldenCount++;
    if (this.lastSpawnType === type) this.spawnRepeat++;
    else {
      this.lastSpawnType = type;
      this.spawnRepeat = 1;
    }
    this.hitLost = false;
    this.foodLog.push({ type, spawnAt: now });
    this.emit({ type: 'foodSpawn', food, golden: type === 'golden' });
  }

  /** 食物轮换与保底（§6.2，MVP 4 种） */
  private pickFoodType(now: number): FoodType {
    const f = CONFIG.food;
    // 前 3 份固定：面包屑 → 饼干屑 → 米粒
    if (this.foodIndex < 3) return FOOD_ORDER[this.foodIndex];

    const goldenAllowed = now >= f.goldenEarliest - EPS && this.goldenCount < f.goldenMaxPerRun;
    const allowed = FOOD_ORDER.filter((t) => t !== 'golden' || goldenAllowed);
    const weighted = (pool: FoodType[]): FoodType => {
      if (pool.length === 0) return this.rng.pick(allowed);
      let sum = 0;
      for (const t of pool) sum += FOOD_DEFS[t].weight;
      let r = this.rng.next() * sum;
      for (const t of pool) {
        r -= FOOD_DEFS[t].weight;
        if (r <= 0) return t;
      }
      return pool[pool.length - 1];
    };

    // 2. 金蛋糕保底：≥50 秒且本局还没刷出过 → 下一份强制金蛋糕
    if (now >= f.goldenGuaranteeAt - EPS && this.goldenCount === 0 && goldenAllowed) {
      return 'golden';
    }
    // 3. 新口味保底：sinceNew >= 3 且还有没吃过的（金蛋糕受时间闸限制）
    if (this.sinceNew >= f.sinceNewThreshold) {
      const pool = allowed.filter((t) => !this.seen.has(t));
      if (pool.length > 0) return weighted(pool);
    }
    // 4. 稀有保底：sinceRare >= 5 → 稀有及以上（MVP 中仅金蛋糕）
    if (this.sinceRare >= f.sinceRareThreshold) {
      const pool = allowed.filter((t) => FOOD_DEFS[t].rare);
      if (pool.length > 0) return weighted(pool);
    }
    // 5. 不三连（吃到序列 + 刷出序列双重护栏）
    const excluded = new Set<FoodType>();
    if (this.repeatCount >= f.noThreepeat && this.lastType) excluded.add(this.lastType);
    if (this.spawnRepeat >= f.noThreepeat && this.lastSpawnType) excluded.add(this.lastSpawnType);
    if (excluded.size > 0) {
      const pool = allowed.filter((t) => !excluded.has(t));
      if (pool.length > 0) return weighted(pool);
    }
    // 6. 被击中后的补偿：优先 eatCount 最少的类型（没吃过的 eatCount=0 优先）
    if (this.hitLost) {
      let minEat = Infinity;
      for (const t of allowed) minEat = Math.min(minEat, this.eatCount[t]);
      const pool = allowed.filter((t) => this.eatCount[t] === minEat);
      if (pool.length > 0) return weighted(pool);
    }
    // 7. 基础权重
    return weighted(allowed);
  }

  private eatFood(now: number, via: 'run' | 'dash' | 'jump'): void {
    const f = this.food;
    if (!f || f.state !== 'active') return;
    const b = this.bird;
    const def = FOOD_DEFS[f.type];
    const comboBefore = b.combo;
    const mult = this.multiplier;
    const points = Math.floor(def.baseScore * mult + 1e-9);
    const isNew = !this.seen.has(f.type);

    this.foodScore += points;
    this.eaten++;
    this.eatCount[f.type]++;

    // 轮换状态（只在吃到时更新）
    this.seen.add(f.type);
    if (isNew) this.sinceNew = 0;
    else this.sinceNew++;
    if (def.rare) this.sinceRare = 0;
    else this.sinceRare++;
    if (this.lastType === f.type) this.repeatCount++;
    else {
      this.lastType = f.type;
      this.repeatCount = 1;
    }

    // 连击：先按当前倍率算分，再 +1（到 15 后不再增加，倍率锁定 ×2.5）
    const prevCombo = b.combo;
    b.combo = Math.min(b.combo + 1, CONFIG.comboMax);
    const comboIncreased = b.combo !== prevCombo;
    if (b.combo > b.maxCombo) b.maxCombo = b.combo;

    const log = this.foodLog[this.foodLog.length - 1];
    if (log && log.eatenAt === undefined && log.type === f.type) log.eatenAt = now;

    this.food = null;
    this.nextFoodAt = now + stageAt(now).foodRespawn;

    this.emit({
      type: 'eat',
      food: f.type,
      name: def.name,
      points,
      x: f.x,
      z: f.z,
      comboBefore,
      mult,
      isNew,
      via,
    });

    if (comboIncreased && (b.combo === 5 || b.combo === 10 || b.combo === 15)) {
      this.emit({ type: 'comboMilestone', combo: b.combo, mult: this.multiplier });
    }

    // 全口味奖励（MVP 4 种 +100）
    if (!this.allFlavorAwarded && this.seen.size >= FOOD_ORDER.length) {
      this.allFlavorAwarded = true;
      this.allFlavorBonus = CONFIG.allFlavorBonus;
      this.emit({ type: 'allFlavors', bonus: CONFIG.allFlavorBonus });
    }
  }

  // ──────────────────────────────────────────────────────────
  // 结束
  // ──────────────────────────────────────────────────────────
  endRun(reason: RunEndReason): void {
    if (this.state === 'ended') return;
    this.state = 'ended';
    if (reason === 'timeup') {
      this.elapsed = CONFIG.duration;
      this.tableBonus = Math.max(0, this.bird.hearts) * CONFIG.tableBonusPerHeart;
    }
    this.bird.moving = false;
    this.moveMag = 0;
    this.paused = false;

    const result: RunResult = {
      reason,
      duration: this.elapsed,
      foodScore: this.foodScore,
      dodgeBonus: this.dodgeBonus,
      allFlavorBonus: this.allFlavorBonus,
      tableBonus: this.tableBonus,
      total: this.score,
      eaten: this.eaten,
      flavors: this.seen.size,
      flavorsTotal: FOOD_ORDER.length,
      maxCombo: this.bird.maxCombo,
      hits: this.hits,
      cleanDodges: this.cleanDodges,
      jumpOvers: this.jumpOvers,
      dashes: this.dashes,
      jumps: this.jumps,
      heartsLeft: Math.max(0, this.bird.hearts),
      eatenByType: { ...this.eatCount },
      spawnedByType: { ...this.spawnedByType },
      goldenSpawned: this.goldenCount,
      attackCount: this.attackCount,
      slowCount: this.slowCount,
      fastCount: this.fastCount,
      comboCount: this.comboCount,
    };
    this.result = result;
    this.emit({ type: 'end', reason, result });
  }
}

export { STAGES };
