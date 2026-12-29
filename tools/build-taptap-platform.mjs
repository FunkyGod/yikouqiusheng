// 构建 TapTap 开发者平台 H5 包：node tools/build-taptap-platform.mjs
// 仅此包注入激励视频入口（tap-ads.js）；不改动 dist/ 主版本与 TapTap Play / 小红书 / 抖音包体。
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const tmp = path.join(dist, 'taptap-platform-build');
const outRoot = path.join(dist, 'taptap-platform');
const out = path.join(outRoot, 'yikouqiusheng');
const zipPath = path.join(outRoot, 'yikouqiusheng-h5.zip');

// 1) 构建到临时目录（不触碰 dist/ 根目录的主版本产物）
fs.rmSync(tmp, { recursive: true, force: true });
await build({
  root,
  configFile: path.join(root, 'vite.config.ts'),
  logLevel: 'warn',
  build: { outDir: path.relative(root, tmp), emptyOutDir: true },
});

// 2) 组装 TapTap 开发者平台 H5 包（压缩音频）
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
fs.cpSync(tmp, out, { recursive: true });
fs.rmSync(path.join(out, 'audio'), { recursive: true, force: true });
fs.cpSync(path.join(dist, 'audio-compact'), path.join(out, 'audio'), { recursive: true });

// 3) 注入激励视频入口（仅 TapTap 开发者平台 H5）
fs.copyFileSync(path.join(root, 'tools', 'taptap-ads.js'), path.join(out, 'tap-ads.js'));

const adCss = `<style id="tap-ads-style">
.ad-reward-btn{pointer-events:auto;width:100%;min-height:36px;padding:calc(var(--u)*1.1) calc(var(--u)*3);border-radius:99px;border:1.5px dashed rgba(255,209,102,.7);background:rgba(255,209,102,.1);color:#ffe3a3;font-family:inherit;font-weight:800;font-size:clamp(12px,calc(var(--u)*3),32px);cursor:pointer}
.ad-reward-btn:active{transform:translateY(1px)}
.ad-reward-btn:disabled{opacity:.72;cursor:default}
.ad-reward-btn.claimed{border-style:solid;background:rgba(112,224,203,.12);border-color:rgba(112,224,203,.55);color:#d6fff2}
.ad-toast{position:fixed;left:50%;bottom:calc(24px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);z-index:120;max-width:86vw;padding:10px 16px;border-radius:99px;background:rgba(7,20,24,.94);border:1.5px solid rgba(112,224,203,.55);color:#fff3d6;font-size:14px;font-weight:700;line-height:1.35;text-align:center;box-shadow:0 6px 22px rgba(0,0,0,.5);pointer-events:none}
</style>
`;
const adButton = `<button id="btn-ad-reward" class="ad-reward-btn hidden" type="button">看视频领护胃盾（每日1次）</button>`;

let html = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
html = html.replace('</head>', adCss + '</head>');
html = html.replace(/(<div class="toggle-row">[\s\S]*?<\/div>)/, `$1\n            ${adButton}`);
html = html.replace('</body>', '<script src="./tap-ads.js"></script>\n  </body>');
fs.writeFileSync(path.join(out, 'index.html'), html);

// 4) 打包 zip（根目录 yikouqiusheng/）
fs.rmSync(zipPath, { force: true });
execFileSync('python', [path.join(root, 'tools', 'zip-dir.py'), out, zipPath, 'yikouqiusheng'], {
  cwd: root,
  stdio: 'inherit',
});

// 5) 统计
let size = 0;
let count = 0;
const walk = (d) => {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p);
    else {
      size += fs.statSync(p).size;
      count++;
    }
  }
};
walk(out);
console.log(`taptap-platform built: ${count} files, ${size} B -> ${out}`);
console.log(`zip: ${fs.statSync(zipPath).size} B -> ${zipPath}`);
