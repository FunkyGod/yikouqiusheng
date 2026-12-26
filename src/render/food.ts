import * as THREE from 'three';
import type { FoodState, FoodType } from '../core/types';
import type { ModelPack } from './assets';
import { tableToWorld } from './scene';

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

/** 食物视图：优先使用美术 GLB（food_bread/cookie/rice/cake），缺失时用程序造型兜底；
 *  叠加落下/弹跳/待机浮动、金蛋糕光柱/星屑/倒计时环。 */
export class FoodView {
  private group = new THREE.Group();
  private holder = new THREE.Group();
  private shadow: THREE.Mesh;
  private glowRing: THREE.Mesh;
  private beam: THREE.Mesh | null = null;
  private glowSprite: THREE.Sprite | null = null;
  private sparkles: THREE.Sprite[] = [];
  private expireRing: THREE.Mesh | null = null;
  private type: FoodType | null = null;
  private foodId = -1;
  private landedAt = -1;
  private spin = 0;

  constructor(private scene: THREE.Scene, private pack?: ModelPack | null) {
    this.group.add(this.holder);
    this.scene.add(this.group);

    const sc = document.createElement('canvas');
    sc.width = 128;
    sc.height = 128;
    const sg = sc.getContext('2d')!;
    const sgr = sg.createRadialGradient(64, 64, 4, 64, 64, 62);
    sgr.addColorStop(0, 'rgba(0,0,0,0.42)');
    sgr.addColorStop(1, 'rgba(0,0,0,0)');
    sg.fillStyle = sgr;
    sg.fillRect(0, 0, 128, 128);
    this.shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.4, 1.4),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false, opacity: 0.8 }),
    );
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = 0.012;
    this.shadow.renderOrder = 2;
    this.scene.add(this.shadow);

    const rc = document.createElement('canvas');
    rc.width = 128;
    rc.height = 128;
    const rg = rc.getContext('2d')!;
    const rgr = rg.createRadialGradient(64, 64, 26, 64, 64, 62);
    rgr.addColorStop(0, 'rgba(255,240,200,0)');
    rgr.addColorStop(0.72, 'rgba(255,238,190,0.5)');
    rgr.addColorStop(1, 'rgba(255,238,190,0)');
    rg.fillStyle = rgr;
    rg.fillRect(0, 0, 128, 128);
    this.glowRing = new THREE.Mesh(
      new THREE.PlaneGeometry(1.7, 1.7),
      new THREE.MeshBasicMaterial({
        map: new THREE.CanvasTexture(rc),
        transparent: true,
        depthWrite: false,
        opacity: 0.6,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.glowRing.rotation.x = -Math.PI / 2;
    this.glowRing.position.y = 0.01;
    this.glowRing.renderOrder = 2;
    this.scene.add(this.glowRing);

    this.group.visible = false;
  }

  private mat(color: number, rough = 0.6, metal = 0, emissive = 0x000000, ei = 0): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, emissive, emissiveIntensity: ei });
  }

  private add(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    parent.add(m);
    return m;
  }

  /** 程序造型兜底（GLB 未就绪时） */
  private buildProcedural(type: FoodType): THREE.Group {
    const g = new THREE.Group();
    if (type === 'crumb') {
      const m = this.mat(0xe8c98a, 0.85);
      const m2 = this.mat(0xd9b473, 0.9);
      const a = this.add(g, new THREE.DodecahedronGeometry(0.3, 0), m);
      a.scale.set(1.25, 0.85, 1.0);
      a.rotation.set(0.4, 0.3, 0.2);
      const b = this.add(g, new THREE.DodecahedronGeometry(0.18, 0), m2, 0.26, 0.1, 0.1);
      b.rotation.set(0.8, 0.2, 0.5);
      const c = this.add(g, new THREE.DodecahedronGeometry(0.14, 0), m, -0.24, 0.08, -0.12);
      c.rotation.set(0.2, 0.9, 0.3);
    } else if (type === 'biscuit') {
      const m = this.mat(0xc98a3c, 0.8);
      const chip = this.mat(0x4a2a18, 0.5);
      const base = this.add(g, new THREE.BoxGeometry(0.56, 0.3, 0.5), m, 0, 0.15, 0);
      base.rotation.y = 0.18;
      for (const [x, z] of [
        [-0.13, 0.09],
        [0.12, -0.08],
        [0.04, 0.16],
      ] as const) {
        const c = this.add(g, new THREE.SphereGeometry(0.07, 10, 8), chip, x, 0.31, z);
        c.scale.set(1, 0.55, 1);
      }
    } else if (type === 'rice') {
      const m = this.mat(0xfffaf0, 0.28, 0.0, 0xfff2d0, 0.18);
      const a = this.add(g, new THREE.CapsuleGeometry(0.16, 0.46, 6, 12), m, 0, 0.18, 0);
      a.rotation.set(0, 0.5, Math.PI / 2 - 0.25);
      const b = this.add(g, new THREE.CapsuleGeometry(0.13, 0.3, 6, 10), m, 0.1, 0.14, 0.2);
      b.rotation.set(0.2, 1.2, Math.PI / 2 + 0.3);
    } else {
      const m = this.mat(0xffd166, 0.35, 0.25, 0xff9f1c, 0.45);
      const top = this.mat(0xd98a3c, 0.6);
      const base = this.add(g, new THREE.BoxGeometry(0.54, 0.42, 0.54), m, 0, 0.21, 0);
      base.rotation.y = 0.3;
      const crust = this.add(g, new THREE.BoxGeometry(0.58, 0.11, 0.58), top, 0, 0.45, 0);
      crust.rotation.y = 0.3;
    }
    return g;
  }

  /** 金蛋糕专属：光柱 + 发光精灵 + 星屑 + 桌面倒计时环 */
  private addGoldenFx(g: THREE.Group): void {
    const beamCanvas = document.createElement('canvas');
    beamCanvas.width = 32;
    beamCanvas.height = 128;
    const bg = beamCanvas.getContext('2d')!;
    const bgr = bg.createLinearGradient(0, 128, 0, 0);
    bgr.addColorStop(0, 'rgba(255,215,120,0.85)');
    bgr.addColorStop(0.5, 'rgba(255,205,90,0.28)');
    bgr.addColorStop(1, 'rgba(255,200,80,0)');
    bg.fillStyle = bgr;
    bg.fillRect(0, 0, 32, 128);
    const beamTex = new THREE.CanvasTexture(beamCanvas);
    const beamMat = new THREE.MeshBasicMaterial({
      map: beamTex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      opacity: 0.9,
    });
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.46, 3.2, 16, 1, true), beamMat);
    this.beam.position.y = 1.85;
    this.beam.castShadow = false;
    g.add(this.beam);

    const gc = document.createElement('canvas');
    gc.width = 64;
    gc.height = 64;
    const gg = gc.getContext('2d')!;
    const gr = gg.createRadialGradient(32, 32, 2, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,240,190,0.95)');
    gr.addColorStop(0.4, 'rgba(255,209,102,0.55)');
    gr.addColorStop(1, 'rgba(255,190,60,0)');
    gg.fillStyle = gr;
    gg.fillRect(0, 0, 64, 64);
    const gtex = new THREE.CanvasTexture(gc);
    this.glowSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: gtex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    this.glowSprite.scale.set(2.0, 2.0, 1);
    this.glowSprite.position.y = 0.35;
    g.add(this.glowSprite);

    const starC = document.createElement('canvas');
    starC.width = 64;
    starC.height = 64;
    const stg = starC.getContext('2d')!;
    stg.fillStyle = 'rgba(255,245,200,1)';
    stg.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const r = i % 2 === 0 ? 28 : 9;
      const px = 32 + Math.cos(a) * r;
      const py = 32 + Math.sin(a) * r;
      if (i === 0) stg.moveTo(px, py);
      else stg.lineTo(px, py);
    }
    stg.closePath();
    stg.fill();
    const starTex = new THREE.CanvasTexture(starC);
    this.sparkles = [];
    for (let i = 0; i < 4; i++) {
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: starTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
      );
      sp.scale.set(0.36, 0.36, 1);
      g.add(sp);
      this.sparkles.push(sp);
    }

    this.expireRing = new THREE.Mesh(
      new THREE.RingGeometry(0.48, 0.58, 40),
      new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }),
    );
    this.expireRing.rotation.x = -Math.PI / 2;
    this.expireRing.position.y = 0.02;
    this.expireRing.renderOrder = 2;
    this.scene.add(this.expireRing);
  }

  private buildMesh(type: FoodType): THREE.Group {
    const g = new THREE.Group();
    const glb = this.pack?.foods?.[type];
    if (glb) {
      const obj = glb.clone(true);
      obj.scale.setScalar(this.pack?.foodScales?.[type] ?? 10.5);
      obj.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          m.castShadow = true;
          m.frustumCulled = false;
        }
      });
      g.add(obj);
    } else {
      g.add(this.buildProcedural(type));
    }
    if (type === 'golden') this.addGoldenFx(g);
    return g;
  }

  private clearMesh(): void {
    while (this.holder.children.length > 0) {
      this.holder.remove(this.holder.children[0]);
    }
    this.beam = null;
    if (this.expireRing) {
      this.scene.remove(this.expireRing);
      this.expireRing = null;
    }
    this.glowSprite = null;
    this.sparkles = [];
  }

  getWorldPos(): THREE.Vector3 {
    return new THREE.Vector3(this.group.position.x, 0.45, this.group.position.z);
  }

  update(dt: number, elapsed: number, food: FoodState | null): void {
    if (!food) {
      this.group.visible = false;
      this.shadow.visible = false;
      this.glowRing.visible = false;
      if (this.expireRing) this.expireRing.visible = false;
      this.foodId = -1;
      this.type = null;
      return;
    }
    if (food.id !== this.foodId || food.type !== this.type) {
      this.clearMesh();
      this.foodId = food.id;
      this.type = food.type;
      this.holder.add(this.buildMesh(food.type));
      this.holder.scale.setScalar(1);
      this.landedAt = food.landAt;
      this.spin = 0;
    }
    const w = tableToWorld(food.x, food.z, 0);
    this.group.position.set(w.x, 0, w.z);
    this.group.visible = true;
    this.shadow.visible = true;
    this.glowRing.visible = true;
    this.glowRing.position.set(w.x, 0.011, w.z);
    this.shadow.position.set(w.x, 0.012, w.z);

    const fallDur = Math.max(0.01, food.landAt - food.spawnAt);
    let y: number;
    let sqY = 1;
    let sqXZ = 1;
    if (food.state === 'falling') {
      const k = clamp((elapsed - food.spawnAt) / fallDur, 0, 1);
      const e = 1 - Math.pow(1 - k, 2);
      y = (1 - e) * 4.4;
      this.holder.rotation.y = this.spin + elapsed * 3.5;
      this.shadow.scale.setScalar(0.55 + 0.5 * e);
      (this.shadow.material as THREE.MeshBasicMaterial).opacity = 0.3 + 0.5 * e;
    } else {
      const since = elapsed - this.landedAt;
      if (since < 0.26) {
        const k = since / 0.26;
        const bounce = Math.sin(k * Math.PI) * (1 - k * 0.5);
        sqY = 1 + 0.3 * bounce;
        sqXZ = 1 - 0.16 * bounce;
        y = Math.max(0, Math.sin(k * Math.PI * 2)) * 0.24 * (1 - k);
      } else {
        y = 0;
      }
      this.holder.rotation.y = this.spin + elapsed * (food.type === 'golden' ? 2.0 : 0.35);
      this.shadow.scale.setScalar(1.05);
      (this.shadow.material as THREE.MeshBasicMaterial).opacity = 0.85;
    }
    if (food.state === 'active') y += Math.sin(elapsed * 3.1 + this.spin) * 0.04 + 0.02;
    this.holder.position.y = y;
    this.holder.scale.set(sqXZ, sqY, sqXZ);

    if (food.type === 'golden') {
      if (this.glowSprite) {
        const s = 1.8 + Math.sin(elapsed * 5) * 0.3;
        this.glowSprite.scale.set(s, s, 1);
      }
      for (let i = 0; i < this.sparkles.length; i++) {
        const sp = this.sparkles[i];
        const a = elapsed * 2.4 + (i / this.sparkles.length) * Math.PI * 2;
        const r = 0.5 + Math.sin(elapsed * 3 + i) * 0.1;
        sp.position.set(Math.cos(a) * r, 0.45 + Math.sin(elapsed * 2.2 + i * 1.7) * 0.32, Math.sin(a) * r);
        const sc = 0.26 + 0.16 * Math.abs(Math.sin(elapsed * 4 + i * 1.3));
        sp.scale.set(sc, sc, 1);
      }
      if (this.expireRing) {
        this.expireRing.visible = food.state === 'active';
        if (food.state === 'active' && Number.isFinite(food.expiresAt)) {
          const left = Math.max(0, food.expiresAt - elapsed);
          const k = clamp(left / 4.5, 0, 1);
          this.expireRing.position.set(w.x, 0.02, w.z);
          this.expireRing.scale.setScalar(0.5 + 0.72 * k);
          (this.expireRing.material as THREE.MeshBasicMaterial).opacity = 0.35 + 0.55 * k;
        }
      }
    }
    const ringPulse = 0.85 + Math.sin(elapsed * 4) * 0.12;
    this.glowRing.scale.setScalar(ringPulse);
    (this.glowRing.material as THREE.MeshBasicMaterial).opacity = food.state === 'falling' ? 0.85 : 0.55;
  }
}
