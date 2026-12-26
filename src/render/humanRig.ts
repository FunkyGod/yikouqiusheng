import * as THREE from 'three';
import type { ModelPack } from './assets';
import { tableToWorld } from './scene';

/** 角色缩放：模型以米建模（1 单位 = 1m），1 世界单位 = 10cm → ×11 略放大以撑满竖屏构图 */
const S = 11;
/** 老周原点（腰部中轴）在桌面上的 z（世界坐标） */
const ROOT_Z = -6.2;
const STRIKE_DUR = { slow: 0.1, fast: 0.06 };
const HOLD_AFTER_STRIKE = 0.07;
const TOOL_MIN = 0.9;
const TOOL_MAX = 1.12;
/** 目标接触点高度（世界坐标 y） */
const CONTACT_Y = 0.12;

type RigState = 'idle' | 'windup' | 'strike' | 'hold' | 'recover' | 'react' | 'putaway';
type TierIdx = 0 | 1 | 2;

interface TierInfo {
  /** 该档烘焙落点距角色原点的深度（cm），来自 assets/anim/cast.json strikeDepthCm */
  depthCm: number;
  strikeClip: string;
  recoverClip: string;
  /** 烘焙落点帧：握点（根局部，米） */
  g: THREE.Vector3;
  /** 接触点在工具局部空间的坐标（米） */
  pLocal: THREE.Vector3;
  /** 工具相对角色根部的旋转（落点帧） */
  qTool: THREE.Quaternion;
}

interface StrikeSolution {
  tier: TierIdx;
  toolScale: number;
  rootX: number;
  rootY: number;
  rootZ: number;
  yaw: number;
  clip: string;
  recoverClip: string;
  recoverDur: number;
}

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const easeInOut = (t: number) => {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
};

/** 三档落点深度（cm）：近 / 中 / 远（cast.json → strikeDepthCm） */
const TIER_DEPTHS: Record<'slow' | 'fast', [number, number, number]> = {
  slow: [26, 42, 69],
  fast: [26, 47, 70],
};

/**
 * 老周（GLB 蒙皮模型 + 烘焙动作）运行时控制器。
 * - 待机/起手/落刀/收招/反应/收刀 使用美术交付的动作；起手速率按阶段前摇换算，末帧对齐落刀帧
 * - 任意落点：按“近/中/远”三档烘焙落点选择对应 strike/recover 片段（cleaver/fork × near/mid/far），
 *   再以 根部微调 + 朝向 + 工具纵向 0.90–1.12 倍伸长 精确解算，使刀尖/叉尖正好落在判定落点上
 */
export class HumanRig {
  private holder = new THREE.Group();
  private mixer: THREE.AnimationMixer;
  private actions = new Map<string, THREE.AnimationAction>();
  private currentName = '';
  private edgeNode: THREE.Object3D | null = null;
  private tipNode: THREE.Object3D | null = null;
  private toolSlow: THREE.Object3D;
  private toolFast: THREE.Object3D;
  private bones: Record<string, THREE.Bone> = {};
  private tiers: Record<'slow' | 'fast', [TierInfo, TierInfo, TierInfo]>;

  private state: RigState = 'idle';
  private kind: 'slow' | 'fast' = 'slow';
  private startAt = 0;
  private windupTotal = 1;
  private strikeStartAt = 0;
  private holdStartAt = 0;
  private recoverStartAt = 0;
  private reactStartAt = 0;
  private recoverDur = 0.3;
  private reactDur = 0.34;
  private putawayStartAt = 0;
  private lastElapsed = 0;
  private sol: StrikeSolution = {
    tier: 1,
    toolScale: 1,
    rootX: 0,
    rootY: 0,
    rootZ: ROOT_Z,
    yaw: 0,
    clip: 'cleaver_strike',
    recoverClip: 'cleaver_recover',
    recoverDur: 0.31,
  };
  private tmpV = new THREE.Vector3();
  private tmpQ = new THREE.Quaternion();

  constructor(scene: THREE.Scene, pack: ModelPack) {
    this.holder.add(pack.zhou);
    this.holder.position.set(0, 0, ROOT_Z);
    this.holder.scale.setScalar(S);
    scene.add(this.holder);

    const gripR = pack.zhou.getObjectByName('gripR');
    const gripL = pack.zhou.getObjectByName('gripL');
    this.toolSlow = pack.cleaver;
    this.toolFast = pack.fork;
    if (gripR) gripR.add(this.toolSlow);
    if (gripL) gripL.add(this.toolFast);
    this.edgeNode = pack.cleaver.getObjectByName('edge') || null;
    this.tipNode = pack.fork.getObjectByName('tip') || null;
    for (const n of ['upper_armR', 'forearmR', 'handR', 'gripR', 'upper_armL', 'forearmL', 'handL', 'gripL']) {
      const b = pack.zhou.getObjectByName(n);
      if (b && (b as THREE.Bone).isBone) this.bones[n] = b as THREE.Bone;
    }

    this.mixer = new THREE.AnimationMixer(pack.zhou);
    for (const clip of pack.zhouClips) {
      const a = this.mixer.clipAction(clip);
      a.loop = THREE.LoopOnce;
      a.clampWhenFinished = true;
      a.enabled = true;
      this.actions.set(clip.name, a);
    }
    this.tiers = {
      slow: this.buildTiers('slow', ['cleaver_strike_near', 'cleaver_strike', 'cleaver_strike_far']),
      fast: this.buildTiers('fast', ['fork_strike_near', 'fork_strike', 'fork_strike_far']),
    };
    this.holder.position.set(0, 0, ROOT_Z);
    this.holder.rotation.set(0, 0, 0);
    this.holder.scale.setScalar(S);
    this.applyClip('zhou_idle', 0, true);
  }

  private prefix(kind: 'slow' | 'fast'): string {
    return kind === 'slow' ? 'cleaver' : 'fork';
  }

  private clipDur(name: string): number {
    return this.actions.get(name)?.getClip().duration ?? 0.2;
  }

  private applyClip(name: string, time: number, loop = false): void {
    const next = this.actions.get(name);
    if (!next) return;
    if (this.currentName !== name) {
      const prev = this.actions.get(this.currentName);
      if (prev) prev.stop();
      next.reset();
      next.setEffectiveWeight(1);
      next.play();
      next.paused = true;
      this.currentName = name;
    }
    const dur = next.getClip().duration;
    next.time = loop ? ((time % dur) + dur) % dur : clamp(time, 0, dur);
    this.mixer.update(0);
  }

  /** 在加载时测量三档烘焙落点帧的握点/接触点（工具局部）与工具朝向，用于任意落点的精确解算 */
  private buildTiers(kind: 'slow' | 'fast', strikeClips: [string, string, string]): [TierInfo, TierInfo, TierInfo] {
    const tool = kind === 'slow' ? this.toolSlow : this.toolFast;
    const contact = kind === 'slow' ? this.edgeNode : this.tipNode;
    const grip = this.bones[`grip${kind === 'slow' ? 'R' : 'L'}`];
    const out: TierInfo[] = [];
    for (let i = 0; i < 3; i++) {
      const strikeClip = strikeClips[i];
      const recoverClip = strikeClip.replace('_strike', '_recover');
      let g = new THREE.Vector3();
      let pLocal = new THREE.Vector3(0, TIER_DEPTHS[kind][i] / 100, 0);
      let qTool = new THREE.Quaternion();
      if (contact && grip && this.actions.has(strikeClip)) {
        tool.scale.set(1, 1, 1);
        this.holder.position.set(0, 0, 0);
        this.holder.rotation.set(0, 0, 0);
        this.holder.scale.setScalar(S);
        this.applyClip(strikeClip, STRIKE_DUR[kind], false);
        this.holder.updateMatrixWorld(true);
        const gripW = grip.getWorldPosition(new THREE.Vector3());
        const contactW = contact.getWorldPosition(new THREE.Vector3());
        g = gripW.multiplyScalar(1 / S);
        pLocal = tool.worldToLocal(contactW.clone());
        qTool = tool.getWorldQuaternion(new THREE.Quaternion());
      }
      out.push({ depthCm: TIER_DEPTHS[kind][i], strikeClip, recoverClip, g, pLocal, qTool });
    }
    return out as [TierInfo, TierInfo, TierInfo];
  }

  // ── 与程序占位版一致的接口 ──────────────────────────────
  setWindup(
    kind: 'slow' | 'fast' | null,
    _u: number,
    targetTableX: number,
    targetTableZ: number,
    startAt?: number,
    windupTotal?: number,
  ): void {
    if (!kind || startAt === undefined || windupTotal === undefined) return;
    if (this.state === 'windup' && Math.abs(this.startAt - startAt) < 1e-6 && this.kind === kind) return;
    this.kind = kind;
    this.startAt = startAt;
    this.windupTotal = windupTotal;
    this.sol = this.solveStrike(kind, tableToWorld(targetTableX, targetTableZ, CONTACT_Y));
    this.state = 'windup';
    this.resetTools();
  }

  triggerImpact(_kind: 'slow' | 'fast', _tableX: number, _tableZ: number, _result: string): void {
    /* 落点已在起手时锁定并解算；判定与表现使用同一落点 */
  }

  setRetract(on: boolean): void {
    if (on) {
      if (this.state !== 'putaway') {
        this.state = 'putaway';
        this.putawayStartAt = this.lastElapsed;
        this.resetTools();
      }
    } else if (this.state === 'putaway') {
      this.state = 'idle';
    }
  }

  setMood(_mood: 'idle' | 'smug' | 'frown' | 'tired', _seconds: number): void {
    /* GLB 版表情由烘焙动作与 zhou_react 片段承担 */
  }

  setLookAtWorld(_v: THREE.Vector3): void {
    /* 眼神跟踪由烘焙待机动作承担（美术规范：运行时跟踪为后续项） */
  }

  private resetTools(): void {
    this.toolSlow.scale.set(1, 1, 1);
    this.toolFast.scale.set(1, 1, 1);
  }

  /** 接触点（相对角色根部的局部坐标，米）：g + qTool * (pLocal.x, s·pLocal.y, pLocal.z) */
  private contactLocal(t: TierInfo, s: number, out: THREE.Vector3): THREE.Vector3 {
    this.tmpV.set(t.pLocal.x, t.pLocal.y * s, t.pLocal.z).applyQuaternion(t.qTool);
    return out.copy(t.g).add(this.tmpV);
  }

  /**
   * 落点解算：在近/中/远三档中选择根部偏移最小的一档，求工具纵向伸长 s∈[0.90,1.12] 与根部位置/朝向，
   * 使接触点严格等于目标点（标记=判定=落点）。
   */
  private solveStrike(kind: 'slow' | 'fast', target: THREE.Vector3): StrikeSolution {
    const L = Math.hypot(target.x, target.z - ROOT_Z);
    const ux = target.x / L;
    const uz = (target.z - ROOT_Z) / L;
    const tiers = this.tiers[kind];
    const p = new THREE.Vector3();
    let best: StrikeSolution | null = null;
    for (let i = 0; i < 3; i++) {
      const t = tiers[i];
      const f = (s: number) => {
        this.contactLocal(t, s, p);
        return S * Math.hypot(p.x, p.z) - L;
      };
      const f0 = f(TOOL_MIN);
      const f1 = f(TOOL_MAX);
      let s: number;
      if (f0 * f1 <= 0) {
        // 二分求根：使根部偏移为 0
        let lo = TOOL_MIN;
        let hi = TOOL_MAX;
        for (let k = 0; k < 32; k++) {
          const mid = (lo + hi) / 2;
          if (f(mid) * f0 <= 0) hi = mid;
          else lo = mid;
        }
        s = (lo + hi) / 2;
      } else {
        s = Math.abs(f0) < Math.abs(f1) ? TOOL_MIN : TOOL_MAX;
      }
      const residual = f(s);
      this.contactLocal(t, s, p);
      const r = Math.hypot(p.x, p.z);
      const alpha = Math.atan2(p.x, p.z);
      const yaw = Math.atan2(ux, uz) - alpha;
      const recoverDur = Math.max(0.05, this.clipDur(t.recoverClip));
      const cand: StrikeSolution & { residual?: number } = {
        tier: i as TierIdx,
        toolScale: s,
        rootX: target.x - ux * (S * r),
        rootY: target.y - S * p.y,
        rootZ: target.z - uz * (S * r),
        yaw,
        clip: t.strikeClip,
        recoverClip: t.recoverClip,
        recoverDur,
        residual,
      };
      if (!best || Math.abs(residual) < Math.abs((best as any).residual ?? Infinity)) best = cand;
    }
    return best!;
  }

  update(dt: number, elapsed: number): void {
    this.lastElapsed = elapsed;
    if (this.state === 'putaway') {
      this.applyClip('zhou_put_away', elapsed - this.putawayStartAt, false);
      this.applyRoot(0, 0, 0, 1);
      return;
    }
    if (this.state !== 'idle') {
      for (let guard = 0; guard < 8; guard++) {
        if (this.state === 'windup') {
          const wd = Math.max(0.05, this.windupTotal - STRIKE_DUR[this.kind]);
          if (elapsed >= this.startAt + wd - 1e-9) {
            this.state = 'strike';
            this.strikeStartAt = this.startAt + wd;
            continue;
          }
          break;
        } else if (this.state === 'strike') {
          if (elapsed >= this.strikeStartAt + STRIKE_DUR[this.kind] - 1e-9) {
            this.state = 'hold';
            this.holdStartAt = this.strikeStartAt + STRIKE_DUR[this.kind];
            continue;
          }
          break;
        } else if (this.state === 'hold') {
          if (elapsed >= this.holdStartAt + HOLD_AFTER_STRIKE - 1e-9) {
            this.state = 'recover';
            this.recoverStartAt = this.holdStartAt + HOLD_AFTER_STRIKE;
            this.recoverDur = this.sol.recoverDur;
            continue;
          }
          break;
        } else if (this.state === 'recover') {
          if (elapsed >= this.recoverStartAt + this.recoverDur - 1e-9) {
            this.state = 'react';
            this.reactStartAt = this.recoverStartAt + this.recoverDur;
            this.reactDur = Math.max(0.05, this.clipDur('zhou_react'));
            continue;
          }
          break;
        } else if (this.state === 'react') {
          if (elapsed >= this.reactStartAt + this.reactDur - 1e-9) {
            this.state = 'idle';
            continue;
          }
          break;
        }
        break;
      }
    }

    const sol = this.sol;
    switch (this.state) {
      case 'idle':
        this.applyClip('zhou_idle', elapsed, true);
        this.resetTools();
        this.applyRoot(0, 0, 0, 1);
        break;
      case 'windup': {
        const wd = Math.max(0.05, this.windupTotal - STRIKE_DUR[this.kind]);
        const k = clamp((elapsed - this.startAt) / wd, 0, 1);
        const rate = this.clipDur(`${this.prefix(this.kind)}_windup`) / wd;
        this.applyClip(`${this.prefix(this.kind)}_windup`, (elapsed - this.startAt) * rate, false);
        // 起手阶段身体留在桌后，仅转向目标方向
        this.resetTools();
        this.applyRoot(0, easeInOut(k), 0, 1);
        break;
      }
      case 'strike': {
        const k = clamp((elapsed - this.strikeStartAt) / STRIKE_DUR[this.kind], 0, 1);
        const e = k * k;
        this.applyClip(sol.clip, elapsed - this.strikeStartAt, false);
        this.applyRoot(e, e, e, 1);
        break;
      }
      case 'hold':
        this.applyClip(sol.clip, STRIKE_DUR[this.kind], false);
        this.applyRoot(1, 1, 1, 1);
        break;
      case 'recover': {
        const k = clamp((elapsed - this.recoverStartAt) / this.recoverDur, 0, 1);
        const e = easeInOut(k);
        this.applyClip(sol.recoverClip, elapsed - this.recoverStartAt, false);
        this.applyRoot(1 - e, 1 - e, 1 - e, 1);
        break;
      }
      case 'react':
        this.applyClip('zhou_react', elapsed - this.reactStartAt, false);
        this.resetTools();
        this.applyRoot(0, 0, 0, 1);
        break;
      default:
        break;
    }
  }

  /** 根部/朝向/工具伸长按权重 w（0=基准位，1=落点解算位）混合 */
  private applyRoot(wPos: number, wYaw: number, wScale: number, _w: number): void {
    const sol = this.sol;
    this.holder.position.set(sol.rootX * wPos, sol.rootY * wPos, ROOT_Z + (sol.rootZ - ROOT_Z) * wPos);
    this.holder.rotation.set(0, sol.yaw * wYaw, 0);
    this.holder.scale.setScalar(S);
    const s = 1 + (sol.toolScale - 1) * wScale;
    const tool = this.kind === 'slow' ? this.toolSlow : this.toolFast;
    tool.scale.set(1, s, 1);
    this.holder.updateMatrixWorld(true);
  }
}
