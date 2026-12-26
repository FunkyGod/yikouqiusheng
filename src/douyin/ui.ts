import { drawFittedText } from './lib/safe-layout.js';

export interface Rect { x: number; y: number; width: number; height: number }

export function inRect(r: Rect | null, x: number, y: number): boolean {
  return !!r && x >= r.x && x <= r.x + r.width && y >= r.y && y <= r.y + r.height;
}

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rad = Math.min(Math.abs(r), w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

export function drawButton(
  ctx: CanvasRenderingContext2D,
  r: Rect,
  label: string,
  font: string,
  opts: { primary?: boolean; pressed?: boolean; size?: number } = {},
): void {
  const { primary = true, pressed = false } = opts;
  ctx.save();
  const y = pressed ? r.y + 2 : r.y;
  if (primary) {
    const g = ctx.createLinearGradient(0, y, 0, y + r.height);
    g.addColorStop(0, pressed ? '#ffb057' : '#ffc46b');
    g.addColorStop(1, pressed ? '#e07a20' : '#ff9a35');
    ctx.fillStyle = g;
    roundRect(ctx, r.x, y, r.width, r.height, r.height * 0.34);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255,243,214,0.85)';
    ctx.stroke();
    ctx.fillStyle = '#3b1d08';
  } else {
    ctx.fillStyle = pressed ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.12)';
    roundRect(ctx, r.x, y, r.width, r.height, r.height * 0.34);
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(112,224,203,0.55)';
    ctx.stroke();
    ctx.fillStyle = '#fff3d6';
  }
  drawFittedText(ctx, label, r.x + r.width / 2, y + r.height / 2, r.width - 20, r.height - 12, {
    fontSize: opts.size ?? Math.min(22, Math.max(15, r.height * 0.42)),
    minFontSize: 12,
    fontWeight: '800',
    fontFamily: font,
    maxLines: 1,
  });
  ctx.restore();
}

export function heart(ctx: CanvasRenderingContext2D, cx: number, cy: number, s: number, full: boolean): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s / 44, s / 44);
  ctx.beginPath();
  ctx.moveTo(22, 38);
  ctx.quadraticCurveTo(2, 25, 4, 14);
  ctx.quadraticCurveTo(6, 5, 15, 5);
  ctx.quadraticCurveTo(20, 5, 22, 11);
  ctx.quadraticCurveTo(24, 5, 29, 5);
  ctx.quadraticCurveTo(38, 5, 40, 14);
  ctx.quadraticCurveTo(42, 25, 22, 38);
  ctx.closePath();
  if (full) {
    ctx.fillStyle = '#ff6b7a';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#ffd9de';
    ctx.stroke();
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.stroke();
  }
  ctx.restore();
}
