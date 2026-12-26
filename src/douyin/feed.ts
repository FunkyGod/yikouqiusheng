import { centeredBand, drawFittedText, placeCenteredHitbox, resolveSafeRegions } from './lib/safe-layout.js';
import { tableToWorld } from '../render/scene';
import { drawButton, inRect, roundRect, type Rect } from './ui';
import type { Engine } from './engine';
import type { Overlay } from './overlay';

export interface FeedScene {
  layout(snapshot: any): void;
  update(dt: number): void;
  drawHud(now: number): void;
  pointerDown(x: number, y: number, id: number): void;
  pointerMove(x: number, y: number, id: number): void;
  pointerUp(x: number, y: number, id: number): string | null;
  pointerCancel(): void;
  buttonRect(): Rect | null;
}

export function createFeed(engine: Engine, overlay: Overlay, onEnter: () => void): FeedScene {
  let W = 1, H = 1;
  let regions: any = null;
  let buttonRect: Rect | null = null;
  let titleBand: any = null;
  let pressed = false;
  let down: { x: number; y: number; t: number; id: number } | null = null;

  function layout(snapshot: any): void {
    W = overlay.W;
    H = overlay.H;
    const vp = { left: 0, top: 0, right: W, bottom: H };
    regions = resolveSafeRegions(vp, snapshot, 'feed');
    const safe = regions.safe;
    titleBand = centeredBand(safe.top, safe.top + 128, regions);
    const bw = Math.max(140, Math.min(W * 0.74, 320));
    const bh = Math.max(50, Math.min(62, W * 0.145));
    const bottomMargin = Math.max(22, W * 0.05);
    const placed = placeCenteredHitbox({
      width: bw,
      height: bh,
      preferredY: safe.bottom - bh / 2 - bottomMargin,
      hardMinWidth: 120,
      minHeight: 48,
      bottomGap: bottomMargin,
    }, regions);
    buttonRect = { x: placed.x, y: placed.y, width: placed.width, height: placed.height };
  }

  function drawHud(now: number): void {
    if (!regions || !overlay.begin(now)) return;
    const ctx = overlay.ctx;
    const font = overlay.fontFamily;
    const safe = regions.safe;
    // 顶部/底部压暗，保证文字可读
    const gTop = ctx.createLinearGradient(0, 0, 0, Math.min(H * 0.34, safe.top + 190));
    gTop.addColorStop(0, 'rgba(6,18,22,0.86)');
    gTop.addColorStop(1, 'rgba(6,18,22,0)');
    ctx.fillStyle = gTop;
    ctx.fillRect(0, 0, W, Math.min(H * 0.34, safe.top + 190));
    const gBot = ctx.createLinearGradient(0, H * 0.62, 0, H);
    gBot.addColorStop(0, 'rgba(6,18,22,0)');
    gBot.addColorStop(1, 'rgba(6,18,22,0.88)');
    ctx.fillStyle = gBot;
    ctx.fillRect(0, H * 0.62, W, H * 0.38);

    const cx = titleBand?.cx ?? W / 2;
    const top = titleBand?.top ?? safe.top + 10;
    const availW = Math.max(120, (titleBand?.width ?? W * 0.8) - 12);
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const titleSize = Math.min(54, Math.max(32, availW * 0.155));
    ctx.font = `900 ${titleSize}px ${font}`;
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillText('一口求生', cx, top + titleSize * 0.55 + 4, availW);
    ctx.fillStyle = '#fff3d6';
    ctx.fillText('一口求生', cx, top + titleSize * 0.55, availW);
    ctx.font = `700 ${Math.max(11, titleSize * 0.26)}px ${font}`;
    ctx.fillStyle = '#ffd166';
    ctx.fillText('ONE BITE SURVIVAL', cx, top + titleSize * 1.06, availW);
    ctx.font = `600 ${Math.max(12, Math.min(16, W * 0.04))}px ${font}`;
    ctx.fillStyle = '#cfe9e2';
    drawFittedText(ctx, '60 秒，在老周的刀叉下偷一口晚饭', cx, top + titleSize * 1.42, availW, 40, {
      fontSize: Math.max(12, Math.min(16, W * 0.04)), minFontSize: 11, fontWeight: '600', fontFamily: font, maxLines: 2,
    });
    ctx.restore();

    // 底部提示 + 自绘入口按钮
    if (buttonRect) {
      const hintY = buttonRect.y - 16;
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `600 ${Math.max(11, Math.min(14, W * 0.036))}px ${font}`;
      ctx.fillStyle = 'rgba(207,233,226,0.92)';
      ctx.fillText('点一下桌子，逗逗团子 · 点下方开饭', cx, hintY, Math.max(120, safe.right - safe.left - 16));
      ctx.restore();
      drawButton(ctx, buttonRect, '开饭！进入挑战', font, { primary: true, pressed, size: Math.min(24, Math.max(17, W * 0.055)) });
    }
    overlay.end();
  }

  return {
    layout,
    update() { /* engine.update 驱动菜单场景 */ },
    drawHud,
    pointerDown(x, y, id) {
      down = { x, y, t: performance.now(), id };
      pressed = inRect(buttonRect, x, y);
    },
    pointerMove(x, y, id) {
      if (!down || down.id !== id) return;
      if (Math.hypot(x - down.x, y - down.y) > 16) pressed = false;
    },
    pointerUp(x, y, id) {
      if (!down || down.id !== id) return null;
      const dur = performance.now() - down.t;
      const moved = Math.hypot(x - down.x, y - down.y);
      const wasPressed = pressed;
      down = null;
      pressed = false;
      if (wasPressed && inRect(buttonRect, x, y)) {
        onEnter();
        return 'enter-detail';
      }
      if (dur <= 750 && moved <= 16) {
        // Feed 独立单击即时反馈：团子原地蹦一下 + 音效 + 桌面涟漪
        engine.menuHopT = 0;
        engine.audio.play('bird_jump', { volume: 0.8 });
        engine.audio.vibrate(8);
        const w = tableToWorld(50, 78, 0.05);
        engine.vfx?.ring(w.x, w.z, 0xfff3d6, 0.25, 1.1, 0.35, 0.65);
        return 'feedback';
      }
      return null;
    },
    pointerCancel() { down = null; pressed = false; },
    buttonRect: () => buttonRect,
  };
}
