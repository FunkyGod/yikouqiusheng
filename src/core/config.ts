/**
 * 《一口求生》数值表 —— 全部来自 docs/game-design.md v0.4 §9（MVP 范围）。
 * v0.4：原 P0–P3 四段废弃，改为 S0–S5 六段难度递进（每 10 秒一档，S5 = 50–58.5s）。
 * 逻辑层（core/）不依赖 DOM / Three.js，可在 Node 中做无头模拟与验收测试。
 */

export type StageIdx = 0 | 1 | 2 | 3 | 4 | 5;
export type HandKind = 'slow' | 'fast';

export interface StageSpec {
  /** 难度阶段 S0–S5（注意：P1/P2 是开发优先级，不要与阶段混用） */
  stage: StageIdx;
  startAt: number;
  endAt: number;
  fastWindup: number;
  slowWindup: number;
  /** 普通攻击间隔（起手到起手最小时间） */
  attackInterval: number;
  fastCooldown: number;
  slowCooldown: number;
  /** 吃后食物刷新延迟 */
  foodRespawn: number;
  /** 双刀合击冷却（秒）；S0–S2 未解锁为 null */
  comboCooldown: number | null;
}

/** §9.5 60 秒阶段表（程序表） */
export const STAGES: StageSpec[] = [
  { stage: 0, startAt: 0, endAt: 10, fastWindup: 0.75, slowWindup: 1.40, attackInterval: 1.90, fastCooldown: 1.20, slowCooldown: 2.40, foodRespawn: 0.70, comboCooldown: null },
  { stage: 1, startAt: 10, endAt: 20, fastWindup: 0.72, slowWindup: 1.36, attackInterval: 1.70, fastCooldown: 1.05, slowCooldown: 2.10, foodRespawn: 0.65, comboCooldown: null },
  { stage: 2, startAt: 20, endAt: 30, fastWindup: 0.68, slowWindup: 1.30, attackInterval: 1.55, fastCooldown: 0.95, slowCooldown: 1.90, foodRespawn: 0.60, comboCooldown: null },
  { stage: 3, startAt: 30, endAt: 40, fastWindup: 0.64, slowWindup: 1.24, attackInterval: 1.40, fastCooldown: 0.85, slowCooldown: 1.75, foodRespawn: 0.55, comboCooldown: 12 },
  { stage: 4, startAt: 40, endAt: 50, fastWindup: 0.60, slowWindup: 1.18, attackInterval: 1.25, fastCooldown: 0.80, slowCooldown: 1.60, foodRespawn: 0.55, comboCooldown: 9 },
  { stage: 5, startAt: 50, endAt: 58.5, fastWindup: 0.55, slowWindup: 1.10, attackInterval: 1.00, fastCooldown: 0.75, slowCooldown: 1.50, foodRespawn: 0.55, comboCooldown: 7 },
];

export function stageAt(elapsed: number): StageSpec {
  if (elapsed < 10) return STAGES[0];
  if (elapsed < 20) return STAGES[1];
  if (elapsed < 30) return STAGES[2];
  if (elapsed < 40) return STAGES[3];
  if (elapsed < 50) return STAGES[4];
  return STAGES[5];
}

export const CONFIG = {
  // ── 时间轴 ──────────────────────────────────────────────
  duration: 60.0,
  stopAttackAt: 58.5,
  stopFoodAt: 57.5,
  /** 12.2 秒起按 S1 随机出刀（§4.5.2） */
  randomStartAt: 12.2,
  /** 前 10 秒脚本化教学（§4.5.2）；10.5 秒过渡快刀使用 S1 的 0.72 秒前摇 */
  script: [
    { time: 2.2, kind: 'slow' as HandKind },
    { time: 5.2, kind: 'fast' as HandKind },
    { time: 8.0, kind: 'slow' as HandKind },
    { time: 10.5, kind: 'fast' as HandKind },
  ],

  // ── 桌面世界坐标（x 左→右 0–100，z 人类→镜头 0–100）────────
  forage: { minX: 10, maxX: 90, minZ: 8, maxZ: 90 },
  birdSpawn: { x: 50, z: 78 },
  forkAnchor: { x: 64, z: 0 },

  // ── 小鸟移动（§9.2）────────────────────────────────────
  runSpeed: 48,
  runAccel: 600,
  runDecel: 800,
  dashDistance: 22,
  dashDuration: 0.18,
  dashCooldown: 2.2,
  jumpDistance: 18,
  jumpDuration: 0.35,
  jumpAirStart: 0.05,
  jumpAirEnd: 0.30,
  jumpCooldown: 3.5,
  jumpMinDistanceForTap: 4,
  inputBuffer: 0.10,
  eatRadius: 10,
  invulnAfterHit: 0.6,
  invulnAfterShield: 0.4,
  pauseGraceNoAttack: 1.0,
  pauseGraceInvuln: 0.5,

  // ── 攻击（§9.3）─────────────────────────────────────────
  slowRadius: 28,
  fastHalfWidth: 7,
  maxSameKindInRow: 2,
  slowImpactVisual: 0.10,
  fastImpactVisual: 0.06,

  /**
   * 双刀合击（优先级 P1；策划注明 MVP 范围未变，默认关闭）。
   * 参数与接口按 §4.5.4 / §9.5 预留；`enabled: true` 即可启用（逻辑与安全侧检查已实现，
   * 默认关闭时调度器完全不走合击分支，行为与 MVP 单刀完全一致）。
   * 注：合击的双臂同时起手动画属于 P1 表现层，当前 HumanRig 为单轨动作，启用后快刀起手动作会与慢刀合并显示。
   */
  combo: {
    enabled: false,
    /** 解锁时间（秒）与最低阶段 */
    unlockAt: 30,
    minStage: 3,
    /** 固定前摇：慢刀 1.30s；快刀在慢刀起手后 0.40s 起手、前摇 0.55s（落刀间隔 0.35s） */
    slowWindup: 1.30,
    fastWindup: 0.55,
    fastDelay: 0.40,
    /** 快刀落点向“更空的一侧”偏移 24 单位 */
    fastOffset: 24,
    /** 偏移方向的反方向至少保留 32 单位空间，否则放弃合击 */
    oppositeMinSpace: 32,
    /** 安全侧检查：16 个方向、距离 26 单位采样 */
    safetySampleDirs: 16,
    safetySampleDist: 26,
    /** 采样点须在小鸟以 48 单位/秒 0.95 秒内可到达的范围内 */
    safetyReachTime: 0.95,
    /** 合击后慢刀冷却 +0.5 秒、快刀冷却 +0.3 秒 */
    postSlowCooldownAdd: 0.5,
    postFastCooldownAdd: 0.3,
    /** 合击起手后 1.75 秒（= 1.30 + 0.45）才可再起普通刀 */
    nextAttackAfter: 1.75,
    /** 合击最晚 58.5 秒起手，且须在 59.8 秒前落完 */
    mustFinishBy: 59.8,
  },

  // ── 生命 / 得分（§9.4）──────────────────────────────────
  hearts: 3,
  comboStep: 0.1,
  comboMax: 15,
  dodgeRewardEvery: 3,
  dodgeRewardBase: 10,
  allFlavorBonus: 100,
  tableBonusPerHeart: 50,

  // ── 食物（MVP 4 种）──────────────────────────────────────
  food: {
    fallTime: 0.35,
    spawnMinX: 16,
    spawnMaxX: 84,
    spawnMinZ: 18,
    spawnMaxZ: 86,
    minDistToBird: 22,
    hazardMargin: 10,
    maxRandomTries: 10,
    maxRetryBursts: 3,
    retryDelay: 0.1,
    firstSpawnAt: 0.3,
    hitRespawn: 0.80,
    goldenLife: 4.5,
    goldenAfterExpire: 0.30,
    goldenEarliest: 12.0,
    goldenGuaranteeAt: 50.0,
    goldenMaxPerRun: 2,
    sinceNewThreshold: 3,
    sinceRareThreshold: 6,
    noThreepeat: 2,
    /** 教学用：第一份食物固定落点（距出生点 22.6 单位，左前方） */
    firstPos: { x: 34, z: 62 },
  },

  /** 触摸阈值（按屏宽 W 自适应，§5.2） */
  input: {
    deadzonePx: (w: number) => Math.max(8, 0.02 * w),
    fullSpeedPx: (w: number) => Math.max(32, 0.09 * w),
    dashRingPx: (w: number) => Math.max(48, 0.13 * w),
    tapMaxTime: 0.18,
    tapMaxMovePx: 14,
    edgeGuardFrac: 0.04,
    /** 轻点扑跃只允许落在觅食区（屏幕 y 44–88%） */
    forageScreenTop: 0.44,
    forageScreenBottom: 0.88,
  },
} as const;

/** 慢刀预警音：4 个基础版本（1.40/1.30/1.20/1.10s），按阶段前摇选最近版本并微调播放速率使“音高到顶=落刀” */
export const SLOW_WINDUP_AUDIO: { id: string; dur: number }[] = [
  { id: 'slow_windup_p0', dur: 1.4 },
  { id: 'slow_windup_p1', dur: 1.3 },
  { id: 'slow_windup_p2', dur: 1.2 },
  { id: 'slow_windup_p3', dur: 1.1 },
];

export function slowWindupAudioFor(windup: number): { id: string; rate: number } {
  let best = SLOW_WINDUP_AUDIO[0];
  for (const a of SLOW_WINDUP_AUDIO) {
    if (Math.abs(a.dur - windup) < Math.abs(best.dur - windup)) best = a;
  }
  return { id: best.id, rate: best.dur / windup };
}

/** BGM 四层时间轴（音频设计稿固定 0/10/25/45/58.5s，独立于玩法 S0–S5 阶段） */
export function bgmPhaseAt(elapsed: number): number {
  if (elapsed < 10) return 0;
  if (elapsed < 25) return 1;
  if (elapsed < 45) return 2;
  if (elapsed < 58.5) return 3;
  return 4;
}
