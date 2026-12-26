// 构建抖音小站工程：node tools/build-douyin.mjs [--build]
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const out = path.join(dist, 'douyin');
const build = path.join(dist, 'douyin-build');

if (!fs.existsSync(path.join(build, 'main.js')) || process.argv.includes('--build')) {
  execFileSync('npx', ['vite', 'build', '--config', 'vite.douyin.config.ts'], { cwd: root, stdio: 'inherit', shell: true });
}

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, 'scenes'), { recursive: true });
fs.mkdirSync(path.join(out, 'game'), { recursive: true });
fs.mkdirSync(path.join(out, 'fonts'), { recursive: true });
fs.mkdirSync(path.join(out, 'models'), { recursive: true });
fs.mkdirSync(path.join(out, 'audio'), { recursive: true });

// 1) 构建产物
fs.copyFileSync(path.join(build, 'main.js'), path.join(out, 'main.js'));
fs.copyFileSync(path.join(build, 'scenes', 'feed.js'), path.join(out, 'scenes', 'feed.js'));
fs.copyFileSync(path.join(build, 'scenes', 'detail.js'), path.join(out, 'scenes', 'detail.js'));
for (const f of fs.readdirSync(path.join(build, 'game'))) {
  fs.copyFileSync(path.join(build, 'game', f), path.join(out, 'game', f));
}

// 2) 模板 SDK / 字体 / 类型
const tpl = path.join(root, 'vendor', 'douyin');
for (const f of ['douyin-interact-bridge-sdk.js', 'pointer-coordinates.js', 'safe-layout.js']) {
  fs.copyFileSync(path.join(tpl, f), path.join(out, f));
}
fs.copyFileSync(path.join(tpl, 'fonts', 'NotoSansSC-Subset.ttf'), path.join(out, 'fonts', 'NotoSansSC-Subset.ttf'));
fs.copyFileSync(path.join(tpl, 'fonts', 'OFL-NotoSansSC.txt'), path.join(out, 'fonts', 'OFL-NotoSansSC.txt'));
fs.mkdirSync(path.join(out, '.dy'), { recursive: true });
fs.copyFileSync(path.join(tpl, '.dy', 'dy.d.ts'), path.join(out, '.dy', 'dy.d.ts'));

// 3) 离线数据（复用小红书离线构建的模型/图集/音频数据）
const xhs = path.join(dist, 'xiaohongshu');
for (const f of ['data.js', 'models-data-1.js', 'models-data-2.js']) {
  fs.copyFileSync(path.join(xhs, f), path.join(out, f));
}
for (const f of ['ui_atlas.png', 'ui_panels.png', 'ui_tutorial.png', 'fx_atlas.png']) {
  fs.copyFileSync(path.join(xhs, 'models', f), path.join(out, 'models', f));
}
for (const sub of ['sfx', 'bgm']) {
  fs.mkdirSync(path.join(out, 'audio', sub), { recursive: true });
  for (const f of fs.readdirSync(path.join(xhs, 'audio', sub))) {
    if (f.toLowerCase().endsWith('.mp3')) fs.copyFileSync(path.join(xhs, 'audio', sub, f), path.join(out, 'audio', sub, f));
  }
}
fs.copyFileSync(path.join(xhs, 'audio', 'audio-manifest.json'), path.join(out, 'audio', 'audio-manifest.json'));
fs.copyFileSync(path.join(xhs, 'audio', 'index.json'), path.join(out, 'audio', 'index.json'));

// 4) openplay.json
fs.writeFileSync(path.join(out, 'openplay.json'), JSON.stringify({
  detailEntry: 'scenes/detail.js',
  orientation: 'portrait',
  feedOrientation: 'portrait',
  customDetailEntryButton: true,
}, null, 2) + '\n');

// 5) index.html
const html = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover">
  <meta name="openplay-orientation" content="portrait">
  <meta name="theme-color" content="#0e2429">
  <title>一口求生</title>
  <style>
    html, body { margin: 0; height: 100%; width: 100%; overflow: hidden; background: #0e2429; touch-action: none; -webkit-user-select: none; user-select: none; }
    canvas#game { display: block; width: 100%; height: 100%; touch-action: none; }
  </style>
  <script src="douyin-interact-bridge-sdk.js"></script>
</head>
<body>
  <canvas id="game" aria-label="一口求生"></canvas>
  <script src="data.js"></script>
  <script src="models-data-1.js"></script>
  <script src="models-data-2.js"></script>
  <script type="module" src="main.js"></script>
</body>
</html>
`;
fs.writeFileSync(path.join(out, 'index.html'), html);

let total = 0, count = 0;
const walk = (d) => {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p);
    else { total += fs.statSync(p).size; count++; }
  }
};
walk(out);
console.log(`douyin project built: ${count} files, ${(total / 1048576).toFixed(2)} MiB -> ${out}`);
