import * as THREE from 'three';
import type { AttackState } from '../core/types';
import { tableToWorld } from './scene';

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

interface ZoneVis {
  kind: 'slow' | 'fast';
  group: THREE.Group;
  materials: THREE.MeshBasicMaterial[];
  /** 慢刀：内圈收缩组 */
  inner?: THREE.Group;
  fill?: THREE.Mesh;
  /** 快刀：长度与锚点 */
  length?: number;
}

/**
 * 桌面危险区标记（标记 = 判定）：
 * - 慢刀：半径 28 单位（2.8 世界单位）红色粗虚线大圆 + 向内收缩的内圈
 * - 快刀：锚点 (64,0) → 落点，半宽 7 单位（0.7 世界单位）的橙色细长胶囊，出现时闪两下
 */
export class Markers {
  private vis = new Map<number, ZoneVis>();
  private root = new THREE.Group();

  constructor(private scene: THREE.Scene) {
    this.scene.add(this.root);
  }

  private mat(color: number, opacity: number): THREE.MeshBasicMaterial {
    return new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
  }

  private buildSlow(a: AttackState): ZoneVis {
    const group = new THREE.Group();
    const w = tableToWorld(a.x, a.z, 0.022);
    group.position.copy(w);
    const materials: THREE.MeshBasicMaterial[] = [];

    // 外圈填充（淡红）
    const fillMat = this.mat(0xe63946, 0.1);
    materials.push(fillMat);
    const fill = new THREE.Mesh(new THREE.CircleGeometry(2.8, 64), fillMat);
    fill.rotation.x = -Math.PI / 2;
    fill.renderOrder = 4;
    group.add(fill);

    // 粗虚线外圈
    const dashMat = this.mat(0xe63946, 0.98);
    materials.push(dashMat);
    const dashCount = 28;
    const dashGeo = new THREE.BoxGeometry(0.52, 0.012, 0.22);
    for (let i = 0; i < dashCount; i++) {
      const ang = (i / dashCount) * Math.PI * 2;
      const m = new THREE.Mesh(dashGeo, dashMat);
      m.position.set(Math.cos(ang) * 2.8, 0, Math.sin(ang) * 2.8);
      m.rotation.y = -ang + Math.PI / 2;
      m.renderOrder = 5;
      group.add(m);
    }
    // 外圈高亮细环（帮助在木桌上读边）
    const rimMat = this.mat(0xff8a8a, 0.5);
    materials.push(rimMat);
    const rim = new THREE.Mesh(new THREE.RingGeometry(2.83, 2.9, 64), rimMat);
    rim.rotation.x = -Math.PI / 2;
    rim.renderOrder = 4;
    group.add(rim);

    // 向内收缩的内圈
    const inner = new THREE.Group();
    const ringMat = this.mat(0xff6b6b, 0.95);
    materials.push(ringMat);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.0, 64), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.renderOrder = 6;
    inner.add(ring);
    const innerFillMat = this.mat(0xe63946, 0.16);
    materials.push(innerFillMat);
    const innerFill = new THREE.Mesh(new THREE.CircleGeometry(0.92, 48), innerFillMat);
    innerFill.rotation.x = -Math.PI / 2;
    innerFill.renderOrder = 5;
    inner.add(innerFill);
    inner.position.y = 0.004;
    group.add(inner);

    this.root.add(group);
    return { kind: 'slow', group, materials, inner, fill };
  }

  private buildFast(a: AttackState): ZoneVis {
    const group = new THREE.Group();
    const anchor = tableToWorld(64, 0, 0.024);
    const target = tableToWorld(a.x, a.z, 0.024);
    const dx = target.x - anchor.x;
    const dz = target.z - anchor.z;
    const len = Math.hypot(dx, dz);
    const angle = Math.atan2(dx, dz);
    group.position.copy(anchor);
    group.rotation.y = angle;
    const materials: THREE.MeshBasicMaterial[] = [];

    // 外缘亮边 + 内芯橙色
    const rimMat = this.mat(0xffe2b8, 0.95);
    materials.push(rimMat);
    const coreMat = this.mat(0xff9f1c, 0.96);
    materials.push(coreMat);

    const rimStrip = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.012, len), rimMat);
    rimStrip.position.set(0, 0, len / 2);
    rimStrip.renderOrder = 4;
    group.add(rimStrip);
    const coreStrip = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.014, len), coreMat);
    coreStrip.position.set(0, 0.002, len / 2);
    coreStrip.renderOrder = 5;
    group.add(coreStrip);

    for (const [zPos, isTarget] of [
      [0, false],
      [len, true],
    ] as const) {
      const rr = new THREE.Mesh(new THREE.CircleGeometry(0.81, 36), rimMat);
      rr.rotation.x = -Math.PI / 2;
      rr.position.set(0, 0, zPos);
      rr.renderOrder = 4;
      group.add(rr);
      const rc = new THREE.Mesh(new THREE.CircleGeometry(0.68, 36), coreMat);
      rc.rotation.x = -Math.PI / 2;
      rc.position.set(0, 0.002, zPos);
      rc.renderOrder = 5;
      group.add(rc);
      if (isTarget) {
        // 落点高亮圈
        const haloMat = this.mat(0xffc069, 0.85);
        materials.push(haloMat);
        const halo = new THREE.Mesh(new THREE.RingGeometry(0.86, 1.0, 36), haloMat);
        halo.rotation.x = -Math.PI / 2;
        halo.position.set(0, 0.004, zPos);
        halo.renderOrder = 6;
        group.add(halo);
      }
    }
    this.root.add(group);
    return { kind: 'fast', group, materials, length: len };
  }

  private disposeVis(v: ZoneVis): void {
    this.root.remove(v.group);
    v.group.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        const m = o as THREE.Mesh;
        m.geometry?.dispose?.();
      }
    });
    for (const m of v.materials) m.dispose();
  }

  /** 每帧同步：attacks 为未落刀的预警列表 */
  update(elapsed: number, attacks: AttackState[]): void {
    const activeIds = new Set<number>();
    for (const a of attacks) {
      if (a.resolved) continue;
      activeIds.add(a.id);
      let v = this.vis.get(a.id);
      if (!v) {
        v = a.kind === 'slow' ? this.buildSlow(a) : this.buildFast(a);
        this.vis.set(a.id, v);
        // 出现时的放大动画
        v.group.userData.bornAt = elapsed;
      }
      const u = clamp((elapsed - a.startAt) / Math.max(0.01, a.windup), 0, 1);
      const born = elapsed - (v.group.userData.bornAt as number);
      const appear = clamp(born / 0.12, 0, 1);
      if (a.kind === 'slow' && v.inner) {
        // 内圈从半径 28 收缩到 0（内圈收满即落刀）
        const r = Math.max(0.05, 2.8 * (1 - u));
        v.inner.scale.setScalar(r);
        const pulse = 0.82 + 0.18 * Math.sin(elapsed * 16);
        for (const m of v.materials) {
          if (m === v.materials[0]) m.opacity = 0.07 + 0.1 * u;
        }
        const ringMat = v.materials[1];
        ringMat.opacity = 0.98;
        const innerRingMat = v.materials[3];
        innerRingMat.opacity = 0.9 * pulse;
        const innerFillMat = v.materials[4];
        innerFillMat.opacity = 0.12 + 0.2 * u;
        // 出现动画：整体从 0.86 放大到 1
        const s = 0.86 + 0.14 * (1 - Math.pow(1 - appear, 2));
        v.group.scale.set(s, 1, s);
      } else if (a.kind === 'fast') {
        // 出现时快速闪两下
        const t = elapsed - a.startAt;
        let flash = 1;
        if (t < 0.22) {
          const phase = Math.floor(t / 0.055) % 2;
          flash = phase === 0 ? 1 : 0.28;
        }
        // 临落刀前轻微呼吸（不抖动）
        const breathe = 0.88 + 0.12 * Math.sin(elapsed * 14);
        v.materials[0].opacity = 0.95 * flash;
        v.materials[1].opacity = (0.82 + 0.16 * breathe) * flash;
        v.materials[2].opacity = 0.85 * breathe;
      }
    }
    for (const [id, v] of this.vis) {
      if (!activeIds.has(id)) {
        this.disposeVis(v);
        this.vis.delete(id);
      }
    }
  }

  clear(): void {
    for (const [, v] of this.vis) this.disposeVis(v);
    this.vis.clear();
  }
}
