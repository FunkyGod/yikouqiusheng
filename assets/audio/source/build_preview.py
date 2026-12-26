# -*- coding: utf-8 -*-
"""
build_preview.py — 生成 assets/audio/preview.html（本地试听页，零依赖，数据内嵌）

用法：python build_preview.py
说明：试听页读取同目录下的 export/ 音频（相对路径），直接用浏览器打开即可。
"""
import os
import sys
import json

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, '..'))
MANIFEST = os.path.join(ROOT, 'audio-manifest.json')
OUT = os.path.join(ROOT, 'preview.html')


def main():
    with open(MANIFEST, 'r', encoding='utf-8') as f:
        M = json.load(f)
    sfx = []
    for s in M['sfx']:
        sfx.append({
            'id': s['id'], 'event': s['event'], 'name': s['name'], 'category': s['category'],
            'priority': s['priority'], 'trigger': s['trigger'], 'notes': s['notes'],
            'ogg': s['files']['ogg'], 'dur': s['duration_s'], 'pitch': s['pitch'],
            'peak': s['measured']['peak_dbfs'], 'mom': s['measured']['momentary_max_lufs'],
            'tier': s.get('tier'), 'phase': s.get('phase'), 'remaining': s.get('remaining'),
        })
    bgm = []
    for b in M['bgm']:
        bgm.append({'id': b['id'], 'title': b['title'], 'ogg': b['files']['ogg'], 'mp3': b['files'].get('mp3'),
                    'dur': b['duration_s'], 'bpm': b.get('bpm'), 'key': b.get('key'),
                    'mood': b.get('mood'), 'scene': b.get('scene'), 'loop': b['loop'], 'role': b.get('role')})
    data = {'sfx': sfx, 'bgm': bgm, 'phases': M['ingame_layers']['phases']}
    data_json = json.dumps(data, ensure_ascii=False)

    html = PREVIEW_TEMPLATE.replace('__DATA__', data_json)
    with open(OUT, 'w', encoding='utf-8') as f:
        f.write(html)
    print('preview written:', OUT)


PREVIEW_TEMPLATE = r'''<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>《一口求生》音频试听台</title>
<style>
  :root { --bg:#14191d; --card:#1e262c; --line:#2f3b44; --txt:#e8eef2; --dim:#93a4b0; --acc:#2ec4b6; --acc2:#ffb703; --red:#e63946; }
  * { box-sizing: border-box; }
  body { margin:0; background:var(--bg); color:var(--txt); font-family: "Microsoft YaHei", "PingFang SC", system-ui, sans-serif; font-size:14px; line-height:1.5; }
  header { padding:18px 20px 10px; border-bottom:1px solid var(--line); }
  header h1 { margin:0 0 4px; font-size:20px; }
  header p { margin:0; color:var(--dim); font-size:13px; }
  main { max-width:1180px; margin:0 auto; padding:16px 18px 60px; }
  section { background:var(--card); border:1px solid var(--line); border-radius:10px; padding:14px 16px; margin:14px 0; }
  h2 { margin:0 0 10px; font-size:16px; color:var(--acc); }
  h3 { margin:14px 0 6px; font-size:14px; color:var(--txt); }
  .row { display:flex; flex-wrap:wrap; gap:8px; align-items:center; }
  button { background:#28343c; color:var(--txt); border:1px solid #3a4a55; border-radius:7px; padding:7px 12px; cursor:pointer; font-size:13px; }
  button:hover { border-color:var(--acc); }
  button.primary { background:var(--acc); color:#062a28; border-color:var(--acc); font-weight:700; }
  button.warn { background:#5a2a2a; border-color:#8a3a3a; }
  button.active { outline:2px solid var(--acc2); }
  .muted { color:var(--dim); font-size:12px; }
  .progress { height:8px; background:#0e1316; border-radius:4px; overflow:hidden; margin:10px 0 6px; position:relative; }
  .progress > div { height:100%; width:0%; background:linear-gradient(90deg,#2ec4b6,#ffb703); }
  .markers { position:relative; height:16px; font-size:11px; color:var(--dim); }
  .markers span { position:absolute; transform:translateX(-50%); }
  .phase-badge { display:inline-block; padding:2px 9px; border-radius:20px; background:#0e1316; border:1px solid var(--line); font-size:12px; }
  .layers { display:flex; gap:10px; flex-wrap:wrap; margin-top:8px; }
  .layer { background:#141a1f; border:1px solid var(--line); border-radius:8px; padding:8px 10px; min-width:150px; }
  .layer b { display:block; font-size:12px; margin-bottom:4px; }
  .layer input[type=range] { width:120px; }
  .tracks { display:grid; grid-template-columns:repeat(auto-fill,minmax(250px,1fr)); gap:10px; }
  .track { background:#141a1f; border:1px solid var(--line); border-radius:8px; padding:10px; }
  .track b { font-size:13px; }
  .track .meta { color:var(--dim); font-size:12px; margin:2px 0 8px; }
  .cat-title { margin:16px 0 6px; font-size:13px; color:var(--acc2); border-left:3px solid var(--acc2); padding-left:7px; }
  .grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(240px,1fr)); gap:8px; }
  .sfx { background:#141a1f; border:1px solid var(--line); border-radius:8px; padding:8px 10px; cursor:pointer; position:relative; }
  .sfx:hover { border-color:var(--acc); }
  .sfx .nm { font-weight:600; font-size:13px; }
  .sfx .ev { color:var(--acc); font-size:11px; font-family:Consolas,monospace; }
  .sfx .info { color:var(--dim); font-size:11px; margin-top:3px; }
  .sfx .pri { position:absolute; top:7px; right:8px; font-size:10px; padding:1px 6px; border-radius:10px; background:#0e1316; border:1px solid var(--line); }
  .pri.critical { color:#ff6b6b; border-color:#7a3030; }
  .pri.important { color:#ffd166; }
  .pri.secondary { color:#8ecae6; }
  .pri.ui { color:#b8c4cc; }
  .sfx.playing { outline:2px solid var(--acc); }
  label { font-size:12px; color:var(--dim); }
  input[type=range] { vertical-align:middle; }
  .kbd { font-family:Consolas,monospace; background:#0e1316; padding:1px 5px; border-radius:4px; font-size:11px; }
  .flexwrap { display:flex; flex-wrap:wrap; gap:14px; align-items:center; }
</style>
</head>
<body>
<header>
  <h1>《一口求生》音频试听台</h1>
  <p>BGM 8 首（含 4 条 60s 分层 stem）· SFX 55 个 · 本页数据由 audio-manifest.json 生成，请与 <span class="kbd">export/</span> 保持同目录层级打开。建议佩戴耳机，先听「局内 BGM 60 秒模拟」与「快/慢刀预警」。</p>
</header>
<main>
  <section id="ingame-sec">
    <h2>1. 局内 BGM · 60 秒四层自适应模拟</h2>
    <p class="muted">同一首 160 BPM / C 大调 / 40 小节（=60.0s）曲子的 4 条等长 stem：P0 仅 base → P1 加鼓 → P2 加低音 → P3 加紧迫层；58.5s 起为收束小节；慢刀预警时整轨 duck −4 dB。</p>
    <div class="row">
      <button class="primary" id="btn-sim">▶ 播放 60 秒模拟（含分层 + 自动 duck 演示）</button>
      <button id="btn-stop">■ 停止</button>
      <button id="btn-full">▶ 只听满配 full（60s）</button>
      <button id="btn-duck">模拟慢刀 duck −4dB（1.2s）</button>
      <span class="phase-badge" id="phase-badge">未播放</span>
      <span class="muted" id="time-label">0.0 / 60.0 s</span>
    </div>
    <div class="progress"><div id="prog"></div></div>
    <div class="markers">
      <span style="left:0%">0s P0</span><span style="left:16.67%">10s P1</span><span style="left:41.67%">25s P2</span>
      <span style="left:75%">45s P3</span><span style="left:83.33%">50s 倒计时</span><span style="left:97.5%">58.5s 收刀</span><span style="left:100%">60s</span>
    </div>
    <div class="layers" id="layers"></div>
    <p class="muted" id="sim-note">模拟会按时间轴自动开关各层音量（60ms 斜坡），并在 2.2s / 5.2s / 8.0s / 30.0s 等位置示范预警与 duck。也可手动拖动各层滑块试听音色。</p>
  </section>

  <section>
    <h2>2. 菜单 / 结算 BGM</h2>
    <div class="tracks" id="tracks"></div>
  </section>

  <section>
    <h2>3. SFX 音效（点击卡片播放；同一时间只播一个试听实例）</h2>
    <div class="flexwrap" style="margin-bottom:6px">
      <label>进食连击升调模拟：连击 <input type="range" id="combo" min="0" max="20" step="1" value="0"> <b id="combo-label">0（+0 半音）</b></label>
      <label>总音量 <input type="range" id="vol" min="0" max="100" value="85"></label>
      <span class="muted">红色 = critical（预警/命中/计时），黄色 = important，蓝色 = secondary，灰色 = UI</span>
    </div>
    <div id="sfx-root"></div>
  </section>
</main>
<script>
const DATA = __DATA__;
const CAT_NAMES = {
  attack_warning: '攻击预警（核心：快/慢必须一耳朵分开）',
  attack_action: '挥击 / 落空 / 合击',
  hit: '被击中 / 掉心',
  movement: '小鸟身法',
  eat: '进食 / 得分 / 特殊食物',
  reward: '躲避 / 奖励 / 护盾 / 加速',
  timer: '倒计时 / 收刀 / 结算提示',
  result: '结算',
  ui: 'UI'
};
const PRI_ORDER = {critical:0, important:1, secondary:2, ui:3};

/* ---------- 全局音量 ---------- */
const volEl = document.getElementById('vol');
let masterVol = 0.85;
volEl.oninput = () => { masterVol = volEl.value / 100; };

/* ---------- 局内四层模拟 ---------- */
const STEMS = [
  {layer:'base',    id:'bgm_ingame_l0_base',    name:'L0 base · 木琴主旋律 + 拨弦 + 木鱼'},
  {layer:'drums',   id:'bgm_ingame_l1_drums',   name:'L1 drums · 底鼓 + 军鼓 + 踩镲 + 沙锤'},
  {layer:'bass',    id:'bgm_ingame_l2_bass',    name:'L2 bass · 拨弦低音走动'},
  {layer:'tension', id:'bgm_ingame_l3_tension', name:'L3 tension · 16分音型 + 铜管切分 + 铃鼓'}
];
const stemAudios = {};
const stemSliders = {};
const layersEl = document.getElementById('layers');
STEMS.forEach(s => {
  const card = document.createElement('div');
  card.className = 'layer';
  card.innerHTML = `<b>${s.name}</b><input type="range" min="0" max="100" value="${s.layer==='base'?100:0}"><span class="muted">0%</span>`;
  layersEl.appendChild(card);
  const audio = new Audio('export/bgm/' + s.id + '.ogg');
  audio.preload = 'auto';
  stemAudios[s.layer] = audio;
  const slider = card.querySelector('input');
  const label = card.querySelector('span');
  stemSliders[s.layer] = {slider, label, target: s.layer==='base'?1:0, cur: s.layer==='base'?1:0, manual: false};
  slider.oninput = () => {
    stemSliders[s.layer].manual = true;
    stemSliders[s.layer].target = slider.value / 100;
    stemSliders[s.layer].cur = slider.value / 100;
    label.textContent = slider.value + '%';
  };
});
const fullAudio = new Audio('export/bgm/bgm_ingame_full.ogg'); fullAudio.preload = 'auto';

let simActive = false, simStart = 0, duckUntil = 0, duckDb = 0, lastTick = -1, ticked = new Set();
const PHASES = DATA.phases;
const phaseBadge = document.getElementById('phase-badge');
const progEl = document.getElementById('prog');
const timeLabel = document.getElementById('time-label');
const btnSim = document.getElementById('btn-sim');

function setLayerTargets(phase) {
  const lv = PHASES[phase].layers;
  Object.keys(lv).forEach(k => {
    if (!stemSliders[k].manual) stemSliders[k].target = lv[k];
  });
}
function stopAll() {
  simActive = false;
  Object.values(stemAudios).forEach(a => { a.pause(); a.currentTime = 0; });
  fullAudio.pause(); fullAudio.currentTime = 0;
  btnSim.classList.remove('active');
  phaseBadge.textContent = '未播放';
}
function startSim() {
  stopAll();
  Object.keys(stemSliders).forEach(k => { stemSliders[k].manual = false; });
  Object.values(stemAudios).forEach(a => { a.currentTime = 0; });
  const t0 = performance.now() / 1000;
  let started = false;
  // 等待四条 stem 都 ready 后同帧启动
  const tryStart = () => {
    if (Object.values(stemAudios).every(a => a.readyState >= 3)) {
      Object.values(stemAudios).forEach(a => { a.currentTime = 0; a.play(); });
      simStart = performance.now() / 1000;
      simActive = true; lastTick = -1; ticked = new Set(); duckUntil = 0;
      btnSim.classList.add('active');
    } else if (performance.now()/1000 - t0 < 8) {
      setTimeout(tryStart, 60);
    } else { alert('音频加载较慢，请检查 export/bgm/ 下的 ogg 文件是否与 preview.html 同目录。'); }
  };
  tryStart();
}
function duck(duration, db) {
  const now = performance.now() / 1000;
  duckUntil = now + duration; duckDb = db;
}
function updateSim() {
  const now = performance.now() / 1000;
  let t = simActive ? (stemAudios.base.currentTime || 0) : 0;
  if (simActive) {
    // 阶段
    let phase = 'P0';
    if (t >= 58.5) phase = 'OUTRO'; else if (t >= 45) phase = 'P3'; else if (t >= 25) phase = 'P2'; else if (t >= 10) phase = 'P1';
    phaseBadge.textContent = phase + ' · ' + PHASES[phase].label + ' · 剩余 ' + Math.max(0, 60 - t).toFixed(1) + 's';
    setLayerTargets(phase);
    // 自动演示事件（仅在第一次经过时触发）
    const cues = [
      {t:2.2,  fn:()=>{ duck(1.4, 0.63); }},
      {t:5.2,  fn:()=>{ duck(0.2, 0.79); }},
      {t:8.0,  fn:()=>{ duck(1.4, 0.63); }},
      {t:30.0, fn:()=>{ duck(0.95, 0.63); }},
      {t:58.5, fn:()=>{ duck(0.75, 0.79); }}
    ];
    cues.forEach((c, i) => { if (t >= c.t && t < c.t + 0.25 && !ticked.has('c'+i)) { ticked.add('c'+i); c.fn(); } });
    // 到 60s 自然停止
    if (t >= 60.0) { stopAll(); }
  }
  // 应用音量（duck 包络 20ms attack / 250ms release 的简化）
  const duckMul = now < duckUntil ? duckDb : 1.0;
  Object.keys(stemSliders).forEach(k => {
    const st = stemSliders[k];
    st.cur += (st.target - st.cur) * 0.08;
    const a = stemAudios[k];
    a.volume = Math.max(0, Math.min(1, st.cur * masterVol * duckMul));
    if (!st.manual) { st.slider.value = Math.round(st.cur * 100); st.label.textContent = Math.round(st.cur * 100) + '%'; }
  });
  if (simActive) {
    progEl.style.width = Math.min(100, t / 60 * 100) + '%';
    timeLabel.textContent = t.toFixed(1) + ' / 60.0 s' + (now < duckUntil ? '  🔉 duck −4dB' : '');
  }
  requestAnimationFrame(updateSim);
}
requestAnimationFrame(updateSim);
btnSim.onclick = startSim;
document.getElementById('btn-stop').onclick = stopAll;
document.getElementById('btn-duck').onclick = () => duck(1.2, 0.63);
document.getElementById('btn-full').onclick = () => {
  stopAll();
  fullAudio.currentTime = 0; fullAudio.volume = masterVol; fullAudio.play();
  phaseBadge.textContent = '满配 full 播放中'; btnSim.classList.add('active');
};
fullAudio.onended = () => { if (!simActive) { phaseBadge.textContent = '未播放'; btnSim.classList.remove('active'); } };

/* ---------- 菜单 / 结算 BGM 卡片 ---------- */
const tracksEl = document.getElementById('tracks');
const trackAudios = [];
DATA.bgm.filter(b => b.role !== 'ingame_stem' && b.role !== 'ingame_full').forEach(b => {
  const card = document.createElement('div');
  card.className = 'track';
  card.innerHTML = `<b>${b.title}</b><div class="meta">${b.bpm} BPM · ${b.key} · ${b.dur.toFixed(1)}s${b.loop ? ' · 循环' : ''}<br>${b.mood}</div>
    <div class="row"><button>▶ 播放</button><button class="muted-btn">■ 停止</button></div>`;
  tracksEl.appendChild(card);
  const audio = new Audio(b.ogg); audio.preload = 'none'; audio.loop = !!b.loop;
  trackAudios.push(audio);
  const [playBtn, stopBtn] = card.querySelectorAll('button');
  playBtn.onclick = () => {
    trackAudios.forEach(a => { a.pause(); a.currentTime = 0; });
    audio.volume = masterVol; audio.currentTime = 0; audio.play();
  };
  stopBtn.onclick = () => { audio.pause(); audio.currentTime = 0; };
});

/* ---------- SFX 卡片 ---------- */
const root = document.getElementById('sfx-root');
const comboEl = document.getElementById('combo');
const comboLabel = document.getElementById('combo-label');
let combo = 0;
comboEl.oninput = () => { combo = +comboEl.value; const semi = Math.min(6, Math.floor(combo / 2)); comboLabel.textContent = combo + '（+' + semi + ' 半音）'; };
let currentSfx = null, currentCard = null;
function playSfx(s, card) {
  if (currentSfx) { try { currentSfx.pause(); } catch(e){} }
  if (currentCard) currentCard.classList.remove('playing');
  const a = new Audio(s.ogg);
  a.volume = masterVol;
  if (s.pitch && s.pitch.indexOf('combo') === 0) {
    const semi = Math.min(6, Math.floor(combo / 2));
    a.preservesPitch = false; a.playbackRate = Math.pow(2, semi / 12);
  }
  currentSfx = a; currentCard = card;
  card.classList.add('playing');
  a.onended = () => { card.classList.remove('playing'); if (currentSfx === a) { currentSfx = null; currentCard = null; } };
  a.play().catch(()=>{});
}
const cats = {};
DATA.sfx.forEach(s => { (cats[s.category] = cats[s.category] || []).push(s); });
Object.keys(CAT_NAMES).forEach(cat => {
  if (!cats[cat]) return;
  const h = document.createElement('div'); h.className = 'cat-title'; h.textContent = CAT_NAMES[cat] + '（' + cats[cat].length + '）';
  root.appendChild(h);
  const g = document.createElement('div'); g.className = 'grid';
  cats[cat].slice().sort((a,b) => (PRI_ORDER[a.priority]-PRI_ORDER[b.priority]) || a.id.localeCompare(b.id)).forEach(s => {
    const card = document.createElement('div');
    card.className = 'sfx';
    card.innerHTML = `<span class="pri ${s.priority}">${s.priority}</span>
      <div class="nm">${s.name} <span class="muted">· ${s.dur.toFixed(2)}s</span></div>
      <div class="ev">${s.event}${s.tier ? ' [tier '+s.tier+']' : ''}${s.phase ? ' ['+s.phase+']' : ''}${s.remaining ? ' [剩余 '+s.remaining+'s]' : ''}</div>
      <div class="info">${s.trigger}</div>`;
    card.title = s.notes + '\n峰值 ' + s.peak + ' dBFS · 最大瞬时 ' + s.mom + ' LUFS';
    card.onclick = () => playSfx(s, card);
    g.appendChild(card);
  });
  root.appendChild(g);
});
</script>
</body>
</html>
'''


if __name__ == '__main__':
    main()
