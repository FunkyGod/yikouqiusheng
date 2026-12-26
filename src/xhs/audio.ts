/**
 * 小红书小工具离线音频管理器（无 fetch / 无 XHR / 无 WebAudio 解码）：
 * - 清单来自 window.__ONEBITE_DATA__.audioManifest / audioIndex（data.js 注入）
 * - SFX 使用 HTMLAudioElement 小池播放；BGM 使用 4 层 stem 或整曲降级
 */
export interface AudioSettings {
  sfx: boolean;
  music: boolean;
  vibrate: boolean;
}

interface SfxDef {
  id: string;
  priority: string;
  maxInst: number;
  duckDb: number;
  delayMs: number;
}

interface PlayOpts {
  volume?: number;
  rate?: number;
  delay?: number;
}

export class AudioManager {
  private base = './';
  private ext: 'ogg' | 'mp3' = 'mp3';
  private sfxAvailable = new Set<string>();
  private bgmAvailable = new Set<string>();
  private sfxDefs = new Map<string, SfxDef>();
  private lastPlayAt = new Map<string, number>();
  private pools = new Map<string, HTMLAudioElement[]>();
  private poolIdx = new Map<string, number>();
  private runEl: HTMLAudioElement | null = null;
  private runTarget = 0;
  private runTimer: number | null = null;
  private lastVibrate = 0;

  // BGM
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
  private bgmDuckDb = 0;
  private bgmDuckUntil = 0;
  private bgmTimer: number | null = null;
  private menuEl: HTMLAudioElement | null = null;
  private menuOn = false;
  private resultEl: HTMLAudioElement | null = null;
  private resultStopAt = 0;
  private musicGain = 0.62;

  settings: AudioSettings = { sfx: true, music: true, vibrate: true };

  async init(): Promise<void> {
    this.base = import.meta.env.BASE_URL || './';
    this.ext = 'mp3'; // 小工具容器仅支持 mp3/wav/m4a/aac 等，不支持 ogg
    const data = (window as any).__ONEBITE_DATA__ || {};
    const idx = data.audioIndex || {};
    for (const s of idx.sfx || []) this.sfxAvailable.add(s);
    for (const b of idx.bgm || []) this.bgmAvailable.add(b);
    const m = data.audioManifest || {};
    for (const s of m.sfx || []) {
      if (!s || !s.id) continue;
      this.sfxDefs.set(s.id, {
        id: s.id,
        priority: s.priority || 'important',
        maxInst: typeof s.max_inst === 'number' ? s.max_inst : 2,
        duckDb: typeof s.duck_db === 'number' ? s.duck_db : 0,
        delayMs: typeof s.delay_ms === 'number' ? s.delay_ms : 0,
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
    this.preloadBgm();
    if (this.bgmTimer === null) this.bgmTimer = window.setInterval(() => this.tickBgm(), 60);
  }

  async resume(): Promise<void> {
    /* HTMLAudio 由用户手势直接播放，无需解锁 AudioContext */
  }

  private sfxUrl(id: string): string {
    return `${this.base}audio/sfx/${id}.${this.ext}`;
  }

  private audioUrl(dir: 'bgm' | 'sfx', id: string): string {
    return `${this.base}audio/${dir}/${id}.${this.ext}`;
  }

  private ensurePool(id: string): HTMLAudioElement[] {
    let arr = this.pools.get(id);
    if (!arr) {
      const n = Math.max(1, Math.min(3, this.sfxDefs.get(id)?.maxInst ?? 2));
      arr = [];
      for (let i = 0; i < n; i++) {
        const el = new Audio();
        el.src = this.sfxUrl(id);
        arr.push(el);
      }
      this.pools.set(id, arr);
      this.poolIdx.set(id, 0);
    }
    return arr;
  }

  play(id: string, opts: PlayOpts = {}): void {
    if (!this.settings.sfx) return;
    if (!this.sfxAvailable.has(id)) return;
    const def = this.sfxDefs.get(id);
    const now = performance.now();
    const minGap = id === 'cooldown_deny' ? 120 : id === 'result_score_tick' ? 40 : id === 'ui_click' ? 40 : 0;
    if (minGap > 0) {
      const last = this.lastPlayAt.get(id) ?? -1e9;
      if (now - last < minGap) return;
    }
    this.lastPlayAt.set(id, now);
    if (def && def.duckDb < 0) this.duck(def.duckDb, 350);
    const delayMs = opts.delay !== undefined ? opts.delay * 1000 : def?.delayMs ?? 0;
    const fire = () => {
      if (!this.settings.sfx) return;
      const pool = this.ensurePool(id);
      const i = (this.poolIdx.get(id) ?? 0) % pool.length;
      this.poolIdx.set(id, i + 1);
      const el = pool[i];
      try {
        el.pause();
        el.currentTime = 0;
        el.volume = Math.max(0, Math.min(1, opts.volume ?? 1));
        el.playbackRate = Math.max(0.3, Math.min(3.5, opts.rate ?? 1));
        const p = el.play();
        if (p && typeof p.catch === 'function') p.catch(() => undefined);
      } catch {
        /* ignore */
      }
    };
    if (delayMs > 0) window.setTimeout(fire, delayMs);
    else fire();
  }

  private stopVoices(id: string): void {
    const pool = this.pools.get(id);
    if (!pool) return;
    for (const el of pool) {
      try {
        el.pause();
        el.currentTime = 0;
      } catch {
        /* ignore */
      }
    }
  }

  setRunLoop(on: boolean, intensity = 1): void {
    if (!this.settings.sfx) on = false;
    if (on && !this.runEl && this.sfxAvailable.has('bird_run_loop')) {
      this.runEl = new Audio(this.sfxUrl('bird_run_loop'));
      this.runEl.loop = true;
      this.runEl.volume = 0;
      try {
        void this.runEl.play().catch(() => undefined);
      } catch {
        /* ignore */
      }
    }
    this.runTarget = on ? 0.3 * intensity : 0;
    if (this.runEl && this.runTimer === null) {
      this.runTimer = window.setInterval(() => {
        if (!this.runEl) return;
        const next = this.runEl.volume + (this.runTarget - this.runEl.volume) * 0.25;
        this.runEl.volume = Math.max(0, Math.min(1, next));
        if (this.runTarget === 0 && next < 0.01) {
          try {
            this.runEl.pause();
          } catch {
            /* ignore */
          }
          this.runEl = null;
          if (this.runTimer !== null) {
            window.clearInterval(this.runTimer);
            this.runTimer = null;
          }
        }
      }, 40);
    }
    if (on && this.runEl) {
      try {
        if (this.runEl.paused) void this.runEl.play().catch(() => undefined);
      } catch {
        /* ignore */
      }
    }
  }

  vibrate(pattern: number | number[]): void {
    if (!this.settings.vibrate) return;
    const now = performance.now();
    if (now - this.lastVibrate < 30) return;
    this.lastVibrate = now;
    try {
      if (navigator.vibrate) navigator.vibrate(pattern);
    } catch {
      /* ignore */
    }
  }

  private preloadBgm(): void {
    const ids: string[] = [];
    for (const s of this.stemIds) ids.push(s.id);
    ids.push('bgm_ingame_full', 'bgm_menu_loop', 'bgm_result_win', 'bgm_result_fail');
    for (const id of ids) {
      if (!this.bgmAvailable.has(id)) continue;
      const el = this.ensureAudioEl(id, id === 'bgm_menu_loop');
      el.addEventListener('error', () => {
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
      el.src = this.audioUrl('bgm', id);
      el.loop = loop;
      el.volume = 0;
      this.stemEls.set(id, el);
    }
    return el;
  }

  playMenuBgm(): void {
    if (!this.settings.music) return;
    if (this.bgmAvailable.has('bgm_menu_loop')) {
      if (!this.menuEl) {
        this.menuEl = new Audio(this.audioUrl('bgm', 'bgm_menu_loop'));
        this.menuEl.loop = true;
      }
      this.menuOn = true;
      if (this.menuEl.paused) {
        this.menuEl.currentTime = 0;
        this.menuEl.volume = 0;
        void this.menuEl.play().catch(() => {});
      }
    }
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
  }

  startIngameBgm(): void {
    this.stopMenuBgm();
    this.stopResultBgm();
    this.stopVoices('stinger_new_record');
    this.stopVoices('time_up');
    this.stopVoices('fail_sting');
    this.ingameBgmPhase = 'P0';
    this.bgmDuckDb = 0;
    this.bgmDuckUntil = 0;
    this.stemVols.clear();
    if (!this.settings.music) {
      this.ingameBgmOn = false;
      return;
    }
    const stems = this.stemIds.filter((s) => this.bgmAvailable.has(s.id));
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
        const p = el.play();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      }
    } else {
      this.startFullFallback();
    }
  }

  private startFullFallback(): void {
    if (!this.bgmAvailable.has('bgm_ingame_full')) {
      this.ingameBgmOn = false;
      return;
    }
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
    const p = el.play();
    if (p && typeof p.catch === 'function') p.catch(() => {});
  }

  pauseIngameBgm(): void {
    for (const [, el] of this.stemEls) {
      try {
        if (!el.paused) el.pause();
      } catch {
        /* ignore */
      }
    }
  }

  resumeIngameBgm(): void {
    if (!this.settings.music) return;
    if (this.ingameUsingFull) {
      const el = this.stemEls.get('bgm_ingame_full');
      if (el) {
        const p = el.play();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      }
      return;
    }
    const stems = this.stemIds.filter((s) => this.bgmAvailable.has(s.id));
    if (this.ext === 'ogg' && stems.length === 4 && !this.stemsFailed) {
      this.ingameBgmOn = true;
      for (const s of stems) {
        const el = this.stemEls.get(s.id);
        if (el) {
          const p = el.play();
          if (p && typeof p.catch === 'function') p.catch(() => {});
        }
      }
      return;
    }
    if (this.ingameBgmOn) this.startFullFallback();
  }

  setBgmPhase(phase: number): void {
    this.ingameBgmPhase = phase >= 4 ? 'OUTRO' : `P${Math.max(0, phase)}`;
  }

  duck(db: number, holdMs = 350): void {
    const now = performance.now();
    if (now < this.bgmDuckUntil) {
      this.bgmDuckDb = Math.min(this.bgmDuckDb, db);
      this.bgmDuckUntil = Math.max(this.bgmDuckUntil, now + holdMs);
    } else {
      this.bgmDuckDb = db;
      this.bgmDuckUntil = now + holdMs;
    }
  }

  stopIngameBgm(fadeMs = 200): void {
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
  }

  playResultBgm(kind: 'win' | 'fail', delayMs = 0): void {
    if (!this.settings.music) return;
    const id = kind === 'win' ? 'bgm_result_win' : 'bgm_result_fail';
    if (!this.bgmAvailable.has(id)) return;
    window.setTimeout(() => {
      if (!this.settings.music) return;
      this.stopResultBgm();
      this.resultEl = new Audio(this.audioUrl('bgm', id));
      this.resultEl.volume = this.musicGain * 0.9;
      const p = this.resultEl.play();
      if (p && typeof p.catch === 'function') p.catch(() => {});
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
  }

  setSettings(s: Partial<AudioSettings>): void {
    this.settings = { ...this.settings, ...s };
    if (!this.settings.sfx) {
      for (const pool of this.pools.values()) {
        for (const el of pool) {
          try {
            el.pause();
          } catch {
            /* ignore */
          }
        }
      }
      this.runTarget = 0;
    }
    if (!this.settings.music) {
      for (const [, el] of this.stemEls) el.volume = 0;
      if (this.menuEl) this.menuEl.pause();
      this.stopResultBgm();
    }
  }

  private tickBgm(): void {
    const now = performance.now();
    if (this.bgmDuckDb !== 0 && now > this.bgmDuckUntil) this.bgmDuckDb = 0;
    if (!this.settings.music) return;
    const duckFactor = Math.pow(10, this.bgmDuckDb / 20);
    const k = 0.4;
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
        this.syncChecked = true;
        this.stemsFailed = true;
        this.startFullFallback();
        return;
      }
      if (maxDrift > 0.12 && now - this.lastResyncPerf > 1200) {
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
}
