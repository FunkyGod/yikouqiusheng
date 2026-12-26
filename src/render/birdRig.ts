import * as THREE from 'three';
import type { ModelPack } from './assets';
import type { BirdViewState } from './bird';

const S_BIRD = 11.5;
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

/**
 * 团子（GLB 蒙皮模型 + 9 段烘焙动作）运行时控制器。
 * 逻辑坐标由 sim 决定；空中位移由 bird_air 片段承担，外层只移动桌面 x/z 与朝向。
 */
export class BirdRig {
  private holder = new THREE.Group();
  private mixer: THREE.AnimationMixer;
  private actions = new Map<string, THREE.AnimationAction>();
  private currentName = '';
  private shadow: THREE.Mesh;
  private bubble: THREE.Mesh;
  private yaw = 0;
  private peckT = 0;
  private runTime = 0;
  private endStartAt = -1;
  private wasEnded = false;
  private bodyWorld = new THREE.Vector3();
  private char: THREE.Object3D;

  constructor(scene: THREE.Scene, pack: ModelPack) {
    this.char = pack.tuanzi;
    this.holder.add(this.char);
    this.holder.scale.setScalar(S_BIRD);
    scene.add(this.holder);

    this.mixer = new THREE.AnimationMixer(this.char);
    for (const clip of pack.tuanziClips) {
      const a = this.mixer.clipAction(clip);
      a.loop = THREE.LoopOnce;
      a.clampWhenFinished = true;
      a.enabled = true;
      this.actions.set(clip.name, a);
    }
    this.applyClip('bird_idle', 0, true);

    // 桌面地影（独立于实时阴影，跳跃时缩小变淡）
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const g = c.getContext('2d')!;
    const grd = g.createRadialGradient(64, 64, 6, 64, 64, 62);
    grd.addColorStop(0, 'rgba(0,0,0,0.5)');
    grd.addColorStop(0.6, 'rgba(0,0,0,0.28)');
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 128);
    this.shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, 1.5),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }),
    );
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = 0.014;
    this.shadow.renderOrder = 3;
    scene.add(this.shadow);

    this.bubble = new THREE.Mesh(
      new THREE.SphereGeometry(0.8, 20, 14),
      new THREE.MeshStandardMaterial({
        color: 0xffb3d1,
        transparent: true,
        opacity: 0.3,
        roughness: 0.1,
        emissive: 0xff6fa8,
        emissiveIntensity: 0.35,
      }),
    );
    this.bubble.visible = false;
    this.bubble.castShadow = false;
    scene.add(this.bubble);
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

  reset(): void {
    this.peckT = 0;
    this.runTime = 0;
    this.endStartAt = -1;
    this.wasEnded = false;
    this.yaw = 0;
    this.holder.visible = true;
    this.bubble.visible = false;
    this.applyClip('bird_idle', 0, true);
  }

  peck(): void {
    this.peckT = 0.15;
  }

  onHit(): void {
    /* 由 sim 的 lastHitAt 驱动 bird_hit 片段 */
  }

  getBodyWorldPos(): THREE.Vector3 {
    return this.bodyWorld.clone();
  }

  update(
    dt: number,
    elapsed: number,
    s: BirdViewState,
    _foodWorld: THREE.Vector3 | null,
    ended: 'timeup' | 'fail' | null,
  ): void {
    const wx = (s.x - 50) / 10;
    const wz = (s.z - 50) / 10;
    this.holder.position.set(wx, 0, wz);
    this.shadow.position.set(wx, 0.014, wz);

    // 朝向：朝移动方向，但保留侧脸给镜头（限制 ±106°）
    let targetYaw = this.yaw;
    if (s.action === 'dash' || s.action === 'jump' || s.moving) targetYaw = s.facing;
    while (targetYaw - this.yaw > Math.PI) targetYaw -= Math.PI * 2;
    while (targetYaw - this.yaw < -Math.PI) targetYaw += Math.PI * 2;
    targetYaw = clamp(targetYaw, -1.85, 1.85);
    this.yaw += (targetYaw - this.yaw) * (1 - Math.exp(-dt * (s.action === 'dash' ? 30 : 13)));
    this.holder.rotation.y = this.yaw;

    if (this.peckT > 0) this.peckT = Math.max(0, this.peckT - dt);

    // 片段选择
    if (ended) {
      if (!this.wasEnded) {
        this.wasEnded = true;
        this.endStartAt = elapsed;
      }
      this.applyClip('bird_end', elapsed - this.endStartAt, false);
    } else {
      this.wasEnded = false;
      this.endStartAt = -1;
      const hitT = elapsed - s.lastHitAt;
      if (hitT >= 0 && hitT < 0.3) {
        this.applyClip('bird_hit', hitT, false);
      } else if (this.peckT > 0) {
        this.applyClip('bird_peck', 0.15 - this.peckT, false);
      } else if (s.action === 'dash') {
        this.applyClip('bird_dash', s.actionT, false);
      } else if (s.action === 'jump') {
        const t = s.actionT;
        if (t < 0.05) this.applyClip('bird_jump_up', t, false);
        else if (t < 0.3) this.applyClip('bird_air', t - 0.05, false);
        else this.applyClip('bird_land', t - 0.3, false);
      } else if (s.moving) {
        const speed = Math.hypot(s.vx, s.vz);
        this.runTime += dt * clamp(speed / 48, 0.55, 1.25);
        this.applyClip('bird_run', this.runTime, true);
      } else {
        this.applyClip('bird_idle', elapsed, true);
      }
    }

    // 地影：跳跃时缩小变淡
    const jumpH = s.action === 'jump' ? s.jumpHeight : 0;
    const sc = 1 - jumpH * 0.4;
    this.shadow.scale.setScalar(Math.max(0.45, sc));
    (this.shadow.material as THREE.MeshBasicMaterial).opacity = clamp(0.95 - jumpH * 0.45, 0.35, 0.95);

    // 受击无敌闪烁
    const flicker = s.invuln > 0 && s.invuln < 0.62 && s.lastHitAt > 0 && elapsed - s.lastHitAt < 0.62;
    this.holder.visible = flicker ? Math.floor(elapsed * 24) % 2 === 0 : true;

    // 护盾泡泡（P1 预留）
    this.bubble.visible = s.shield > 0;
    const jumpLift = s.action === 'jump' ? jumpH * 1.9 : 0;
    this.bodyWorld.set(wx, 0.5 + jumpLift, wz);
    if (s.shield > 0) this.bubble.position.copy(this.bodyWorld);
  }
}
