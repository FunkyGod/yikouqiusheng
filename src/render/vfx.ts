import * as THREE from 'three';
import { tableToWorld } from './scene';
import type { FxAtlas } from './assets';

function makeSoftCircleTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.45, 'rgba(255,255,255,0.75)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  return t;
}

function makeStarTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ffffff';
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 === 0 ? 30 : 13;
    const x = 32 + Math.cos(a) * r;
    const y = 32 + Math.sin(a) * r;
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.closePath();
  g.fill();
  return new THREE.CanvasTexture(c);
}

function makeSquareTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ffffff';
  const r = 10;
  g.beginPath();
  g.moveTo(6 + r, 6);
  g.lineTo(58 - r, 6);
  g.quadraticCurveTo(58, 6, 58, 6 + r);
  g.lineTo(58, 58 - r);
  g.quadraticCurveTo(58, 58, 58 - r, 58);
  g.lineTo(6 + r, 58);
  g.quadraticCurveTo(6, 58, 6, 58 - r);
  g.lineTo(6, 6 + r);
  g.quadraticCurveTo(6, 6, 6 + r, 6);
  g.fill();
  return new THREE.CanvasTexture(c);
}

function makeFeatherTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.moveTo(32, 4);
  g.bezierCurveTo(54, 18, 54, 40, 34, 56);
  g.lineTo(32, 60);
  g.lineTo(30, 56);
  g.bezierCurveTo(10, 40, 10, 18, 32, 4);
  g.fill();
  g.strokeStyle = 'rgba(0,0,0,0.22)';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(32, 8);
  g.lineTo(32, 60);
  g.stroke();
  return new THREE.CanvasTexture(c);
}

interface P {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  r: number;
  g: number;
  b: number;
  alpha: number;
  gravity: number;
  drag: number;
  rot: number;
  rotV: number;
  flutter: number;
  active: boolean;
}

class PointPool {
  readonly points: THREE.Points;
  private items: P[] = [];
  private pos: Float32Array;
  private col: Float32Array;
  private siz: Float32Array;
  private alp: Float32Array;
  private cursor = 0;

  readonly mat: THREE.ShaderMaterial;

  constructor(
    scene: THREE.Scene,
    texture: THREE.Texture,
    capacity: number,
    additive = false,
    uvRect: [number, number, number, number] = [0, 0, 1, 1],
  ) {
    this.pos = new Float32Array(capacity * 3);
    this.col = new Float32Array(capacity * 3);
    this.siz = new Float32Array(capacity);
    this.alp = new Float32Array(capacity);
    for (let i = 0; i < capacity; i++) {
      this.items.push({
        x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 1, size: 1,
        r: 1, g: 1, b: 1, alpha: 1, gravity: 0, drag: 0, rot: 0, rotV: 0, flutter: 0, active: false,
      });
      this.pos[i * 3 + 1] = -999;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.siz, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alp, 1));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 100);
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: texture },
        uScale: { value: 600 },
        uUvRect: { value: new THREE.Vector4(uvRect[0], uvRect[1], uvRect[2], uvRect[3]) },
      },
      vertexShader: `
        attribute vec3 aColor;
        attribute float aSize;
        attribute float aAlpha;
        uniform float uScale;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vColor = aColor;
          vAlpha = aAlpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * uScale / max(1.0, -mv.z);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        uniform vec4 uUvRect;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vec2 uv = uUvRect.xy + vec2(gl_PointCoord.x * uUvRect.z, (1.0 - gl_PointCoord.y) * uUvRect.w);
          vec4 t = texture2D(uMap, uv);
          gl_FragColor = vec4(vColor * t.rgb, t.a * vAlpha);
          if (gl_FragColor.a < 0.01) discard;
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 20;
    scene.add(this.points);
  }

  setScale(s: number): void {
    this.mat.uniforms.uScale.value = s;
  }

  spawn(p: Partial<P>): void {
    // 找一个未激活的槽位（环形）
    let idx = -1;
    for (let i = 0; i < this.items.length; i++) {
      const k = (this.cursor + i) % this.items.length;
      if (!this.items[k].active) {
        idx = k;
        break;
      }
    }
    if (idx < 0) {
      idx = this.cursor;
    }
    this.cursor = (idx + 1) % this.items.length;
    const it = this.items[idx];
    it.x = p.x ?? 0;
    it.y = p.y ?? 0;
    it.z = p.z ?? 0;
    it.vx = p.vx ?? 0;
    it.vy = p.vy ?? 0;
    it.vz = p.vz ?? 0;
    it.life = 0;
    it.maxLife = p.maxLife ?? 0.5;
    it.size = p.size ?? 0.3;
    it.r = p.r ?? 1;
    it.g = p.g ?? 1;
    it.b = p.b ?? 1;
    it.alpha = p.alpha ?? 1;
    it.gravity = p.gravity ?? 0;
    it.drag = p.drag ?? 0;
    it.rot = p.rot ?? 0;
    it.rotV = p.rotV ?? 0;
    it.flutter = p.flutter ?? 0;
    it.active = true;
  }

  update(dt: number): void {
    const { items, pos, col, siz, alp } = this;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!it.active) {
        alp[i] = 0;
        continue;
      }
      it.life += dt;
      if (it.life >= it.maxLife) {
        it.active = false;
        alp[i] = 0;
        pos[i * 3 + 1] = -999;
        continue;
      }
      it.vy -= it.gravity * dt;
      if (it.drag > 0) {
        const f = Math.max(0, 1 - it.drag * dt);
        it.vx *= f;
        it.vz *= f;
        if (it.gravity === 0) it.vy *= f;
      }
      it.x += it.vx * dt;
      it.y += it.vy * dt;
      it.z += it.vz * dt;
      if (it.flutter > 0) {
        it.x += Math.sin(it.life * 9 + i) * it.flutter * dt;
      }
      if (it.y < 0.03 && it.gravity > 0) {
        it.y = 0.03;
        it.vy = Math.abs(it.vy) * 0.25;
        it.vx *= 0.6;
        it.vz *= 0.6;
      }
      const k = it.life / it.maxLife;
      const fade = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
      pos[i * 3] = it.x;
      pos[i * 3 + 1] = it.y;
      pos[i * 3 + 2] = it.z;
      col[i * 3] = it.r;
      col[i * 3 + 1] = it.g;
      col[i * 3 + 2] = it.b;
      siz[i] = it.size * (k < 0.15 ? 0.6 + (k / 0.15) * 0.4 : 1);
      alp[i] = it.alpha * fade;
    }
    const geo = this.points.geometry;
    (geo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (geo.getAttribute('aColor') as THREE.BufferAttribute).needsUpdate = true;
    (geo.getAttribute('aSize') as THREE.BufferAttribute).needsUpdate = true;
    (geo.getAttribute('aAlpha') as THREE.BufferAttribute).needsUpdate = true;
  }
}

interface RingItem {
  mesh: THREE.Mesh;
  t: number;
  dur: number;
  r0: number;
  r1: number;
  alpha: number;
  active: boolean;
}

function hexToRgb(hex: number): [number, number, number] {
  return [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
}

/** 粒子与打击特效：灰尘、碎屑、星星、羽毛、冲击环、速度线 */
export class Vfx {
  private dustPool: PointPool;
  private starPool: PointPool;
  private crumbPool: PointPool;
  private sparkPool: PointPool;
  private featherPool: PointPool;
  private feathers: THREE.Sprite[] = [];
  private featherItems: {
    sp: THREE.Sprite; vx: number; vy: number; vz: number; life: number; maxLife: number;
    rotV: number; flutter: number; active: boolean;
  }[] = [];
  private rings: RingItem[] = [];
  private ringCursor = 0;
  private time = 0;
  /** 粒子数量系数（低端机 0.6，减少填充率与顶点开销） */
  private countScale = 1;

  constructor(private scene: THREE.Scene, atlas?: FxAtlas | null) {
    const soft = makeSoftCircleTexture();
    const star = makeStarTexture();
    const square = makeSquareTexture();
    const feather = makeFeatherTexture();
    // 美术 fx_atlas 就绪时：各粒子池取对应帧（羽毛/灰尘/星星/碎屑/闪光）；缺失时用程序 Canvas 贴图
    let texDust: THREE.Texture = soft;
    let texStar: THREE.Texture = star;
    let texCrumb: THREE.Texture = square;
    let texSpark: THREE.Texture = soft;
    let texFeather: THREE.Texture = feather;
    let rectDust: [number, number, number, number] = [0, 0, 1, 1];
    let rectStar: [number, number, number, number] = [0, 0, 1, 1];
    let rectCrumb: [number, number, number, number] = [0, 0, 1, 1];
    let rectSpark: [number, number, number, number] = [0, 0, 1, 1];
    let rectFeather: [number, number, number, number] = [0, 0, 1, 1];
    let featherSpriteTex: THREE.Texture = feather;
    if (atlas) {
      let W = 1;
      let H = 1;
      for (const f of Object.values(atlas.frames)) {
        W = Math.max(W, f.x + f.w);
        H = Math.max(H, f.y + f.h);
      }
      const rect = (name: string): [number, number, number, number] | null => {
        const f = atlas.frames[name];
        if (!f) return null;
        return [f.x / W, 1 - (f.y + f.h) / H, f.w / W, f.h / H];
      };
      const set = (name: string): [number, number, number, number] => rect(name) ?? [0, 0, 1, 1];
      // 每个粒子池使用独立的贴图克隆（共享图像），并标记所用图集帧名（便于验收/调试）
      const poolTex = (name: string): THREE.Texture => {
        const t = atlas.texture.clone();
        t.needsUpdate = true;
        t.userData.atlasFrame = framesHas(name) ? name : '';
        return t;
      };
      const framesHas = (name: string) => !!atlas.frames[name];
      rectDust = set('dust');
      rectStar = set('star');
      rectCrumb = set('crumb');
      rectSpark = set('flash');
      rectFeather = set('feather');
      texDust = poolTex('dust');
      texStar = poolTex('star');
      texCrumb = poolTex('crumb');
      texSpark = poolTex('flash');
      texFeather = poolTex('feather');
      // 羽毛 Sprite 使用带 offset/repeat 的子贴图（与 atlas 共享图像）
      const sub = atlas.texture.clone();
      sub.offset.set(rectFeather[0], rectFeather[1]);
      sub.repeat.set(rectFeather[2], rectFeather[3]);
      sub.userData.atlasFrame = framesHas('feather') ? 'feather' : '';
      sub.needsUpdate = true;
      featherSpriteTex = sub;
    }
    this.dustPool = new PointPool(scene, texDust, 140, false, rectDust);
    this.starPool = new PointPool(scene, texStar, 80, true, rectStar);
    this.crumbPool = new PointPool(scene, texCrumb, 160, false, rectCrumb);
    this.sparkPool = new PointPool(scene, texSpark, 80, true, rectSpark);
    this.featherPool = new PointPool(scene, texFeather, 64, false, rectFeather);
    // 羽毛精灵池（可旋转的独立 Sprite）
    for (let i = 0; i < 26; i++) {
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: featherSpriteTex, transparent: true, depthWrite: false, color: 0xffffff }),
      );
      sp.visible = false;
      sp.scale.set(0.5, 0.5, 1);
      scene.add(sp);
      this.feathers.push(sp);
      this.featherItems.push({ sp, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 1, rotV: 0, flutter: 0, active: false });
    }
    // 冲击环池
    for (let i = 0; i < 10; i++) {
      const m = new THREE.Mesh(
        new THREE.RingGeometry(0.82, 1.0, 48),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }),
      );
      m.rotation.x = -Math.PI / 2;
      m.visible = false;
      m.renderOrder = 8;
      scene.add(m);
      this.rings.push({ mesh: m, t: 0, dur: 0.3, r0: 0.5, r1: 2, alpha: 1, active: false });
    }
  }

  setQuality(scale: number): void {
    this.countScale = Math.max(0.3, Math.min(1, scale));
  }

  /** 粒子大小随渲染高度缩放（像素） */
  setViewport(heightPx: number): void {
    const scale = heightPx * 0.55;
    for (const p of [this.dustPool, this.starPool, this.crumbPool, this.sparkPool, this.featherPool]) p.setScale(scale);
  }

  // ── 发射器（坐标：世界坐标）────────────────────────────
  dust(x: number, y: number, z: number, count: number, color = 0xd9c3a0, spread = 1.2): void {
    const [r, g, b] = hexToRgb(color);
    count = Math.max(1, Math.round(count * this.countScale));
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 0.4 + Math.random() * spread;
      this.dustPool.spawn({
        x, y: y + 0.05, z,
        vx: Math.cos(a) * sp, vy: 0.6 + Math.random() * 1.4, vz: Math.sin(a) * sp,
        maxLife: 0.45 + Math.random() * 0.35, size: 0.28 + Math.random() * 0.34,
        r, g, b, alpha: 0.55, gravity: 1.2, drag: 2.4,
      });
    }
  }

  crumbs(x: number, y: number, z: number, color: number, count: number, speed = 2.2): void {
    const [r, g, b] = hexToRgb(color);
    count = Math.max(1, Math.round(count * this.countScale));
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 0.5 + Math.random() * speed;
      this.crumbPool.spawn({
        x, y: y + 0.1, z,
        vx: Math.cos(a) * sp, vy: 1.6 + Math.random() * 2.2, vz: Math.sin(a) * sp,
        maxLife: 0.5 + Math.random() * 0.35, size: 0.16 + Math.random() * 0.14,
        r, g, b, alpha: 1, gravity: 9, drag: 0.6,
      });
    }
  }

  stars(x: number, y: number, z: number, count: number, color = 0xffd166): void {
    const [r, g, b] = hexToRgb(color);
    count = Math.max(1, Math.round(count * this.countScale));
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.5;
      const sp = 0.7 + Math.random() * 0.8;
      this.starPool.spawn({
        x, y: y + 0.5, z,
        vx: Math.cos(a) * sp, vy: 1.2 + Math.random() * 1.2, vz: Math.sin(a) * sp,
        maxLife: 0.6 + Math.random() * 0.3, size: 0.42 + Math.random() * 0.2,
        r, g, b, alpha: 1, gravity: 0.6, drag: 1.6,
      });
    }
  }

  sparks(x: number, y: number, z: number, color: number, count: number, dirX = 0, dirZ = 0): void {
    const [r, g, b] = hexToRgb(color);
    count = Math.max(1, Math.round(count * this.countScale));
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 0.8 + Math.random() * 2.2;
      this.sparkPool.spawn({
        x, y, z,
        vx: Math.cos(a) * sp + dirX * 1.5, vy: 0.8 + Math.random() * 1.8, vz: Math.sin(a) * sp + dirZ * 1.5,
        maxLife: 0.28 + Math.random() * 0.22, size: 0.2 + Math.random() * 0.16,
        r, g, b, alpha: 1, gravity: 3, drag: 1.8,
      });
    }
  }

  feathersBurst(x: number, y: number, z: number, count: number, colors: number[] = [0xfff3d6, 0x7fe3d6, 0x2ec4b6]): void {
    count = Math.max(1, Math.round(count * this.countScale));
    let spawned = 0;
    for (const it of this.featherItems) {
      if (spawned >= count) break;
      if (it.active) continue;
      const a = Math.random() * Math.PI * 2;
      const sp = 0.8 + Math.random() * 1.8;
      it.vx = Math.cos(a) * sp;
      it.vy = 2.2 + Math.random() * 2.0;
      it.vz = Math.sin(a) * sp;
      it.life = 0;
      it.maxLife = 0.8 + Math.random() * 0.45;
      it.rotV = (Math.random() - 0.5) * 9;
      it.flutter = 1.5 + Math.random();
      it.active = true;
      const sp2 = it.sp;
      sp2.visible = true;
      sp2.position.set(x, y + 0.3, z);
      sp2.material.color.setHex(colors[spawned % colors.length]);
      sp2.material.rotation = Math.random() * Math.PI * 2;
      const s = 0.38 + Math.random() * 0.2;
      sp2.scale.set(s, s, 1);
      spawned++;
    }
  }

  ring(x: number, z: number, color: number, r0: number, r1: number, dur: number, alpha = 0.9, y = 0.03): void {
    const it = this.rings[this.ringCursor];
    this.ringCursor = (this.ringCursor + 1) % this.rings.length;
    it.t = 0;
    it.dur = dur;
    it.r0 = r0;
    it.r1 = r1;
    it.alpha = alpha;
    it.active = true;
    const m = it.mesh;
    m.visible = true;
    m.position.set(x, y, z);
    m.scale.setScalar(r0);
    (m.material as THREE.MeshBasicMaterial).color.setHex(color);
    (m.material as THREE.MeshBasicMaterial).opacity = alpha;
  }

  /** 慢刀落空/命中：桌面扩散红白冲击环 + 灰尘 + 小裂纹感 */
  slowImpact(x: number, z: number, hit: boolean): void {
    this.ring(x, z, hit ? 0xff6b6b : 0xffd9c9, 0.6, 3.4, 0.38, 0.95);
    this.ring(x, z, 0xe63946, 0.3, 2.6, 0.3, 0.5);
    this.dust(x, 0.1, z, hit ? 12 : 8, 0xd9c3a0, 1.6);
    this.crumbs(x, 0.05, z, 0x8a6a48, 6, 1.6);
  }

  /** 快刀落空/命中：银色火花 + 短促闪光 */
  fastImpact(ax: number, az: number, tx: number, tz: number, hit: boolean): void {
    const dx = tx - ax;
    const dz = tz - az;
    const len = Math.hypot(dx, dz) || 1;
    this.sparks(tx, 0.25, tz, hit ? 0xffc069 : 0xe8eef5, hit ? 12 : 7, dx / len, dz / len);
    this.ring(tx, tz, hit ? 0xff9f1c : 0xffe9c9, 0.3, 1.5, 0.26, 0.85);
    this.dust(tx, 0.1, tz, hit ? 6 : 4, 0xd9c3a0, 0.9);
  }

  /** 冲刺速度线 */
  dashTrail(x: number, z: number, dirX: number, dirZ: number): void {
    for (let i = 0; i < 7; i++) {
      this.sparkPool.spawn({
        x: x - dirX * (0.2 + Math.random() * 1.6) + (Math.random() - 0.5) * 0.7,
        y: 0.25 + Math.random() * 0.5,
        z: z - dirZ * (0.2 + Math.random() * 1.6) + (Math.random() - 0.5) * 0.7,
        vx: -dirX * 2.2, vy: 0.2, vz: -dirZ * 2.2,
        maxLife: 0.24, size: 0.34, r: 1, g: 0.95, b: 0.75, alpha: 0.7, gravity: 0, drag: 0,
      });
    }
  }

  update(dt: number, elapsed: number): void {
    this.time = elapsed;
    this.dustPool.update(dt);
    this.starPool.update(dt);
    this.crumbPool.update(dt);
    this.sparkPool.update(dt);
    this.featherPool.update(dt);

    for (const it of this.featherItems) {
      if (!it.active) continue;
      it.life += dt;
      if (it.life >= it.maxLife) {
        it.active = false;
        it.sp.visible = false;
        continue;
      }
      it.vy -= 4.6 * dt;
      it.vx *= Math.max(0, 1 - 1.6 * dt);
      it.vz *= Math.max(0, 1 - 1.6 * dt);
      it.sp.position.x += (it.vx + Math.sin(it.life * 8 + it.rotV) * it.flutter) * dt;
      it.sp.position.y += it.vy * dt;
      it.sp.position.z += (it.vz + Math.cos(it.life * 7 + it.rotV) * it.flutter * 0.5) * dt;
      if (it.sp.position.y < 0.06) {
        it.sp.position.y = 0.06;
        it.vy = 0;
        it.vx *= 0.8;
        it.vz *= 0.8;
      }
      it.sp.material.rotation += it.rotV * dt;
      const k = it.life / it.maxLife;
      it.sp.material.opacity = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1;
    }

    for (const r of this.rings) {
      if (!r.active) continue;
      r.t += dt;
      const k = r.t / r.dur;
      if (k >= 1) {
        r.active = false;
        r.mesh.visible = false;
        continue;
      }
      const e = 1 - Math.pow(1 - k, 2.4);
      r.mesh.scale.setScalar(r.r0 + (r.r1 - r.r0) * e);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = r.alpha * (1 - k);
    }
  }
}
