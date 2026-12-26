/**
 * 音频管理器 —— 接入 assets/audio（经 public/audio 同步）：
 * - 读取 audio-manifest.json：SFX 清单（优先级/并发上限/延迟/闪避）、BGM 四层 stem 与阶段分层、ducking 规则
 * - 局内 BGM：4 条 60s stem 同步播放，按 P0–P3/OUTRO 只调各层音量；慢刀 -4dB、快刀 -2dB 闪避
 * - 文件缺失时退化为 WebAudio 程序合成占位音 / 程序化 BGM 循环
 */

export interface AudioSettings {
  sfx: boolean;
  music: boolean;
  vibrate: boolean;
}

interface SfxDef {
  id: string;
  event?: string;
  priority: string;
  maxInst: number;
  duckDb: number;
  delayMs: number;
  loop?: boolean;
}

interface PlayOpts {
  volume?: number;
  rate?: number;
  delay?: number;
  /** 用于按事件类型解析（如 combo.up 的档位）时忽略 */
  skipDuck?: boolean;
}

const PRIORITY_RANK: Record<string, number> = { critical: 3, important: 2, secondary: 1, ui: 0 };

const PROTECTED_IDS = new Set([
  'slow_windup_p0', 'slow_windup_p1', 'slow_windup_p2', 'slow_windup_p3',
  'fast_windup', 'dual_windup', 'slow_impact_miss', 'fast_impact_miss',
  'hit_slow', 'hit_fast', 'time_up', 'fail_sting', 'knife_down',
]);

const FALLBACK_SFX = [
  'all_flavors', 'bird_dash', 'bird_jump', 'bird_jump_over_fast', 'bird_land', 'bird_run_loop',
  'combo_up_1', 'combo_up_2', 'combo_up_3', 'cooldown_deny', 'countdown_tick',
  'countdown_final_1', 'countdown_final_2', 'countdown_final_3', 'dodge_clean', 'dodge_reward',
  'eat_biscuit', 'eat_crumb', 'eat_golden', 'eat_rice', 'fail_sting', 'fast_impact_miss',
  'fast_swing', 'fast_windup', 'golden_expire', 'golden_spawn', 'heart_last_warn', 'heart_lost',
  'hit_fast', 'hit_slow', 'knife_down', 'new_flavor_ding', 'result_score_finish',
  'result_score_tick', 'shield_block', 'slow_impact_miss', 'slow_swing', 'slow_windup_p0',
  'slow_windup_p1', 'slow_windup_p2', 'slow_windup_p3', 'stinger_new_record', 'time_up',
  'ui_back', 'ui_click', 'ui_pause', 'ui_resume', 'ui_start', 'ui_tip', 'ui_toggle',
];

interface Voice {
  id: string;
  src: AudioBufferSourceNode;
  gain: GainNode;
  priority: number;
  startedAt: number;
  protected: boolean;
}

export class AudioManager {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private bgmDuckGain: GainNode | null = null;
  private ready = false;
  private base = './';
  private ext: 'ogg' | 'mp3' = 'mp3';
  private sfxAvailable = new Set<string>();
  private bgmAvailable = new Set<string>();
  private sfxDefs = new Map<string, SfxDef>();
  private buffers = new Map<string, AudioBuffer>();
  private loading = new Map<string, Promise<AudioBuffer | null>>();
  private voices: Voice[] = [];
  private lastPlayAt = new Map<string, number>();

  // ── BGM ──
  private stemIds: { layer: string; id: string }[] = [];
  private phaseLayers: Record<string, Record<string, number>> = {};
  private stemEls = new Map<string, HTMLAudioElement>();
  private stemVols = new Map<string, number>();
  private ingameBgmOn = false;
  private ingameUsingFull = false;
  private stemsFailed = false;
  private ingameStartPerf = 0;
  private lastResyncPerf = 0;
  private syncChecked = false;
  private ingameBgmPhase = 'P0';
  private ingameStopped = false;
  private bgmDuckDb = 0;
  private bgmDuckUntil = 0;
  private bgmTimer: number | null = null;
  private menuEl: HTMLAudioElement | null = null;
  private menuOn = false;
  private resultEl: HTMLAudioElement | null = null;
  private resultStopAt = 0;
  private musicGain = 0.62;

  // 程序化 BGM 兜底
  private procTimer: number | null = null;
  private procNext = 0;
  private procStep = 0;
  private procPhase = 0;
  private procOn = false;

  settings: AudioSettings = { sfx: true, music: true, vibrate: true };

  async init(): Promise<void> {
    this.base = import.meta.env.BASE_URL || './';
    // 选择格式：优先 ogg（体积小），Safari 不支持时用 mp3
    try {
      const probe = document.createElement('audio');
      this.ext = probe.canPlayType('audio/ogg; codecs="vorbis"') ? 'ogg' : 'mp3';
    } catch {
      this.ext = 'mp3';
    }
    // 1) index.json
    try {
      const res = await fetch(`${this.base}audio/index.json`, { cache: 'no-cache' });
      if (res.ok) {
        const idx = await res.json();
        for (const s of idx.sfx || []) this.sfxAvailable.add(s);
        for (const b of idx.bgm || []) this.bgmAvailable.add(b);
      }
    } catch {
      /* ignore */
    }
    if (this.sfxAvailable.size === 0) for (const id of FALLBACK_SFX) this.sfxAvailable.add(id);

    // 2) manifest
    try {
      const res = await fetch(`${this.base}audio/audio-manifest.json`, { cache: 'no-cache' });
      if (res.ok) {
        const m = await res.json();
        for (const s of m.sfx || []) {
          if (!s || !s.id) continue;
          this.sfxDefs.set(s.id, {
            id: s.id,
            event: s.event,
            priority: s.priority || 'important',
            maxInst: typeof s.max_inst === 'number' ? s.max_inst : 2,
            duckDb: typeof s.duck_db === 'number' ? s.duck_db : 0,
            delayMs: typeof s.delay_ms === 'number' ? s.delay_ms : 0,
            loop: !!s.loop,
          });
        }
        const il = m.ingame_layers;
        if (il && Array.isArray(il.stems)) {
          this.stemIds = il.stems.map((s: any) => ({ layer: s.layer, id: s.id }));
          if (il.phases) {
            for (const [k, v] of Object.entries<any>(il.phases)) {
              if (v && v.layers) this.phaseLayers[k] = v.layers;
            }
          }
        }
      }
    } catch {
      /* ignore */
    }

    try {
      const AC: typeof AudioContext = (window as any).AudioContext || (window as any).webkitAudioContext;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.95;
      this.master.connect(this.ctx.destination);
      this.sfxBus = this.ctx.createGain();
      this.sfxBus.gain.value = 1;
      this.sfxBus.connect(this.master);
      this.bgmDuckGain = this.ctx.createGain();
      this.bgmDuckGain.gain.value = 1;
      this.bgmDuckGain.connect(this.master);
      this.ready = true;
    } catch {
      this.ready = false;
    }
    // 预创建并预加载 BGM 元素（4 条 stem + full + 菜单/结算），确保开局 0.0s 同帧起播
    this.preloadBgm();
    // 预加载全部 SFX（体积很小，约 1.5MB）
    const ids = Array.from(this.sfxAvailable);
    let i = 0;
    const worker = async (): Promise<void> => {
      while (i < ids.length) {
        const id = ids[i++];
        await this.loadBuffer(id);
      }
    };
    for (let k = 0; k < 6; k++) void worker();
    // BGM 音量轮询
    if (this.bgmTimer === null) {
      this.bgmTimer = window.setInterval(() => this.tickBgm(), 60);
    }
  }

  async resume(): Promise<void> {
    if (this.ctx && this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch {
        /* ignore */
      }
    }
  }

  // ── SFX ────────────────────────────────────────────────
  private sfxUrl(id: string): string {
    return `${this.base}audio/sfx/${id}.${this.ext}`;
  }

  private loadBuffer(id: string): Promise<AudioBuffer | null> {
    if (this.buffers.has(id)) return Promise.resolve(this.buffers.get(id)!);
    const pending = this.loading.get(id);
    if (pending) return pending;
    const p = (async () => {
      if (!this.ctx || !this.sfxAvailable.has(id)) return null;
      try {
        const res = await fetch(this.sfxUrl(id));
        if (!res.ok) return null;
        const arr = await res.arrayBuffer();
        const buf = await this.ctx!.decodeAudioData(arr);
        this.buffers.set(id, buf);
        return buf;
      } catch {
        return null;
      }
    })();
    this.loading.set(id, p);
    return p;
  }

  /** 播放音效（按 manifest 的 id，如 'slow_windup_p0' / 'eat_crumb'） */
  play(id: string, opts: PlayOpts = {}): void {
    if (!this.ready || !this.settings.sfx || !this.ctx || !this.sfxBus) return;
    const def = this.sfxDefs.get(id);
    const now = performance.now();
    const priority = PRIORITY_RANK[def?.priority || 'important'] ?? 2;
    const delayMs = opts.delay !== undefined ? opts.delay * 1000 : def?.delayMs ?? 0;
    // 冷却/并发
    const minGap = id === 'cooldown_deny' ? 120 : id === 'result_score_tick' ? 40 : id === 'ui_click' ? 40 : 0;
    if (minGap > 0) {
      const last = this.lastPlayAt.get(id) ?? -1e9;
      if (now - last < minGap) return;
    }
    this.lastPlayAt.set(id, now);
    if (def && def.duckDb < 0) {
      this.duck(def.duckDb, 350);
    }
    const start = (buf: AudioBuffer) => {
      if (!this.ctx || !this.sfxBus) return;
      // 并发上限：全局 12 个发声槽，同 id 不超过 maxInst
      this.pruneVoices();
      const same = this.voices.filter((v) => v.id === id);
      const maxInst = def?.maxInst ?? 2;
      if (same.length >= maxInst) {
        const victim = same[0];
        this.stopVoice(victim, 0.012);
      }
      if (this.voices.length >= 12) {
        // 12 个常规发声槽 + 3 个预留给 critical（预警/命中/计时）：critical 永不被抢占，
        // 非 critical 只能抢占“优先级低于或等于自己”的非保护实例；常规槽满时 critical 仍可发声（上限 15）
        const candidates = this.voices.filter((v) => !v.protected);
        candidates.sort((a, b) => a.priority - b.priority || a.startedAt - b.startedAt);
        if (priority >= 3) {
          if (candidates.length > 0) {
            this.stopVoice(candidates[0], 0.01);
          } else if (this.voices.length >= 15) {
            return;
          }
        } else if (candidates.length > 0 && priority >= candidates[0].priority) {
          this.stopVoice(candidates[0], 0.01);
        } else {
          return;
        }
      }
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = Math.max(0.3, Math.min(3.5, opts.rate ?? 1));
      const gain = this.ctx.createGain();
      const vol = Math.max(0, Math.min(2, opts.volume ?? 1));
      gain.gain.value = vol;
      src.connect(gain);
      gain.connect(this.sfxBus);
      const when = this.ctx.currentTime + Math.max(0, delayMs) / 1000;
      try {
        src.start(when);
      } catch {
        return;
      }
      const voice: Voice = {
        id,
        src,
        gain,
        priority,
        startedAt: this.ctx.currentTime,
        protected: PROTECTED_IDS.has(id),
      };
      this.voices.push(voice);
      src.onended = () => {
        const i = this.voices.indexOf(voice);
        if (i >= 0) this.voices.splice(i, 1);
      };
    };
    const buf = this.buffers.get(id);
    if (buf) {
      start(buf);
      return;
    }
    void this.loadBuffer(id).then((b) => {
      if (b) start(b);
      else this.synthFallback(id, opts.volume ?? 1);
    });
  }

  /** 停止某 id 的所有在播实例（如重开时清掉上一局的号角/到点音） */
  private stopVoices(id: string): void {
    for (const v of this.voices.filter((x) => x.id === id)) this.stopVoice(v, 0.012);
  }

  private pruneVoices(): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.voices = this.voices.filter((v) => t - v.startedAt < 3.2);
  }

  private stopVoice(v: Voice, fade = 0.01): void {
    if (!this.ctx) return;
    try {
      const t = this.ctx.currentTime;
      v.gain.gain.cancelScheduledValues(t);
      v.gain.gain.setValueAtTime(v.gain.gain.value, t);
      v.gain.gain.linearRampToValueAtTime(0, t + fade);
      v.src.stop(t + fade + 0.005);
    } catch {
      /* ignore */
    }
    const i = this.voices.indexOf(v);
    if (i >= 0) this.voices.splice(i, 1);
  }

  /** 文件缺失时的合成占位音 */
  private synthFallback(name: string, volume = 1): void {
    if (!this.ctx || !this.sfxBus) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const beep = (freq: number, dur: number, type: OscillatorType = 'sine', gain = 0.2, slideTo?: number) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, t);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(gain * volume, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g);
      g.connect(this.sfxBus!);
      o.start(t);
      o.stop(t + dur + 0.02);
    };
    if (name.startsWith('slow_windup')) beep(110, 0.6, 'sawtooth', 0.12, 220);
    else if (name === 'fast_windup') beep(1320, 0.08, 'triangle', 0.2);
    else if (name.startsWith('hit_')) beep(90, 0.25, 'square', 0.25, 50);
    else if (name.startsWith('eat_')) beep(660, 0.09, 'triangle', 0.2, 880);
    else if (name === 'bird_dash') beep(500, 0.15, 'sawtooth', 0.12, 900);
    else if (name === 'bird_jump') beep(420, 0.12, 'sine', 0.16, 760);
    else if (name === 'dodge_clean') beep(880, 0.1, 'sine', 0.12);
    else if (name === 'dodge_reward') beep(990, 0.2, 'triangle', 0.18, 1320);
    else if (name === 'time_up') beep(880, 0.5, 'triangle', 0.22, 660);
    else if (name === 'fail_sting') beep(330, 0.6, 'sawtooth', 0.16, 110);
    else if (name === 'golden_spawn' || name === 'new_flavor_ding' || name === 'all_flavors') beep(1046, 0.25, 'triangle', 0.2, 1568);
    else if (name.startsWith('countdown')) beep(880, 0.07, 'square', 0.1);
    else if (name.startsWith('ui_')) beep(520, 0.05, 'sine', 0.12);
  }

  /** 奔跑循环音 */
  private runLoopSrc: AudioBufferSourceNode | null = null;
  private runLoopGain: GainNode | null = null;
  setRunLoop(on: boolean, intensity = 1): void {
    if (!this.ready || !this.ctx || !this.sfxBus) return;
    if (!this.settings.sfx) on = false;
    if (on && !this.runLoopSrc) {
      const buf = this.buffers.get('bird_run_loop');
      if (!buf) {
        void this.loadBuffer('bird_run_loop').then(() => this.setRunLoop(on, intensity));
        return;
      }
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const g = this.ctx.createGain();
      g.gain.value = 0;
      src.connect(g);
      g.connect(this.sfxBus);
      try {
        src.start();
      } catch {
        return;
      }
      this.runLoopSrc = src;
      this.runLoopGain = g;
    }
    if (this.runLoopGain && this.ctx) {
      this.runLoopGain.gain.setTargetAtTime(on ? 0.3 * intensity : 0, this.ctx.currentTime, 0.03);
    }
    if (!on && this.runLoopSrc) {
      const src = this.runLoopSrc;
      this.runLoopSrc = null;
      this.runLoopGain = null;
      window.setTimeout(() => {
        try {
          src.stop();
        } catch {
          /* ignore */
        }
      }, 150);
    }
  }

  vibrate(pattern: number | number[]): void {
    if (!this.settings.vibrate) return;
    try {
      if (navigator.vibrate) navigator.vibrate(pattern);
    } catch {
      /* ignore */
    }
  }

  // ── BGM ────────────────────────────────────────────────
  private audioUrl(dir: 'bgm' | 'sfx', id: string): string {
    return `${this.base}audio/${dir}/${id}.${this.ext}`;
  }

  /** 预创建并预加载 BGM 元素 */
  private preloadBgm(): void {
    const ids: string[] = [];
    for (const s of this.stemIds) ids.push(s.id);
    ids.push('bgm_ingame_full', 'bgm_menu_loop', 'bgm_result_win', 'bgm_result_fail');
    for (const id of ids) {
      if (!this.bgmAvailable.has(id)) continue;
      const el = this.ensureAudioEl(id, id === 'bgm_menu_loop');
      el.addEventListener('error', () => {
        // 任一 stem 加载/解码失败 → 降级整曲
        if (id.startsWith('bgm_ingame_l')) {
          this.stemsFailed = true;
          if (this.ingameBgmOn) this.startFullFallback();
        }
      });
      try {
        el.load();
      } catch {
        /* ignore */
      }
    }
  }

  private ensureAudioEl(id: string, loop: boolean): HTMLAudioElement {
    let el = this.stemEls.get(id);
    if (!el) {
      el = new Audio();
      el.preload = 'auto';
      el.src = this.audioUrl('bgm', id);
      el.loop = loop;
      el.volume = 0;
      this.stemEls.set(id, el);
    }
    return el;
  }

  /** 进入主页/菜单：循环菜单曲（300ms 淡入） */
  playMenuBgm(): void {
    if (!this.settings.music) return;
    if (this.bgmAvailable.has('bgm_menu_loop')) {
      if (!this.menuEl) {
        this.menuEl = new Audio(this.audioUrl('bgm', 'bgm_menu_loop'));
        this.menuEl.loop = true;
        this.menuEl.preload = 'auto';
      }
      this.menuOn = true;
      if (this.menuEl.paused) {
        this.menuEl.currentTime = 0;
        this.menuEl.volume = 0;
        void this.menuEl.play().catch(() => {});
        this.fadeElement(this.menuEl, this.musicGain * 0.7, 300);
      }
    } else {
      this.startProceduralBgm(0);
    }
  }

  private fadeElement(el: HTMLAudioElement, target: number, ms: number): void {
    const steps = Math.max(1, Math.round(ms / 30));
    let i = 0;
    const from = el.volume;
    const timer = window.setInterval(() => {
      i++;
      el.volume = Math.max(0, Math.min(1, from + ((target - from) * i) / steps));
      if (i >= steps) window.clearInterval(timer);
    }, 30);
  }

  stopMenuBgm(): void {
    this.menuOn = false;
    if (this.menuEl) {
      try {
        this.menuEl.pause();
      } catch {
        /* ignore */
      }
    }
    if (this.procOn) this.stopProceduralBgm();
  }

  /** 开局：四条 stem 同帧启动（OGG 平台）；Safari/MP3 或 stem 失败时降级整曲 bgm_ingame_full */
  startIngameBgm(): void {
    this.stopMenuBgm();
    this.stopResultBgm();
    this.stopVoices('stinger_new_record');
    this.stopVoices('time_up');
    this.stopVoices('fail_sting');
    this.ingameStopped = false;
    this.ingameBgmPhase = 'P0';
    this.bgmDuckDb = 0;
    this.bgmDuckUntil = 0;
    this.stemVols.clear();
    if (this.bgmDuckGain && this.ctx) this.bgmDuckGain.gain.setValueAtTime(1, this.ctx.currentTime);
    if (!this.settings.music) {
      this.ingameBgmOn = false;
      return;
    }
    const stems = this.stemIds.filter((s) => this.bgmAvailable.has(s.id));
    // iOS Safari 等不支持 OGG 的平台直接播整曲（避免 MP3 多轨错位）；OGG 平台用 4 层 stem
    const canStems = this.ext === 'ogg' && stems.length === 4 && !this.stemsFailed;
    if (canStems) {
      this.ingameUsingFull = false;
      this.ingameBgmOn = true;
      this.ingameStartPerf = performance.now();
      this.lastResyncPerf = 0;
      this.syncChecked = false;
      for (const s of stems) {
        const el = this.ensureAudioEl(s.id, false);
        try {
          el.pause();
        } catch {
          /* ignore */
        }
        el.currentTime = 0;
        el.volume = 0;
        this.stemVols.set(s.layer, 0);
      }
      // 同一任务内依次起播（同帧启动，样本级同步由浏览器多轨播放保证）
      for (const s of stems) {
        const el = this.stemEls.get(s.id)!;
        void el.play().catch(() => {
          this.stemsFailed = true;
          this.startFullFallback();
        });
      }
      return;
    }
    this.startFullFallback();
  }

  /** 降级：单曲 bgm_ingame_full（60s，含四层满配；仍受 duck 影响） */
  private startFullFallback(): void {
    if (this.bgmAvailable.has('bgm_ingame_full')) {
      for (const s of this.stemIds) {
        const el = this.stemEls.get(s.id);
        if (el) {
          try {
            el.pause();
            el.currentTime = 0;
          } catch {
            /* ignore */
          }
        }
      }
      this.ingameUsingFull = true;
      this.ingameBgmOn = true;
      const el = this.ensureAudioEl('bgm_ingame_full', false);
      try {
        el.pause();
      } catch {
        /* ignore */
      }
      el.currentTime = 0;
      el.volume = 0;
      this.stemVols.set('full', 0);
      void el.play().catch(() => {});
      return;
    }
    this.ingameBgmOn = false;
    this.startProceduralBgm(0);
  }

  /** 暂停：停住 stem（不重置播放位置），恢复时从同一位置继续，保持与对局时间同步 */
  pauseIngameBgm(): void {
    for (const [, el] of this.stemEls) {
      try {
        if (!el.paused) el.pause();
      } catch {
        /* ignore */
      }
    }
    if (this.procOn) this.stopProceduralBgm();
  }

  resumeIngameBgm(): void {
    if (!this.settings.music) return;
    if (this.ingameUsingFull) {
      const el = this.stemEls.get('bgm_ingame_full');
      if (el) void el.play().catch(() => {});
      return;
    }
    const stems = this.stemIds.filter((s) => this.bgmAvailable.has(s.id));
    if (this.ext === 'ogg' && stems.length === 4 && !this.stemsFailed) {
      this.ingameBgmOn = true;
      for (const s of stems) {
        const el = this.stemEls.get(s.id);
        if (el) void el.play().catch(() => {});
      }
      return;
    }
    if (this.ingameBgmOn) this.startFullFallback();
    else this.startProceduralBgm(this.procPhase);
  }

  setBgmPhase(phase: number): void {
    this.ingameBgmPhase = phase >= 4 ? 'OUTRO' : `P${Math.max(0, phase)}`;
    this.procPhase = phase;
  }

  /** 闪避：db 为负值（如 -4）；holdMs 后按 250ms 释放；叠加取绝对值最大 */
  duck(db: number, holdMs = 350): void {
    const now = performance.now();
    if (now < this.bgmDuckUntil) {
      this.bgmDuckDb = Math.min(this.bgmDuckDb, db);
      this.bgmDuckUntil = Math.max(this.bgmDuckUntil, now + holdMs);
    } else {
      this.bgmDuckDb = db;
      this.bgmDuckUntil = now + holdMs;
    }
    if (this.ctx && this.bgmDuckGain) {
      this.bgmDuckGain.gain.setTargetAtTime(Math.pow(10, this.bgmDuckDb / 20), this.ctx.currentTime, 0.02);
    }
  }

  stopIngameBgm(fadeMs = 200): void {
    this.ingameStopped = true;
    const els = this.stemEls;
    window.setTimeout(() => {
      for (const [id, el] of els) {
        if (id === 'bgm_menu_loop' || id.startsWith('bgm_result')) continue;
        try {
          el.pause();
          el.currentTime = 0;
        } catch {
          /* ignore */
        }
      }
      this.ingameBgmOn = false;
      this.ingameUsingFull = false;
    }, Math.max(0, fadeMs));
    if (this.procOn) this.stopProceduralBgm();
  }

  /** 结算短曲（win/fail） */
  playResultBgm(kind: 'win' | 'fail', delayMs = 0): void {
    if (!this.settings.music) return;
    const id = kind === 'win' ? 'bgm_result_win' : 'bgm_result_fail';
    if (!this.bgmAvailable.has(id)) return;
    window.setTimeout(() => {
      if (!this.settings.music) return;
      this.stopResultBgm();
      this.resultEl = new Audio(this.audioUrl('bgm', id));
      this.resultEl.volume = this.musicGain * 0.9;
      void this.resultEl.play().catch(() => {});
    }, delayMs);
  }

  stopResultBgm(): void {
    if (this.resultEl) {
      try {
        this.resultEl.pause();
      } catch {
        /* ignore */
      }
      this.resultEl = null;
    }
  }

  stopAllBgm(): void {
    this.stopMenuBgm();
    this.stopIngameBgm(120);
    this.stopResultBgm();
    if (this.procOn) this.stopProceduralBgm();
  }

  setSettings(s: Partial<AudioSettings>): void {
    this.settings = { ...this.settings, ...s };
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.settings.sfx ? 0.95 : 0.0, this.ctx.currentTime, 0.02);
    }
    if (!this.settings.music) {
      for (const [, el] of this.stemEls) el.volume = 0;
      if (this.menuEl) this.menuEl.pause();
      this.stopResultBgm();
      if (this.procOn) this.stopProceduralBgm();
    }
  }

  /** 每 60ms：按阶段层增益 + duck 系数平滑更新 BGM 元素音量；stem 间做漂移校正 */
  private tickBgm(): void {
    const now = performance.now();
    if (this.bgmDuckDb !== 0 && now > this.bgmDuckUntil) {
      this.bgmDuckDb = 0;
      if (this.bgmDuckGain && this.ctx) this.bgmDuckGain.gain.setTargetAtTime(1, this.ctx.currentTime, 0.09);
    }
    if (!this.settings.music) return;
    const duckFactor = Math.pow(10, this.bgmDuckDb / 20);
    const k = 0.4;
    // 菜单曲淡入
    if (this.menuEl && this.menuOn && !this.menuEl.paused) {
      const target = this.musicGain * 0.7;
      this.menuEl.volume = Math.min(1, this.menuEl.volume + (target - this.menuEl.volume) * 0.2);
    }
    if (!this.ingameBgmOn) return;
    if (this.ingameUsingFull) {
      const el = this.stemEls.get('bgm_ingame_full');
      if (el) {
        const target = this.musicGain * 0.9 * duckFactor;
        const cur = this.stemVols.get('full') ?? el.volume;
        const next = cur + (target - cur) * k;
        this.stemVols.set('full', next);
        el.volume = Math.max(0, Math.min(1, next));
      }
      return;
    }
    const layers = this.phaseLayers[this.ingameBgmPhase] || { base: 1 };
    const stems = this.stemIds.filter((s) => this.bgmAvailable.has(s.id));
    for (const s of stems) {
      const el = this.stemEls.get(s.id);
      if (!el) continue;
      const target = this.musicGain * (layers[s.layer] ?? 0) * 0.85 * duckFactor;
      const cur = this.stemVols.get(s.layer) ?? 0;
      const next = cur + (target - cur) * k;
      this.stemVols.set(s.layer, next);
      el.volume = Math.max(0, Math.min(1, next));
    }
    // 同步监测：以 base 层为时钟基准
    const baseEl = this.stemEls.get('bgm_ingame_l0_base');
    if (baseEl && !baseEl.paused) {
      let maxDrift = 0;
      for (const s of stems) {
        if (s.layer === 'base') continue;
        const el2 = this.stemEls.get(s.id);
        if (el2 && !el2.paused) maxDrift = Math.max(maxDrift, Math.abs(el2.currentTime - baseEl.currentTime));
      }
      const sinceStart = now - this.ingameStartPerf;
      if (sinceStart > 900 && sinceStart < 1400 && maxDrift > 0.18 && !this.syncChecked) {
        // 起播 1 秒后仍明显错位（如部分 iOS/WebView 的 MP3 多轨）→ 按音频设计降级为整曲
        this.syncChecked = true;
        this.stemsFailed = true;
        this.startFullFallback();
        return;
      }
      if (maxDrift > 0.12 && now - this.lastResyncPerf > 1200) {
        // 轻微漂移：限频对齐到 base 时钟（避免频繁 seek 产生可闻跳变）
        this.lastResyncPerf = now;
        for (const s of stems) {
          if (s.layer === 'base') continue;
          const el2 = this.stemEls.get(s.id);
          if (el2 && !el2.paused) {
            try {
              el2.currentTime = baseEl.currentTime;
            } catch {
              /* ignore */
            }
          }
        }
      }
    }
  }

  // ── 程序化 BGM 兜底（音频文件缺失时）──────────────────
  private startProceduralBgm(phase: number): void {
    if (!this.ready || !this.ctx || !this.settings.music || this.procOn) return;
    this.procOn = true;
    this.procPhase = phase;
    this.procStep = 0;
    this.procNext = this.ctx.currentTime + 0.08;
    if (this.procTimer !== null) window.clearInterval(this.procTimer);
    this.procTimer = window.setInterval(() => this.scheduleProcedural(), 60);
  }

  private stopProceduralBgm(): void {
    this.procOn = false;
    if (this.procTimer !== null) {
      window.clearInterval(this.procTimer);
      this.procTimer = null;
    }
  }

  private scheduleProcedural(): void {
    if (!this.procOn || !this.ctx || !this.sfxBus) return;
    if (!this.settings.music) return;
    const ctx = this.ctx;
    const stepDur = 60 / 112 / 4;
    while (this.procNext < ctx.currentTime + 0.25) {
      const t = this.procNext;
      const s = this.procStep;
      const chordIdx = Math.floor(s / 16) % 4;
      const roots = [174.61, 146.83, 233.08, 261.63];
      const chord = [
        [349.23, 440.0, 523.25],
        [293.66, 349.23, 440.0],
        [233.08, 293.66, 349.23],
        [261.63, 329.63, 392.0],
      ][chordIdx];
      const pattern = [0, 1, 2, 1, 0, 2, 1, 2, 0, 1, 2, 1, 2, 0, 1, 2];
      const note = chord[pattern[s % 16]];
      if (s % 2 === 0) this.procNote(t, note, 0.1, 0.45, 'triangle');
      if (this.procPhase >= 1 && s % 2 === 1) this.procNote(t, note * 2, 0.03, 0.1, 'sine');
      if (this.procPhase >= 2 && s % 4 === 0) this.procNote(t, roots[chordIdx] / 2, 0.14, 0.5, 'sine');
      if (this.procPhase >= 3 && s % 4 === 2) this.procNote(t, note * 4, 0.035, 0.12, 'sine');
      this.procNext += stepDur;
      this.procStep++;
    }
  }

  private procNote(t: number, freq: number, gain: number, dur: number, type: OscillatorType): void {
    if (!this.ctx || !this.sfxBus) return;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(this.sfxBus);
    o.start(t);
    o.stop(t + dur + 0.02);
  }
}
