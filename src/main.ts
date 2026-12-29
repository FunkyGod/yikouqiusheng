import './ui/style.css';
import { CONFIG, bgmPhaseAt, slowWindupAudioFor } from './core/config';
import { GameSim, inAttackZone } from './core/sim';
import { FOOD_DEFS, FOOD_ORDER, type FoodState, type FoodType, type RunResult } from './core/types';
import { Stage, tableToWorld } from './render/scene';
import { Human } from './render/human';
import { HumanRig } from './render/humanRig';
import { BirdView } from './render/bird';
import { BirdRig } from './render/birdRig';
import type { IHumanView, IBirdView } from './render/views';
import { loadModels, type ModelPack } from './render/assets';
import { FoodView } from './render/food';
import { Markers } from './render/markers';
import { Vfx } from './render/vfx';
import { loadHudArt, loadPanelArt, loadTutorialArt } from './render/atlas';
import { AudioManager } from './audio/audio';
import { UI, type ScreenName, type TutorialMsg } from './ui/hud';
import { InputController } from './input/input';

declare const __XHS_BUILD__: boolean;

type AppState = 'menu' | 'playing' | 'paused' | 'result';

const STORAGE_BEST = 'onebite.best.v1';
const STORAGE_SETTINGS = 'onebite.settings.v1';
const STORAGE_REWARD_SHIELD = 'onebite.reward.shield.v1';

const DESIGN_ASPECT = 9 / 16;

class App {
  private stage: HTMLElement;
  private canvas: HTMLCanvasElement;
  private scene: Stage;
  private human!: IHumanView;
  private bird!: IBirdView;
  private foodView!: FoodView;
  private pack: ModelPack | null = null;
  /** 资源来源：'glb' 使用美术交付模型，'procedural' 使用程序占位 */
  readonly assetMode: 'glb' | 'procedural' = 'procedural';
  private markers: Markers;
  private vfx!: Vfx;
  private audio = new AudioManager();
  private ui: UI;
  private input: InputController;

  private state: AppState = 'menu';
  private sim: GameSim | null = null;
  private menuTime = 0;
  private lastFrame = 0;
  private best = 0;
  private prevBest = 0;
  private lastCountdownSec = 60;
  private labeledAttacks = new Set<number>();
  private movedOnce = false;
  private tipPlayed = new Set<string>();
  private settings = { sfx: true, music: true, vibrate: true };
  private stageW = 360;
  private stageH = 640;
  // ── 移动端适配状态 ──
  private lowEnd = false;
  private maxDpr = 2;
  private dprCap = 2;
  private perfAcc = 0;
  private perfN = 0;
  private perfSince = 0;
  private isFullscreen = false;
  private rotateShown = false;
  private swReg: ServiceWorkerRegistration | null = null;
  private fakeMenuFood: FoodState = {
    id: -1,
    type: 'crumb',
    x: 34,
    z: 62,
    state: 'active',
    spawnAt: -10,
    landAt: -9,
    expiresAt: Infinity,
  };

  constructor() {
    this.stage = document.getElementById('stage')!;
    this.canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
    this.loadPersisted();
    try {
      const sp = parseFloat(new URLSearchParams(location.search).get('slow') || '1');
      if (sp > 0 && sp <= 1) this.debugSlow = sp;
    } catch {
      /* ignore */
    }
    // 设备分级：低内存/少核心设备降低像素比上限、阴影分辨率与粒子数量
    const nav: any = navigator;
    const mem = typeof nav.deviceMemory === 'number' ? nav.deviceMemory : 8;
    const cores = typeof nav.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : 8;
    this.lowEnd = mem <= 4 || cores <= 4;
    this.maxDpr = this.lowEnd ? 1.5 : 2;
    this.dprCap = this.maxDpr;
    this.ui = new UI(this.stage);
    this.scene = new Stage(this.canvas);
    this.scene.setMaxPixelRatio(this.maxDpr);
    if (this.lowEnd) this.scene.setShadowQuality(512);
    this.markers = new Markers(this.scene.scene);
    this.input = new InputController({
      stage: this.stage,
      joyLayer: document.getElementById('joy-layer')!,
      ui: this.ui,
      getSim: () => this.sim,
      isPlaying: () => this.state === 'playing',
      screenToTable: (cx, cy) => this.scene.screenToTable(cx, cy),
      onPauseRequest: () => this.pauseGame(),
    });
    this.ui.onScoreTick = () => this.audio.play('result_score_tick', { volume: 0.5 });
    this.ui.onScoreDone = () => this.audio.play('result_score_finish', { volume: 0.9 });
    this.wireUi();
    this.installMobileGuards();
    this.layout();
    this.setupIosHint();
    window.addEventListener('resize', () => this.layout());
    window.addEventListener('orientationchange', () => {
      setTimeout(() => this.layout(), 120);
      setTimeout(() => this.layout(), 420);
    });
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', () => this.layout());
    }
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        if (this.state === 'playing') this.pauseGame();
      } else {
        void this.audio.resume();
        this.layout();
      }
    });
    window.addEventListener('pagehide', () => {
      if (this.state === 'playing') this.pauseGame();
    });
    document.addEventListener('fullscreenchange', () => this.onFullscreenChange());
    document.addEventListener('webkitfullscreenchange', () => this.onFullscreenChange());
    if (!__XHS_BUILD__) this.registerServiceWorker();
    this.lastFrame = performance.now();
    // 首次交互后解锁音频并播放主页音乐（浏览器自动播放策略）
    const unlock = () => {
      void this.audio.resume();
      const tryMenu = () => {
        if (this.state === 'menu') this.audio.playMenuBgm();
      };
      if (this.audioInited) tryMenu();
      else void this.audioInitPromise?.then(tryMenu);
    };
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
  }

  /** 加载美术模型（GLB）并装配角色/食物视图；缺失时回退到程序生成占位模型 */
  async init(): Promise<void> {
    void loadHudArt().catch(error => console.warn('[assets] 图标未就绪，保留 SVG', error));
    void loadPanelArt().catch(error => console.warn('[assets] 面板图集未就绪，保留 CSS 面板', error));
    void loadTutorialArt().catch(error => console.warn('[assets] 教学图集未就绪，保留 SVG 图标', error));
    [this.pack] = await Promise.all([loadModels(), this.scene.loadEnvironment()]);
    this.vfx = new Vfx(this.scene.scene, this.pack?.fxAtlas ?? null);
    this.vfx.setViewport(this.stageH);
    if (this.lowEnd) this.vfx.setQuality(0.6);
    if (this.pack) {
      this.human = new HumanRig(this.scene.scene, this.pack);
      this.bird = new BirdRig(this.scene.scene, this.pack);
      this.foodView = new FoodView(this.scene.scene, this.pack);
      (this as { assetMode: string }).assetMode = 'glb';
    } else {
      this.human = new Human(this.scene.scene);
      this.bird = new BirdView(this.scene.scene);
      this.foodView = new FoodView(this.scene.scene, null);
    }
    console.info(
      `[一口求生] 资源模式: ${this.assetMode}（env=${this.pack?.env ? 'glb' : '占位'} / ui_atlas=${this.pack?.uiAtlas ? 'glb' : '占位'} / fx_atlas=${this.pack?.fxAtlas ? 'glb' : '占位'}）`,
    );
    this.foodView.update(0, 0, this.fakeMenuFood);
    this.updateTutorialAnchor();
    // 音频在后台初始化（不阻塞开局）
    this.audioInitPromise = this.initAudio().then(() => {
      this.audioInited = true;
    });
    requestAnimationFrame((t) => this.frame(t));
  }

  private updateTutorialAnchor(): void {
    const p = this.scene.projectToStage(tableToWorld(50, 8, 0));
    this.ui.setTutorialTop(Math.max(this.stageH * 0.34, p.y - this.stageH * 0.036));
  }

  // ── 初始化 / 存档 ─────────────────────────────────────
  private loadPersisted(): void {
    try {
      const b = localStorage.getItem(STORAGE_BEST);
      if (b) this.best = Math.max(0, parseInt(b, 10) || 0);
      const s = localStorage.getItem(STORAGE_SETTINGS);
      if (s) {
        const o = JSON.parse(s);
        this.settings = {
          sfx: o.sfx !== false,
          music: o.music !== false,
          vibrate: o.vibrate !== false,
        };
      }
    } catch {
      /* ignore */
    }
  }

  private persistBest(): void {
    try {
      localStorage.setItem(STORAGE_BEST, String(this.best));
    } catch {
      /* ignore */
    }
  }

  private persistSettings(): void {
    try {
      localStorage.setItem(STORAGE_SETTINGS, JSON.stringify(this.settings));
    } catch {
      /* ignore */
    }
  }

  /** 可选激励奖励：开局前消耗一次已领取的「护胃盾」（仅平台注入的奖励脚本会写入） */
  private consumeRewardShield(): boolean {
    try {
      if (!localStorage.getItem(STORAGE_REWARD_SHIELD)) return false;
      localStorage.removeItem(STORAGE_REWARD_SHIELD);
      return true;
    } catch {
      return false;
    }
  }

  /** 调试用：?slow=0.3 可放慢对局（仅用于逐帧截图/观察） */
  private debugSlow = 1;

  private audioInited = false;
  private audioInitPromise: Promise<void> | null = null;

  private async initAudio(): Promise<void> {
    await this.audio.init();
    this.audio.setSettings(this.settings);
  }

  private startAudioForRun(): void {
    if (this.audioInited) {
      this.audio.play('ui_start', { volume: 0.9 });
      this.audio.setBgmPhase(0);
      this.audio.startIngameBgm();
      return;
    }
    void this.audioInitPromise?.then(() => {
      if (this.state === 'playing') {
        this.audio.play('ui_start', { volume: 0.9 });
        this.audio.setBgmPhase(bgmPhaseAt(this.sim ? this.sim.elapsed : 0));
        this.audio.startIngameBgm();
      } else if (this.state === 'menu') {
        this.audio.playMenuBgm();
      }
    });
  }

  private wireUi(): void {
    const on = (id: string, fn: () => void) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('click', (e) => {
        e.stopPropagation();
        fn();
      });
    };
    on('btn-start', () => this.startRun());
    on('btn-pause', () => this.pauseGame());
    on('btn-resume', () => this.resumeGame());
    on('btn-restart', () => this.startRun());
    on('btn-home', () => this.goHome());
    on('btn-again', () => this.startRun());
    on('btn-result-home', () => this.goHome());
    on('btn-fullscreen', () => this.exitImmersive());
    const toggle = (key: 'sfx' | 'music' | 'vibrate', ids: string[]) => {
      const next = !this.settings[key];
      this.settings = { ...this.settings, [key]: next };
      this.persistSettings();
      this.audio.setSettings(this.settings);
      this.ui.updateToggles(this.settings);
      this.ui.updateStart(this.best, this.settings);
      if (next) this.audio.play('ui_toggle', { volume: 0.8 });
      if (key === 'music') {
        if (next) {
          if (this.state === 'playing') this.audio.resumeIngameBgm();
          else if (this.state === 'menu') this.audio.playMenuBgm();
          else if (this.state === 'result') {
            this.audio.playResultBgm(this.sim?.result?.reason === 'fail' ? 'fail' : 'win', 0);
          }
        } else {
          this.audio.pauseIngameBgm();
          this.audio.stopMenuBgm();
          this.audio.stopResultBgm();
        }
      }
      void ids;
    };
    for (const id of ['tgl-sfx', 'tgl-sfx2']) on(id, () => toggle('sfx', [id]));
    for (const id of ['tgl-music', 'tgl-music2']) on(id, () => toggle('music', [id]));
    for (const id of ['tgl-vibe', 'tgl-vibe2']) on(id, () => toggle('vibrate', [id]));
    this.ui.updateStart(this.best, this.settings);
  }

  // ── 布局 ──────────────────────────────────────────────
  private layout(): void {
    const vv = window.visualViewport;
    const vw = Math.round(vv && vv.width > 0 ? vv.width : window.innerWidth);
    const vh = Math.round(vv && vv.height > 0 ? vv.height : window.innerHeight);
    let w: number;
    let h: number;
    if (vw / vh > DESIGN_ASPECT) {
      // 桌面宽屏：以 9:16 居中呈现
      h = vh;
      w = Math.round(vh * DESIGN_ASPECT);
    } else {
      // 手机竖屏（含 20:9 等更长的屏幕）：铺满，上下延展
      w = vw;
      h = vh;
    }
    this.stageW = w;
    this.stageH = h;
    this.stage.style.width = `${w}px`;
    this.stage.style.height = `${h}px`;
    this.stage.style.setProperty('--u', `${w / 100}px`);
    this.scene.resize(w, h);
    if (this.vfx) this.vfx.setViewport(h);
    this.updateTutorialAnchor();
    this.updateOrientation();
  }

  // ── 移动端：竖屏引导 / 全屏 / 手势防护 / PWA ─────────────
  /** 手机横屏时显示“请竖屏游玩”；若正在对局则先自动暂停 */
  private updateOrientation(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const coarse = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
    const phoneLike = coarse || Math.min(w, h) < 520;
    const show = w > h && phoneLike;
    const overlay = document.getElementById('rotate-overlay');
    if (show && this.state === 'playing') this.pauseGame();
    if (overlay) overlay.classList.toggle('hidden', !show);
    this.rotateShown = show;
  }

  /** 禁止长按菜单/双指缩放/双击缩放/双指滚动（下拉刷新与橡皮筋由 CSS overscroll/touch-action 处理） */
  private installMobileGuards(): void {
    const prevent = (e: Event) => e.preventDefault();
    document.addEventListener('contextmenu', prevent);
    document.addEventListener('gesturestart', prevent);
    document.addEventListener('gesturechange', prevent);
    document.addEventListener('gestureend', prevent);
    document.addEventListener('dblclick', prevent);
    document.addEventListener(
      'touchmove',
      (e) => {
        if (e.touches && e.touches.length > 1) e.preventDefault();
      },
      { passive: false },
    );
    document.addEventListener(
      'wheel',
      (e) => {
        if (e.ctrlKey) e.preventDefault();
      },
      { passive: false },
    );
  }

  /** 进入全屏并尝试锁定竖屏（在用户手势中调用）；iOS Safari 不支持时静默降级 */
  private async enterImmersive(): Promise<void> {
    if (__XHS_BUILD__) return;
    try {
      const doc: any = document;
      const el: any = document.getElementById('viewport');
      if (!doc.fullscreenElement && !doc.webkitFullscreenElement && el) {
        const req = el.requestFullscreen || el.webkitRequestFullscreen;
        if (req) {
          try {
            await req.call(el, { navigationUI: 'hide' });
          } catch {
            try {
              await req.call(el);
            } catch {
              /* 不支持或被拒绝：保持普通全屏布局 */
            }
          }
        }
      }
    } catch {
      /* ignore */
    }
    try {
      const so: any = screen.orientation;
      if (so && typeof so.lock === 'function') {
        await so.lock('portrait').catch(() => undefined);
      }
    } catch {
      /* ignore */
    }
  }

  private exitImmersive(): void {
    if (__XHS_BUILD__) return;
    try {
      const doc: any = document;
      if (doc.fullscreenElement || doc.webkitFullscreenElement) {
        const exit = doc.exitFullscreen || doc.webkitExitFullscreen;
        if (exit) void Promise.resolve(exit.call(doc)).catch(() => undefined);
      }
    } catch {
      /* ignore */
    }
  }

  private onFullscreenChange(): void {
    if (__XHS_BUILD__) return;
    const doc: any = document;
    this.isFullscreen = !!(doc.fullscreenElement || doc.webkitFullscreenElement);
    const btn = document.getElementById('btn-fullscreen');
    if (btn) btn.classList.toggle('hidden', !this.isFullscreen);
    setTimeout(() => this.layout(), 80);
    setTimeout(() => this.layout(), 350);
  }

  /** iOS Safari（无 Fullscreen API、非主屏幕模式）给出“添加到主屏幕”提示 */
  private setupIosHint(): void {
    if (__XHS_BUILD__) return;
    const ua = navigator.userAgent || '';
    const isIOS = /iP(hone|ad|od)/.test(ua) || (navigator.platform === 'MacIntel' && (navigator as any).maxTouchPoints > 1);
    const standalone = (navigator as any).standalone === true || window.matchMedia('(display-mode: standalone)').matches;
    const hasFs = typeof (document.documentElement as any).requestFullscreen === 'function';
    const hint = document.getElementById('ios-hint');
    if (hint) hint.classList.toggle('hidden', !(isIOS && !standalone && !hasFs));
  }

  /** PWA：注册 Service Worker（仅生产环境 + 安全上下文；局域网 HTTP 下跳过，不影响游玩） */
  private registerServiceWorker(): void {
    if (__XHS_BUILD__) return;
    if (!import.meta.env.PROD) return;
    if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
    const onLoad = () => {
      const swUrl = new URL('sw.js', document.baseURI).href;
      navigator.serviceWorker
        .register(swUrl, { scope: './' })
        .then((reg) => {
          this.swReg = reg;
          reg.addEventListener('updatefound', () => {
            const nw = reg.installing;
            if (!nw) return;
            nw.addEventListener('statechange', () => {
              if (nw.state === 'installed' && navigator.serviceWorker.controller) this.showSwUpdateToast();
            });
          });
        })
        .catch((e) => console.warn('[PWA] Service Worker 注册失败（不影响游玩）', e));
    };
    if (document.readyState === 'complete') onLoad();
    else window.addEventListener('load', onLoad, { once: true });
  }

  private showSwUpdateToast(): void {
    if (document.getElementById('sw-update')) return;
    const btn = document.createElement('button');
    btn.id = 'sw-update';
    btn.className = 'sw-update';
    btn.textContent = '发现新版本 · 点击刷新';
    btn.addEventListener('click', () => {
      try {
        window.location.reload();
      } catch {
        /* ignore */
      }
    });
    this.stage.appendChild(btn);
  }

  // ── 状态切换 ──────────────────────────────────────────
  private startRun(): void {
    void this.audio.resume();
    void this.enterImmersive();
    this.sim = new GameSim();
    if (this.consumeRewardShield()) {
      this.sim.bird.shield = 1;
      window.setTimeout(() => {
        if (this.state === 'playing') this.ui.floatText(this.stageW / 2, this.stageH * 0.32, '护胃盾生效！', 'gold');
      }, 500);
    }
    this.state = 'playing';
    this.endAnimTime = 0;
    this.ui.resetHud();
    this.ui.showScreen('none');
    this.markers.clear();
    this.labeledAttacks.clear();
    this.movedOnce = false;
    this.tipPlayed.clear();
    this.lastCountdownSec = 60;
    this.human.setRetract(false);
    this.human.setMood('idle', 0);
    this.human.setWindup(null, 0, 50, 50);
    this.bird.reset?.();
    this.startAudioForRun();
    this.input.attach();
  }

  private endAnimTime = 0;

  private pauseGame(): void {
    if (this.state !== 'playing' || !this.sim) return;
    this.sim.pause();
    this.state = 'paused';
    this.ui.showScreen('pause');
    this.audio.play('ui_pause', { volume: 0.8 });
    this.audio.pauseIngameBgm();
    this.audio.setRunLoop(false);
    this.input.detach();
  }

  private resumeGame(): void {
    if (this.state !== 'paused' || !this.sim) return;
    this.sim.resume();
    this.state = 'playing';
    this.ui.showScreen('none');
    this.audio.play('ui_resume', { volume: 0.8 });
    this.audio.resume();
    this.audio.resumeIngameBgm();
    this.input.attach();
    void this.enterImmersive();
  }

  private goHome(): void {
    this.state = 'menu';
    this.sim = null;
    this.exitImmersive();
    this.audio.play('ui_back', { volume: 0.8 });
    this.audio.stopIngameBgm(80);
    this.audio.stopResultBgm();
    this.audio.setRunLoop(false);
    this.audio.playMenuBgm();
    this.input.detach();
    this.markers.clear();
    this.ui.resetHud();
    this.ui.updateStart(this.best, this.settings);
    this.ui.showScreen('start');
    this.human.setRetract(false);
    this.human.setMood('idle', 0);
    this.human.setWindup(null, 0, 50, 50);
    this.foodView.update(0, this.menuTime, this.fakeMenuFood);
  }

  private handleEnd(r: RunResult): void {
    this.state = 'result';
    this.prevBest = this.best;
    const isNew = r.total > this.best;
    if (isNew) {
      this.best = r.total;
      this.persistBest();
    }
    this.input.detach();
    this.endAnimTime = 0;
    this.audio.setRunLoop(false);
    this.markers.clear();
    this.ui.clearTutorial();
    this.ui.clearZoneLabels();
    if (r.reason === 'timeup') {
      this.audio.play('time_up', { volume: 0.95 });
      this.audio.stopIngameBgm(40);
      this.audio.playResultBgm('win', 250);
      this.human.setRetract(true);
      this.human.setMood('tired', 30);
      this.human.setWindup(null, 0, 50, 50);
    } else {
      this.audio.stopIngameBgm(150);
      this.audio.play('fail_sting', { volume: 0.9, delay: 0.12 });
      this.audio.playResultBgm('fail', 350);
      this.human.setMood('smug', 30);
      this.human.setWindup(null, 0, 50, 50);
    }
    this.audio.vibrate(r.reason === 'timeup' ? 20 : [30, 40, 60]);
    this.ui.showResult(r, this.best, isNew, this.prevBest);
    if (isNew) {
      window.setTimeout(() => {
        this.audio.play('stinger_new_record', { volume: 0.9 });
        this.audio.duck(-3, 900);
      }, 550);
      this.audio.vibrate(30);
    }
  }

  // ── 事件处理 ──────────────────────────────────────────
  private handleEvents(): void {
    const sim = this.sim!;
    const events = sim.drainEvents();
    for (const ev of events) {
      switch (ev.type) {
        case 'attackStart': {
          const a = ev.attack;
          if (a.kind === 'slow') {
            // 慢刀预警音：4 个基础版本（1.40/1.30/1.20/1.10s）按 S0–S5 前摇取最近版本，并微调速率使“音高到顶=落刀”
            const sw = slowWindupAudioFor(a.windup);
            this.audio.play(sw.id, { volume: 0.95, rate: sw.rate });
            this.audio.duck(-4, a.windup * 1000 + 150);
            this.audio.play('slow_swing', { volume: 0.8, delay: Math.max(0, a.windup - 0.12) });
            this.audio.vibrate([12, 30, 12]);
          } else {
            this.audio.play('fast_windup', { volume: 0.95 });
            this.audio.duck(-2, a.windup * 1000 + 120);
            this.audio.play('fast_swing', { volume: 0.8, delay: Math.max(0, a.windup - 0.06) });
            this.audio.vibrate(10);
          }
          if (ev.label) {
            this.labeledAttacks.add(a.id);
            this.ui.ensureZoneLabel(a.id, a.kind);
          }
          break;
        }
        case 'attackImpact': {
          const a = ev.attack;
          const tw = tableToWorld(a.x, a.z, 0);
          this.human.triggerImpact(a.kind, a.x, a.z, ev.result);
          if (a.kind === 'slow') {
            this.vfx.slowImpact(tw.x, tw.z, ev.result === 'hit');
            if (ev.result === 'hit') {
              this.scene.addShake(0.012, 0.25);
              this.audio.play('hit_slow', { volume: 1 });
              this.audio.play('heart_lost', { volume: 0.85, delay: 0.1 });
              this.audio.vibrate([50, 30, 50]);
              this.human.setMood('smug', 1.8);
            } else {
              this.scene.addShake(0.0055, 0.08);
              this.audio.play('slow_impact_miss', { volume: 0.95 });
              this.audio.vibrate(20);
              if (ev.result === 'miss') this.human.setMood('frown', 1.1);
            }
          } else {
            const aw = tableToWorld(CONFIG.forkAnchor.x, CONFIG.forkAnchor.z, 0);
            this.vfx.fastImpact(aw.x, aw.z, tw.x, tw.z, ev.result === 'hit');
            if (ev.result === 'hit') {
              this.scene.addShake(0.012, 0.25);
              this.audio.play('hit_fast', { volume: 1 });
              this.audio.play('heart_lost', { volume: 0.85, delay: 0.1 });
              this.audio.vibrate([45, 25, 45]);
              this.human.setMood('smug', 1.8);
            } else {
              this.scene.addShake(0.0035, 0.045);
              this.audio.play('fast_impact_miss', { volume: 0.95 });
              if (ev.result === 'miss') this.human.setMood('frown', 1.0);
            }
          }
          if (ev.result === 'jumpOver') {
            this.audio.play('bird_jump_over_fast', { volume: 0.95 });
            this.audio.vibrate(15);
            const bp = this.bird.getBodyWorldPos();
            const p = this.scene.projectToStage(tableToWorld(sim.bird.x, sim.bird.z, 0.9));
            this.ui.floatText(p.x, p.y - this.stageH * 0.03, '越过！', 'gold');
            this.vfx.sparks(bp.x, bp.y + 0.2, bp.z, 0xfff3d6, 6);
            void bp;
          }
          if (ev.cleanDodge) {
            this.audio.play('dodge_clean', { volume: 0.6, delay: 0.05 });
            this.vfx.ring(tw.x, tw.z, 0xfff3d6, 0.4, 1.5, 0.3, 0.75);
          }
          if (ev.result === 'shield') {
            this.audio.play('shield_block', { volume: 0.95 });
          }
          if (ev.result === 'hit') {
            const bw = tableToWorld(sim.bird.x, sim.bird.z, 0);
            this.bird.onHit();
            this.vfx.feathersBurst(bw.x, 0.5, bw.z, a.kind === 'slow' ? 11 : 7);
            this.vfx.stars(bw.x, 0.4, bw.z, a.kind === 'slow' ? 5 : 3);
            this.vfx.dust(bw.x, 0.1, bw.z, 6, 0xe8dcc4, 1.4);
            this.ui.flashVignette();
            if (sim.bird.hearts === 1) {
              this.audio.play('heart_last_warn', { volume: 0.85, delay: 0.35 });
            }
          }
          if (this.labeledAttacks.has(a.id)) {
            this.labeledAttacks.delete(a.id);
            this.ui.removeZoneLabel(a.id);
          }
          break;
        }
        case 'foodSpawn': {
          if (ev.golden) {
            const w = tableToWorld(ev.food.x, ev.food.z, 0.2);
            this.vfx.stars(w.x, 0.4, w.z, 8, 0xffd166);
          }
          break;
        }
        case 'foodLanded': {
          if (ev.food.type === 'golden') this.audio.play('golden_spawn', { volume: 0.9 });
          break;
        }
        case 'foodExpire': {
          this.audio.play('golden_expire', { volume: 0.8 });
          const w = tableToWorld(ev.food.x, ev.food.z, 0.25);
          this.vfx.crumbs(w.x, 0.2, w.z, 0xffd166, 6, 1.4);
          break;
        }
        case 'foodDestroyed': {
          const w = tableToWorld(ev.food.x, ev.food.z, 0.25);
          this.vfx.crumbs(w.x, 0.2, w.z, FOOD_DEFS[ev.food.type].color, 8, 1.8);
          break;
        }
        case 'eat': {
          this.bird.peck();
          const w = tableToWorld(ev.x, ev.z, 0.35);
          const def = FOOD_DEFS[ev.food as FoodType];
          this.vfx.crumbs(w.x, 0.25, w.z, def.color, ev.food === 'golden' ? 14 : 7, ev.food === 'golden' ? 2.8 : 2.1);
          if (ev.food === 'golden') {
            this.vfx.stars(w.x, 0.3, w.z, 10, 0xffd166);
            this.vfx.ring(w.x, w.z, 0xffd166, 0.4, 2.2, 0.4, 0.85);
          }
          const semis = Math.min(6, Math.floor(ev.comboBefore / 2));
          this.audio.play(`eat_${ev.food}`, { volume: 0.95, rate: Math.pow(2, semis / 12) });
          if (ev.isNew) {
            this.audio.play('new_flavor_ding', { volume: 0.75, delay: 0.06 });
            this.audio.vibrate(15);
          }
          if (ev.food === 'golden') this.audio.duck(-2, 400);
          if (ev.food === 'golden') this.audio.vibrate(20);
          const sp = this.scene.projectToStage(tableToWorld(ev.x, ev.z, 0.6));
          this.ui.floatText(sp.x, sp.y, `+${ev.points}`, ev.food === 'golden' ? 'gold' : '');
          if (ev.isNew) {
            const sp2 = this.scene.projectToStage(tableToWorld(ev.x, ev.z, 1.3));
            this.ui.floatText(sp2.x, sp2.y - 10, `新口味：${ev.name}`, 'teal small');
          }
          break;
        }
        case 'comboMilestone': {
          const idx = ev.combo === 5 ? 1 : ev.combo === 10 ? 2 : 3;
          this.audio.play(`combo_up_${idx}`, { volume: 0.85 });
          this.ui.banner(`×${ev.mult.toFixed(1)}`, '', `连击 ${ev.combo}`, 0.85);
          break;
        }
        case 'allFlavors': {
          this.audio.play('all_flavors', { volume: 0.95 });
          this.ui.banner('吃遍 4 种！', 'gold', `+${ev.bonus}`, 1.2);
          this.audio.vibrate([15, 30, 20]);
          const aw = tableToWorld(sim.bird.x, sim.bird.z, 0);
          this.vfx.stars(aw.x, 0.5, aw.z, 12, 0xffd166);
          this.vfx.ring(aw.x, aw.z, 0xffd166, 0.5, 2.4, 0.45, 0.9);
          break;
        }
        case 'dodgeReward': {
          this.audio.play('dodge_reward', { volume: 0.85, delay: 0.08 });
          const sp = this.scene.projectToStage(tableToWorld(sim.bird.x, sim.bird.z, 1.0));
          this.ui.floatText(sp.x, sp.y, `闪避奖励 +${ev.points}`, 'teal');
          break;
        }
        case 'dashStart': {
          this.audio.play('bird_dash', { volume: 0.85 });
          this.audio.vibrate(10);
          const bw = tableToWorld(ev.x, ev.z, 0.25);
          this.vfx.dust(bw.x, 0.1, bw.z, 5, 0xe8dcc4, 1.2);
          this.vfx.dashTrail(bw.x, bw.z, ev.dx, ev.dz);
          break;
        }
        case 'dashEnd': {
          const bw = tableToWorld(ev.x, ev.z, 0.2);
          this.vfx.dust(bw.x, 0.1, bw.z, 3, 0xe8dcc4, 0.8);
          break;
        }
        case 'jumpStart': {
          this.audio.play('bird_jump', { volume: 0.85 });
          this.audio.vibrate(8);
          const bw = tableToWorld(ev.fromX, ev.fromZ, 0.15);
          this.vfx.dust(bw.x, 0.08, bw.z, 4, 0xe8dcc4, 1.0);
          this.vfx.ring(bw.x, bw.z, 0xfff3d6, 0.25, 0.9, 0.25, 0.5);
          break;
        }
        case 'jumpLand': {
          this.audio.play('bird_land', { volume: 0.8 });
          const bw = tableToWorld(ev.x, ev.z, 0.12);
          this.vfx.dust(bw.x, 0.06, bw.z, 5, 0xe8dcc4, 1.2);
          this.vfx.ring(bw.x, bw.z, 0xfff3d6, 0.3, 1.0, 0.24, 0.5);
          break;
        }
        case 'cooldownDeny': {
          this.audio.play('cooldown_deny', { volume: 0.7 });
          this.ui.denyCd(ev.kind);
          break;
        }
        case 'stage': {
          // 玩法阶段 S0–S5 切换（BGM 四层仍按音频设计稿的 0/10/25/45/58.5s 时间轴，在 updateRunAudio 中同步）
          break;
        }
        case 'retract': {
          this.audio.play('knife_down', { volume: 0.85 });
          this.human.setRetract(true);
          this.human.setMood('tired', 5);
          this.human.setWindup(null, 0, 50, 50);
          this.ui.banner('收刀！', 'teal', '', 0.9);
          break;
        }
        case 'end': {
          this.handleEnd(ev.result);
          break;
        }
        default:
          break;
      }
    }
  }

  // ── 每帧 ──────────────────────────────────────────────
  private frame(now: number): void {
    requestAnimationFrame((t) => this.frame(t));
    let dt = (now - this.lastFrame) / 1000;
    this.lastFrame = now;
    this.adaptQuality(dt, now);
    if (dt > 0.1) dt = 0.1;
    if (dt < 0) dt = 0;
    if (this.debugSlow !== 1) dt *= this.debugSlow;
    if (document.hidden) return;

    const sim = this.sim;
    if (this.state === 'playing' && sim) {
      this.input.update();
      sim.advance(dt);
      this.handleEvents();
      if (this.state === 'playing' || this.state === 'result') {
        // 事件可能触发结算（state → result）
      }
    }

    if (this.state === 'menu' || !sim) {
      this.menuTime += dt;
      this.updateMenu(dt);
    } else {
      const active = this.state === 'playing';
      const sdt = active ? dt : this.state === 'paused' ? 0 : dt;
      if (this.state === 'result') this.endAnimTime += dt;
      this.syncViews(sdt, sim, this.state === 'result');
      if (active) {
        this.updateHudAndTutorial(sim, dt);
        this.updateCountdownAudio(sim);
        this.updateRunAudio(sim);
      } else if (this.state === 'paused') {
        this.audio.setRunLoop(false);
      }
    }
    this.ui.tickTutorial(performance.now());
    this.scene.update(this.state === 'paused' ? 0 : dt);
    this.scene.render();
  }

  /** 帧率自适应：对局中若平均帧间隔持续 > 30ms（<33fps），逐级下调像素比（2 → 1.75 → 1.5 → 1.25 → 1） */
  private adaptQuality(rawDt: number, now: number): void {
    if (this.state !== 'playing' || this.debugSlow !== 1) {
      this.perfAcc = 0;
      this.perfN = 0;
      this.perfSince = now;
      return;
    }
    if (rawDt <= 0 || rawDt > 0.5) return;
    this.perfAcc += rawDt;
    this.perfN++;
    if (this.perfSince === 0) this.perfSince = now;
    if (now - this.perfSince < 2000 || this.perfN < 12) return;
    const avg = this.perfAcc / this.perfN;
    this.perfAcc = 0;
    this.perfN = 0;
    this.perfSince = now;
    if (avg > 0.031 && this.dprCap > 1.0) {
      this.dprCap = Math.max(1.0, Math.round((this.dprCap - 0.25) * 100) / 100);
      this.scene.setMaxPixelRatio(this.dprCap);
      this.scene.resize(this.stageW, this.stageH);
      if (this.vfx) this.vfx.setViewport(this.stageH);
    }
  }

  private updateMenu(dt: number): void {
    const t = this.menuTime;
    this.human.setWindup(null, 0, 50, 50);
    this.human.setRetract(false);
    this.human.setLookAtWorld(tableToWorld(50, 78, 0.45));
    this.human.update(dt, t);
    const birdWorld = tableToWorld(50, 78, 0.45);
    this.bird.update(
      dt,
      t,
      {
        x: 50,
        z: 78,
        facing: 0,
        action: 'ground',
        actionT: 0,
        jumpHeight: 0,
        invuln: 0,
        lastHitAt: -10,
        moving: false,
        vx: 0,
        vz: 0,
        shield: 0,
      },
      tableToWorld(this.fakeMenuFood.x, this.fakeMenuFood.z, 0.4),
      null,
    );
    this.foodView.update(dt, t, this.fakeMenuFood);
    this.markers.update(t, []);
    this.vfx.update(dt, t);
    void birdWorld;
  }

  private syncViews(dt: number, sim: GameSim, ended: boolean): void {
    const simElapsed = sim.elapsed;
    // 结算界面仍让角色/小鸟动画继续走（收刀、坐下转圈）
    const elapsed = ended ? simElapsed + this.endAnimTime : simElapsed;
    // 人类：起手姿态 / 收刀 / 注视
    const a = sim.attacks.find((at) => !at.resolved);
    if (a) {
      const u = Math.max(0, Math.min(1, (simElapsed - a.startAt) / Math.max(0.01, a.windup)));
      this.human.setWindup(a.kind, u, a.x, a.z, a.startAt, a.windup);
    } else {
      this.human.setWindup(null, 0, 50, 50);
    }
    const b = sim.bird;
    const birdY = 0.62 + (b.action === 'jump' ? b.jumpHeight * 1.9 : 0);
    const birdWorld = tableToWorld(b.x, b.z, 0.45);
    this.human.setLookAtWorld(tableToWorld(b.x, b.z, birdY));
    this.human.update(dt, elapsed);

    // 小鸟
    const foodWorld = sim.food ? tableToWorld(sim.food.x, sim.food.z, 0.3) : null;
    this.bird.update(
      dt,
      elapsed,
      {
        x: b.x,
        z: b.z,
        facing: b.facing,
        action: b.action,
        actionT: b.actionT,
        jumpHeight: b.action === 'jump' ? b.jumpHeight : 0,
        invuln: b.invuln,
        lastHitAt: b.lastHitAt,
        moving: b.moving,
        vx: b.vx,
        vz: b.vz,
        shield: b.shield,
      },
      foodWorld,
      ended ? (sim.result?.reason ?? null) : null,
    );

    // 食物 / 标记 / 粒子
    this.foodView.update(dt, elapsed, sim.food);
    this.markers.update(simElapsed, sim.attacks);
    this.vfx.update(dt, elapsed);

    // 危险区文字标签位置（前 3 次快/慢刀）
    if (this.labeledAttacks.size > 0) {
      const alive = new Set<number>();
      for (const at of sim.attacks) {
        if (at.resolved) continue;
        alive.add(at.id);
        if (!this.labeledAttacks.has(at.id)) continue;
        let wp;
        if (at.kind === 'slow') {
          wp = tableToWorld(at.x, at.z - 30, 0.2);
        } else {
          wp = tableToWorld(at.x, at.z, 0.95);
        }
        const p = this.scene.projectToStage(wp);
        const yOff = at.kind === 'slow' ? this.stageH * 0.012 : this.stageH * 0.03;
        this.ui.setZoneLabelPos(at.id, p.x, p.y - yOff);
      }
      for (const id of Array.from(this.labeledAttacks)) {
        if (!alive.has(id)) {
          this.labeledAttacks.delete(id);
          this.ui.removeZoneLabel(id);
        }
      }
    }
    void birdWorld;
  }

  private updateHudAndTutorial(sim: GameSim, _dt: number): void {
    const b = sim.bird;
    this.ui.updateHud({
      score: sim.score,
      combo: b.combo,
      mult: sim.multiplier,
      flavors: sim.flavorsSeen,
      flavorsTotal: FOOD_ORDER.length,
      dodgeStreak: b.dodgeStreak,
      timeLeft: sim.timeLeft,
      hearts: b.hearts,
      dashCd: sim.dashCooldownLeft,
      dashCdTotal: CONFIG.dashCooldown,
      jumpCd: sim.jumpCooldownLeft,
      jumpCdTotal: CONFIG.jumpCooldown,
    });
    this.ui.setWarmVignette(sim.timeLeft <= 10.0);
    this.updateTutorialAnchor();
    if (b.moving) this.movedOnce = true;

    // ── 教学提示（一次只显示一条；攻击教学优先；玩家已躲开/已使用则立即消失）
    const t = sim.elapsed;
    let msg: TutorialMsg | null = null;
    const a = sim.attacks.find((at) => !at.resolved);
    if (a && t <= 12.6) {
      const inZone = inAttackZone(a, b.x, b.z);
      if (a.kind === 'slow' && a.kindIndex === 1) {
        if (inZone) msg = { key: 'slow1', tag: '慢刀', tagKind: 'slow', text: '跑出红圈，别跳' };
      } else if (a.kind === 'fast' && a.kindIndex === 1) {
        if (inZone) msg = { key: 'fast1', tag: '快刀', tagKind: 'fast', text: '侧移，或轻点扑跃' };
      } else if (a.kind === 'slow' && a.kindIndex === 2) {
        if (b.action !== 'dash' && inZone) msg = { key: 'dash', icon: 'dash', text: '来不及？推外圈冲刺' };
      } else if (a.kind === 'fast' && a.kindIndex === 2) {
        if (b.action !== 'jump' && inZone) msg = { key: 'jump', icon: 'jump', text: '扑跃可越过叉子' };
      }
    }
    if (!msg && t < 2.6 && !this.movedOnce) {
      msg = { key: 'drag', icon: 'drag', text: '按住拖动移动' };
    } else if (!msg && t >= 0.85 && t < 3.8 && sim.stats.eaten === 0) {
      msg = { key: 'eat', icon: 'tap', text: '碰到就吃' };
    }
    if (t > 12.6) msg = null;
    if (msg) {
      if (this.ui.currentTutorialKey !== msg.key) {
        if (!this.tipPlayed.has(msg.key)) {
          this.tipPlayed.add(msg.key);
          this.audio.play('ui_tip', { volume: 0.6 });
        }
      }
      this.ui.showTutorial(msg);
    } else this.ui.clearTutorial();
    this.ui.pulseCd('dash', msg?.key === 'dash');
    this.ui.pulseCd('jump', msg?.key === 'jump');
    this.ui.setJoystickPulse(msg?.key === 'dash');

    // 底部提示：10 秒后淡出
    const hint = document.getElementById('hud-hint');
    if (hint) hint.style.opacity = t > 10 ? '0.35' : '1';

    // 摇杆外圈就绪态
    this.ui.setJoystickDashReady(sim.dashCooldownLeft <= 0);
  }

  private updateCountdownAudio(sim: GameSim): void {
    const tl = sim.timeLeft;
    const sec = Math.ceil(tl - 1e-6);
    if (sec !== this.lastCountdownSec) {
      this.lastCountdownSec = sec;
      if (sec >= 4 && sec <= 10) {
        this.audio.play('countdown_tick', { volume: 0.65 });
        this.audio.vibrate(5);
      } else if (sec === 3) {
        this.audio.play('countdown_final_3', { volume: 0.8 });
        this.audio.vibrate(6);
      } else if (sec === 2) {
        this.audio.play('countdown_final_2', { volume: 0.85 });
        this.audio.vibrate(6);
      } else if (sec === 1) {
        this.audio.play('countdown_final_1', { volume: 0.9 });
        this.audio.vibrate(8);
      }
    }
  }

  private updateRunAudio(sim: GameSim): void {
    const b = sim.bird;
    // 奔跑循环只在奔跑时响；冲刺/扑跃（action 变化）、被击中（0.3s 内）、暂停时淡出
    const justHit = b.invuln > 0 && sim.elapsed - b.lastHitAt < 0.3;
    const running = b.action === 'ground' && b.moving && !justHit && this.state === 'playing';
    this.audio.setRunLoop(running, 0.8);
    // BGM 四层按音频设计稿固定时间轴（0/10/25/45/58.5s）分层，独立于玩法 S0–S5 阶段
    this.audio.setBgmPhase(bgmPhaseAt(sim.elapsed));
  }
}

// 启动
async function boot(): Promise<void> {
  const loading = document.getElementById('loading');
  try {
    const app = new App();
    await app.init();
    (window as any).__app = app;
    if (loading) {
      loading.classList.add('done');
      window.setTimeout(() => loading.remove(), 600);
    }
  } catch (err) {
    console.error('[一口求生] 启动失败', err);
    if (loading) loading.textContent = '启动失败，请刷新页面重试';
  }
}
if (document.readyState === 'loading') {
  window.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
