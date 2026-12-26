import * as THREE from 'three';
import { tableToWorld } from './scene';

export type HandKind = 'slow' | 'fast';
export type HumanMood = 'idle' | 'smug' | 'frown' | 'tired';

const BASE_Z = -6.35;
const CLEAVER_LEN = 3.2;
const FORK_LEN = 3.2;
const ARM_L1 = 1.85;
const ARM_L2 = 1.75;
const STRETCH_MAX = 1.32;

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const easeOut = (t: number) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
const easeIn = (t: number) => Math.pow(clamp(t, 0, 1), 2.2);
const easeInOut = (t: number) => {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
};

interface Pose {
  rootZ: number;
  rootY: number;
  leanX: number;
  twistY: number;
  sideZ: number;
  headX: number;
  headY: number;
  headZ: number;
  handL: THREE.Vector3;
  handR: THREE.Vector3;
  dirL: THREE.Vector3;
  dirR: THREE.Vector3;
  scaleL: number;
  scaleR: number;
  /** 手是否由落刀目标决定（此时 tool dir/scale 由 IK 后手的位置反算，确保刀尖/叉尖落在落点） */
  aimL: THREE.Vector3 | null;
  aimR: THREE.Vector3 | null;
}

interface ImpactAnim {
  kind: HandKind;
  target: THREE.Vector3;
  t: number;
  dur: number;
  result: string;
}

function lerpV(a: THREE.Vector3, b: THREE.Vector3, t: number): THREE.Vector3 {
  return a.clone().lerp(b, t);
}

function solveTwoBone(
  root: THREE.Vector3,
  target: THREE.Vector3,
  l1: number,
  l2: number,
  pole: THREE.Vector3,
): { elbow: THREE.Vector3; hand: THREE.Vector3; upperDir: THREE.Vector3; lowerDir: THREE.Vector3 } {
  const d = target.clone().sub(root);
  const rawDist = d.length();
  const dir = rawDist > 1e-5 ? d.clone().multiplyScalar(1 / rawDist) : V(0, -1, 0);
  const dist = clamp(rawDist, Math.abs(l1 - l2) + 0.05, (l1 + l2) * 0.995);
  const hand = root.clone().addScaledVector(dir, dist);
  const a = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist);
  const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const perp = pole.clone().addScaledVector(dir, -pole.dot(dir));
  if (perp.lengthSq() < 1e-6) perp.set(0, -1, 0);
  perp.normalize();
  const elbow = root.clone().addScaledVector(dir, a).addScaledVector(perp, h);
  return {
    elbow,
    hand,
    upperDir: elbow.clone().sub(root).normalize(),
    lowerDir: hand.clone().sub(elbow).normalize(),
  };
}

export class Human {
  readonly root = new THREE.Group();
  private body = new THREE.Group(); // 躯干+头（随 root 前倾/后仰）
  private head = new THREE.Group();
  private eyes: THREE.Mesh[] = [];
  private pupils: THREE.Mesh[] = [];
  private browL!: THREE.Mesh;
  private browR!: THREE.Mesh;
  private mouthNeutral!: THREE.Mesh;
  private mouthFrown!: THREE.Mesh;
  private mouthGrin!: THREE.Group;
  private mouthShout!: THREE.Group;
  private armUpperL!: THREE.Mesh;
  private armLowerL!: THREE.Mesh;
  private armUpperR!: THREE.Mesh;
  private armLowerR!: THREE.Mesh;
  private sleeveL!: THREE.Mesh;
  private sleeveR!: THREE.Mesh;
  private shoulderL!: THREE.Mesh;
  private shoulderR!: THREE.Mesh;
  private handL!: THREE.Mesh;
  private handR!: THREE.Mesh;
  private toolL!: THREE.Group;
  private toolR!: THREE.Group;
  private glint!: THREE.Sprite;
  private shadowPlane!: THREE.Mesh;

  private windupKind: HandKind | null = null;
  private windupU = 0;
  private windupTarget: THREE.Vector3 | null = null;
  private impact: ImpactAnim | null = null;
  private retract = false;
  private mood: HumanMood = 'idle';
  private moodT = 0;
  private time = 0;
  private blinkT = 0;
  private pose: Pose;
  private lookAt = V(0, 0.4, 2.8);
  private browCur = { l: -0.16, r: 0.16 };
  private mouthOpenCur = 0;

  constructor(private scene: THREE.Scene) {
    this.pose = {
      rootZ: 0,
      rootY: 0,
      leanX: 0,
      twistY: 0,
      sideZ: 0,
      headX: 0.1,
      headY: 0,
      headZ: 0,
      handL: V(-2.55, 2.85, -5.0),
      handR: V(2.55, 2.85, -5.0),
      dirL: V(-0.12, 1, 0.18).normalize(),
      dirR: V(0.12, 1, 0.14).normalize(),
      scaleL: 1,
      scaleR: 1,
      aimL: null,
      aimR: null,
    };
    this.build();
    this.scene.add(this.root);
  }

  // ── 建模 ──────────────────────────────────────────────
  private mat(color: number, rough = 0.65, metal = 0.0): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
  }

  private addMesh(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    parent.add(m);
    return m;
  }

  private build(): void {
    const skin = this.mat(0xf2c49c, 0.62);
    const skinDark = this.mat(0xe2ab82, 0.65);
    const shirt = this.mat(0xf2e3c6, 0.82);
    const apron = this.mat(0xd9772b, 0.78);
    const apronDark = this.mat(0xb85f1e, 0.8);
    const hair = this.mat(0x3a2a22, 0.85);
    const browMat = this.mat(0x2e211b, 0.8);
    const mouthDark = this.mat(0x4a1f1a, 0.6);
    const white = this.mat(0xffffff, 0.35);
    const black = this.mat(0x151515, 0.3);
    const steel = this.mat(0xdde3e9, 0.22, 0.85);
    const steelDark = this.mat(0x8b959d, 0.35, 0.75);
    const wood = this.mat(0x6e4427, 0.72);
    const pink = this.mat(0xf08a8a, 0.6);
    const cream = this.mat(0xfff3d6, 0.6);

    this.root.position.set(0, 0, BASE_Z);
    this.body.position.set(0, 0, 0);
    this.root.add(this.body);

    // 躯干（米色 T 恤）
    const torso = this.addMesh(this.body, new THREE.SphereGeometry(1, 24, 18), shirt, 0, 2.45, 0);
    torso.scale.set(2.42, 2.15, 1.45);
    // 肩部
    const shoulders = this.addMesh(this.body, new THREE.SphereGeometry(1, 20, 14), shirt, 0, 3.55, 0.1);
    shoulders.scale.set(3.05, 1.05, 1.35);
    // 围裙（前片 + 口袋 + 肩带）
    const apronFront = this.addMesh(this.body, new THREE.BoxGeometry(2.95, 2.9, 0.32), apron, 0, 2.0, 1.3);
    apronFront.geometry.translate(0, 0, 0);
    const apronTop = this.addMesh(this.body, new THREE.BoxGeometry(2.2, 1.0, 0.3), apron, 0, 3.42, 1.18);
    apronTop.rotation.x = -0.12;
    const pocket = this.addMesh(this.body, new THREE.BoxGeometry(1.5, 0.85, 0.1), apronDark, 0, 1.75, 1.5);
    for (const sx of [-1, 1]) {
      const strap = this.addMesh(this.body, new THREE.BoxGeometry(0.34, 1.5, 0.26), apron, sx * 0.95, 4.0, 0.78);
      strap.rotation.x = -0.5;
      strap.rotation.z = sx * 0.16;
    }
    // 围裙纽扣
    for (const sx of [-1, 1]) {
      this.addMesh(this.body, new THREE.SphereGeometry(0.11, 10, 8), cream, sx * 1.02, 3.78, 1.42);
    }

    // 脖子
    this.addMesh(this.body, new THREE.CylinderGeometry(0.62, 0.72, 0.9, 16), skinDark, 0, 4.25, 0.12);

    // 头
    this.head.position.set(0, 5.05, 0.2);
    this.body.add(this.head);
    const skull = this.addMesh(this.head, new THREE.SphereGeometry(1.3, 28, 22), skin);
    skull.scale.set(1.0, 0.96, 0.95);
    // 腮帮/下巴（微胖）
    const jaw = this.addMesh(this.head, new THREE.SphereGeometry(0.95, 22, 16), skin, 0, -0.5, 0.18);
    jaw.scale.set(1.16, 0.8, 0.95);
    // 胡茬阴影
    const stubble = this.addMesh(
      this.head,
      new THREE.SphereGeometry(0.86, 20, 14),
      new THREE.MeshStandardMaterial({ color: 0xb7a48f, roughness: 0.8, transparent: true, opacity: 0.35 }),
      0,
      -0.62,
      0.3,
    );
    stubble.scale.set(1.08, 0.62, 0.82);
    stubble.castShadow = false;
    // 耳朵
    for (const sx of [-1, 1]) {
      const ear = this.addMesh(this.head, new THREE.SphereGeometry(0.28, 12, 10), skinDark, sx * 1.27, -0.02, 0);
      ear.scale.set(0.5, 1, 0.75);
    }
    // 头发（乱糟糟的短发）
    const hairCap = this.addMesh(this.head, new THREE.SphereGeometry(1.34, 24, 18), hair, 0, 0.36, -0.1);
    hairCap.scale.set(1.02, 0.84, 1.0);
    const tufts: [number, number, number, number][] = [
      [0.0, 1.42, 0.28, 0.42],
      [-0.52, 1.34, 0.38, 0.38],
      [0.55, 1.32, 0.3, 0.36],
      [-0.22, 1.46, -0.18, 0.42],
      [0.36, 1.4, -0.28, 0.38],
      [-0.85, 1.05, 0.22, 0.34],
      [0.9, 1.0, 0.16, 0.34],
      [0.12, 1.25, 0.66, 0.3],
    ];
    for (const [x, y, z, r] of tufts) {
      const t = this.addMesh(this.head, new THREE.SphereGeometry(r, 12, 10), hair, x, y, z);
      t.scale.set(1, 0.82, 1);
    }
    // 鬓角
    for (const sx of [-1, 1]) {
      const sb = this.addMesh(this.head, new THREE.SphereGeometry(0.3, 10, 8), hair, sx * 1.13, 0.42, 0.3);
      sb.scale.set(0.42, 1.15, 0.8);
    }

    // 眉毛
    this.browL = this.addMesh(this.head, new THREE.BoxGeometry(0.72, 0.17, 0.2), browMat, -0.48, 0.42, 1.14);
    this.browR = this.addMesh(this.head, new THREE.BoxGeometry(0.72, 0.17, 0.2), browMat, 0.48, 0.42, 1.14);
    this.browL.rotation.z = -0.16;
    this.browR.rotation.z = 0.16;

    // 眼睛
    for (const sx of [-1, 1]) {
      const eye = this.addMesh(this.head, new THREE.SphereGeometry(0.3, 16, 12), white, sx * 0.48, 0.1, 1.08);
      eye.scale.set(0.86, 1, 0.52);
      eye.castShadow = false;
      const pupil = this.addMesh(this.head, new THREE.SphereGeometry(0.145, 12, 10), black, sx * 0.48, 0.1, 1.24);
      pupil.scale.set(1, 1, 0.55);
      pupil.castShadow = false;
      const hl = this.addMesh(this.head, new THREE.SphereGeometry(0.05, 8, 6), white, sx * 0.48 + 0.05, 0.16, 1.31);
      hl.castShadow = false;
      this.eyes.push(eye);
      this.pupils.push(pupil);
    }
    // 鼻子
    const nose = this.addMesh(this.head, new THREE.SphereGeometry(0.27, 14, 12), skinDark, 0, -0.16, 1.26);
    nose.scale.set(1.0, 0.85, 1.0);
    // 腮红
    for (const sx of [-1, 1]) {
      const cheek = this.addMesh(
        this.head,
        new THREE.SphereGeometry(0.24, 12, 10),
        new THREE.MeshStandardMaterial({ color: 0xf08c78, roughness: 0.8, transparent: true, opacity: 0.4 }),
        sx * 0.86,
        -0.26,
        0.92,
      );
      cheek.scale.set(1, 0.7, 0.4);
      cheek.castShadow = false;
    }
    // 嘴：中性 / 撇嘴 / 得意咧嘴 / 张嘴吼
    this.mouthNeutral = this.addMesh(this.head, new THREE.BoxGeometry(0.56, 0.085, 0.12), mouthDark, 0, -0.56, 1.18);
    this.mouthFrown = this.addMesh(this.head, new THREE.TorusGeometry(0.26, 0.05, 6, 14, Math.PI), mouthDark, 0, -0.66, 1.18);
    this.mouthFrown.rotation.z = Math.PI;
    this.mouthFrown.visible = false;
    this.mouthGrin = new THREE.Group();
    this.mouthGrin.position.set(0.05, -0.52, 1.18);
    this.mouthGrin.rotation.z = -0.12;
    const grinDark = this.addMesh(this.mouthGrin, new THREE.BoxGeometry(0.8, 0.28, 0.1), mouthDark);
    const grinTeeth = this.addMesh(this.mouthGrin, new THREE.BoxGeometry(0.68, 0.17, 0.12), white, 0, 0.01, 0.02);
    grinTeeth.castShadow = false;
    this.mouthGrin.visible = false;
    this.head.add(this.mouthGrin);
    this.mouthShout = new THREE.Group();
    this.mouthShout.position.set(0, -0.58, 1.14);
    const shoutDark = this.addMesh(this.mouthShout, new THREE.SphereGeometry(0.34, 14, 12), mouthDark);
    shoutDark.scale.set(1.15, 1.05, 0.4);
    const tongue = this.addMesh(this.mouthShout, new THREE.SphereGeometry(0.17, 10, 8), pink, 0, -0.1, 0.1);
    tongue.scale.set(1, 0.6, 0.5);
    tongue.castShadow = false;
    this.mouthShout.visible = false;
    this.head.add(this.mouthShout);

    // ── 手臂（每帧由 IK 定位） ──
    const armGeo = new THREE.CylinderGeometry(0.5, 0.44, 1, 12);
    this.armUpperL = this.addMesh(this.scene, armGeo, skin);
    this.armLowerL = this.addMesh(this.scene, armGeo, skin);
    this.armUpperR = this.addMesh(this.scene, armGeo, skin);
    this.armLowerR = this.addMesh(this.scene, armGeo, skin);
    this.sleeveL = this.addMesh(this.scene, new THREE.CylinderGeometry(0.66, 0.6, 1, 14), shirt);
    this.sleeveR = this.addMesh(this.scene, new THREE.CylinderGeometry(0.66, 0.6, 1, 14), shirt);
    this.shoulderL = this.addMesh(this.scene, new THREE.SphereGeometry(0.74, 14, 12), shirt);
    this.shoulderR = this.addMesh(this.scene, new THREE.SphereGeometry(0.74, 14, 12), shirt);
    this.handL = this.addMesh(this.scene, new THREE.SphereGeometry(0.58, 16, 12), skin);
    this.handR = this.addMesh(this.scene, new THREE.SphereGeometry(0.58, 16, 12), skin);

    // ── 工具 ──
    this.toolL = this.buildCleaver(steel, steelDark, wood);
    this.toolR = this.buildFork(steel, steelDark);
    this.scene.add(this.toolL);
    this.scene.add(this.toolR);

    // 叉尖闪光
    const glintCanvas = document.createElement('canvas');
    glintCanvas.width = 64;
    glintCanvas.height = 64;
    const gg = glintCanvas.getContext('2d')!;
    const grd = gg.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.3, 'rgba(255,250,220,0.9)');
    grd.addColorStop(1, 'rgba(255,240,180,0)');
    gg.fillStyle = grd;
    gg.fillRect(0, 0, 64, 64);
    gg.strokeStyle = 'rgba(255,255,255,0.95)';
    gg.lineWidth = 3;
    gg.beginPath();
    gg.moveTo(32, 4);
    gg.lineTo(32, 60);
    gg.moveTo(4, 32);
    gg.lineTo(60, 32);
    gg.stroke();
    const glintTex = new THREE.CanvasTexture(glintCanvas);
    this.glint = new THREE.Sprite(new THREE.SpriteMaterial({ map: glintTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.glint.scale.set(1.3, 1.3, 1);
    this.glint.visible = false;
    this.scene.add(this.glint);

    // 菜刀落点阴影（提升压迫感，独立于实时阴影）
    const shCanvas = document.createElement('canvas');
    shCanvas.width = 128;
    shCanvas.height = 128;
    const sg = shCanvas.getContext('2d')!;
    const sgr = sg.createRadialGradient(64, 64, 4, 64, 64, 64);
    sgr.addColorStop(0, 'rgba(0,0,0,0.55)');
    sgr.addColorStop(1, 'rgba(0,0,0,0)');
    sg.fillStyle = sgr;
    sg.fillRect(0, 0, 128, 128);
    const shTex = new THREE.CanvasTexture(shCanvas);
    this.shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(5.2, 5.2),
      new THREE.MeshBasicMaterial({ map: shTex, transparent: true, depthWrite: false, opacity: 0 }),
    );
    this.shadowPlane.rotation.x = -Math.PI / 2;
    this.shadowPlane.position.y = 0.02;
    this.shadowPlane.renderOrder = 2;
    this.scene.add(this.shadowPlane);
  }

  private buildCleaver(steel: THREE.Material, steelDark: THREE.Material, wood: THREE.Material): THREE.Group {
    const g = new THREE.Group();
    // 木柄（沿 +Y，握点约在 y=0.15）
    const handle = this.addMesh(g, new THREE.CylinderGeometry(0.17, 0.2, 1.15, 12), wood, 0, 0.12, 0);
    handle.scale.set(0.85, 1, 1.15);
    // 铆钉
    for (const y of [-0.12, 0.32]) {
      const rivet = this.addMesh(g, new THREE.SphereGeometry(0.06, 8, 6), steelDark, 0, y, 0.17);
      rivet.castShadow = false;
    }
    // 刀箍
    this.addMesh(g, new THREE.BoxGeometry(0.46, 0.2, 0.26), steelDark, 0, 0.74, 0);
    // 刀面（大菜刀：宽 2.3，长 2.45）
    const shape = new THREE.Shape();
    shape.moveTo(-0.95, 0.82);
    shape.lineTo(1.45, 0.82);
    shape.lineTo(1.45, 2.82);
    shape.lineTo(1.1, 3.2);
    shape.lineTo(-0.95, 3.2);
    shape.closePath();
    const bladeGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.08, bevelEnabled: false });
    bladeGeo.translate(0, 0, -0.04);
    const blade = this.addMesh(g, bladeGeo, steel);
    // 刃口高光（远端着地点）
    const edge = this.addMesh(g, new THREE.BoxGeometry(2.2, 0.08, 0.12), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.08, metalness: 0.9 }), 0.12, 3.19, 0);
    edge.castShadow = false;
    // 刀面反光条
    const shine = this.addMesh(
      g,
      new THREE.BoxGeometry(0.22, 1.9, 0.11),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.22 }),
      -0.35,
      2.0,
      0,
    );
    shine.castShadow = false;
    return g;
  }

  private buildFork(steel: THREE.Material, steelDark: THREE.Material): THREE.Group {
    const g = new THREE.Group();
    // 长柄
    this.addMesh(g, new THREE.CylinderGeometry(0.1, 0.15, 2.5, 12), steel, 0, 0.9, 0);
    const knob = this.addMesh(g, new THREE.SphereGeometry(0.17, 10, 8), steel, 0, -0.38, 0);
    knob.scale.set(1, 0.8, 1);
    // 叉颈
    const neck = this.addMesh(g, new THREE.BoxGeometry(0.24, 0.34, 0.14), steel, 0, 2.22, 0);
    // 叉齿基座
    this.addMesh(g, new THREE.BoxGeometry(0.84, 0.2, 0.12), steel, 0, 2.44, 0);
    // 四根叉齿
    for (const x of [-0.32, -0.107, 0.107, 0.32]) {
      const tine = this.addMesh(g, new THREE.BoxGeometry(0.105, 0.86, 0.085), steel, x, 2.94, 0);
      tine.scale.set(1, 1, 1);
    }
    return g;
  }

  // ── 外部控制 ──────────────────────────────────────────
  setWindup(kind: HandKind | null, u: number, targetTableX: number, targetTableZ: number): void {
    this.windupKind = kind;
    this.windupU = u;
    if (kind) {
      this.windupTarget = tableToWorld(targetTableX, targetTableZ, 0.1);
    } else {
      this.windupTarget = null;
    }
  }

  triggerImpact(kind: HandKind, tableX: number, tableZ: number, result: string): void {
    this.impact = {
      kind,
      target: tableToWorld(tableX, tableZ, 0.12),
      t: 0,
      dur: kind === 'slow' ? 0.78 : 0.5,
      result,
    };
    this.windupKind = null;
  }

  setRetract(on: boolean): void {
    this.retract = on;
  }

  setMood(mood: HumanMood, seconds: number): void {
    this.mood = mood;
    this.moodT = seconds;
  }

  setLookAtWorld(v: THREE.Vector3): void {
    this.lookAt.copy(v);
  }

  // ── 每帧更新 ──────────────────────────────────────────
  update(dt: number, elapsed: number): void {
    this.time += dt;
    if (this.moodT > 0) {
      this.moodT -= dt;
      if (this.moodT <= 0) this.mood = 'idle';
    }
    if (this.impact) {
      this.impact.t += dt;
      if (this.impact.t >= this.impact.dur) this.impact = null;
    }
    const desired = this.computeDesiredPose(elapsed);
    this.blendPose(desired, dt);
    this.applyPose();
    this.applyFace(dt, elapsed);
    this.updateShadow();
  }

  private computeDesiredPose(elapsed: number): Pose {
    const bob = Math.sin(elapsed * 2.2) * 0.07;
    const breath = Math.sin(elapsed * (this.retract ? 4.2 : 2.2));
    const p: Pose = {
      rootZ: 0,
      rootY: 0,
      leanX: 0,
      twistY: 0,
      sideZ: 0,
      headX: 0.12,
      headY: 0,
      headZ: 0,
      handL: V(-2.55, 2.85 + bob, -5.0),
      handR: V(2.55, 2.85 + bob, -5.0),
      dirL: V(-0.12, 1, 0.18).normalize(),
      dirR: V(0.12, 1, 0.14).normalize(),
      scaleL: 1,
      scaleR: 1,
      aimL: null,
      aimR: null,
    };

    if (this.retract) {
      p.handL.set(-2.95, 1.72 + breath * 0.06, -4.95);
      p.handR.set(2.95, 1.72 + breath * 0.06, -4.95);
      p.dirL.set(-0.3, 0.9, 0.35).normalize();
      p.dirR.set(0.34, 0.86, 0.4).normalize();
      p.leanX = 0.05 + breath * 0.015;
      p.headX = 0.2;
      p.headZ = Math.sin(elapsed * 1.3) * 0.04;
      return p;
    }

    const imp = this.impact;
    if (imp) {
      const t = imp.t;
      const target = imp.target;
      if (imp.kind === 'slow') {
        // 高举 → 劈下（0.09s）→ 停顿 → 收回
        const raisedHand = V(-1.75, 5.95, -5.35);
        const backDir = V(0.1, 1, -0.5).normalize();
        const strikeHand = target.clone().addScaledVector(backDir, CLEAVER_LEN);
        let k: number;
        let lean: number;
        if (t < 0.09) {
          k = easeIn(t / 0.09);
          lean = 1;
        } else if (t < 0.27) {
          k = 1;
          lean = 1;
        } else {
          k = 1 - easeInOut((t - 0.27) / (imp.dur - 0.27));
          lean = 1 - easeInOut((t - 0.27) / (imp.dur - 0.27));
        }
        const hand = lerpV(raisedHand, strikeHand, k);
        if (t >= 0.09 && t < 0.3) hand.y += Math.sin((t - 0.09) * 55) * 0.025 * Math.max(0, 1 - (t - 0.09) / 0.2);
        p.handL.copy(hand);
        if (k > 0.35) {
          p.aimL = target.clone();
          p.dirL.copy(target.clone().sub(hand).normalize());
        } else {
          p.dirL.copy(lerpV(V(-0.3, 0.92, -0.32).normalize(), backDir, k).normalize());
        }
        p.rootZ = 0.95 * lean;
        p.leanX = 0.2 * lean - 0.06 * (1 - lean);
        p.headX = 0.1 + 0.12 * lean;
        p.handR.set(2.6, 2.9 + bob * 0.5 + 0.25 * lean, -5.0 - 0.2 * lean);
        p.dirR.set(0.25, 0.95, 0.1).normalize();
      } else {
        const pullHand = V(3.0, 4.05, -5.55);
        const anchor = tableToWorld(64, 0, 0.85);
        const along = target.clone().sub(anchor).multiplyScalar(0.52);
        const strikeHand = anchor.clone().add(along);
        strikeHand.y = 1.05;
        let k: number;
        let lean: number;
        if (t < 0.06) {
          k = easeIn(t / 0.06);
          lean = 1;
        } else if (t < 0.22) {
          k = 1;
          lean = 1;
        } else {
          k = 1 - easeInOut((t - 0.22) / (imp.dur - 0.22));
          lean = 1 - easeInOut((t - 0.22) / (imp.dur - 0.22));
        }
        const hand = lerpV(pullHand, strikeHand, k);
        if (t >= 0.06 && t < 0.2) hand.x += Math.sin((t - 0.06) * 70) * 0.018;
        p.handR.copy(hand);
        if (k > 0.3) {
          p.aimR = target.clone();
          p.dirR.copy(target.clone().sub(hand).normalize());
        } else {
          p.dirR.copy(lerpV(V(-0.55, 0.05, 0.82).normalize(), target.clone().sub(hand).normalize(), k).normalize());
        }
        p.rootZ = 0.55 * lean;
        p.twistY = 0.14 * lean;
        p.leanX = 0.09 * lean;
        p.headX = 0.1 + 0.05 * lean;
        p.handL.set(-2.6, 2.9 + bob * 0.5, -5.0 - 0.15 * lean);
        p.dirL.set(-0.16, 1, 0.1).normalize();
      }
      return p;
    }

    if (this.windupKind === 'slow' && this.windupTarget) {
      const u = clamp(this.windupU, 0, 1);
      const e = easeOut(u);
      const tremor = u > 0.72 ? Math.sin(elapsed * 52) * 0.03 * ((u - 0.72) / 0.28) : 0;
      const raised = V(-1.75 + tremor, 5.95 + tremor * 0.5, -5.35);
      p.handL.copy(lerpV(p.handL, raised, e));
      p.dirL.copy(lerpV(V(-0.12, 1, 0.18).normalize(), V(-0.3, 0.92, -0.32).normalize(), e).normalize());
      p.rootZ = -0.35 * e;
      p.leanX = -0.13 * e;
      p.headX = 0.12 - 0.07 * e;
      p.handR.set(2.55, 2.85 + bob, -5.0 - 0.1 * e);
      p.dirR.set(0.16, 0.96, 0.2).normalize();
      return p;
    }

    if (this.windupKind === 'fast' && this.windupTarget) {
      const u = clamp(this.windupU, 0, 1);
      const e = easeOut(u);
      const pulled = V(3.0, 4.05, -5.55);
      p.handR.copy(lerpV(p.handR, pulled, e));
      p.dirR.copy(lerpV(V(0.12, 1, 0.14).normalize(), V(-0.55, 0.05, 0.82).normalize(), e).normalize());
      p.rootZ = -0.15 * e;
      p.twistY = -0.1 * e;
      p.headX = 0.1;
      p.handL.set(-2.55, 2.85 + bob, -5.0);
      return p;
    }

    return p;
  }

  private blendPose(desired: Pose, dt: number): void {
    const k = 1 - Math.exp(-dt * 26);
    const kb = 1 - Math.exp(-dt * 14);
    const cur = this.pose;
    cur.rootZ += (desired.rootZ - cur.rootZ) * kb;
    cur.rootY += (desired.rootY - cur.rootY) * kb;
    cur.leanX += (desired.leanX - cur.leanX) * kb;
    cur.twistY += (desired.twistY - cur.twistY) * kb;
    cur.sideZ += (desired.sideZ - cur.sideZ) * kb;
    cur.headX += (desired.headX - cur.headX) * kb;
    cur.headY += (desired.headY - cur.headY) * kb;
    cur.headZ += (desired.headZ - cur.headZ) * kb;
    cur.handL.lerp(desired.handL, k);
    cur.handR.lerp(desired.handR, k);
    cur.dirL.lerp(desired.dirL, k).normalize();
    cur.dirR.lerp(desired.dirR, k).normalize();
    cur.scaleL += (desired.scaleL - cur.scaleL) * k;
    cur.scaleR += (desired.scaleR - cur.scaleR) * k;
    cur.aimL = desired.aimL ? desired.aimL.clone() : null;
    cur.aimR = desired.aimR ? desired.aimR.clone() : null;
  }

  private applyPose(): void {
    const p = this.pose;
    this.root.position.set(0, p.rootY, BASE_Z + p.rootZ);
    this.body.rotation.set(p.leanX, p.twistY, 0);
    this.head.rotation.set(p.headX, p.headY, p.headZ);
    this.root.updateMatrixWorld(true);

    // 注视小鸟（头部轻微跟随）
    const headWorld = new THREE.Vector3();
    this.head.getWorldPosition(headWorld);
    const dx = this.lookAt.x - headWorld.x;
    const dz = Math.max(2, this.lookAt.z - headWorld.z);
    const dy = this.lookAt.y - headWorld.y;
    const yaw = clamp((dx / (dz + 2)) * 0.55, -0.24, 0.24);
    const pitch = clamp(-(dy / (dz + 2)) * 0.4, -0.1, 0.14);
    this.head.rotation.y += yaw;
    this.head.rotation.x += pitch;

    // 双臂 IK
    const poleL = V(-1.4, -0.7, -0.35);
    const poleR = V(1.4, -0.7, -0.35);
    this.applyArm('L', p.handL, poleL, this.toolL, p.dirL, p.scaleL, p.aimL, CLEAVER_LEN);
    this.applyArm('R', p.handR, poleR, this.toolR, p.dirR, p.scaleR, p.aimR, FORK_LEN);
  }

  private applyArm(
    side: 'L' | 'R',
    handTarget: THREE.Vector3,
    pole: THREE.Vector3,
    tool: THREE.Group,
    toolDir: THREE.Vector3,
    toolScale: number,
    aim: THREE.Vector3 | null,
    toolLen: number,
  ): void {
    const sx = side === 'L' ? -1 : 1;
    const shoulderLocal = new THREE.Vector3(sx * 2.28, 3.32, 0.55);
    const shoulderWorld = shoulderLocal.clone().applyMatrix4(this.root.matrixWorld);
    const d = handTarget.clone().sub(shoulderWorld);
    const rawDist = d.length();
    const stretch = clamp(rawDist / (ARM_L1 + ARM_L2), 1, STRETCH_MAX);
    const l1 = ARM_L1 * stretch;
    const l2 = ARM_L2 * stretch;
    const ik = solveTwoBone(shoulderWorld, handTarget, l1, l2, pole);

    const upper = side === 'L' ? this.armUpperL : this.armUpperR;
    const lower = side === 'L' ? this.armLowerL : this.armLowerR;
    const sleeve = side === 'L' ? this.sleeveL : this.sleeveR;
    const shoulderMesh = side === 'L' ? this.shoulderL : this.shoulderR;
    const handMesh = side === 'L' ? this.handL : this.handR;

    const upLen = ik.elbow.distanceTo(shoulderWorld);
    const lowLen = ik.hand.distanceTo(ik.elbow);
    const up = new THREE.Vector3(0, 1, 0);

    upper.position.copy(shoulderWorld).addScaledVector(ik.upperDir, upLen * 0.5);
    upper.quaternion.setFromUnitVectors(up, ik.upperDir);
    upper.scale.set(1, upLen, 1);

    lower.position.copy(ik.elbow).addScaledVector(ik.lowerDir, lowLen * 0.5);
    lower.quaternion.setFromUnitVectors(up, ik.lowerDir);
    lower.scale.set(1, lowLen, 1);

    shoulderMesh.position.copy(shoulderWorld).addScaledVector(ik.upperDir, 0.05);
    sleeve.position.copy(shoulderWorld).addScaledVector(ik.upperDir, Math.min(0.55, upLen * 0.35));
    sleeve.quaternion.setFromUnitVectors(up, ik.upperDir);
    sleeve.scale.set(1, 0.78, 1);

    handMesh.position.copy(ik.hand);
    // 拳头略压扁
    handMesh.quaternion.setFromUnitVectors(up, ik.lowerDir);

    // 工具：落刀时以“尖端命中落点”为准（必要时卡通拉伸）
    let dir = toolDir;
    let scale = toolScale;
    if (aim) {
      const v = aim.clone().sub(ik.hand);
      const len = v.length();
      if (len > 0.05) {
        dir = v.multiplyScalar(1 / len);
        scale = clamp(len / toolLen, 0.35, 1.75);
      }
    }
    tool.position.copy(ik.hand);
    tool.quaternion.setFromUnitVectors(up, dir);
    tool.scale.set(1, scale, 1);
  }

  private applyFace(dt: number, elapsed: number): void {
    const p = this.pose;
    // 瞳孔跟随小鸟
    const headWorld = new THREE.Vector3();
    this.head.getWorldPosition(headWorld);
    const dx = this.lookAt.x - headWorld.x;
    const dz = Math.max(2.5, this.lookAt.z - headWorld.z);
    const dy = this.lookAt.y - headWorld.y;
    const px = clamp((dx / (dz + 2)) * 0.55, -0.12, 0.12);
    const py = clamp(-(dy / (dz + 2)) * 0.5, -0.08, 0.1);
    for (const pupil of this.pupils) {
      const baseX = pupil.userData.baseX ?? (pupil.userData.baseX = pupil.position.x);
      pupil.position.x = baseX + px;
      pupil.position.y = 0.1 + py;
    }

    // 眨眼
    this.blinkT += dt;
    const blinkPhase = this.blinkT % 3.6;
    const blinking = blinkPhase > 3.42;

    const windupShout =
      (this.windupKind === 'slow' && this.windupU > 0.32) || (this.windupKind === 'fast' && this.windupU > 0.45);
    const impactShout =
      !!this.impact && this.impact.t < (this.impact.kind === 'slow' ? 0.36 : 0.2);
    const shout = windupShout || impactShout;

    // 嘴型
    let targetOpen = 0;
    this.mouthNeutral.visible = false;
    this.mouthFrown.visible = false;
    this.mouthGrin.visible = false;
    this.mouthShout.visible = false;
    if (shout) {
      this.mouthShout.visible = true;
      targetOpen = 1;
      const s = 0.85 + Math.min(1, (this.windupKind ? this.windupU : 1)) * 0.35;
      this.mouthShout.scale.set(s, s * (0.9 + 0.15 * Math.sin(elapsed * 30)), 1);
    } else if (this.mood === 'smug') {
      this.mouthGrin.visible = true;
    } else if (this.mood === 'frown') {
      this.mouthFrown.visible = true;
    } else if (this.mood === 'tired') {
      this.mouthShout.visible = true;
      this.mouthShout.scale.set(0.55, 0.5 + 0.1 * Math.sin(elapsed * 5), 1);
    } else {
      this.mouthNeutral.visible = true;
    }
    this.mouthOpenCur += (targetOpen - this.mouthOpenCur) * Math.min(1, dt * 14);

    // 眉毛
    let bl = -0.16;
    let br = 0.16;
    let by = 0.42;
    if (shout) {
      bl = -0.42;
      br = 0.42;
      by = 0.36;
    } else if (this.mood === 'smug') {
      bl = 0.12;
      br = 0.34;
      by = 0.44;
    } else if (this.mood === 'frown') {
      bl = -0.05;
      br = 0.05;
      by = 0.5;
    } else if (this.mood === 'tired') {
      bl = -0.2;
      br = 0.2;
      by = 0.4;
    }
    const kb = Math.min(1, dt * 16);
    this.browCur.l += (bl - this.browCur.l) * kb;
    this.browCur.r += (br - this.browCur.r) * kb;
    this.browL.rotation.z = this.browCur.l;
    this.browR.rotation.z = this.browCur.r;
    this.browL.position.y = by;
    this.browR.position.y = by;

    // 眼睛：眯眼/睁大/眨眼
    let eyeY = 1;
    if (blinking) eyeY = 0.12;
    else if (shout) eyeY = 0.68;
    else if (this.mood === 'smug') eyeY = 0.55;
    else if (this.mood === 'frown') eyeY = 0.8;
    for (const eye of this.eyes) {
      eye.scale.y += (eyeY - eye.scale.y) * Math.min(1, dt * 20);
    }

    // 叉尖闪光：快刀起手前 0.3 与落刀瞬间
    let glintOn = false;
    if (this.windupKind === 'fast' && this.windupTarget) {
      glintOn = this.windupU < 0.4;
    }
    if (this.impact && this.impact.kind === 'fast' && this.impact.t < 0.1) glintOn = true;
    this.glint.visible = glintOn;
    if (glintOn) {
      this.toolR.updateMatrixWorld(true);
      const tip = new THREE.Vector3(0, FORK_LEN, 0).applyMatrix4(this.toolR.matrixWorld);
      this.glint.position.copy(tip);
      const s = 1.1 + Math.sin(elapsed * 30) * 0.25;
      this.glint.scale.set(s, s, 1);
    }
    void p;
  }

  private updateShadow(): void {
    // 慢刀起手时，刀下大阴影逐渐加深（落点位置）
    if (this.windupKind === 'slow' && this.windupTarget) {
      const u = clamp(this.windupU, 0, 1);
      this.shadowPlane.position.x = this.windupTarget.x;
      this.shadowPlane.position.z = this.windupTarget.z;
      (this.shadowPlane.material as THREE.MeshBasicMaterial).opacity = 0.25 + 0.5 * u;
      this.shadowPlane.scale.setScalar(0.7 + 0.5 * u);
    } else if (this.impact && this.impact.kind === 'slow' && this.impact.t < 0.3) {
      this.shadowPlane.position.x = this.impact.target.x;
      this.shadowPlane.position.z = this.impact.target.z;
      (this.shadowPlane.material as THREE.MeshBasicMaterial).opacity = 0.75 * (1 - this.impact.t / 0.3);
    } else {
      (this.shadowPlane.material as THREE.MeshBasicMaterial).opacity = 0;
    }
  }
}
