import { CONFIG } from '../core/config';
import { centeredBand, drawFittedText, isPointInteractive, placeCenteredHitbox, resolveSafeRegions } from './lib/safe-layout.js';
import { drawButton, heart, inRect, roundRect, type Rect } from './ui';
import type { Engine } from './engine';
import type { Overlay } from './overlay';

export interface DetailScene {
  layout(snapshot: any): void;
  update(dt: number): void;
  drawHud(now: number): void;
  pointerDown(x: number, y: number, id: number, event: PointerEvent): void;
  pointerMove(x: number, y: number, id: number, event: PointerEvent): void;
  pointerUp(x: number, y: number, id: number, event: PointerEvent): void;
  pointerCancel(): void;
}

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

export function createDetail(engine: Engine, overlay: Overlay): DetailScene {
  let W = 1, H = 1;
  let regions: any = null;
  let startBtn: Rect | null = null;
  let pauseBtn: Rect | null = null;
  let resumeBtn: Rect | null = null;
  let restartBtn: Rect | null = null;
  let homeBtn: Rect | null = null;
  let againBtn: Rect | null = null;
  let resultHomeBtn: Rect | null = null;
  let titleBand: any = null;

  // 输入状态
  let pointerId: number | null = null;
  let startX = 0, startY = 0, startT = 0;
  let maxMove = 0;
  let dragging = false;
  let dashFired = false;
  let edgeGuard = false;
  let joy = { active: false, x: 0, y: 0, dx: 0, dy: 0, ring: 48, full: 32 };
  let pressedBtn: string | null = null;
  let downBtn: string | null = null;

  function placeButton(width: number, height: number, y: number, bottomGap = 12): Rect {
    const placed = placeCenteredHitbox({
      width,
      height,
      preferredY: y,
      hardMinWidth: 110,
      minHeight: Math.min(height, 46),
      bottomGap,
    }, regions);
    return { x: placed.x, y: placed.y, width: placed.width, height: placed.height };
  }

  function layout(snapshot: any): void {
    W = overlay.W;
    H = overlay.H;
    const vp = { left: 0, top: 0, right: W, bottom: H };
    regions = resolveSafeRegions(vp, snapshot, 'detail');
    const safe = regions.safe;
    titleBand = centeredBand(safe.top, safe.top + 120, regions);
    const bw = Math.max(150, Math.min(W * 0.68, 280));
    const bh = Math.max(50, Math.min(60, W * 0.14));
    startBtn = placeButton(bw, bh, safe.bottom - bh / 2 - Math.max(26, W * 0.06), Math.max(22, W * 0.05));
    const ps = Math.max(42, Math.min(48, W * 0.115));
    pauseBtn = { x: safe.right - ps - 6, y: safe.top + 6, width: ps, height: ps };
    // 暂停面板按钮
    const cy = (safe.top + safe.bottom) / 2;
    resumeBtn = placeButton(bw, 52, cy - 44);
    restartBtn = placeButton(bw, 52, cy + 22);
    homeBtn = placeButton(bw, 46, cy + 82);
    // 结算按钮
    const ry = Math.min(safe.bottom - 54, H * 0.78);
    againBtn = placeButton(bw, 56, ry, Math.max(20, W * 0.05));
    resultHomeBtn = placeButton(Math.min(bw, 190), 44, ry - 62);
  }

  function hitButton(x: number, y: number): string | null {
    if (engine.state === 'menu' && inRect(startBtn, x, y)) return 'start';
    if (engine.state === 'playing' && inRect(pauseBtn, x, y)) return 'pause';
    if (engine.state === 'paused') {
      if (inRect(resumeBtn, x, y)) return 'resume';
      if (inRect(restartBtn, x, y)) return 'restart';
      if (inRect(homeBtn, x, y)) return 'home';
    }
    if (engine.state === 'result') {
      if (inRect(againBtn, x, y)) return 'again';
      if (inRect(resultHomeBtn, x, y)) return 'home';
    }
    return null;
  }

  function act(name: string): void {
    if (name === 'start' || name === 'restart' || name === 'again') engine.startRun();
    else if (name === 'pause') engine.pause();
    else if (name === 'resume') engine.resume();
    else if (name === 'home') engine.goHome();
  }

  function pointerDown(x: number, y: number, id: number, event: PointerEvent): void {
    engine.audio.resume();
    const hit = hitButton(x, y);
    if (hit) {
      downBtn = hit;
      pressedBtn = hit;
      return;
    }
    if (engine.state !== 'playing') return;
    const sim = engine.sim;
    if (!sim || sim.paused) return;
    if (pointerId !== null) return;
    if (y < H * 0.085) return; // 顶部 HUD 区域不响应移动/扑跃
    pointerId = id;
    startX = x;
    startY = y;
    startT = performance.now();
    maxMove = 0;
    dragging = false;
    dashFired = false;
    const edge = W * CONFIG.input.edgeGuardFrac;
    edgeGuard = x < edge || x > W - edge || y > H * (1 - CONFIG.input.edgeGuardFrac);
    const ring = CONFIG.input.dashRingPx(W);
    const full = CONFIG.input.fullSpeedPx(W);
    joy = { active: true, x, y, dx: 0, dy: 0, ring, full };
    try { (event.currentTarget as HTMLCanvasElement)?.setPointerCapture?.(id); } catch { /* ignore */ }
    event.preventDefault?.();
  }

  function pointerMove(x: number, y: number, id: number, event: PointerEvent): void {
    if (pointerId === null || id !== pointerId) return;
    const sim = engine.sim;
    if (!sim || sim.paused) return;
    const dx = x - startX;
    const dy = y - startY;
    const dist = Math.hypot(dx, dy);
    maxMove = Math.max(maxMove, dist);
    joy.dx = dx;
    joy.dy = dy;
    const dead = CONFIG.input.deadzonePx(W);
    const full = CONFIG.input.fullSpeedPx(W);
    if (dist > dead) {
      dragging = true;
      const mag = clamp((dist - dead) / Math.max(1, full - dead), 0, 1);
      sim.setMove(dx, dy, mag);
    } else if (dragging) sim.clearMove();
    const ring = CONFIG.input.dashRingPx(W);
    if (dist >= ring) {
      if (!dashFired) {
        dashFired = true;
        sim.pressDash(dx, dy);
      }
    } else if (dist < ring * 0.82) dashFired = false;
    event.preventDefault?.();
  }

  function pointerUp(x: number, y: number, id: number, event: PointerEvent): void {
    if (downBtn) {
      const hit = hitButton(x, y);
      if (hit === downBtn) act(hit);
      downBtn = null;
      pressedBtn = null;
      return;
    }
    if (pointerId === null || id !== pointerId) return;
    const sim = engine.sim;
    const dur = (performance.now() - startT) / 1000;
    const wasTap = dur <= CONFIG.input.tapMaxTime && maxMove <= CONFIG.input.tapMaxMovePx && !edgeGuard;
    pointerId = null;
    dragging = false;
    dashFired = false;
    joy.active = false;
    if (sim) sim.clearMove();
    if (!wasTap || !sim || sim.paused || engine.state !== 'playing') return;
    const fy = y / H;
    if (fy < 0.1 || fy > 0.885) return;
    if (x < W * 0.03 || x > W * 0.97) return;
    const table = engine.stage.screenToTable(event.clientX, event.clientY);
    if (!table) return;
    if (table.x < 4 || table.x > 96 || table.z < 2 || table.z > 96) return;
    sim.pressJump(table.x, table.z);
  }

  function pointerCancel(): void {
    pointerId = null;
    dragging = false;
    dashFired = false;
    joy.active = false;
    downBtn = null;
    pressedBtn = null;
    engine.sim?.clearMove();
  }

  function update(_dt: number): void {
    /* engine.update 已处理逻辑与视图 */
  }

  function drawMenu(ctx: CanvasRenderingContext2D, font: string): void {
    const safe = regions.safe;
    const gTop = ctx.createLinearGradient(0, 0, 0, H * 0.42);
    gTop.addColorStop(0, 'rgba(6,18,22,0.88)');
    gTop.addColorStop(1, 'rgba(6,18,22,0)');
    ctx.fillStyle = gTop;
    ctx.fillRect(0, 0, W, H * 0.42);
    const gBot = ctx.createLinearGradient(0, H * 0.55, 0, H);
    gBot.addColorStop(0, 'rgba(6,18,22,0)');
    gBot.addColorStop(1, 'rgba(6,18,22,0.92)');
    ctx.fillStyle = gBot;
    ctx.fillRect(0, H * 0.55, W, H * 0.45);
    const cx = titleBand?.cx ?? W / 2;
    const top = titleBand?.top ?? safe.top + 8;
    const availW = Math.max(120, (titleBand?.width ?? W * 0.8) - 12);
    const titleSize = Math.min(52, Math.max(30, availW * 0.15));
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 ${titleSize}px ${font}`;
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillText('一口求生', cx, top + titleSize * 0.55 + 4, availW);
    ctx.fillStyle = '#fff3d6';
    ctx.fillText('一口求生', cx, top + titleSize * 0.55, availW);
    ctx.font = `700 ${Math.max(11, titleSize * 0.26)}px ${font}`;
    ctx.fillStyle = '#ffd166';
    ctx.fillText('ONE BITE SURVIVAL', cx, top + titleSize * 1.06, availW);
    ctx.restore();

    // 玩法说明卡
    const cardW = Math.min(W * 0.86, 340, Math.max(200, safe.right - safe.left - 12));
    const cardH = Math.min(168, H * 0.24);
    const cardX = cx - cardW / 2;
    const cardY = Math.max(safe.top + 108, (safe.top + safe.bottom) / 2 - cardH * 0.9);
    ctx.fillStyle = 'rgba(7,25,29,0.82)';
    roundRect(ctx, cardX, cardY, cardW, cardH, 16);
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(112,224,203,0.35)';
    ctx.stroke();
    const rows = [
      ['拖动桌面', '奔跑，碰到食物就吃掉'],
      ['拖到外圈', '冲刺 22 格，冷却 2.2 秒'],
      ['轻点桌面', '扑跃 18 格，空中躲快刀'],
      ['红圈慢刀 / 橙线快刀', '跑出红圈 · 侧移或扑跃'],
    ];
    const rowH = (cardH - 18) / rows.length;
    rows.forEach(([a, b], i) => {
      const y = cardY + 12 + rowH * (i + 0.5);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = `800 ${Math.max(12, Math.min(15, W * 0.038))}px ${font}`;
      ctx.fillStyle = '#fff3d6';
      ctx.fillText(a, cardX + 14, y, cardW * 0.42);
      ctx.font = `500 ${Math.max(11, Math.min(13, W * 0.033))}px ${font}`;
      ctx.fillStyle = '#b7d8d0';
      drawFittedText(ctx, b, cardX + 14 + cardW * 0.43, y, cardW * 0.52, rowH, {
        fontSize: Math.max(11, Math.min(13, W * 0.033)), minFontSize: 10, fontWeight: '500', fontFamily: font, textAlign: 'left', maxLines: 2,
      });
    });
    if (startBtn) drawButton(ctx, startBtn, '开饭！', font, { primary: true, pressed: pressedBtn === 'start', size: Math.min(26, Math.max(18, W * 0.06)) });
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `600 ${Math.max(11, Math.min(13, W * 0.032))}px ${font}`;
    ctx.fillStyle = 'rgba(207,233,226,0.85)';
    ctx.fillText('60 秒一局 · 3 颗心 · 最高分 ' + engine.best, cx, (startBtn?.y ?? safe.bottom - 80) - 16, Math.max(140, safe.right - safe.left - 16));
    ctx.restore();
  }

  function drawPlaying(ctx: CanvasRenderingContext2D, font: string): void {
    const sim = engine.sim!;
    const b = sim.bird;
    const safe = regions.safe;
    const cx = (safe.left + safe.right) / 2;
    // 受击红晕
    if (engine.lastHitFlash > 0) {
      const g = ctx.createRadialGradient(W / 2, H / 2, H * 0.25, W / 2, H / 2, H * 0.68);
      g.addColorStop(0, 'rgba(230,57,70,0)');
      g.addColorStop(1, `rgba(230,57,70,${0.42 * engine.lastHitFlash})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }
    // 顶部 HUD 背景
    const gTop = ctx.createLinearGradient(0, 0, 0, safe.top + 84);
    gTop.addColorStop(0, 'rgba(6,18,22,0.82)');
    gTop.addColorStop(1, 'rgba(6,18,22,0)');
    ctx.fillStyle = gTop;
    ctx.fillRect(0, 0, W, safe.top + 84);

    const topY = safe.top + 10;
    const leftX = safe.left + 10;
    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = `900 ${Math.max(26, Math.min(34, W * 0.085))}px ${font}`;
    ctx.fillStyle = '#ffd166';
    ctx.fillText(String(sim.score), leftX, topY, W * 0.36);
    ctx.font = `700 ${Math.max(12, Math.min(15, W * 0.038))}px ${font}`;
    ctx.fillStyle = '#fff3d6';
    ctx.fillText(`连击 ${b.combo} ×${sim.multiplier.toFixed(1)}`, leftX, topY + Math.max(30, W * 0.09), W * 0.42);
    ctx.font = `600 ${Math.max(11, Math.min(13, W * 0.033))}px ${font}`;
    ctx.fillStyle = '#cfe9e2';
    ctx.fillText(`口味 ${sim.flavorsSeen}/4`, leftX, topY + Math.max(48, W * 0.125), W * 0.42);
    ctx.restore();

    // 计时器
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.font = `900 ${Math.max(24, Math.min(32, W * 0.08))}px ${font}`;
    ctx.fillStyle = sim.timeLeft <= 10 ? '#ff6b6b' : '#ffd166';
    ctx.fillText(sim.timeLeft.toFixed(1), cx, topY, W * 0.3);
    ctx.font = `600 ${Math.max(10, Math.min(12, W * 0.03))}px ${font}`;
    ctx.fillStyle = 'rgba(255,243,214,0.75)';
    ctx.fillText('秒', cx, topY + Math.max(28, W * 0.085));
    ctx.restore();

    // 爱心 + 暂停按钮
    const hs = Math.max(22, Math.min(28, W * 0.07));
    const heartsX = safe.right - 8 - (pauseBtn?.width ?? 44) - 10;
    for (let i = 0; i < 3; i++) {
      const hx = heartsX - i * (hs * 0.92) - hs / 2;
      heart(ctx, hx, safe.top + 18 + hs / 2, hs, i < b.hearts);
    }
    if (pauseBtn) {
      ctx.fillStyle = 'rgba(7,25,29,0.72)';
      roundRect(ctx, pauseBtn.x, pauseBtn.y, pauseBtn.width, pauseBtn.height, pauseBtn.width * 0.3);
      ctx.fill();
      ctx.strokeStyle = 'rgba(112,224,203,0.65)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      const pw = pauseBtn.width * 0.16;
      const ph = pauseBtn.height * 0.44;
      ctx.fillStyle = '#fff3d6';
      const px = pauseBtn.x + pauseBtn.width / 2;
      const py = pauseBtn.y + pauseBtn.height / 2;
      ctx.fillRect(px - pw * 1.5, py - ph / 2, pw, ph);
      ctx.fillRect(px + pw * 0.5, py - ph / 2, pw, ph);
    }

    // 底部冷却图标
    const bs = Math.max(38, Math.min(48, W * 0.12));
    const by = safe.bottom - bs - 10;
    const bx = safe.left + 12;
    const dashFrac = sim.dashCooldownLeft <= 0 ? 1 : 1 - sim.dashCooldownLeft / CONFIG.dashCooldown;
    const jumpFrac = sim.jumpCooldownLeft <= 0 ? 1 : 1 - sim.jumpCooldownLeft / CONFIG.jumpCooldown;
    const drawCd = (x: number, frac: number, label: string, color: string) => {
      ctx.beginPath();
      ctx.arc(x + bs / 2, by + bs / 2, bs / 2 - 2, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(7,25,29,0.78)';
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(255,255,255,0.18)';
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x + bs / 2, by + bs / 2, bs / 2 - 2, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(frac, 0, 1));
      ctx.strokeStyle = color;
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `800 ${Math.max(11, bs * 0.28)}px ${font}`;
      ctx.fillStyle = frac >= 1 ? '#fff3d6' : 'rgba(255,243,214,0.55)';
      ctx.fillText(label, x + bs / 2, by + bs / 2, bs - 10);
      ctx.restore();
    };
    drawCd(bx, dashFrac, '冲刺', '#70e0cb');
    drawCd(bx + bs + 10, jumpFrac, '扑跃', '#ffd166');

    // 教学提示
    if (engine.tutorial) {
      const t = engine.tutorial;
      const tw = Math.min(W * 0.8, 300);
      const th = 40;
      const tx = cx - tw / 2;
      const ty = Math.max(safe.top + 120, H * 0.36);
      ctx.fillStyle = 'rgba(7,25,29,0.86)';
      roundRect(ctx, tx, ty, tw, th, 20);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,209,102,0.45)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      const label = t.tag ? `${t.tag} · ${t.text}` : t.text;
      ctx.save();
      ctx.font = `700 ${Math.max(12, Math.min(15, W * 0.038))}px ${font}`;
      ctx.fillStyle = t.tagKind === 'slow' ? '#ff9a9a' : t.tagKind === 'fast' ? '#ffd166' : '#fff3d6';
      drawFittedText(ctx, label, cx, ty + th / 2, tw - 24, th - 8, {
        fontSize: Math.max(12, Math.min(15, W * 0.038)), minFontSize: 11, fontWeight: '700', fontFamily: font, maxLines: 1,
      });
      ctx.restore();
    }

    // 横幅
    if (engine.banner) {
      const bn = engine.banner;
      const alpha = Math.min(1, bn.t * 6) * Math.min(1, (bn.dur - bn.t) * 4);
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const byy = Math.max(safe.top + 150, H * 0.27);
      ctx.font = `900 ${Math.max(28, Math.min(40, W * 0.1))}px ${font}`;
      ctx.fillStyle = bn.kind === 'gold' ? '#ffd166' : bn.kind === 'teal' ? '#70e0cb' : '#fff3d6';
      ctx.fillText(bn.text, cx, byy, W * 0.8);
      if (bn.sub) {
        ctx.font = `700 ${Math.max(13, Math.min(16, W * 0.04))}px ${font}`;
        ctx.fillStyle = '#fff3d6';
        ctx.fillText(bn.sub, cx, byy + 30, W * 0.7);
      }
      ctx.restore();
    }

    // 浮动文字
    for (const f of engine.floats) {
      const alpha = Math.min(1, f.t / 0.25);
      const rise = (0.9 - f.t) * 42;
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `800 ${Math.max(13, Math.min(17, W * 0.042))}px ${font}`;
      ctx.fillStyle = f.kind === 'gold' ? '#ffd166' : f.kind === 'teal' ? '#70e0cb' : '#fff3d6';
      ctx.fillText(f.text, f.x, f.y - rise, W * 0.8);
      ctx.restore();
    }

    // 摇杆
    if (joy.active) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(joy.x, joy.y, joy.ring, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255,243,214,0.35)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 5]);
      ctx.stroke();
      ctx.setLineDash([]);
      const len = Math.hypot(joy.dx, joy.dy) || 1;
      const md = Math.min(len, joy.ring);
      const tx = joy.x + (joy.dx / len) * md;
      const ty = joy.y + (joy.dy / len) * md;
      ctx.beginPath();
      ctx.arc(tx, ty, Math.max(14, joy.full * 0.42), 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(112,224,203,0.42)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,243,214,0.85)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawPaused(ctx: CanvasRenderingContext2D, font: string): void {
    ctx.fillStyle = 'rgba(4,12,15,0.72)';
    ctx.fillRect(0, 0, W, H);
    const cx = (regions.safe.left + regions.safe.right) / 2;
    const cy = (regions.safe.top + regions.safe.bottom) / 2;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 ${Math.max(26, Math.min(34, W * 0.085))}px ${font}`;
    ctx.fillStyle = '#fff3d6';
    ctx.fillText('暂停', cx, cy - 110, W * 0.7);
    ctx.restore();
    if (resumeBtn) drawButton(ctx, resumeBtn, '继续', font, { primary: true, pressed: pressedBtn === 'resume' });
    if (restartBtn) drawButton(ctx, restartBtn, '重新开始', font, { primary: false, pressed: pressedBtn === 'restart' });
    if (homeBtn) drawButton(ctx, homeBtn, '返回主页', font, { primary: false, pressed: pressedBtn === 'home', size: 16 });
  }

  function drawResult(ctx: CanvasRenderingContext2D, font: string): void {
    const sim = engine.sim!;
    const r = sim.result!;
    ctx.fillStyle = 'rgba(4,12,15,0.82)';
    ctx.fillRect(0, 0, W, H);
    const safe = regions.safe;
    const cx = (safe.left + safe.right) / 2;
    const win = r.reason === 'timeup';
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    let y = safe.top + 46;
    ctx.font = `900 ${Math.max(26, Math.min(36, W * 0.09))}px ${font}`;
    ctx.fillStyle = win ? '#ffd166' : '#ff8f8f';
    ctx.fillText(win ? '撑到收桌！' : '被赶下桌了', cx, y, Math.max(160, safe.right - safe.left - 12));
    y += 54;
    ctx.font = `900 ${Math.max(46, Math.min(64, W * 0.16))}px ${font}`;
    ctx.fillStyle = '#fff3d6';
    ctx.fillText(String(r.total), cx, y, W * 0.8);
    y += Math.max(44, W * 0.12);
    ctx.font = `600 ${Math.max(12, Math.min(15, W * 0.038))}px ${font}`;
    ctx.fillStyle = '#cfe9e2';
    ctx.fillText(`最佳：${engine.best} · 本局 ${r.duration.toFixed(1)}s`, cx, y, W * 0.8);
    y += 28;
    const lines = [
      `吃掉食物 ${r.eaten} 份 · 口味 ${r.flavors}/4`,
      `最高连击 ${r.maxCombo} · 被击中 ${r.hits} 次`,
      `干净躲避 ${r.cleanDodges} · 冲刺 ${r.dashes} · 扑跃 ${r.jumps}`,
      `食物 ${r.foodScore} + 闪避 ${r.dodgeBonus} + 口味 ${r.allFlavorBonus} + 收桌 ${r.tableBonus}`,
    ];
    ctx.font = `500 ${Math.max(11, Math.min(14, W * 0.035))}px ${font}`;
    ctx.fillStyle = '#d8ede7';
    for (const line of lines) {
      if (y > (againBtn?.y ?? H) - 150) break;
      ctx.fillText(line, cx, y, Math.max(180, safe.right - safe.left - 16));
      y += 23;
    }
    ctx.restore();
    if (againBtn) drawButton(ctx, againBtn, '再来一局', font, { primary: true, pressed: pressedBtn === 'again', size: Math.min(24, Math.max(17, W * 0.055)) });
    if (resultHomeBtn) drawButton(ctx, resultHomeBtn, '返回主页', font, { primary: false, pressed: pressedBtn === 'home', size: 15 });
  }

  function drawHud(now: number): void {
    if (!regions || !overlay.begin(now)) return;
    const ctx = overlay.ctx;
    const font = overlay.fontFamily;
    if (engine.state === 'menu') drawMenu(ctx, font);
    else if (engine.state === 'playing') drawPlaying(ctx, font);
    else if (engine.state === 'paused') drawPaused(ctx, font);
    else drawResult(ctx, font);
    overlay.end();
  }

  return { layout, update, drawHud, pointerDown, pointerMove, pointerUp, pointerCancel };
}
