// 构建 TapTap Play 适配包：node tools/build-taptap-play.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const out = path.join(dist, 'taptap-play');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, 'locales'), { recursive: true });

// 复制运行时资源（使用压缩音频减小首屏/包体）
fs.copyFileSync(path.join(dist, 'index.html'), path.join(out, 'index.html'));
for (const item of ['assets', 'icons', 'models']) {
  fs.cpSync(path.join(dist, item), path.join(out, item), { recursive: true });
}
fs.cpSync(path.join(dist, 'audio-compact'), path.join(out, 'audio'), { recursive: true });
for (const f of ['sw.js']) {
  if (fs.existsSync(path.join(dist, f))) fs.copyFileSync(path.join(dist, f), path.join(out, f));
}
fs.copyFileSync(path.join(root, 'tools', 'taptap-host-bridge.js'), path.join(out, 'tap-host-bridge.js'));
fs.copyFileSync(path.join(root, 'docs', 'screenshots', 'cover.webp'), path.join(out, 'cover.webp'));

// index.html：注入宿主桥 + 安全区样式
let html = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
const inject = `<style id="tap-play-safe">
:root{--tap-t:0px;--tap-b:0px;--tap-r:0px;--tap-l:0px}
#stage{--safe-top:calc(env(safe-area-inset-top,0px) + var(--tap-t));--safe-bottom:calc(env(safe-area-inset-bottom,0px) + var(--tap-b))}
.hud-top{padding-left:calc(var(--u)*3 + var(--tap-l));padding-right:calc(var(--u)*3 + var(--tap-r))}
.screen{padding-left:var(--tap-l);padding-right:var(--tap-r)}
</style>
<script src="./tap-host-bridge.js"></script>
`;
html = html.replace(/\s*<link rel="manifest"[^>]*>/g, '');
html = html.replace('</head>', inject + '</head>');
fs.writeFileSync(path.join(out, 'index.html'), html);

const game = {
  title: '一口求生',
  slug: 'yikouqiusheng',
  desc: '60 秒竖屏 3D 街机：拖着团子躲开老周的菜刀和餐叉，用奔跑、冲刺、扑跃抢一口晚饭！',
  category: 'arcade',
  tags: ['躲避', '街机', '休闲', '3D'],
  howto: [
    '按住桌面拖动：控制团子奔跑，碰到食物就吃掉',
    '拖到外圈：冲刺 22 格，冷却 2.2 秒，没有无敌',
    '轻点桌面：扑跃 18 格，空中 0.25 秒躲快刀，躲不了慢刀',
    '红圈是慢刀要跑出圈，橙线是快刀要侧移或扑跃，撑满 60 秒',
  ],
  hint: '拖动躲刀，轻点扑跃，拖外圈冲刺',
  inputs: ['drag', 'tap', 'mouse', 'keyboard'],
  platforms: ['mobile', 'desktop'],
  orientation: 'portrait',
  cover: 'cover.webp',
  poster: '#0e2429',
  mark: '🍗',
  ai: false,
  devModel: 'undisclosed',
};
fs.writeFileSync(path.join(out, 'game.json'), JSON.stringify(game, null, 2) + '\n');

const howtoEn = [
  'Drag on the table to run; touch food to eat it',
  'Push to the outer ring to dash 22 units (2.2s cooldown, no invincibility)',
  'Tap the table to hop 18 units; airborne 0.25s dodges fast forks, not slow cleavers',
  'Red circle = slow cleaver: run out. Orange line = fast fork: sidestep or hop. Survive 60 seconds',
];
const descZh = game.desc;
const descEn = 'A 60-second portrait 3D arcade game: drag Tuanzi around Lao Zhou\'s cleaver and fork, dash and hop to grab dinner!';
const meta = {
  'zh-CN': { title: '一口求生', desc: descZh, howto: game.howto, hint: game.hint, tags: game.tags },
  'zh-TW': { title: '一口求生', desc: '60 秒直屏 3D 街機：拖著糰子躲開老周的菜刀和餐叉，用奔跑、衝刺、撲躍搶一口晚飯！', howto: game.howto, hint: game.hint, tags: game.tags },
  en: { title: 'One Bite Survival', desc: descEn, howto: howtoEn, hint: 'Drag to dodge, tap to hop, push to dash', tags: ['Dodge', 'Arcade', 'Casual', '3D'] },
  ja: { title: 'ひとくちサバイバル', desc: '60秒の縦画面3Dアーケード。団子を操作して老周の包丁とフォークをかわし、走る・ダッシュ・ジャンプで夕食をゲット！', hint: 'ドラッグで回避、タップでジャンプ、外周でダッシュ' },
  ko: { title: '한입 서바이벌', desc: '60초 세로형 3D 아케이드. 둥지를 조종해 노주의 식칼과 포크를 피하고 달리기·돌진·점프로 저녁을 차지하세요!', hint: '드래그로 회피, 탭으로 점프, 외곽으로 돌진' },
  es: { title: 'One Bite Survival', desc: 'Arcade 3D vertical de 60 segundos: mueve a Tuanzi para esquivar el cuchillo y el tenedor, ¡corre, esquiva y salta para cenar!', hint: 'Arrastra para esquivar, toca para saltar' },
  fr: { title: 'One Bite Survival', desc: 'Arcade 3D vertical de 60 secondes : déplacez Tuanzi pour esquiver le couteau et la fourchette, courez, dashez et sautez pour dîner !', hint: 'Glissez pour esquiver, touchez pour sauter' },
  de: { title: 'One Bite Survival', desc: '60-Sekunden-3D-Arcade im Hochformat: Lenke Tuanzi an Messer und Gabel vorbei, renne, spritze und springe zum Abendessen!', hint: 'Ziehen zum Ausweichen, Tippen zum Springen' },
  'pt-BR': { title: 'One Bite Survival', desc: 'Arcade 3D vertical de 60 segundos: mova Tuanzi para desviar da faca e do garfo, corra, dê dash e pule para jantar!', hint: 'Arraste para desviar, toque para pular' },
  ru: { title: 'One Bite Survival', desc: 'Вертикальная 3D-аркада на 60 секунд: управляй Тванцзы, уворачивайся от ножа и вилки, беги, делай рывки и прыгай к ужину!', hint: 'Тяни, чтобы уклониться; нажми, чтобы прыгнуть' },
  id: { title: 'One Bite Survival', desc: 'Arkade 3D potret 60 detik: gerakkan Tuanzi menghindari pisau dan garpu, lari, dash, dan lompat untuk merebut makan malam!', hint: 'Seret untuk menghindar, ketuk untuk melompat' },
  th: { title: 'One Bite Survival', desc: 'เกมอาร์เคด 3D แนวตั้ง 60 วินาที: ลากตวนจื่อหลบมีดและส้อม วิ่ง พุ่ง และกระโดดเพื่อชิงมื้อเย็น!', hint: 'ลากเพื่อหลบ แตะเพื่อกระโดด' },
  vi: { title: 'One Bite Survival', desc: 'Game arcade 3D dọc 60 giây: điều khiển Tuanzi né dao và nĩa, chạy, lướt và nhảy để giành bữa tối!', hint: 'Kéo để né, chạm để nhảy' },
  ar: { title: 'One Bite Survival', desc: 'لعبة أركيد ثلاثية الأبعاد عمودية لمدة 60 ثانية: حرّك توانزي لتفادي السكين والشوكة واركض وانطلق واقفز لتفوز بالعشاء!', hint: 'اسحب للتفادي، اضغط للقفز' },
};
for (const [lang, m] of Object.entries(meta)) {
  const pack = {
    _meta: { title: m.title, desc: m.desc, ...(m.howto ? { howto: m.howto } : {}), hint: m.hint, ...(m.tags ? { tags: m.tags } : {}) },
    ui: lang === 'zh-CN' ? { retryLevel: '再来一局', nextLevel: '继续', levelProgress: '得分 {score}', statusProgress: '得分 {score}', demoMissed: '被赶下桌了' }
      : lang === 'en' ? { retryLevel: 'Play again', nextLevel: 'Continue', levelProgress: 'Score {score}', statusProgress: 'Score {score}', demoMissed: 'Knocked off the table' }
      : { retryLevel: '再来一局', levelProgress: 'Score {score}' },
  };
  fs.writeFileSync(path.join(out, 'locales', `${lang}.json`), JSON.stringify(pack, null, 2) + '\n');
}

let size = 0;
let count = 0;
const walk = (d) => {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p);
    else { size += fs.statSync(p).size; count++; }
  }
};
walk(out);
console.log(`taptap-play built: ${count} files, ${size} B (${(size / 1048576).toFixed(2)} MiB) -> ${out}`);
