import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/** 桌面坐标（x 0–100 左→右，z 0–100 人类→镜头）→ 世界坐标（x -5..5, z -5..5, 1 单位 = 10 桌面单位） */
export function tableToWorld(tx: number, tz: number, y = 0): THREE.Vector3 {
  return new THREE.Vector3((tx - 50) / 10, y, (tz - 50) / 10);
}

export function worldToTable(x: number, z: number): { x: number; z: number } {
  return { x: x * 10 + 50, z: z * 10 + 50 };
}

const DESIGN_HALF_TAN = Math.tan((23 * Math.PI) / 180) * (9 / 16); // 设计基准 9:16、垂直 FOV 46°
const PITCH = (52 * Math.PI) / 180;
const CAM_R = 22.288;
const CAM_ZC = -2.3;
/** 觅食区近端在屏幕上的目标位置（占屏高比例），用于不同宽高比的竖向对齐 */
const FORAGE_BOTTOM_SCREEN_Y = 0.845;

function makeWoodTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 512, 512);
  grad.addColorStop(0, '#cfa774');
  grad.addColorStop(0.5, '#c89f6e');
  grad.addColorStop(1, '#c19663');
  g.fillStyle = grad;
  g.fillRect(0, 0, 512, 512);
  // 低对比木纹（横向波浪线）
  let seed = 1337;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 90; i++) {
    const y0 = rnd() * 512;
    const amp = 2 + rnd() * 5;
    const alpha = 0.035 + rnd() * 0.06;
    g.strokeStyle = rnd() > 0.45 ? `rgba(110,70,35,${alpha})` : `rgba(240,214,170,${alpha})`;
    g.lineWidth = 0.8 + rnd() * 2.2;
    g.beginPath();
    for (let x = 0; x <= 512; x += 16) {
      const y = y0 + Math.sin(x * 0.018 + i) * amp + Math.sin(x * 0.05 + i * 3.1) * amp * 0.35;
      if (x === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.stroke();
  }
  // 细微木板拼缝
  for (const y of [128, 256, 384]) {
    g.fillStyle = 'rgba(90,60,30,0.10)';
    g.fillRect(0, y, 512, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function makeBackdropTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, '#0a1e24');
  grad.addColorStop(0.5, '#123039');
  grad.addColorStop(1, '#163a41');
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 512);
  // 暗角
  const rad = g.createRadialGradient(128, 250, 40, 128, 250, 260);
  rad.addColorStop(0, 'rgba(60,120,120,0.16)');
  rad.addColorStop(1, 'rgba(0,0,0,0.25)');
  g.fillStyle = rad;
  g.fillRect(0, 0, 256, 512);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeNightWindowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#0c2038');
  grad.addColorStop(0.7, '#163a55');
  grad.addColorStop(1, '#1d4a63');
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  // 月亮
  g.fillStyle = '#fff3c4';
  g.beginPath();
  g.arc(188, 62, 22, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = 'rgba(12,32,56,0.9)';
  g.beginPath();
  g.arc(198, 56, 19, 0, Math.PI * 2);
  g.fill();
  // 星星
  let s = 7;
  const rnd = () => {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    return s / 0x7fffffff;
  };
  for (let i = 0; i < 26; i++) {
    g.fillStyle = `rgba(255,245,210,${0.35 + rnd() * 0.55})`;
    g.beginPath();
    g.arc(rnd() * 256, rnd() * 160, 0.8 + rnd() * 1.4, 0, Math.PI * 2);
    g.fill();
  }
  // 远处楼房剪影
  g.fillStyle = '#0a1a2a';
  g.fillRect(0, 190, 50, 66);
  g.fillRect(58, 170, 40, 86);
  g.fillRect(150, 182, 46, 74);
  g.fillRect(206, 200, 50, 56);
  g.fillStyle = 'rgba(255,210,120,0.65)';
  for (let i = 0; i < 10; i++) {
    g.fillRect(10 + (i % 5) * 9 + Math.floor(i / 5) * 60, 205 + (i % 3) * 16, 5, 7);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly canvas: HTMLCanvasElement;
  width = 360;
  height = 640;
  private basePos = new THREE.Vector3();
  private shakeT = 0;
  private shakeDur = 0;
  private shakeAmp = 0;
  private raycaster = new THREE.Raycaster();
  private tablePlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private lampLight!: THREE.PointLight;
  private time = 0;
  /** 程序生成的占位场景（美术 env_dinner.glb 就绪时隐藏） */
  private procEnv = new THREE.Group();
  private envRoot: THREE.Object3D | null = null;
  /** 设备像素比上限（低端机 1.5 / 常规 2；帧率不足时由 main 动态下调） */
  private maxPixelRatio = 2;
  private keyLight!: THREE.DirectionalLight;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.maxPixelRatio));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene.background = new THREE.Color(0x0c2228);

    this.camera = new THREE.PerspectiveCamera(46, 9 / 16, 0.1, 120);
    this.scene.add(this.procEnv);
    this.buildLights();
  }

  async loadEnvironment(): Promise<void> {
    try {
      const { scene } = await new GLTFLoader().loadAsync((import.meta.env.BASE_URL || './') + 'models/env_dinner.glb');
      if (!scene.getObjectByName('env_table') || !scene.getObjectByName('env_mat')) throw new Error('Incomplete dinner scene');
      scene.scale.setScalar(10);
      scene.traverse(o => {
        if (!(o instanceof THREE.Mesh)) return;
        o.receiveShadow = o.name !== 'env_kitchen';
        o.castShadow = ['env_plate', 'env_glass', 'env_salt', 'env_napkin'].includes(o.name);
      });
      this.procEnv.visible = false;
      this.envRoot = scene;
      this.scene.add(scene);
      this.scene.background = new THREE.Color(0x0a1c22);
    } catch (error) {
      console.warn('[assets] 环境未就绪，使用内置餐桌', error);
      this.buildRoom();
      this.buildTable();
      this.buildProps();
    }
  }

  private buildLights(): void {
    const hemi = new THREE.HemisphereLight(0xd8ecff, 0x4a3324, 0.62);
    this.scene.add(hemi);

    // 暖色主光：左上打向人类和桌面，投射阴影
    const key = new THREE.DirectionalLight(0xffd9a8, 1.65);
    key.position.set(-7, 15, 9);
    key.target.position.set(0, 0, -1.5);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -9;
    key.shadow.camera.right = 9;
    key.shadow.camera.top = 11;
    key.shadow.camera.bottom = -8;
    key.shadow.camera.near = 2;
    key.shadow.camera.far = 40;
    key.shadow.bias = -0.0008;
    key.shadow.normalBias = 0.03;
    key.shadow.radius = 3;
    this.keyLight = key;
    this.scene.add(key);
    this.scene.add(key.target);

    // 冷色轮廓光（右后）
    const rim = new THREE.DirectionalLight(0x7fd8ff, 0.55);
    rim.position.set(8, 8, -9);
    rim.target.position.set(0, 2, -3);
    this.scene.add(rim);
    this.scene.add(rim.target);

    // 吊灯暖光
    this.lampLight = new THREE.PointLight(0xffb469, 60, 26, 2);
    this.lampLight.position.set(-4.2, 5.9, -9.0);
    this.scene.add(this.lampLight);
  }

  private buildRoom(): void {
    // 背景墙
    const wall = new THREE.Mesh(
      new THREE.PlaneGeometry(64, 44),
      new THREE.MeshBasicMaterial({ map: makeBackdropTexture() }),
    );
    wall.position.set(0, 7, -12.8);
    this.procEnv.add(wall);

    const cabinetMat = new THREE.MeshStandardMaterial({ color: 0x1c4a52, roughness: 0.8, metalness: 0.05 });
    const cabinetDark = new THREE.MeshStandardMaterial({ color: 0x14363d, roughness: 0.85 });
    const counterMat = new THREE.MeshStandardMaterial({ color: 0x2f6062, roughness: 0.6 });

    // 后方台面 + 下柜（台面线约在屏幕上方两侧可见）
    const counter = new THREE.Mesh(new THREE.BoxGeometry(36, 0.42, 2.4), counterMat);
    counter.position.set(0, 2.95, -11.4);
    this.procEnv.add(counter);
    const lower = new THREE.Mesh(new THREE.BoxGeometry(36, 3.0, 2.0), cabinetMat);
    lower.position.set(0, 1.45, -11.6);
    this.procEnv.add(lower);
    for (let x = -15; x <= 15; x += 3.0) {
      const seam = new THREE.Mesh(new THREE.BoxGeometry(0.07, 2.5, 0.05), cabinetDark);
      seam.position.set(x, 1.45, -10.58);
      this.procEnv.add(seam);
    }
    // 上柜（左右两侧，中间留给人物头部）
    for (const side of [-1, 1]) {
      const upper = new THREE.Mesh(new THREE.BoxGeometry(8.5, 4.4, 1.5), cabinetMat);
      upper.position.set(side * 7.6, 5.3, -11.9);
      this.procEnv.add(upper);
      const handle = new THREE.Mesh(
        new THREE.BoxGeometry(0.16, 1.0, 0.12),
        new THREE.MeshStandardMaterial({ color: 0xd9b36c, roughness: 0.35, metalness: 0.7 }),
      );
      handle.position.set(side * 4.3, 5.0, -11.1);
      this.procEnv.add(handle);
    }

    // 右侧窗户（夜景）
    const win = new THREE.Mesh(
      new THREE.PlaneGeometry(4.4, 3.3),
      new THREE.MeshBasicMaterial({ map: makeNightWindowTexture() }),
    );
    win.position.set(3.5, 4.55, -11.0);
    this.procEnv.add(win);
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x2b4a48, roughness: 0.7 });
    for (const [w, h, x, y] of [
      [4.8, 0.24, 3.5, 6.3],
      [4.8, 0.24, 3.5, 2.8],
      [0.24, 3.6, 1.22, 4.55],
      [0.24, 3.6, 5.78, 4.55],
      [0.13, 3.3, 3.5, 4.55],
      [4.5, 0.13, 3.5, 4.55],
    ] as const) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.18), frameMat);
      bar.position.set(x, y, -10.9);
      this.procEnv.add(bar);
    }

    // 吊灯（左上，灯罩落在屏幕上方 6–12% 区域）
    const lampMat = new THREE.MeshStandardMaterial({ color: 0x1c3a3c, roughness: 0.55, metalness: 0.4 });
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 9, 6), lampMat);
    cord.position.set(-4.35, 10.4, -9.8);
    this.procEnv.add(cord);
    const shade = new THREE.Mesh(new THREE.ConeGeometry(1.35, 1.0, 24, 1, true), lampMat);
    shade.position.set(-4.35, 6.45, -9.8);
    shade.material.side = THREE.DoubleSide;
    this.procEnv.add(shade);
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.36, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0xffe2a8 }),
    );
    bulb.position.set(-4.35, 6.05, -9.8);
    this.procEnv.add(bulb);
    const glow = new THREE.Mesh(
      new THREE.CircleGeometry(1.12, 24),
      new THREE.MeshBasicMaterial({ color: 0xffcf8a, transparent: true, opacity: 0.55, side: THREE.DoubleSide }),
    );
    glow.rotation.x = Math.PI / 2;
    glow.position.set(-4.35, 6.02, -9.8);
    this.procEnv.add(glow);

    // 台面左侧罐子
    const jarColors = [0xc98a4a, 0xd9b36c, 0x8fae7a];
    jarColors.forEach((col, i) => {
      const jar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.36, 0.33, 0.95, 14),
        new THREE.MeshStandardMaterial({ color: col, roughness: 0.45, transparent: true, opacity: 0.94 }),
      );
      jar.position.set(-2.5 + i * 0.82, 3.66, -10.9);
      this.procEnv.add(jar);
      const lid = new THREE.Mesh(
        new THREE.CylinderGeometry(0.38, 0.38, 0.16, 14),
        new THREE.MeshStandardMaterial({ color: 0x2b4a48, roughness: 0.5, metalness: 0.3 }),
      );
      lid.position.set(-2.5 + i * 0.82, 4.2, -10.9);
      this.procEnv.add(lid);
    });

    // 台面右侧盆栽（窗边）
    const pot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.32, 0.66, 14),
      new THREE.MeshStandardMaterial({ color: 0xb8663a, roughness: 0.75 }),
    );
    pot.position.set(1.72, 3.5, -10.75);
    this.procEnv.add(pot);
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x3f8f5c, roughness: 0.7 });
    for (let i = 0; i < 6; i++) {
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8), leafMat);
      leaf.scale.set(0.55, 1.35, 0.3);
      const a = (i / 6) * Math.PI * 2;
      leaf.position.set(1.72 + Math.cos(a) * 0.3, 4.28 + (i % 2) * 0.3, -10.75 + Math.sin(a) * 0.16);
      leaf.rotation.z = Math.cos(a) * 0.6;
      leaf.rotation.x = Math.sin(a) * 0.3;
      this.procEnv.add(leaf);
    }
  }

  private buildTable(): void {
    const woodTex = makeWoodTexture();
    woodTex.repeat.set(1.4, 1.35);
    const top = new THREE.Mesh(
      new THREE.BoxGeometry(13.2, 0.5, 12.6),
      new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.78, metalness: 0.02 }),
    );
    top.position.set(0, -0.25, 0.3);
    top.receiveShadow = true;
    this.procEnv.add(top);

    // 深青色桌沿（托盘式边框）
    const rimMat = new THREE.MeshStandardMaterial({ color: 0x2a6f6b, roughness: 0.62, metalness: 0.05 });
    const rimH = 0.42;
    const rims: [number, number, number, number, number][] = [
      // w, h, d, x, z
      [13.9, rimH, 0.5, 0, -6.1],
      [13.9, rimH, 0.5, 0, 6.7],
      [0.5, rimH, 13.3, -6.7, 0.3],
      [0.5, rimH, 13.3, 6.7, 0.3],
    ];
    for (const [w, h, d, x, z] of rims) {
      const rim = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), rimMat);
      rim.position.set(x, -0.06, z);
      rim.receiveShadow = true;
      rim.castShadow = true;
      this.procEnv.add(rim);
    }
    // 桌下暗色围板
    const skirt = new THREE.Mesh(
      new THREE.BoxGeometry(14.2, 4.5, 13.4),
      new THREE.MeshStandardMaterial({ color: 0x14343a, roughness: 0.9 }),
    );
    skirt.position.set(0, -2.8, 0.3);
    this.procEnv.add(skirt);

    // 桌垫：沿觅食区边缘一圈低饱和深青色（x 10–90 / z 8–90 → 世界 x ±4 / z -4.2..4.0）
    const outer = new THREE.Shape();
    const ox = 4.42,
      oz0 = -4.62,
      oz1 = 4.42;
    outer.moveTo(-ox, -oz1);
    outer.lineTo(ox, -oz1);
    outer.lineTo(ox, -oz0);
    outer.lineTo(-ox, -oz0);
    outer.closePath();
    const hole = new THREE.Path();
    const ix = 4.02,
      iz0 = -4.22,
      iz1 = 4.02;
    hole.moveTo(-ix, -iz1);
    hole.lineTo(-ix, -iz0);
    hole.lineTo(ix, -iz0);
    hole.lineTo(ix, -iz1);
    hole.closePath();
    outer.holes.push(hole);
    const matGeo = new THREE.ShapeGeometry(outer);
    const mat = new THREE.Mesh(
      matGeo,
      new THREE.MeshStandardMaterial({
        color: 0x2a6f6b,
        roughness: 0.8,
        transparent: true,
        opacity: 0.72,
      }),
    );
    // ShapeGeometry 在 XY 平面，旋转到 XZ 平面：shape 的 y → 世界 -z（旋转 -90° 后 y→-z）
    mat.rotation.x = -Math.PI / 2;
    mat.position.y = 0.008;
    mat.receiveShadow = true;
    this.procEnv.add(mat);
  }

  private buildProps(): void {
    // 牛排盘（人类右手边，觅食区外：右下后方）
    const plate = new THREE.Group();
    const plateMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(1.02, 0.86, 0.09, 28),
      new THREE.MeshStandardMaterial({ color: 0xf2ead8, roughness: 0.35 }),
    );
    plateMesh.position.y = 0.05;
    plateMesh.castShadow = true;
    plateMesh.receiveShadow = true;
    plate.add(plateMesh);
    const inner = new THREE.Mesh(
      new THREE.CylinderGeometry(0.76, 0.7, 0.03, 28),
      new THREE.MeshStandardMaterial({ color: 0xe6dcc4, roughness: 0.5 }),
    );
    inner.position.y = 0.095;
    plate.add(inner);
    const steak = new THREE.Mesh(
      new THREE.SphereGeometry(0.5, 16, 12),
      new THREE.MeshStandardMaterial({ color: 0x8a4a2c, roughness: 0.6 }),
    );
    steak.scale.set(1.25, 0.42, 0.9);
    steak.position.set(-0.08, 0.2, 0.02);
    steak.castShadow = true;
    plate.add(steak);
    const garnish = new THREE.Mesh(
      new THREE.SphereGeometry(0.17, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0x5a9a4c, roughness: 0.6 }),
    );
    garnish.position.set(0.42, 0.15, -0.25);
    plate.add(garnish);
    plate.position.set(5.15, 0, -4.7);
    plate.rotation.y = -0.25;
    this.procEnv.add(plate);

    // 玻璃杯（右上角，觅食区外）
    const glass = new THREE.Group();
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0xcfeeff,
      roughness: 0.08,
      metalness: 0.1,
      transparent: true,
      opacity: 0.32,
    });
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.34, 1.5, 20, 1, true), glassMat);
    cup.position.y = 0.75;
    glass.add(cup);
    const bottom = new THREE.Mesh(
      new THREE.CylinderGeometry(0.34, 0.34, 0.08, 20),
      new THREE.MeshStandardMaterial({ color: 0xcfeeff, roughness: 0.1, transparent: true, opacity: 0.4 }),
    );
    bottom.position.y = 0.04;
    glass.add(bottom);
    const water = new THREE.Mesh(
      new THREE.CylinderGeometry(0.39, 0.33, 0.95, 20),
      new THREE.MeshStandardMaterial({ color: 0x7fc8e8, roughness: 0.15, transparent: true, opacity: 0.42 }),
    );
    water.position.y = 0.55;
    glass.add(water);
    glass.position.set(-5.05, 0, -4.35);
    this.procEnv.add(glass);

    // 餐巾（左下角桌沿）
    const napkin = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 0.07, 1.0),
      new THREE.MeshStandardMaterial({ color: 0xe8d9bd, roughness: 0.9 }),
    );
    napkin.position.set(-5.5, 0.045, 4.9);
    napkin.rotation.y = 0.32;
    napkin.castShadow = true;
    napkin.receiveShadow = true;
    this.procEnv.add(napkin);
    const napkin2 = napkin.clone();
    napkin2.position.set(-5.45, 0.11, 4.88);
    napkin2.rotation.y = 0.22;
    this.procEnv.add(napkin2);

    // 盐瓶（右下角桌沿）
    const shaker = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.34, 0.95, 16),
      new THREE.MeshStandardMaterial({ color: 0xf4f0e6, roughness: 0.25 }),
    );
    body.position.y = 0.48;
    body.castShadow = true;
    shaker.add(body);
    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.3, 0.28, 0.28, 16),
      new THREE.MeshStandardMaterial({ color: 0xb9c2c4, roughness: 0.3, metalness: 0.75 }),
    );
    cap.position.y = 1.08;
    shaker.add(cap);
    shaker.position.set(5.55, 0, 5.05);
    this.procEnv.add(shaker);
  }

  /** 设置设备像素比上限（移动端性能自适应） */
  setMaxPixelRatio(r: number): void {
    this.maxPixelRatio = Math.max(0.75, Math.min(2.5, r));
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.maxPixelRatio));
  }

  get pixelRatio(): number {
    return this.renderer.getPixelRatio();
  }

  /** 阴影贴图分辨率（低端机 512 / 常规 1024） */
  setShadowQuality(size: number): void {
    const l = this.keyLight;
    if (!l) return;
    l.shadow.mapSize.set(size, size);
    if (l.shadow.map) {
      l.shadow.map.dispose();
      l.shadow.map = null;
    }
  }

  resize(w: number, h: number): void {
    this.width = w;
    this.height = h;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.maxPixelRatio));
    this.renderer.setSize(w, h, false);
    const aspect = w / h;
    // 以 9:16 设计水平视角为基准，竖向更长的屏幕扩展垂直 FOV（上下延展）
    const vFov = (2 * Math.atan(DESIGN_HALF_TAN / aspect) * 180) / Math.PI;
    this.camera.fov = Math.min(78, vFov);
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();

    // 相机基础机位：俯角 52°，正对桌面中心偏后，不旋转不缩放
    const camY = CAM_R * Math.sin(PITCH);
    const camZ = CAM_ZC + CAM_R * Math.cos(PITCH);
    this.camera.position.set(0, camY, camZ);
    this.camera.lookAt(0, 0, CAM_ZC);
    this.camera.updateMatrixWorld();

    // 竖向对齐：让觅食区近端（z=90）始终落在底部 HUD 上方 84.5% 处
    const p = tableToWorld(50, 90, 0).project(this.camera);
    const actualFrac = 0.5 - p.y * 0.5;
    const delta = FORAGE_BOTTOM_SCREEN_Y - actualFrac;
    if (Math.abs(delta) > 1e-4) {
      const depth = this.depthOf(tableToWorld(50, 90, 0));
      const halfH = Math.tan((this.camera.fov * Math.PI) / 360) * depth;
      const shift = delta * 2 * halfH;
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion);
      this.camera.position.addScaledVector(up, shift);
      this.camera.updateMatrixWorld();
    }
    this.basePos.copy(this.camera.position);
  }

  private depthOf(world: THREE.Vector3): number {
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    return world.clone().sub(this.camera.position).dot(fwd);
  }

  /** 屏幕坐标（clientX/clientY）→ 桌面坐标；未命中桌面返回 null */
  screenToTable(clientX: number, clientY: number): { x: number; z: number } | null {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -(((clientY - rect.top) / rect.height) * 2 - 1);
    this.raycaster.setFromCamera(new THREE.Vector2(nx, ny), this.camera);
    const hit = new THREE.Vector3();
    const ok = this.raycaster.ray.intersectPlane(this.tablePlane, hit);
    if (!ok) return null;
    return worldToTable(hit.x, hit.z);
  }

  /** 世界坐标 → 舞台像素坐标（用于 HTML 浮层定位） */
  projectToStage(v: THREE.Vector3): { x: number; y: number } {
    const p = v.clone().project(this.camera);
    return { x: (p.x * 0.5 + 0.5) * this.width, y: (0.5 - p.y * 0.5) * this.height };
  }

  /** 相机震动：amp 为占屏高比例（如 0.006 = 0.6%） */
  addShake(amp: number, dur: number): void {
    // 取较强的一次，避免叠加过猛
    if (amp >= this.shakeAmp * (this.shakeDur > 0 ? 1 : 0) || this.shakeT >= this.shakeDur) {
      this.shakeAmp = amp;
      this.shakeDur = dur;
      this.shakeT = 0;
    }
  }

  update(dt: number): void {
    this.time += dt;
    // 吊灯轻微呼吸
    this.lampLight.intensity = 60 + Math.sin(this.time * 2.1) * 3;
    // 震动
    if (this.shakeT < this.shakeDur && this.shakeDur > 0) {
      this.shakeT += dt;
      const k = Math.max(0, 1 - this.shakeT / this.shakeDur);
      // shakeAmp 为占屏高比例 → 先换算为像素幅度，再按“对焦深度处的世界单位/像素”换算成相机位移
      const ampPx = this.shakeAmp * k * this.height;
      const worldPerPx = (2 * Math.tan((this.camera.fov * Math.PI) / 360) * 22) / this.height;
      const amp = ampPx * worldPerPx;
      const t = this.time * 70;
      const ox = Math.sin(t * 1.3) * amp;
      const oy = Math.cos(t * 1.7) * amp * 0.9;
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion);
      this.camera.position.copy(this.basePos).addScaledVector(right, ox).addScaledVector(up, oy);
      if (this.shakeT >= this.shakeDur) {
        this.camera.position.copy(this.basePos);
        this.shakeAmp = 0;
        this.shakeDur = 0;
      }
      this.camera.updateMatrixWorld();
    }
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }
}
