type Frame = { x: number; y: number; w: number; h: number };

/** 小红书离线构建：图集 JSON 由 data.js 注入 window.__ONEBITE_DATA__，无 fetch */
async function atlas(name: 'ui_atlas' | 'ui_panels' | 'ui_tutorial' | 'fx_atlas') {
  const root = (import.meta.env.BASE_URL || './') + 'models/' + name;
  const image = new Image();
  image.src = root + '.png';
  const data = (window as any).__ONEBITE_DATA__?.[name === 'ui_atlas' ? 'uiAtlas' : name === 'ui_panels' ? 'uiPanels' : name === 'ui_tutorial' ? 'uiTutorial' : 'fxAtlas'];
  await image.decode();
  function frame(key: string): Frame {
    const f = data?.frames?.[key]?.frame;
    if (!f || !(f.w > 0 && f.h > 0 && f.x >= 0 && f.y >= 0 && f.x + f.w <= image.naturalWidth && f.y + f.h <= image.naturalHeight)) {
      throw new Error('Invalid atlas frame: ' + key);
    }
    return f;
  }
  return { image, frame };
}

export async function loadHudArt() {
  const { image, frame } = await atlas('ui_atlas');
  const style = document.documentElement.style;
  for (const key of ['heart_full', 'heart_empty', 'heart_broken', 'timer', 'pause', 'dash', 'jump']) {
    const f = frame(key);
    const position = [100 * f.x / (image.naturalWidth - f.w), 100 * f.y / (image.naturalHeight - f.h)];
    const size = [100 * image.naturalWidth / f.w, 100 * image.naturalHeight / f.h];
    style.setProperty('--icon-' + key, position.join('% ') + '% / ' + size.join('%') + '%');
  }
  style.setProperty('--ui-sheet', 'url(' + JSON.stringify(image.src) + ')');
  document.documentElement.classList.add('hud-art');
}

export async function loadPanelArt() {
  const { image, frame } = await atlas('ui_panels');
  const style = document.documentElement.style;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2d canvas unavailable');
  for (const key of ['panel_glass', 'panel_pause', 'panel_result', 'pill_tutorial', 'btn_primary', 'btn_secondary', 'pill_slow', 'pill_fast']) {
    const f = frame(key);
    canvas.width = f.w;
    canvas.height = f.h;
    ctx.clearRect(0, 0, f.w, f.h);
    ctx.drawImage(image, f.x, f.y, f.w, f.h, 0, 0, f.w, f.h);
    style.setProperty('--' + key.replace(/_/g, '-'), 'url(' + JSON.stringify(canvas.toDataURL('image/png')) + ')');
  }
  document.documentElement.classList.add('panels-art');
}

export async function loadTutorialArt() {
  const { image, frame } = await atlas('ui_tutorial');
  const style = document.documentElement.style;
  for (const key of ['tut_drag', 'tut_eat', 'tut_slow', 'tut_fast', 'tut_dash', 'tut_jump', 'tut_tap', 'tut_move']) {
    const f = frame(key);
    const position = [100 * f.x / (image.naturalWidth - f.w), 100 * f.y / (image.naturalHeight - f.h)];
    const size = [100 * image.naturalWidth / f.w, 100 * image.naturalHeight / f.h];
    style.setProperty('--' + key.replace(/_/g, '-'), position.join('% ') + '% / ' + size.join('%') + '%');
  }
  style.setProperty('--ui-tutorial-sheet', 'url(' + JSON.stringify(image.src) + ')');
  document.documentElement.classList.add('tutorial-art');
}

export async function loadParticleArt(targets: Record<string, import('three').CanvasTexture>) {
  const { image, frame } = await atlas('fx_atlas');
  for (const [key, texture] of Object.entries(targets)) {
    const f = frame(key);
    const canvas = texture.image as HTMLCanvasElement;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, f.x, f.y, f.w, f.h, 0, 0, canvas.width, canvas.height);
    texture.userData.atlasFrame = key;
    texture.needsUpdate = true;
  }
}
