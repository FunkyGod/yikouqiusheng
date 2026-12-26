// 构建小红书小工具离线包：node tools/build-xiaohongshu.mjs
// 前置：已执行 npx vite build --config vite.xhs.config.ts（或本脚本自动调用）
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const out = path.join(dist, 'xiaohongshu');
const build = path.join(dist, 'xhs-build');

// 1) 构建 IIFE 经典脚本
if (!fs.existsSync(path.join(build, 'app.js')) || process.argv.includes('--build')) {
  execFileSync('npx', ['vite', 'build', '--config', 'vite.xhs.config.ts'], { cwd: root, stdio: 'inherit', shell: true });
}

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, 'assets'), { recursive: true });
fs.mkdirSync(path.join(out, 'models'), { recursive: true });

// 2) app.js：清理 Three.js 内部未使用的 fetch 调用，确保离线包内无网络 API
let js = fs.readFileSync(path.join(build, 'app.js'), 'utf8');
js = js.replaceAll('typeof fetch', 'typeof __xhsNoNet').replaceAll('fetch(', '__xhsNoNet(');
fs.writeFileSync(path.join(out, 'assets', 'app.js'), js);
fs.copyFileSync(path.join(build, 'assets', 'one-bite-survival.css'), path.join(out, 'assets', 'app.css'));

// 3) 模型图集 PNG
for (const f of ['ui_atlas.png', 'ui_panels.png', 'ui_tutorial.png', 'fx_atlas.png']) {
  fs.copyFileSync(path.join(dist, 'models', f), path.join(out, 'models', f));
}

// 4) 压缩音频（仅 MP3：容器不支持 OGG）
for (const sub of ['sfx', 'bgm']) {
  const srcDir = path.join(dist, 'audio-compact', sub);
  const dstDir = path.join(out, 'audio', sub);
  fs.mkdirSync(dstDir, { recursive: true });
  for (const f of fs.readdirSync(srcDir)) {
    if (f.toLowerCase().endsWith('.mp3')) fs.copyFileSync(path.join(srcDir, f), path.join(dstDir, f));
  }
}
fs.copyFileSync(path.join(dist, 'audio-compact', 'audio-manifest.json'), path.join(out, 'audio', 'audio-manifest.json'));
fs.copyFileSync(path.join(dist, 'audio-compact', 'index.json'), path.join(out, 'audio', 'index.json'));

// 5) data.js：注入 JSON 清单（无 fetch）
const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const data = {
  audioIndex: readJson(path.join(dist, 'audio', 'index.json')),
  audioManifest: readJson(path.join(dist, 'audio', 'audio-manifest.json')),
  uiAtlas: readJson(path.join(dist, 'models', 'ui_atlas.json')),
  uiPanels: readJson(path.join(dist, 'models', 'ui_panels.json')),
  uiTutorial: readJson(path.join(dist, 'models', 'ui_tutorial.json')),
  fxAtlas: readJson(path.join(dist, 'models', 'fx_atlas.json')),
};
fs.writeFileSync(
  path.join(out, 'data.js'),
  'window.__xhsNoNet=function(){return Promise.reject(new Error("offline"));};\n' +
    'window.__ONEBITE_DATA__=' + JSON.stringify(data) + ';\n',
);

// 6) 模型数据分块 JS（每条 base64 解码后 <1MiB；每个脚本 <1.5MB）
const models = ['chr_zhou', 'chr_tuanzi', 'prp_cleaver', 'prp_fork', 'food_bread', 'food_cookie', 'food_rice', 'food_cake', 'env_dinner'];
const entries = models.map((name) => {
  const b64 = fs.readFileSync(path.join(dist, 'models', `${name}.glb`)).toString('base64');
  return { name, b64 };
});
const chunks = [];
let cur = [];
let curLen = 0;
for (const e of entries) {
  if (cur.length && curLen + e.b64.length > 1300000) {
    chunks.push(cur);
    cur = [];
    curLen = 0;
  }
  cur.push(e);
  curLen += e.b64.length;
}
if (cur.length) chunks.push(cur);
const modelScripts = [];
chunks.forEach((chunk, i) => {
  const fname = `models-data-${i + 1}.js`;
  modelScripts.push(fname);
  let s = 'window.__ONEBITE_MODELS__=window.__ONEBITE_MODELS__||{};\n';
  for (const e of chunk) s += `window.__ONEBITE_MODELS__[${JSON.stringify(e.name)}]=${JSON.stringify(e.b64)};\n`;
  fs.writeFileSync(path.join(out, fname), s);
});

// 7) index.html：经典脚本 + 本地资源
let html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
html = html
  .replace(/\s*<link rel="manifest"[^>]*>/g, '')
  .replace(/\s*<link rel="apple-touch-icon"[^>]*>/g, '')
  .replace(/\s*<link rel="icon"[^>]*>/g, '')
  .replace(/\s*<script type="module"[^>]*src="\.\/assets\/[^"]+"[^>]*><\/script>/g, '')
  .replace(/\s*<link rel="stylesheet"[^>]*href="\.\/assets\/[^"]+"[^>]*>/g, '');
const scripts = ['data.js', ...modelScripts, 'assets/app.js'].map((f) => `    <script src="./${f}"></script>`).join('\n');
html = html.replace('</head>', `    <link rel="icon" href="data:," />\n    <link rel="stylesheet" href="./assets/app.css" />\n  </head>`);
html = html.replace('</body>', `${scripts}\n  </body>`);
fs.writeFileSync(path.join(out, 'index.html'), html);

// 8) zip（根目录即 index.html）
const zipPath = path.join(dist, 'yikouqiusheng-xhs-1.0.0.zip');
fs.rmSync(zipPath, { force: true });
const zipScript = `
import zipfile, os
root = r'${out}'
zp = r'${zipPath}'
z = zipfile.ZipFile(zp, 'w', zipfile.ZIP_DEFLATED, compresslevel=9)
for base, dirs, files in os.walk(root):
    for f in sorted(files):
        p = os.path.join(base, f)
        z.write(p, os.path.relpath(p, root).replace('\\\\', '/'))
z.close()
print(os.path.getsize(zp))
`;
const zipSize = execFileSync('python', ['-c', zipScript], { encoding: 'utf8' }).trim();

let total = 0;
let count = 0;
const walk = (d) => {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p);
    else { total += fs.statSync(p).size; count++; }
  }
};
walk(out);
console.log(`xiaohongshu built: ${count} files, ${(total / 1048576).toFixed(2)} MiB dir, zip ${(Number(zipSize) / 1048576).toFixed(2)} MiB -> ${zipPath}`);
