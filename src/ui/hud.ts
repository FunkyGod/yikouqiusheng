import type { RunResult } from '../core/types';
import type { AudioSettings } from '../audio/audio';
import type { UiAtlas } from '../render/assets';

export type ScreenName = 'start' | 'pause' | 'result' | 'none';

export interface TutorialMsg {
  key: string;
  tag?: string;
  tagKind?: 'slow' | 'fast';
  text: string;
  icon?: 'drag' | 'tap' | 'dash' | 'jump';
}

const ICONS: Record<string, string> = {
  drag: '<svg viewBox="0 0 44 44"><path d="M8 22h22M22 12l10 10-10 10" fill="none" stroke="currentColor" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  tap: '<svg viewBox="0 0 44 44"><circle cx="22" cy="20" r="6" fill="currentColor"/><circle cx="22" cy="20" r="13" fill="none" stroke="currentColor" stroke-width="3" opacity=".6"/><path d="M22 30v8M12 40h20" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/></svg>',
  dash: '<svg viewBox="0 0 44 44"><path d="M25 4 L9 25 H20 L16 40 L35 18 H24 L28 4Z" fill="currentColor"/></svg>',
  jump: '<svg viewBox="0 0 44 44"><path d="M22 38 V16 M12 26 L22 14 L32 26" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};

function $(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`missing element #${id}`);
  return el;
}

export class UI {
  readonly stage: HTMLElement;
  private hud = $('hud');
  private fx = $('fx-layer');
  private joyLayer = $('joy-layer');
  private joy = $('joy');
  private joyOuter = this.joy.querySelector('.joy-outer') as HTMLElement;
  private joyInner = this.joy.querySelector('.joy-inner') as HTMLElement;
  private joyThumb = this.joy.querySelector('.joy-thumb') as HTMLElement;
  private vignette = $('vignette');
  private warmVignette = $('warm-vignette');
  private elScore = $('hud-score');
  private elCombo = $('hud-combo');
  private elMult = $('hud-mult');
  private elFlavor = $('hud-flavor');
  private elDots = $('hud-dots');
  private elTimer = $('hud-timer');
  private elTime = $('hud-time');
  private elHearts = $('hud-hearts');
  private elHint = $('hud-hint');
  private cdDash = $('cd-dash');
  private cdJump = $('cd-jump');
  private screens: Record<Exclude<ScreenName, 'none'>, HTMLElement> = {
    start: $('screen-start'),
    pause: $('screen-pause'),
    result: $('screen-result'),
  };
  private tutorialEl: HTMLElement | null = null;
  private tutorialKey = '';
  private tutorialHideAt = 0;
  private tutorialTopPx: number | null = null;
  private zoneLabels = new Map<number, HTMLElement>();
  private labelPos = new Map<number, { x: number; y: number }>();
  private lastHearts = 3;
  private lastScore = -1;
  private scorePopT = 0;
  private scoreTickTimer = 0;
  private resultAnim: number | null = null;
  onScoreTick: (() => void) | null = null;
  onScoreDone: (() => void) | null = null;
  private comboTimer: number | null = null;

  constructor(stage: HTMLElement) {
    this.stage = stage;
  }

  /**
   * 接入美术 ui_atlas（16 枚图标）：爱心/暂停/计时/冲刺/扑跃/躲避点改用图集背景；
   * 图集缺失时不调用本方法，保留内联 SVG 占位图标。
   */
  applyAtlas(atlas: UiAtlas): void {
    const frames = atlas.frames;
    let W = 1;
    let H = 1;
    for (const f of Object.values(frames)) {
      W = Math.max(W, f.x + f.w);
      H = Math.max(H, f.y + f.h);
    }
    const bg = `url("${atlas.url}")`;
    const size = (name: string): string | null => {
      const f = frames[name];
      return f ? `${(W / f.w) * 100}% ${(H / f.h) * 100}%` : null;
    };
    const pos = (name: string): string | null => {
      const f = frames[name];
      if (!f) return null;
      const px = W - f.w > 0 ? (f.x / (W - f.w)) * 100 : 0;
      const py = H - f.h > 0 ? (f.y / (H - f.h)) * 100 : 0;
      return `${px}% ${py}%`;
    };
    const apply = (el: HTMLElement, frame: string): void => {
      const sz = size(frame);
      const ps = pos(frame);
      if (!sz || !ps) return;
      el.style.backgroundImage = bg;
      el.style.backgroundSize = sz;
      el.style.backgroundPosition = ps;
      el.style.backgroundRepeat = 'no-repeat';
      el.classList.add('atlas-on');
    };
    // 爱心
    const heartFull = pos('heart_full');
    const heartEmpty = pos('heart_empty');
    const heartBroken = pos('heart_broken');
    for (const h of Array.from(this.elHearts.children) as HTMLElement[]) {
      apply(h, 'heart_full');
      if (heartEmpty) h.style.setProperty('--pos-empty', heartEmpty);
      if (heartBroken) h.style.setProperty('--pos-broken', heartBroken);
    }
    // 暂停 / 计时 / 冲刺 / 扑跃 / 躲避点
    const pauseBtn = document.getElementById('btn-pause');
    if (pauseBtn) apply(pauseBtn, 'pause');
    const timerIcon = this.elTimer.querySelector('.timer-icon') as HTMLElement | null;
    if (timerIcon) apply(timerIcon, 'timer');
    const dashRing = this.cdDash.querySelector('.cd-ring') as HTMLElement | null;
    if (dashRing) apply(dashRing, 'dash');
    const jumpRing = this.cdJump.querySelector('.cd-ring') as HTMLElement | null;
    if (jumpRing) apply(jumpRing, 'jump');
    for (const d of Array.from(this.elDots.children) as HTMLElement[]) apply(d, 'dodge');
  }

  // ── 屏幕切换 ──────────────────────────────────────────
  showScreen(name: ScreenName): void {
    for (const k of Object.keys(this.screens) as (keyof typeof this.screens)[]) {
      this.screens[k].classList.toggle('hidden', k !== name);
    }
    this.hud.classList.toggle('hidden', name !== 'none');
    if (name !== 'none') this.hideJoystick();
  }

  setHudVisible(on: boolean): void {
    this.hud.classList.toggle('hidden', !on);
  }

  // ── HUD ───────────────────────────────────────────────
  resetHud(): void {
    this.lastHearts = 3;
    this.lastScore = -1;
    this.elScore.textContent = '0';
    this.elCombo.textContent = '连击 0';
    this.elMult.textContent = '×1.0';
    this.elFlavor.textContent = '口味 0/4';
    this.elTimer.classList.remove('last10', 'final3');
    this.elHearts.classList.remove('last-heart');
    for (const h of Array.from(this.elHearts.children)) h.classList.remove('lost', 'breaking');
    for (const d of Array.from(this.elDots.children)) d.classList.remove('on');
    this.vignette.style.opacity = '0';
    this.warmVignette.style.opacity = '0';
    this.elHint.style.opacity = '1';
    this.clearTutorial();
    this.clearZoneLabels();
    this.fx.innerHTML = '';
  }

  updateHud(p: {
    score: number;
    combo: number;
    mult: number;
    flavors: number;
    flavorsTotal: number;
    dodgeStreak: number;
    timeLeft: number;
    hearts: number;
    dashCd: number;
    dashCdTotal: number;
    jumpCd: number;
    jumpCdTotal: number;
  }): void {
    if (p.score !== this.lastScore) {
      if (this.lastScore >= 0 && p.score > this.lastScore) {
        this.elScore.classList.remove('pop');
        void this.elScore.offsetWidth;
        this.elScore.classList.add('pop');
      }
      this.lastScore = p.score;
      this.elScore.textContent = String(p.score);
    }
    this.elCombo.textContent = `连击 ${p.combo}`;
    this.elMult.textContent = `×${p.mult.toFixed(1)}`;
    const comboLine = this.elCombo.parentElement;
    if (comboLine) comboLine.classList.toggle('hot', p.combo >= 5);
    this.elFlavor.textContent = `口味 ${p.flavors}/${p.flavorsTotal}`;
    const dots = this.elDots.children;
    for (let i = 0; i < dots.length; i++) dots[i].classList.toggle('on', i < p.dodgeStreak);

    // 倒计时
    const t = Math.max(0, p.timeLeft);
    this.elTime.textContent = t.toFixed(1);
    this.elTimer.classList.toggle('last10', t <= 10.0 && t > 0);
    this.elTimer.classList.toggle('final3', t <= 3.0 && t > 0);

    // 心
    const hearts = Math.max(0, p.hearts);
    if (hearts !== this.lastHearts) {
      if (hearts < this.lastHearts) {
        const lostEl = this.elHearts.children[hearts];
        if (lostEl) {
          lostEl.classList.add('lost', 'breaking');
          window.setTimeout(() => lostEl.classList.remove('breaking'), 460);
        }
      } else if (hearts > this.lastHearts) {
        for (const h of Array.from(this.elHearts.children)) h.classList.remove('lost', 'breaking');
      }
      this.lastHearts = hearts;
    }
    this.elHearts.classList.toggle('last-heart', hearts === 1);

    // 冷却图标
    this.updateCd(this.cdDash, p.dashCd, p.dashCdTotal);
    this.updateCd(this.cdJump, p.jumpCd, p.jumpCdTotal);
  }

  private updateCd(el: HTMLElement, left: number, total: number): void {
    const cooling = left > 0.001;
    el.classList.toggle('cooling', cooling);
    const ring = el.querySelector('.cd-mask') as HTMLElement | null;
    if (ring) ring.style.setProperty('--p', cooling ? String(Math.min(100, (left / total) * 100)) : '0');
  }

  denyCd(kind: 'dash' | 'jump'): void {
    const el = kind === 'dash' ? this.cdDash : this.cdJump;
    el.classList.remove('deny');
    void el.offsetWidth;
    el.classList.add('deny');
    window.setTimeout(() => el.classList.remove('deny'), 320);
  }

  pulseCd(kind: 'dash' | 'jump', on: boolean): void {
    const el = kind === 'dash' ? this.cdDash : this.cdJump;
    el.classList.toggle('pulse', on);
  }

  setVignette(alpha: number): void {
    this.vignette.style.opacity = String(Math.max(0, Math.min(1, alpha)));
  }

  setWarmVignette(on: boolean): void {
    this.warmVignette.style.opacity = on ? '1' : '0';
  }

  // ── 浮动文字 ──────────────────────────────────────────
  floatText(xPx: number, yPx: number, text: string, cls = ''): void {
    const el = document.createElement('div');
    el.className = `float-text ${cls}`;
    el.textContent = text;
    el.style.left = `${xPx}px`;
    el.style.top = `${yPx}px`;
    this.fx.appendChild(el);
    window.setTimeout(() => el.remove(), 1000);
  }

  banner(text: string, cls = '', sub = '', duration = 1.05): void {
    const el = document.createElement('div');
    el.className = `banner ${cls}`;
    el.innerHTML = sub ? `${text}<small>${sub}</small>` : text;
    el.style.animationDuration = `${duration}s`;
    this.fx.appendChild(el);
    window.setTimeout(() => el.remove(), duration * 1000 + 80);
  }

  // ── 危险区文字标签（前 3 次快/慢刀）────────────────────
  ensureZoneLabel(id: number, kind: 'slow' | 'fast'): void {
    if (this.zoneLabels.has(id)) return;
    const el = document.createElement('div');
    el.className = `zone-label ${kind}`;
    el.textContent = kind === 'slow' ? '慢刀' : '快刀';
    this.fx.appendChild(el);
    this.zoneLabels.set(id, el);
  }

  setZoneLabelPos(id: number, x: number, y: number): void {
    this.labelPos.set(id, { x, y });
    const el = this.zoneLabels.get(id);
    if (el) {
      el.style.left = `${x}px`;
      el.style.top = `${y}px`;
    }
  }

  removeZoneLabel(id: number): void {
    const el = this.zoneLabels.get(id);
    if (el) el.remove();
    this.zoneLabels.delete(id);
    this.labelPos.delete(id);
  }

  clearZoneLabels(): void {
    for (const [, el] of this.zoneLabels) el.remove();
    this.zoneLabels.clear();
    this.labelPos.clear();
  }

  // ── 教学提示 ──────────────────────────────────────────
  showTutorial(msg: TutorialMsg, duration = 0): void {
    if (this.tutorialKey === msg.key && this.tutorialEl) return;
    this.tutorialKey = msg.key;
    if (this.tutorialEl) this.tutorialEl.remove();
    const el = document.createElement('div');
    el.className = 'tutorial';
    // 手势图集键：drag / tap（碰到就吃）/ dash / jump / slow / fast
    const sprite = msg.icon || msg.tagKind || '';
    const icon = sprite ? `<span class="tut-ico tut-${sprite}">${msg.icon ? ICONS[msg.icon] : ''}</span>` : '';
    const tag = msg.tag ? `<span class="tut-tag ${msg.tagKind || ''}">${msg.tag}</span>` : '';
    // 手势残影：贴在提示条上方（人类区域），不进入觅食区、不遮小鸟与危险区
    const ghost = sprite ? `<span class="tut-ghost tut-ghost-${sprite}" aria-hidden="true"></span>` : '';
    el.innerHTML = `${icon}${tag}<span>${msg.text}</span>${ghost}`;
    if (this.tutorialTopPx !== null) el.style.top = `${this.tutorialTopPx}px`;
    this.fx.appendChild(el);
    this.tutorialEl = el;
    this.tutorialHideAt = duration > 0 ? performance.now() + duration * 1000 : 0;
  }

  clearTutorial(key?: string): void {
    if (key && this.tutorialKey !== key) return;
    if (this.tutorialEl) {
      this.tutorialEl.remove();
      this.tutorialEl = null;
    }
    this.tutorialKey = '';
    this.tutorialHideAt = 0;
  }

  /** 教学提示的竖向锚点（像素）：放在觅食区上沿之上、不挡危险区与角色手部 */
  setTutorialTop(yPx: number): void {
    this.tutorialTopPx = yPx;
    if (this.tutorialEl) this.tutorialEl.style.top = `${yPx}px`;
  }

  get currentTutorialKey(): string {
    return this.tutorialKey;
  }

  tickTutorial(now: number): void {
    if (this.tutorialEl && this.tutorialHideAt > 0 && now > this.tutorialHideAt) {
      this.clearTutorial();
    }
  }

  // ── 浮动摇杆 ──────────────────────────────────────────
  showJoystick(x: number, y: number, outerR: number, innerR: number, thumbR: number, dashReady: boolean): void {
    this.joy.classList.remove('hidden');
    this.joy.style.transform = `translate(${x}px, ${y}px)`;
    this.joyOuter.style.width = this.joyOuter.style.height = `${outerR * 2}px`;
    this.joyInner.style.width = this.joyInner.style.height = `${innerR * 2}px`;
    this.joyThumb.style.width = this.joyThumb.style.height = `${thumbR * 2}px`;
    this.joyOuter.classList.toggle('ready', dashReady);
    this.joyOuter.classList.toggle('cooling', !dashReady);
    this.updateJoystick(x, y, 0, 0);
  }

  updateJoystick(originX: number, originY: number, dx: number, dy: number): void {
    const maxR = 44; // 视觉上拇指最多偏移的像素
    const d = Math.hypot(dx, dy);
    const k = d > maxR ? maxR / d : 1;
    this.joyThumb.style.transform = `translate(calc(-50% + ${dx * k}px), calc(-50% + ${dy * k}px))`;
    this.joyInner.style.transform = 'translate(-50%, -50%)';
    void originX;
    void originY;
  }

  hideJoystick(): void {
    this.joy.classList.add('hidden');
  }

  setJoystickDashReady(ready: boolean): void {
    this.joyOuter.classList.toggle('ready', ready);
    this.joyOuter.classList.toggle('cooling', !ready);
  }

  setJoystickPulse(on: boolean): void {
    this.joyOuter.classList.toggle('pulse', on);
  }

  // ── 开始/暂停/结算界面 ─────────────────────────────────
  updateStart(best: number, s: AudioSettings): void {
    $('start-best').textContent = String(best);
    this.updateToggles(s);
  }

  updateToggles(s: AudioSettings): void {
    for (const [id, on] of [
      ['tgl-sfx', s.sfx],
      ['tgl-sfx2', s.sfx],
      ['tgl-music', s.music],
      ['tgl-music2', s.music],
      ['tgl-vibe', s.vibrate],
      ['tgl-vibe2', s.vibrate],
    ] as [string, boolean][]) {
      const el = document.getElementById(id);
      if (el) el.classList.toggle('on', on);
    }
  }

  showResult(r: RunResult, best: number, isNewRecord: boolean, prevBest: number): void {
    if (this.resultAnim !== null) cancelAnimationFrame(this.resultAnim);
    this.showScreen('result');
    const title = $('result-title');
    title.textContent = r.reason === 'timeup' ? '撑到收桌！' : '被赶下桌了';
    title.classList.toggle('fail', r.reason !== 'timeup');
    $('result-badge').classList.toggle('hidden', !isNewRecord);
    $('result-best').textContent = String(best);
    const diffEl = $('result-diff');
    if (isNewRecord) {
      diffEl.textContent = prevBest > 0 ? `比旧纪录高 ${Math.max(0, r.total - prevBest)} 分` : '第一局就创下纪录！';
    } else {
      diffEl.textContent = `距离最佳还差 ${Math.max(0, best - r.total)} 分`;
    }
    $('rb-food').textContent = `+${r.foodScore}`;
    $('rb-dodge').textContent = `+${r.dodgeBonus}`;
    $('rb-all').textContent = `+${r.allFlavorBonus}`;
    $('rb-table').textContent = `+${r.tableBonus}`;
    $('rs-time').textContent = `${r.duration.toFixed(1)}s`;
    $('rs-eaten').textContent = String(r.eaten);
    $('rs-flavors').textContent = `${r.flavors}/${r.flavorsTotal}`;
    $('rs-combo').textContent = String(r.maxCombo);
    $('rs-hits').textContent = String(r.hits);
    $('rs-dodges').textContent = String(r.cleanDodges);
    $('rs-jumpovers').textContent = String(r.jumpOvers);
    $('rs-dashes').textContent = String(r.dashes);

    // 分数滚动上涨（0.9 秒）
    const scoreEl = $('result-score');
    const target = r.total;
    const dur = 900;
    const t0 = performance.now();
    let lastTick = 0;
    scoreEl.textContent = '0';
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / dur);
      const e = 1 - Math.pow(1 - k, 3);
      const v = Math.round(target * e);
      scoreEl.textContent = String(v);
      if (now - lastTick > 55 && k < 1) {
        lastTick = now;
        this.onScoreTick?.();
      }
      if (k < 1) {
        this.resultAnim = requestAnimationFrame(step);
      } else {
        scoreEl.textContent = String(target);
        this.resultAnim = null;
        this.onScoreDone?.();
      }
    };
    this.resultAnim = requestAnimationFrame(step);
  }

  showScoreImmediate(total: number): void {
    if (this.resultAnim !== null) {
      cancelAnimationFrame(this.resultAnim);
      this.resultAnim = null;
    }
    $('result-score').textContent = String(total);
  }

  // ── 受击红晕闪烁 ───────────────────────────────────────
  flashVignette(): void {
    this.vignette.style.opacity = '1';
    window.setTimeout(() => {
      this.vignette.style.opacity = '0';
    }, 220);
  }

  clearFx(): void {
    this.fx.innerHTML = '';
    this.tutorialEl = null;
    this.tutorialKey = '';
    this.zoneLabels.clear();
    this.labelPos.clear();
  }

  voidTick(): void {
    void this.scorePopT;
    void this.scoreTickTimer;
    void this.comboTimer;
  }
}
