declare const dy: any;
declare const __XHS_BUILD__: boolean;

import { Engine } from './engine';
import { Overlay } from './overlay';
import { pointerToCanvasUV } from './lib/pointer-coordinates.js';
import { createFeed } from './scenes/feed';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const ready = dy.deferFeedReady();
if (typeof dy.setPreferredFramesPerSecond === 'function') dy.setPreferredFramesPerSecond(60);

const engine = new Engine(canvas);
const overlay = new Overlay(engine.stage.renderer, canvas);
let snapshot: any = null;
let safeSub: any = null;
let wanted: 'feed' | 'detail' = 'feed';
let activeName: 'feed' | 'detail' = 'feed';
let detailScene: any = null;
let detailPromise: Promise<any> | null = null;
let entering = false;
let paused = true;
let disposed = false;
let readySent = false;
let frameId: number | null = null;
let last = performance.now();
let fontLoaded = false;
let loading = true;

const feed = createFeed(engine, overlay, requestDetail);

function requestDetail(): void {
  if (entering) return;
  entering = true;
  Promise.resolve(dy.enterDetail?.()).catch((err: any) => {
    console.warn('[douyin] enterDetail failed', err);
  }).finally(() => { entering = false; });
}

function loadDetail(): Promise<any> {
  if (detailScene) return Promise.resolve(detailScene);
  if (!detailPromise) {
    detailPromise = import('./scenes/detail')
      .then((mod) => {
        detailScene = mod.createDetail(engine, overlay);
        if (wanted === 'detail' && !disposed) {
          activeName = 'detail';
          detailScene.layout(snapshot);
        }
        return detailScene;
      })
      .catch((err) => {
        detailPromise = null;
        console.warn('[douyin] detail load failed', err);
        return null;
      });
  }
  return detailPromise;
}

function active() {
  return activeName === 'detail' && detailScene ? detailScene : feed;
}

function layout(): void {
  const w = Math.max(1, window.innerWidth || 1);
  const h = Math.max(1, window.innerHeight || 1);
  engine.resize(w, h);
  overlay.resize(w, h, window.devicePixelRatio || 1);
  if (!loading) active().layout(snapshot);
}

function syncScene(): void {
  if (wanted === 'feed') {
    activeName = 'feed';
    feed.layout(snapshot);
    return;
  }
  if (detailScene) {
    activeName = 'detail';
    detailScene.layout(snapshot);
    return;
  }
  loadDetail();
}

function loadFont(): void {
  if (fontLoaded) return;
  fontLoaded = true;
  try {
    const path = 'fonts/NotoSansSC-Subset.ttf';
    let family = typeof dy.loadFont === 'function' ? dy.loadFont(path) : null;
    if (family) {
      overlay.setFont(family);
      return;
    }
    if (typeof FontFace === 'function' && document.fonts) {
      const face = new FontFace('OneBiteUI', 'url(' + path + ')');
      face.load().then((f) => {
        document.fonts.add(f);
        overlay.setFont(f.family || 'OneBiteUI');
      }).catch(() => {});
    }
  } catch { /* ignore */ }
}

function scheduleFrame(): void {
  if (!paused && frameId === null) frameId = requestAnimationFrame(frame);
}

function drawLoading(): void {
  const w = overlay.W, h = overlay.H;
  const ctx = overlay.ctx;
  ctx.setTransform(overlay.canvas.width / w, 0, 0, overlay.canvas.height / h, 0, 0);
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#123238');
  g.addColorStop(1, '#071619');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fff3d6';
  ctx.font = `900 ${Math.min(52, w * 0.13)}px ${overlay.fontFamily}`;
  ctx.fillText('一口求生', w / 2, h * 0.42);
  ctx.fillStyle = '#ffd166';
  ctx.font = `700 ${Math.min(15, w * 0.04)}px ${overlay.fontFamily}`;
  ctx.fillText('ONE BITE SURVIVAL', w / 2, h * 0.42 + Math.min(52, w * 0.13));
  ctx.fillStyle = '#cfe9e2';
  ctx.font = `600 ${Math.min(14, w * 0.038)}px ${overlay.fontFamily}`;
  ctx.fillText('正在摆好碗筷…', w / 2, h * 0.58);
  overlay.end();
}

function frame(now: number): void {
  frameId = null;
  if (paused || disposed) return;
  const dt = Math.max(0, (now - last) / 1000);
  last = now;
  if (loading) {
    overlay.resize(Math.max(1, window.innerWidth || 1), Math.max(1, window.innerHeight || 1), window.devicePixelRatio || 1);
    drawLoading();
    engine.stage.renderer.clear();
    overlay.render();
    scheduleFrame();
    return;
  }
  engine.update(dt, now);
  const a = active();
  a.update(dt);
  a.drawHud(now);
  engine.render();
  overlay.render();
  if (!readySent && activeName === wanted) {
    readySent = true;
    ready();
    setTimeout(() => {
      loadFont();
      loadDetail();
    }, 0);
  }
  scheduleFrame();
}

// 指针事件：统一换算为 CSS 像素坐标
let feedPid: number | null = null;
for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'] as const) {
  canvas.addEventListener(type, (event: PointerEvent) => {
    if (paused || loading) return;
    const uv = pointerToCanvasUV(event, canvas);
    if (!uv) return;
    const x = uv.x * overlay.W;
    const y = uv.y * overlay.H;
    const pid = event.pointerId ?? 0;
    if (activeName === 'feed' && wanted === 'feed') {
      if (type === 'pointerdown') { feedPid = pid; feed.pointerDown(x, y, pid); }
      else if (type === 'pointermove' && feedPid === pid) feed.pointerMove(x, y, pid);
      else if ((type === 'pointerup' || type === 'pointercancel') && feedPid === pid) {
        feedPid = null;
        if (type === 'pointercancel') feed.pointerCancel();
        else feed.pointerUp(x, y, pid);
      }
      return;
    }
    if (activeName === 'detail' && detailScene) {
      if (type === 'pointerdown') detailScene.pointerDown(x, y, pid, event);
      else if (type === 'pointermove') detailScene.pointerMove(x, y, pid, event);
      else if (type === 'pointerup') detailScene.pointerUp(x, y, pid, event);
      else detailScene.pointerCancel();
    }
  });
}

safeSub = dy.watchSafeArea((next: any) => {
  snapshot = next;
  if (!loading) layout();
});

dy.onLifecycleChange((state: any) => {
  const wasPaused = paused;
  paused = !state.visible;
  const next = state.scene === 'detail' ? 'detail' : 'feed';
  const changed = next !== wanted;
  if (changed) wanted = next;
  if (paused) {
    if (frameId !== null) cancelAnimationFrame(frameId);
    frameId = null;
    engine.audio.pauseIngameBgm();
    return;
  }
  if (wasPaused) last = performance.now();
  if (changed || activeName !== wanted) syncScene();
  scheduleFrame();
});

window.addEventListener('resize', () => {
  if (!safeSub?.supportsChanges) snapshot = dy.refreshSafeArea?.();
  if (!loading) layout();
});

function dispose(): void {
  if (disposed) return;
  disposed = true;
  if (frameId !== null) cancelAnimationFrame(frameId);
  frameId = null;
  safeSub?.unsubscribe?.();
  overlay.dispose();
  engine.stage.renderer.dispose();
  try { dy.disposePlatform?.({ sceneOnly: false }); } catch { /* ignore */ }
}

window.addEventListener('pagehide', (event: PageTransitionEvent) => {
  if (event && event.persisted) return;
  dispose();
});
window.addEventListener('pageshow', (event: PageTransitionEvent) => {
  if (!event || !event.persisted || disposed) return;
  paused = false;
  last = performance.now();
  scheduleFrame();
});

(async () => {
  layout();
  overlay.resize(Math.max(1, window.innerWidth || 1), Math.max(1, window.innerHeight || 1), window.devicePixelRatio || 1);
  try {
    await engine.init();
  } catch (err) {
    console.warn('[douyin] engine init failed', err);
  }
  loading = false;
  engine.resize(Math.max(1, window.innerWidth || 1), Math.max(1, window.innerHeight || 1));
  overlay.resize(Math.max(1, window.innerWidth || 1), Math.max(1, window.innerHeight || 1), window.devicePixelRatio || 1);
  syncScene();
  last = performance.now();
  // 初始若宿主尚未发送 lifecycle，主动启动渲染
  paused = false;
  scheduleFrame();
})();
