import { CONFIG, bgmPhaseAt, slowWindupAudioFor } from '../core/config';
import { GameSim, inAttackZone } from '../core/sim';
import { FOOD_DEFS, type FoodState, type FoodType, type RunResult } from '../core/types';
import { Stage, tableToWorld } from '../render/scene';
import { Human } from '../render/human';
import { HumanRig } from '../render/humanRig';
import { BirdView } from '../render/bird';
import { BirdRig } from '../render/birdRig';
import type { IHumanView, IBirdView } from '../render/views';
import { loadModels, type ModelPack } from '../render/assets';
import { FoodView } from '../render/food';
import { Markers } from '../render/markers';
import { Vfx } from '../render/vfx';
import { AudioManager } from '../audio/audio';

export type EngineState = 'menu' | 'playing' | 'paused' | 'result';
export interface FloatItem { x: number; y: number; text: string; kind: string; t: number }
export interface BannerItem { text: string; sub: string; kind: string; t: number; dur: number }

export class Engine {
  readonly stage: Stage;
  readonly canvas: HTMLCanvasElement;
  pack: ModelPack | null = null;
  human!: IHumanView;
  bird!: IBirdView;
  foodView!: FoodView;
  markers: Markers;
  vfx!: Vfx;
  readonly audio = new AudioManager();
  state: EngineState = 'menu';
  sim: GameSim | null = null;
  best = 0;
  menuTime = 0;
  endAnimTime = 0;
  menuHopT = -1;
  floats: FloatItem[] = [];
  banner: BannerItem | null = null;
  lastHitFlash = 0;
  tutorial: { key: string; tag?: string; tagKind?: 'slow' | 'fast'; text: string } | null = null;
  private movedOnce = false;
  private tipPlayed = new Set<string>();
  private labeled = new Set<number>();
  private lastCountdownSec = 60;
  private fakeMenuFood: FoodState = { id: -1, type: 'crumb', x: 34, z: 62, state: 'active', spawnAt: -10, landAt: -9, expiresAt: Infinity };

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.stage = new Stage(canvas);
    this.stage.setMaxPixelRatio(1.5);
    this.markers = new Markers(this.stage.scene);
    try {
      const b = localStorage.getItem('onebite.best.v1');
      if (b) this.best = Math.max(0, parseInt(b, 10) || 0);
    } catch { /* ignore */ }
  }

  async init(): Promise<void> {
    const [pack] = await Promise.all([loadModels(), this.stage.loadEnvironment()]);
    this.pack = pack;
    this.vfx = new Vfx(this.stage.scene, pack?.fxAtlas ?? null);
    this.vfx.setViewport(this.stage.height);
    if (pack) {
      this.human = new HumanRig(this.stage.scene, pack);
      this.bird = new BirdRig(this.stage.scene, pack);
      this.foodView = new FoodView(this.stage.scene, pack);
    } else {
      this.human = new Human(this.stage.scene);
      this.bird = new BirdView(this.stage.scene);
      this.foodView = new FoodView(this.stage.scene, null);
    }
    this.foodView.update(0, 0, this.fakeMenuFood);
    await this.audio.init();
    this.audio.setSettings({ sfx: true, music: true, vibrate: true });
  }

  resize(w: number, h: number): void {
    this.stage.resize(w, h);
    if (this.vfx) this.vfx.setViewport(h);
  }

  startRun(): void {
    this.audio.play('ui_start', { volume: 0.9 });
    this.audio.setBgmPhase(0);
    this.audio.startIngameBgm();
    this.sim = new GameSim();
    this.state = 'playing';
    this.endAnimTime = 0;
    this.movedOnce = false;
    this.tipPlayed.clear();
    this.labeled.clear();
    this.floats = [];
    this.banner = null;
    this.tutorial = null;
    this.lastCountdownSec = 60;
    this.human.setRetract(false);
    this.human.setMood('idle', 0);
    this.human.setWindup(null, 0, 50, 50);
    this.bird.reset?.();
  }

  pause(): void {
    if (this.state !== 'playing' || !this.sim) return;
    this.sim.pause();
    this.state = 'paused';
    this.audio.play('ui_pause', { volume: 0.8 });
    this.audio.pauseIngameBgm();
    this.audio.setRunLoop(false);
  }

  resume(): void {
    if (this.state !== 'paused' || !this.sim) return;
    this.sim.resume();
    this.state = 'playing';
    this.audio.play('ui_resume', { volume: 0.8 });
    this.audio.resume();
    this.audio.resumeIngameBgm();
  }

  goHome(): void {
    this.state = 'menu';
    this.sim = null;
    this.audio.play('ui_back', { volume: 0.8 });
    this.audio.stopIngameBgm(80);
    this.audio.stopResultBgm();
    this.audio.setRunLoop(false);
    this.audio.playMenuBgm();
    this.markers.clear();
    this.floats = [];
    this.banner = null;
    this.tutorial = null;
    this.human.setRetract(false);
    this.human.setMood('idle', 0);
    this.human.setWindup(null, 0, 50, 50);
    this.foodView.update(0, this.menuTime, this.fakeMenuFood);
  }

  private handleEnd(r: RunResult): void {
    this.state = 'result';
    const isNew = r.total > this.best;
    if (isNew) {
      this.best = r.total;
      try { localStorage.setItem('onebite.best.v1', String(this.best)); } catch { /* ignore */ }
    }
    this.endAnimTime = 0;
    this.audio.setRunLoop(false);
    this.markers.clear();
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
  }

  private float(x: number, y: number, text: string, kind = ''): void {
    this.floats.push({ x, y, text, kind, t: 0.9 });
  }

  private handleEvents(): void {
    const sim = this.sim!;
    for (const ev of sim.drainEvents()) {
      switch (ev.type) {
        case 'attackStart': {
          const a = ev.attack;
          if (a.kind === 'slow') {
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
          if (ev.label) this.labeled.add(a.id);
          break;
        }
        case 'attackImpact': {
          const a = ev.attack;
          const tw = tableToWorld(a.x, a.z, 0);
          this.human.triggerImpact(a.kind, a.x, a.z, ev.result);
          if (a.kind === 'slow') {
            this.vfx.slowImpact(tw.x, tw.z, ev.result === 'hit');
            if (ev.result === 'hit') {
              this.stage.addShake(0.012, 0.25);
              this.audio.play('hit_slow', { volume: 1 });
              this.audio.play('heart_lost', { volume: 0.85, delay: 0.1 });
              this.audio.vibrate([50, 30, 50]);
              this.human.setMood('smug', 1.8);
              this.lastHitFlash = 1;
            } else {
              this.stage.addShake(0.0055, 0.08);
              this.audio.play('slow_impact_miss', { volume: 0.95 });
              this.audio.vibrate(20);
              if (ev.result === 'miss') this.human.setMood('frown', 1.1);
            }
          } else {
            const aw = tableToWorld(CONFIG.forkAnchor.x, CONFIG.forkAnchor.z, 0);
            this.vfx.fastImpact(aw.x, aw.z, tw.x, tw.z, ev.result === 'hit');
            if (ev.result === 'hit') {
              this.stage.addShake(0.012, 0.25);
              this.audio.play('hit_fast', { volume: 1 });
              this.audio.play('heart_lost', { volume: 0.85, delay: 0.1 });
              this.audio.vibrate([45, 25, 45]);
              this.human.setMood('smug', 1.8);
              this.lastHitFlash = 1;
            } else {
              this.stage.addShake(0.0035, 0.045);
              this.audio.play('fast_impact_miss', { volume: 0.95 });
              if (ev.result === 'miss') this.human.setMood('frown', 1.0);
            }
          }
          if (ev.result === 'jumpOver') {
            this.audio.play('bird_jump_over_fast', { volume: 0.95 });
            this.audio.vibrate(15);
            const p = this.stage.projectToStage(tableToWorld(sim.bird.x, sim.bird.z, 0.9));
            this.float(p.x, p.y - this.stage.height * 0.03, '越过！', 'gold');
            const bp = this.bird.getBodyWorldPos();
            this.vfx.sparks(bp.x, bp.y + 0.2, bp.z, 0xfff3d6, 6);
          }
          if (ev.cleanDodge) {
            this.audio.play('dodge_clean', { volume: 0.6, delay: 0.05 });
            this.vfx.ring(tw.x, tw.z, 0xfff3d6, 0.4, 1.5, 0.3, 0.75);
          }
          if (ev.result === 'shield') this.audio.play('shield_block', { volume: 0.95 });
          if (ev.result === 'hit') {
            const bw = tableToWorld(sim.bird.x, sim.bird.z, 0);
            this.bird.onHit();
            this.vfx.feathersBurst(bw.x, 0.5, bw.z, a.kind === 'slow' ? 11 : 7);
            this.vfx.stars(bw.x, 0.4, bw.z, a.kind === 'slow' ? 5 : 3);
            this.vfx.dust(bw.x, 0.1, bw.z, 6, 0xe8dcc4, 1.4);
            if (sim.bird.hearts === 1) this.audio.play('heart_last_warn', { volume: 0.85, delay: 0.35 });
          }
          this.labeled.delete(a.id);
          break;
        }
        case 'foodSpawn': {
          if (ev.golden) {
            const w = tableToWorld(ev.food.x, ev.food.z, 0.2);
            this.vfx.stars(w.x, 0.4, w.z, 8, 0xffd166);
          }
          break;
        }
        case 'foodLanded': if (ev.food.type === 'golden') this.audio.play('golden_spawn', { volume: 0.9 }); break;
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
          if (ev.food === 'golden') { this.audio.duck(-2, 400); this.audio.vibrate(20); }
          const sp = this.stage.projectToStage(tableToWorld(ev.x, ev.z, 0.6));
          this.float(sp.x, sp.y, `+${ev.points}`, ev.food === 'golden' ? 'gold' : '');
          if (ev.isNew) {
            const sp2 = this.stage.projectToStage(tableToWorld(ev.x, ev.z, 1.3));
            this.float(sp2.x, sp2.y - 10, `新口味：${ev.name}`, 'teal');
          }
          break;
        }
        case 'comboMilestone': {
          const idx = ev.combo === 5 ? 1 : ev.combo === 10 ? 2 : 3;
          this.audio.play(`combo_up_${idx}`, { volume: 0.85 });
          this.banner = { text: `×${ev.mult.toFixed(1)}`, sub: `连击 ${ev.combo}`, kind: '', t: 0, dur: 0.85 };
          break;
        }
        case 'allFlavors': {
          this.audio.play('all_flavors', { volume: 0.95 });
          this.banner = { text: '吃遍 4 种！', sub: `+${ev.bonus}`, kind: 'gold', t: 0, dur: 1.2 };
          this.audio.vibrate([15, 30, 20]);
          const aw = tableToWorld(sim.bird.x, sim.bird.z, 0);
          this.vfx.stars(aw.x, 0.5, aw.z, 12, 0xffd166);
          this.vfx.ring(aw.x, aw.z, 0xffd166, 0.5, 2.4, 0.45, 0.9);
          break;
        }
        case 'dodgeReward': {
          this.audio.play('dodge_reward', { volume: 0.85, delay: 0.08 });
          const sp = this.stage.projectToStage(tableToWorld(sim.bird.x, sim.bird.z, 1.0));
          this.float(sp.x, sp.y, `闪避奖励 +${ev.points}`, 'teal');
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
        case 'cooldownDeny': this.audio.play('cooldown_deny', { volume: 0.7 }); break;
        case 'retract': {
          this.audio.play('knife_down', { volume: 0.85 });
          this.human.setRetract(true);
          this.human.setMood('tired', 5);
          this.human.setWindup(null, 0, 50, 50);
          this.banner = { text: '收刀！', sub: '', kind: 'teal', t: 0, dur: 0.9 };
          break;
        }
        case 'end': this.handleEnd(ev.result); break;
        default: break;
      }
    }
  }

  updateMenu(dt: number): void {
    const t = this.menuTime;
    this.human.setWindup(null, 0, 50, 50);
    this.human.setRetract(false);
    this.human.setLookAtWorld(tableToWorld(50, 78, 0.45));
    this.human.update(dt, t);
    let hop = 0;
    let action: 'ground' | 'jump' = 'ground';
    if (this.menuHopT >= 0) {
      this.menuHopT += dt;
      const u = this.menuHopT / 0.42;
      if (u >= 1) this.menuHopT = -1;
      else { hop = Math.sin(Math.PI * u) * 0.9; action = 'jump'; }
    }
    this.bird.update(dt, t, {
      x: 50, z: 78, facing: 0, action, actionT: this.menuHopT >= 0 ? this.menuHopT : 0,
      jumpHeight: hop, invuln: 0, lastHitAt: -10, moving: false, vx: 0, vz: 0, shield: 0,
    }, tableToWorld(this.fakeMenuFood.x, this.fakeMenuFood.z, 0.4), null);
    this.foodView.update(dt, t, this.fakeMenuFood);
    this.markers.update(t, []);
    this.vfx.update(dt, t);
  }

  private syncViews(dt: number, sim: GameSim, ended: boolean): void {
    const simElapsed = sim.elapsed;
    const elapsed = ended ? simElapsed + this.endAnimTime : simElapsed;
    const a = sim.attacks.find((at) => !at.resolved);
    if (a) {
      const u = Math.max(0, Math.min(1, (simElapsed - a.startAt) / Math.max(0.01, a.windup)));
      this.human.setWindup(a.kind, u, a.x, a.z, a.startAt, a.windup);
    } else this.human.setWindup(null, 0, 50, 50);
    const b = sim.bird;
    const birdY = 0.62 + (b.action === 'jump' ? b.jumpHeight * 1.9 : 0);
    this.human.setLookAtWorld(tableToWorld(b.x, b.z, birdY));
    this.human.update(dt, elapsed);
    const foodWorld = sim.food ? tableToWorld(sim.food.x, sim.food.z, 0.3) : null;
    this.bird.update(dt, elapsed, {
      x: b.x, z: b.z, facing: b.facing, action: b.action, actionT: b.actionT,
      jumpHeight: b.action === 'jump' ? b.jumpHeight : 0, invuln: b.invuln, lastHitAt: b.lastHitAt,
      moving: b.moving, vx: b.vx, vz: b.vz, shield: b.shield,
    }, foodWorld, ended ? (sim.result?.reason ?? null) : null);
    this.foodView.update(dt, elapsed, sim.food);
    this.markers.update(simElapsed, sim.attacks);
    this.vfx.update(dt, elapsed);
  }

  private updateTutorial(sim: GameSim): void {
    const t = sim.elapsed;
    let msg: Engine['tutorial'] = null;
    const a = sim.attacks.find((at) => !at.resolved);
    const b = sim.bird;
    if (a && t <= 12.6) {
      const inZone = inAttackZone(a, b.x, b.z);
      if (a.kind === 'slow' && a.kindIndex === 1 && inZone) msg = { key: 'slow1', tag: '慢刀', tagKind: 'slow', text: '跑出红圈，别跳' };
      else if (a.kind === 'fast' && a.kindIndex === 1 && inZone) msg = { key: 'fast1', tag: '快刀', tagKind: 'fast', text: '侧移，或轻点扑跃' };
      else if (a.kind === 'slow' && a.kindIndex === 2 && b.action !== 'dash' && inZone) msg = { key: 'dash', text: '来不及？推外圈冲刺' };
      else if (a.kind === 'fast' && a.kindIndex === 2 && b.action !== 'jump' && inZone) msg = { key: 'jump', text: '扑跃可越过叉子' };
    }
    if (!msg && t < 2.6 && !this.movedOnce) msg = { key: 'drag', text: '按住拖动移动' };
    else if (!msg && t >= 0.85 && t < 3.8 && sim.stats.eaten === 0) msg = { key: 'eat', text: '碰到就吃' };
    if (t > 12.6) msg = null;
    if (msg && !this.tipPlayed.has(msg.key)) {
      this.tipPlayed.add(msg.key);
      this.audio.play('ui_tip', { volume: 0.6 });
    }
    this.tutorial = msg;
    if (b.moving) this.movedOnce = true;
  }

  update(dt: number, now: number): void {
    if (dt > 0.1) dt = 0.1;
    if (dt < 0) dt = 0;
    const sim = this.sim;
    if (this.state === 'playing' && sim) {
      sim.advance(dt);
      this.handleEvents();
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
        this.updateTutorial(sim);
        this.updateCountdownAudio(sim);
        this.audio.setRunLoop(sim.bird.action === 'ground' && sim.bird.moving && sim.bird.invuln <= 0, 0.8);
        this.audio.setBgmPhase(bgmPhaseAt(sim.elapsed));
      } else if (this.state === 'paused') {
        this.audio.setRunLoop(false);
      }
    }
    // 浮动文字/横幅计时
    for (const f of this.floats) f.t -= dt;
    this.floats = this.floats.filter((f) => f.t > 0);
    if (this.banner) {
      this.banner.t += dt;
      if (this.banner.t >= this.banner.dur) this.banner = null;
    }
    if (this.lastHitFlash > 0) this.lastHitFlash = Math.max(0, this.lastHitFlash - dt * 2.5);
    this.stage.update(this.state === 'paused' ? 0 : dt);
    void now;
  }

  private updateCountdownAudio(sim: GameSim): void {
    const tl = sim.timeLeft;
    const sec = Math.ceil(tl - 1e-6);
    if (sec !== this.lastCountdownSec) {
      this.lastCountdownSec = sec;
      if (sec >= 4 && sec <= 10) { this.audio.play('countdown_tick', { volume: 0.65 }); this.audio.vibrate(5); }
      else if (sec === 3) { this.audio.play('countdown_final_3', { volume: 0.8 }); this.audio.vibrate(6); }
      else if (sec === 2) { this.audio.play('countdown_final_2', { volume: 0.85 }); this.audio.vibrate(6); }
      else if (sec === 1) { this.audio.play('countdown_final_1', { volume: 0.9 }); this.audio.vibrate(8); }
    }
  }

  render(): void {
    this.stage.render();
  }
}
