export interface Vec2 {
  x: number;
  z: number;
}

export type FoodType = 'crumb' | 'biscuit' | 'rice' | 'golden';
export type AttackKind = 'slow' | 'fast';
export type BirdAction = 'ground' | 'dash' | 'jump';
export type RunEndReason = 'timeup' | 'fail';

export interface FoodDef {
  type: FoodType;
  name: string;
  baseScore: number;
  weight: number;
  rare: boolean;
  color: number;
}

export const FOOD_DEFS: Record<FoodType, FoodDef> = {
  crumb: { type: 'crumb', name: '面包屑', baseScore: 10, weight: 55, rare: false, color: 0xe8c98a },
  biscuit: { type: 'biscuit', name: '饼干屑', baseScore: 15, weight: 27, rare: false, color: 0xc98a3c },
  rice: { type: 'rice', name: '米粒', baseScore: 25, weight: 15, rare: false, color: 0xfffaf0 },
  golden: { type: 'golden', name: '金黄蛋糕屑', baseScore: 100, weight: 3, rare: true, color: 0xffd166 },
};

export const FOOD_ORDER: FoodType[] = ['crumb', 'biscuit', 'rice', 'golden'];

export interface AttackState {
  id: number;
  kind: AttackKind;
  /** 落点（起手瞬间锁定，之后不追踪） */
  x: number;
  z: number;
  startAt: number;
  windup: number;
  impactAt: number;
  /** 起手时所属难度阶段 S0–S5 */
  stage: number;
  /** 是否为双刀合击的一部分（P1；默认关闭时恒为 null） */
  combo: 'slow' | 'fast' | null;
  /** 该次攻击是第几次同类（用于前 3 次文字标签） */
  kindIndex: number;
  resolved: boolean;
}

export interface FoodState {
  id: number;
  type: FoodType;
  x: number;
  z: number;
  state: 'falling' | 'active';
  spawnAt: number;
  landAt: number;
  /** 金蛋糕过期时间（active 后 4.5 秒）；普通食物为 Infinity */
  expiresAt: number;
}

export interface BirdState {
  x: number;
  z: number;
  vx: number;
  vz: number;
  /** 朝向角度（弧度，0 = 朝 +z 镜头方向；渲染用） */
  facing: number;
  action: BirdAction;
  actionStartAt: number;
  /** 冲刺/扑跃结束时刻（elapsed 绝对值） */
  actionEndAt: number;
  actionT: number;
  dashDirX: number;
  dashDirZ: number;
  fromX: number;
  fromZ: number;
  toX: number;
  toZ: number;
  /** 0..1 跳跃高度因子（渲染用，起跳/落地为 0，最高点 1） */
  jumpHeight: number;
  invuln: number;
  dashReadyAt: number;
  jumpReadyAt: number;
  hearts: number;
  combo: number;
  maxCombo: number;
  dodgeStreak: number;
  shield: number;
  hitCount: number;
  /** 最近一次受击时间（渲染受击闪烁/硬直表现用） */
  lastHitAt: number;
  /** 本次移动是否处于有效拖动（渲染奔跑动画用） */
  moving: boolean;
}

export type SimEvent =
  | { type: 'attackStart'; attack: AttackState; label: boolean }
  | {
      type: 'attackImpact';
      attack: AttackState;
      result: 'miss' | 'hit' | 'shield' | 'jumpOver';
      x: number;
      z: number;
      cleanDodge: boolean;
    }
  | { type: 'dodgeReward'; points: number; streak: number }
  | { type: 'foodSpawn'; food: FoodState; golden: boolean }
  | { type: 'foodLanded'; food: FoodState }
  | { type: 'foodExpire'; food: FoodState }
  | { type: 'foodDestroyed'; food: FoodState }
  | {
      type: 'eat';
      food: FoodType;
      name: string;
      points: number;
      x: number;
      z: number;
      comboBefore: number;
      mult: number;
      isNew: boolean;
      via: 'run' | 'dash' | 'jump';
    }
  | { type: 'comboMilestone'; combo: number; mult: number }
  | { type: 'allFlavors'; bonus: number }
  | { type: 'hit'; kind: AttackKind; heartsLeft: number; x: number; z: number }
  | { type: 'shieldBlock'; x: number; z: number }
  | { type: 'dashStart'; x: number; z: number; dx: number; dz: number }
  | { type: 'dashEnd'; x: number; z: number }
  | { type: 'jumpStart'; fromX: number; fromZ: number; toX: number; toZ: number }
  | { type: 'jumpLand'; x: number; z: number }
  | { type: 'cooldownDeny'; kind: 'dash' | 'jump' }
  | { type: 'stage'; stage: number; prevStage: number }
  | { type: 'retract' } // 58.5 秒收刀
  | { type: 'end'; reason: RunEndReason; result: RunResult };

export interface RunResult {
  reason: RunEndReason;
  /** 实际对局时长（秒） */
  duration: number;
  foodScore: number;
  dodgeBonus: number;
  allFlavorBonus: number;
  tableBonus: number;
  total: number;
  eaten: number;
  flavors: number;
  flavorsTotal: number;
  maxCombo: number;
  hits: number;
  cleanDodges: number;
  jumpOvers: number;
  dashes: number;
  jumps: number;
  heartsLeft: number;
  eatenByType: Record<FoodType, number>;
  spawnedByType: Record<FoodType, number>;
  goldenSpawned: number;
  attackCount: number;
  slowCount: number;
  fastCount: number;
  /** 双刀合击触发次数（P1；默认关闭时为 0） */
  comboCount: number;
  isNewRecord?: boolean;
  prevBest?: number;
}
