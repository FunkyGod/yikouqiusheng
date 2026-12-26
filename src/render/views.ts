import type * as THREE from 'three';
import type { BirdViewState } from './bird';

/** 老周视图接口：GLB 蒙皮版（HumanRig）与程序占位版（Human）共用 */
export interface IHumanView {
  setWindup(
    kind: 'slow' | 'fast' | null,
    u: number,
    targetTableX: number,
    targetTableZ: number,
    startAt?: number,
    windupTotal?: number,
  ): void;
  triggerImpact(kind: 'slow' | 'fast', tableX: number, tableZ: number, result: string): void;
  setRetract(on: boolean): void;
  setMood(mood: 'idle' | 'smug' | 'frown' | 'tired', seconds: number): void;
  setLookAtWorld(v: THREE.Vector3): void;
  update(dt: number, elapsed: number): void;
}

/** 团子视图接口：GLB 蒙皮版（BirdRig）与程序占位版（BirdView）共用 */
export interface IBirdView {
  peck(): void;
  onHit(): void;
  reset(): void;
  getBodyWorldPos(): THREE.Vector3;
  update(
    dt: number,
    elapsed: number,
    s: BirdViewState,
    foodWorld: THREE.Vector3 | null,
    ended: 'timeup' | 'fail' | null,
  ): void;
}
