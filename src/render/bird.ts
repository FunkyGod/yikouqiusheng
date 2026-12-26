import * as THREE from 'three';

export interface BirdViewState {
  x: number;
  z: number;
  facing: number;
  action: 'ground' | 'dash' | 'jump';
  actionT: number;
  jumpHeight: number;
  invuln: number;
  lastHitAt: number;
  moving: boolean;
  vx: number;
  vz: number;
  shield: number;
}

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** 小鸟“团子”：圆滚滚的青色小麻雀，程序化骨骼/变形动画 */
export class BirdView {
  readonly root = new THREE.Group();
  private body = new THREE.Group();
  private wingL = new THREE.Group();
  private wingR = new THREE.Group();
  private eyes: THREE.Mesh[] = [];
  private pupils: THREE.Mesh[] = [];
  private eyeHl: THREE.Mesh[] = [];
  private feet: THREE.Mesh[] = [];
  private crest: THREE.Mesh[] = [];
  private shadow!: THREE.Mesh;
  private bubble!: THREE.Mesh;
  private materials: THREE.MeshStandardMaterial[] = [];
  private yaw = 0;
  private peckT = 0;
  private sit = 0;
  private blinkT = 0;
  private time = 0;
  private hitT = 99;
  private squash = 0;
  private bodyWorld = new THREE.Vector3();
  private starT = 0;
  private dashStretch = 0;
  private baseColors: { mat: THREE.MeshStandardMaterial; color: number }[] = [];

  constructor(private scene: THREE.Scene) {
    this.build();
    this.scene.add(this.root);
  }

  private mat(color: number, rough = 0.55): THREE.MeshStandardMaterial {
    const m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0.0 });
    this.materials.push(m);
    this.baseColors.push({ mat: m, color });
    return m;
  }

  private add(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    parent.add(m);
    return m;
  }

  private build(): void {
    const teal = this.mat(0x2ec4b6, 0.5);
    const tealLight = this.mat(0x62dccd, 0.5);
    const tealDark = this.mat(0x22a79b, 0.55);
    const cream = this.mat(0xfff3d6, 0.62);
    const orange = this.mat(0xff9f1c, 0.45);
    const white = this.mat(0xffffff, 0.25);
    const black = this.mat(0x161616, 0.2);
    const pink = this.mat(0xff9aa2, 0.7);

    this.body.position.set(0, 0.62, 0);
    this.root.add(this.body);

    // 身体
    const bodyMesh = this.add(this.body, new THREE.SphereGeometry(0.62, 28, 22), teal);
    bodyMesh.scale.set(1.0, 0.96, 0.96);
    // 奶油色肚皮（前半）
    const belly = this.add(this.body, new THREE.SphereGeometry(0.52, 24, 18), cream, 0, -0.07, 0.24);
    belly.scale.set(0.92, 0.9, 0.68);
    belly.castShadow = false;

    // 眼睛
    for (const sx of [-1, 1]) {
      const eye = this.add(this.body, new THREE.SphereGeometry(0.175, 16, 12), white, sx * 0.24, 0.09, 0.47);
      eye.scale.set(0.92, 1.08, 0.55);
      eye.castShadow = false;
      const pupil = this.add(this.body, new THREE.SphereGeometry(0.105, 12, 10), black, sx * 0.24, 0.09, 0.575);
      pupil.scale.set(1, 1.05, 0.5);
      pupil.castShadow = false;
      const hl = this.add(this.body, new THREE.SphereGeometry(0.04, 8, 6), white, sx * 0.24 + 0.045, 0.15, 0.625);
      hl.castShadow = false;
      this.eyes.push(eye);
      this.pupils.push(pupil);
      this.eyeHl.push(hl);
    }
    // 小嘴（橙色圆锥）
    const beak = this.add(this.body, new THREE.ConeGeometry(0.115, 0.26, 12), orange, 0, -0.03, 0.63);
    beak.rotation.x = Math.PI / 2;
    beak.scale.set(1, 1, 0.8);
    // 腮红
    for (const sx of [-1, 1]) {
      const ch = this.add(this.body, new THREE.SphereGeometry(0.09, 10, 8), pink, sx * 0.37, -0.07, 0.4);
      ch.scale.set(1, 0.65, 0.35);
      ch.castShadow = false;
    }
    // 头顶呆毛
    for (const [x, y, z, rz] of [
      [0.06, 0.62, 0.08, -0.35],
      [-0.08, 0.6, 0.02, 0.4],
      [0.0, 0.58, -0.1, 0.1],
    ] as const) {
      const c = this.add(this.body, new THREE.SphereGeometry(0.13, 10, 8), tealLight, x, y, z);
      c.scale.set(0.5, 1.5, 0.45);
      c.rotation.z = rz;
      this.crest.push(c);
    }
    // 尾巴
    for (const [x, rz] of [
      [-0.14, 0.5],
      [0, 0],
      [0.14, -0.5],
    ] as const) {
      const t = this.add(this.body, new THREE.SphereGeometry(0.14, 10, 8), tealDark, x, 0.06, -0.62);
      t.scale.set(0.55, 0.4, 1.35);
      t.rotation.z = rz;
      t.rotation.x = 0.35;
    }
    // 翅膀（可扇动）
    this.wingL.position.set(-0.52, 0.04, 0.0);
    this.wingR.position.set(0.52, 0.04, 0.0);
    for (const [grp, sx] of [
      [this.wingL, -1],
      [this.wingR, 1],
    ] as const) {
      const w = this.add(grp, new THREE.SphereGeometry(0.3, 14, 10), tealDark, sx * 0.18, -0.02, 0);
      w.scale.set(0.42, 0.78, 1.1);
      w.rotation.z = sx * -0.25;
      const tip = this.add(grp, new THREE.SphereGeometry(0.2, 10, 8), tealLight, sx * 0.26, -0.2, -0.05);
      tip.scale.set(0.4, 0.72, 0.95);
      this.body.add(grp);
    }
    // 小脚
    for (const sx of [-1, 1]) {
      const foot = this.add(this.body, new THREE.SphereGeometry(0.15, 10, 8), orange, sx * 0.22, -0.56, 0.08);
      foot.scale.set(0.85, 0.42, 1.25);
      this.feet.push(foot);
    }

    // 桌面影子（独立于实时阴影，跳跃时缩小变淡）
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const g = c.getContext('2d')!;
    const grd = g.createRadialGradient(64, 64, 6, 64, 64, 62);
    grd.addColorStop(0, 'rgba(0,0,0,0.52)');
    grd.addColorStop(0.6, 'rgba(0,0,0,0.3)');
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(c);
    this.shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.7, 1.7),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }),
    );
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = 0.014;
    this.shadow.renderOrder = 3;
    this.scene.add(this.shadow);

    // 护盾泡泡（MVP 不含护盾食物，预留 P1）
    this.bubble = new THREE.Mesh(
      new THREE.SphereGeometry(0.95, 20, 14),
      new THREE.MeshStandardMaterial({
        color: 0xffb3d1,
        transparent: true,
        opacity: 0.32,
        roughness: 0.1,
        emissive: 0xff6fa8,
        emissiveIntensity: 0.35,
      }),
    );
    this.bubble.visible = false;
    this.bubble.castShadow = false;
    this.scene.add(this.bubble);
  }

  reset(): void {
    this.peckT = 0;
    this.sit = 0;
    this.hitT = 99;
    this.squash = 0;
    this.yaw = 0;
    this.dashStretch = 0;
    this.blinkT = 0;
    this.body.visible = true;
    this.bubble.visible = false;
  }

  peck(): void {
    this.peckT = 0.24;
  }

  /** 受击压扁弹起（由外部在 hit 事件时调用） */
  onHit(): void {
    this.hitT = 0;
    this.squash = 1;
  }

  getBodyWorldPos(): THREE.Vector3 {
    return this.bodyWorld.clone();
  }

  update(
    dt: number,
    elapsed: number,
    s: BirdViewState,
    foodWorld: THREE.Vector3 | null,
    ended: 'timeup' | 'fail' | null,
  ): void {
    this.time += dt;
    this.root.position.set((s.x - 50) / 10, 0, (s.z - 50) / 10);
    this.shadow.position.set((s.x - 50) / 10, 0.014, (s.z - 50) / 10);

    // 朝向：朝移动方向，但保留至少 ~35° 侧脸给镜头（限制 ±100°）
    let targetYaw = this.yaw;
    if (s.action === 'dash') {
      targetYaw = Math.atan2(s.vx, s.vz);
    } else if (s.action === 'jump') {
      targetYaw = s.facing;
    } else if (s.moving) {
      targetYaw = s.facing;
    }
    // 归一化到 [-PI, PI]
    while (targetYaw - this.yaw > Math.PI) targetYaw -= Math.PI * 2;
    while (targetYaw - this.yaw < -Math.PI) targetYaw += Math.PI * 2;
    targetYaw = clamp(targetYaw, -1.85, 1.85);
    const yawK = 1 - Math.exp(-dt * (s.action === 'dash' ? 30 : 14));
    this.yaw += (targetYaw - this.yaw) * yawK;
    this.root.rotation.y = this.yaw;

    // 计时器
    this.blinkT += dt;
    const blinkPhase = this.blinkT % 3.1;
    const blinking = blinkPhase > 2.96;
    if (this.peckT > 0) this.peckT = Math.max(0, this.peckT - dt);
    this.hitT += dt;
    if (ended === 'fail') this.sit = Math.min(1, this.sit + dt * 3);
    else if (ended === 'timeup') this.sit = Math.min(1, this.sit + dt * 2.5);
    else this.sit = Math.max(0, this.sit - dt * 6);

    // 身体高度与跳跃
    const jumpH = s.action === 'jump' ? s.jumpHeight : 0;
    const idleBob = s.action === 'ground' && !s.moving ? Math.sin(elapsed * 2.6) * 0.025 : 0;
    const runBob = s.action === 'ground' && s.moving ? Math.abs(Math.sin(elapsed * 19)) * 0.07 : 0;
    let bodyY = 0.62 + jumpH * 1.9 + idleBob + runBob;
    let sx = 1,
      sy = 1,
      sz = 1;
    let tiltX = 0,
      tiltZ = 0;

    if (s.action === 'jump') {
      const t = s.actionT;
      if (t < 0.05) {
        // 起跳蓄力：下蹲
        const k = t / 0.05;
        sx = 1 + 0.16 * k;
        sz = 1 + 0.16 * k;
        sy = 1 - 0.2 * k;
      } else if (t < 0.3) {
        // 空中：拉长 + 翅膀展开
        const k = (t - 0.05) / 0.25;
        sx = 0.94;
        sz = 0.94;
        sy = 1.1 + Math.sin(k * Math.PI) * 0.05;
        tiltX = 0.25 * Math.sin(k * Math.PI);
      } else {
        // 落地压缩回弹
        const k = (t - 0.3) / 0.05;
        sx = 1.18 - 0.18 * k;
        sz = 1.18 - 0.18 * k;
        sy = 0.8 + 0.2 * k;
      }
    } else if (s.action === 'dash') {
      this.dashStretch = Math.min(1, this.dashStretch + dt * 14);
      sz = 1 + 0.28 * this.dashStretch;
      sx = 1 - 0.12 * this.dashStretch;
      sy = 1 - 0.08 * this.dashStretch;
      tiltX = 0.32 * this.dashStretch;
    } else {
      this.dashStretch = Math.max(0, this.dashStretch - dt * 10);
      if (s.moving) {
        tiltX = 0.2;
        tiltZ = Math.sin(elapsed * 19) * 0.09;
      }
    }
    // 受击压扁 → 弹起
    if (this.hitT < 0.55) {
      const t = this.hitT;
      const squash = Math.exp(-t * 7) * Math.cos(t * 22);
      sy *= 1 - 0.45 * squash;
      sx *= 1 + 0.32 * squash;
      sz *= 1 + 0.32 * squash;
    }
    // 结束坐下
    if (this.sit > 0) {
      bodyY = lerp(bodyY, 0.5, this.sit);
      tiltZ += 0.22 * this.sit;
      sy *= 1 - 0.12 * this.sit;
      sx *= 1 + 0.1 * this.sit;
    }
    // 吃食啄一下
    if (this.peckT > 0) {
      const k = Math.sin((1 - this.peckT / 0.24) * Math.PI);
      tiltX += 0.55 * k;
      bodyY -= 0.08 * k;
    }

    // 平滑缩放
    const k = 1 - Math.exp(-dt * 26);
    this.body.scale.x += (sx - this.body.scale.x) * k;
    this.body.scale.y += (sy - this.body.scale.y) * k;
    this.body.scale.z += (sz - this.body.scale.z) * k;
    this.body.position.y += (bodyY - this.body.position.y) * Math.min(1, dt * 30);
    this.body.rotation.x += (tiltX - this.body.rotation.x) * Math.min(1, dt * 18);
    this.body.rotation.z += (tiltZ - this.body.rotation.z) * Math.min(1, dt * 18);

    // 翅膀
    let wingTarget = 0.12;
    if (s.action === 'jump') wingTarget = s.actionT >= 0.05 && s.actionT < 0.3 ? 1.0 : 0.45;
    else if (s.action === 'dash') wingTarget = 0.85;
    else if (s.moving) wingTarget = 0.35 + Math.sin(elapsed * 19) * 0.15;
    const flap = s.action === 'jump' && s.actionT >= 0.05 && s.actionT < 0.3 ? Math.sin(elapsed * 46) * 0.4 : 0;
    this.wingL.rotation.z += (-(wingTarget + flap) - this.wingL.rotation.z) * Math.min(1, dt * 20);
    this.wingR.rotation.z += (wingTarget + flap - this.wingR.rotation.z) * Math.min(1, dt * 20);
    this.wingL.rotation.y = 0.25 * wingTarget;
    this.wingR.rotation.y = -0.25 * wingTarget;

    // 眼睛：眨眼 / 跟随食物 / 结束转圈
    let eyeY = 1;
    if (blinking && ended === null) eyeY = 0.12;
    if (ended === 'fail') eyeY = 0.55;
    if (this.hitT < 0.3) eyeY = 0.4;
    for (let i = 0; i < this.eyes.length; i++) {
      this.eyes[i].scale.y += (eyeY * 1.08 - this.eyes[i].scale.y) * Math.min(1, dt * 22);
    }
    for (let i = 0; i < this.pupils.length; i++) {
      const sxSign = i === 0 ? -1 : 1;
      if (ended === 'fail') {
        // 眼睛转圈
        const a = elapsed * 6 * (i === 0 ? 1 : -1);
        this.pupils[i].position.x = sxSign * 0.24 + Math.cos(a) * 0.06;
        this.pupils[i].position.y = 0.09 + Math.sin(a) * 0.06;
      } else if (foodWorld && s.action !== 'jump') {
        const lx = foodWorld.x - this.root.position.x;
        const lz = foodWorld.z - this.root.position.z;
        const l = Math.hypot(lx, lz) || 1;
        this.pupils[i].position.x = sxSign * 0.24 + clamp((lx / l) * 0.04, -0.045, 0.045);
        this.pupils[i].position.y = 0.09 - 0.02 + clamp(-((lz - 0) / l) * 0.0, -0.03, 0.03);
      } else {
        this.pupils[i].position.x += (sxSign * 0.24 - this.pupils[i].position.x) * Math.min(1, dt * 12);
        this.pupils[i].position.y += (0.09 - this.pupils[i].position.y) * Math.min(1, dt * 12);
      }
      this.eyeHl[i].position.x = this.pupils[i].position.x + 0.045;
      this.eyeHl[i].position.y = this.pupils[i].position.y + 0.06;
      this.eyeHl[i].visible = !(blinking && ended === null);
    }

    // 影子
    const shScale = 1 - jumpH * 0.38;
    this.shadow.scale.setScalar(Math.max(0.45, shScale));
    (this.shadow.material as THREE.MeshBasicMaterial).opacity = clamp(0.95 - jumpH * 0.45, 0.35, 0.95);

    // 无敌闪烁
    const flicker = s.invuln > 0 && s.invuln < 0.62 && s.lastHitAt > 0 && elapsed - s.lastHitAt < 0.62;
    const vis = flicker ? Math.floor(elapsed * 24) % 2 === 0 : true;
    this.body.visible = vis;
    this.shadow.visible = true;

    // 护盾泡泡
    this.bubble.visible = s.shield > 0;
    if (s.shield > 0) {
      this.bubble.position.copy(this.bodyWorld);
      this.bubble.position.y = this.body.position.y + jumpH * 1.9;
    }

    this.root.updateMatrixWorld(true);
    this.body.getWorldPosition(this.bodyWorld);
  }
}
