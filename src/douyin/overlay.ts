import * as THREE from 'three';

/** 独立离屏 2D HUD 画布 + CanvasTexture 正交叠加层（不对主 WebGL 画布调用 getContext('2d')） */
export class Overlay {
  canvas = document.createElement('canvas');
  ctx: CanvasRenderingContext2D;
  W = 1;
  H = 1;
  ratio = 1;
  fontFamily = '"PingFang SC","Microsoft YaHei","Noto Sans SC",sans-serif';
  private texture: THREE.CanvasTexture;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 5);
  private mesh: THREE.Mesh;
  private dirty = true;
  private lastDraw = 0;
  private contextLost = false;

  constructor(private renderer: THREE.WebGLRenderer, private targetCanvas: HTMLCanvasElement) {
    this.ctx = this.canvas.getContext('2d')!;
    this.texture = this.makeTexture();
    this.camera.position.z = 1;
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.MeshBasicMaterial({ map: this.texture, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }),
    );
    this.scene.add(this.mesh);
    targetCanvas.addEventListener('webglcontextlost', this.onLost, false);
    targetCanvas.addEventListener('webglcontextrestored', this.onRestored, false);
    renderer.autoClear = false;
  }

  private makeTexture(): THREE.CanvasTexture {
    const t = new THREE.CanvasTexture(this.canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.generateMipmaps = false;
    t.minFilter = THREE.LinearFilter;
    t.magFilter = THREE.LinearFilter;
    return t;
  }

  private onLost = (e: Event): void => { e.preventDefault?.(); this.contextLost = true; };
  private onRestored = (): void => { this.contextLost = false; this.texture.needsUpdate = true; };

  resize(w: number, h: number, dpr: number): void {
    const ratio = Math.min(dpr || 1, 1.5);
    if (w === this.W && h === this.H && ratio === this.ratio) return;
    this.W = w;
    this.H = h;
    this.ratio = ratio;
    const pw = Math.min(2048, Math.max(1, Math.round(w * ratio)));
    const ph = Math.min(2048, Math.max(1, Math.round(h * ratio)));
    if (this.canvas.width !== pw || this.canvas.height !== ph) {
      this.texture.dispose();
      this.canvas.width = pw;
      this.canvas.height = ph;
      this.texture = this.makeTexture();
      (this.mesh.material as THREE.MeshBasicMaterial).map = this.texture;
      (this.mesh.material as THREE.MeshBasicMaterial).needsUpdate = true;
    }
    this.dirty = true;
  }

  setFont(family: string): void {
    if (!family) return;
    this.fontFamily = JSON.stringify(family) + ',"PingFang SC","Microsoft YaHei","Noto Sans SC",sans-serif';
    this.dirty = true;
  }

  /** 开始绘制：ctx 使用 CSS 像素坐标 */
  begin(now: number): boolean {
    if (!this.dirty && now - this.lastDraw < 33) return false;
    this.lastDraw = now;
    this.dirty = false;
    this.ctx.setTransform(this.canvas.width / this.W, 0, 0, this.canvas.height / this.H, 0, 0);
    this.ctx.clearRect(0, 0, this.W, this.H);
    return true;
  }

  end(): void {
    this.texture.needsUpdate = true;
  }

  render(): void {
    if (this.contextLost) return;
    this.renderer.clearDepth();
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.targetCanvas.removeEventListener('webglcontextlost', this.onLost, false);
    this.targetCanvas.removeEventListener('webglcontextrestored', this.onRestored, false);
    this.texture.dispose();
    (this.mesh.material as THREE.Material).dispose();
    (this.mesh.geometry as THREE.BufferGeometry).dispose();
  }
}
