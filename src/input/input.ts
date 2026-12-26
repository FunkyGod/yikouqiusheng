import { CONFIG } from '../core/config';
import type { GameSim } from '../core/sim';
import type { UI } from '../ui/hud';

export interface InputDeps {
  stage: HTMLElement;
  joyLayer: HTMLElement;
  ui: UI;
  getSim: () => GameSim | null;
  isPlaying: () => boolean;
  screenToTable: (clientX: number, clientY: number) => { x: number; z: number } | null;
  onPauseRequest: () => void;
}

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

/**
 * 单手输入：按住拖动=奔跑；拖到外圈=冲刺（一次按住只触发一次）；轻点桌面=扑跃。
 * 另附键盘映射（PC 测试）：WASD/方向键奔跑，Shift 冲刺，空格扑跃，Esc 暂停。
 */
export class InputController {
  private pointerId: number | null = null;
  private startX = 0;
  private startY = 0;
  private startT = 0;
  private maxMove = 0;
  private dragging = false;
  private dashHoldFired = false;
  private edgeGuard = false;
  private active = false;
  private joyOrigin = { x: 0, y: 0 };

  private keys = new Set<string>();
  private kbDir = { x: 0, z: 0 };
  private mouseX = 0;
  private mouseY = 0;
  private hasMouse = false;
  private lastDashDir = { x: 0, z: 1 };
  private bound = false;

  constructor(private deps: InputDeps) {}

  attach(): void {
    this.active = true;
    if (!this.bound) {
      this.bound = true;
      const el = this.deps.joyLayer;
      el.addEventListener('pointerdown', this.onPointerDown);
      el.addEventListener('pointermove', this.onPointerMove);
      el.addEventListener('pointerup', this.onPointerUp);
      el.addEventListener('pointercancel', this.onPointerUp);
      el.addEventListener('contextmenu', (e) => e.preventDefault());
      window.addEventListener('keydown', this.onKeyDown);
      window.addEventListener('keyup', this.onKeyUp);
      window.addEventListener('blur', this.onBlur);
      window.addEventListener('pointermove', this.onMouseMove, { passive: true });
    }
    this.reset();
  }

  detach(): void {
    this.active = false;
    this.reset();
    this.keys.clear();
    this.kbDir.x = 0;
    this.kbDir.z = 0;
    this.deps.ui.hideJoystick();
  }

  private reset(): void {
    this.pointerId = null;
    this.dragging = false;
    this.dashHoldFired = false;
    this.maxMove = 0;
    this.edgeGuard = false;
    this.deps.ui.hideJoystick();
  }

  private rect(): DOMRect {
    return this.deps.stage.getBoundingClientRect();
  }

  private local(clientX: number, clientY: number): { x: number; y: number } {
    const r = this.rect();
    return { x: clientX - r.left, y: clientY - r.top };
  }

  private thresholds(): { dead: number; full: number; ring: number } {
    const w = this.rect().width;
    return {
      dead: CONFIG.input.deadzonePx(w),
      full: CONFIG.input.fullSpeedPx(w),
      ring: CONFIG.input.dashRingPx(w),
    };
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (!this.active || !this.deps.isPlaying()) return;
    const sim = this.deps.getSim();
    if (!sim || sim.paused) return;
    if (this.pointerId !== null) return; // 多指：只认第一根手指
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const r = this.rect();
    const p = this.local(e.clientX, e.clientY);
    // 顶部 HUD 区域不响应移动/扑跃
    if (p.y < r.height * 0.085) return;
    this.pointerId = e.pointerId;
    try {
      this.deps.joyLayer.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    this.startX = e.clientX;
    this.startY = e.clientY;
    this.startT = performance.now();
    this.maxMove = 0;
    this.dragging = false;
    this.dashHoldFired = false;
    const w = r.width;
    const edge = w * CONFIG.input.edgeGuardFrac;
    this.edgeGuard = p.x < edge || p.x > w - edge || p.y > r.height * (1 - CONFIG.input.edgeGuardFrac);
    this.joyOrigin = { x: p.x, y: p.y };
    const t = this.thresholds();
    this.deps.ui.showJoystick(
      p.x,
      p.y,
      t.ring + Math.max(10, w * 0.02),
      t.full,
      Math.max(14, w * 0.036),
      sim.dashCooldownLeft <= 0,
    );
    // 手指落在底部/顶部也不拦截
    e.preventDefault();
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.active || e.pointerId !== this.pointerId) return;
    const sim = this.deps.getSim();
    if (!sim || sim.paused) return;
    const dx = e.clientX - this.startX;
    const dy = e.clientY - this.startY;
    const dist = Math.hypot(dx, dy);
    this.maxMove = Math.max(this.maxMove, dist);
    const t = this.thresholds();
    this.deps.ui.updateJoystick(this.joyOrigin.x, this.joyOrigin.y, dx, dy);
    if (dist > t.dead) {
      this.dragging = true;
      const mag = clamp((dist - t.dead) / Math.max(1, t.full - t.dead), 0, 1);
      sim.setMove(dx, dy, mag);
      if (mag > 0.05) {
        const l = Math.hypot(dx, dy) || 1;
        this.lastDashDir = { x: dx / l, z: dy / l };
      }
    } else if (this.dragging) {
      sim.clearMove();
    }
    if (dist >= t.ring) {
      if (!this.dashHoldFired) {
        this.dashHoldFired = true;
        sim.pressDash(dx, dy);
      }
    } else if (dist < t.ring * 0.82) {
      this.dashHoldFired = false;
    }
    e.preventDefault();
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (e.pointerId !== this.pointerId) return;
    const sim = this.deps.getSim();
    const r = this.rect();
    const duration = (performance.now() - this.startT) / 1000;
    const p = this.local(e.clientX, e.clientY);
    const wasTap =
      duration <= CONFIG.input.tapMaxTime && this.maxMove <= CONFIG.input.tapMaxMovePx && !this.edgeGuard;
    this.pointerId = null;
    this.dragging = false;
    this.dashHoldFired = false;
    this.deps.ui.hideJoystick();
    if (sim) sim.clearMove();
    if (!wasTap || !sim || sim.paused || !this.deps.isPlaying()) return;
    // 轻点扑跃：落点必须在觅食区（屏幕 y 44–88% 附近）且不在 HUD 区域
    const fy = p.y / r.height;
    if (fy < 0.1 || fy > 0.885) return;
    if (p.x < r.width * 0.03 || p.x > r.width * 0.97) return;
    const table = this.deps.screenToTable(e.clientX, e.clientY);
    if (!table) return;
    if (table.x < 4 || table.x > 96 || table.z < 2 || table.z > 96) return;
    sim.pressJump(table.x, table.z);
  };

  // ── 键盘（PC 测试）──────────────────────────────────────
  private onKeyDown = (e: KeyboardEvent): void => {
    if (!this.deps.isPlaying()) return;
    const sim = this.deps.getSim();
    if (!sim) return;
    if (e.code === 'Escape' || e.code === 'KeyP') {
      this.deps.onPauseRequest();
      e.preventDefault();
      return;
    }
    if (sim.paused) return;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    this.keys.add(e.code);
    this.updateKbDir();
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      const d = this.kbDir.x !== 0 || this.kbDir.z !== 0 ? this.kbDir : this.lastDashDir;
      sim.pressDash(d.x, d.z);
    } else if (e.code === 'Space') {
      const b = sim.bird;
      let tx: number;
      let tz: number;
      const mt = this.hasMouse ? this.deps.screenToTable(this.mouseX, this.mouseY) : null;
      if (mt && mt.x >= CONFIG.forage.minX && mt.x <= CONFIG.forage.maxX && mt.z >= CONFIG.forage.minZ && mt.z <= CONFIG.forage.maxZ) {
        tx = mt.x;
        tz = mt.z;
      } else if (this.kbDir.x !== 0 || this.kbDir.z !== 0) {
        tx = b.x + this.kbDir.x * CONFIG.jumpDistance;
        tz = b.z + this.kbDir.z * CONFIG.jumpDistance;
      } else {
        // 无方向键：原地起跳
        tx = b.x;
        tz = b.z;
      }
      sim.pressJump(tx, tz);
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
    this.updateKbDir();
    if (!this.active) return;
    const sim = this.deps.getSim();
    if (sim && this.pointerId === null) sim.clearMove();
  };

  private onBlur = (): void => {
    this.keys.clear();
    this.kbDir.x = 0;
    this.kbDir.z = 0;
  };

  private onMouseMove = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse') {
      this.mouseX = e.clientX;
      this.mouseY = e.clientY;
      this.hasMouse = true;
    }
  };

  private updateKbDir(): void {
    let x = 0;
    let z = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) x -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) x += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) z -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) z += 1;
    const l = Math.hypot(x, z);
    if (l > 0) {
      this.kbDir = { x: x / l, z: z / l };
      this.lastDashDir = { ...this.kbDir };
    } else {
      this.kbDir = { x: 0, z: 0 };
    }
  }

  /** 每帧调用：把键盘方向输入同步给 sim */
  update(): void {
    if (!this.active) return;
    const sim = this.deps.getSim();
    if (!sim || sim.paused) return;
    if (this.kbDir.x !== 0 || this.kbDir.z !== 0) {
      if (this.pointerId === null) sim.setMove(this.kbDir.x, this.kbDir.z, 1);
    }
  }
}
