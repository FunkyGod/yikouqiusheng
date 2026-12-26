#!/usr/bin/env node
/**
 * 把 assets/ 里美术/音效团队的产出同步到 public/ 供 Vite 打包（资源替换层）。
 * - assets/audio/export/sfx/*.{ogg,mp3} → public/audio/sfx/
 * - assets/audio/export/bgm/*.{ogg,mp3} → public/audio/bgm/
 * - assets/audio/audio-manifest.json     → public/audio/audio-manifest.json（存在时）
 * - assets/export/*.glb                  → public/models/（老周/团子/工具/食物模型）
 * - 生成 public/audio/index.json 与 public/models/index.json 清单；运行时缺失的资源自动回退到程序生成占位素材。
 * 团队新增/替换同名文件后，重新运行 npm run build（或 npm run dev）即可自动接入，无需改代码。
 */
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const assets = join(root, 'assets');
const pub = join(root, 'public');

function copyFiles(from, to, filter) {
  if (existsSync(to)) rmSync(to, { recursive: true, force: true });
  if (!existsSync(from)) return [];
  const files = readdirSync(from).filter((f) => filter.test(f) && !f.startsWith('_') && !f.startsWith('.')).sort();
  if (files.length === 0) return [];
  mkdirSync(to, { recursive: true });
  for (const f of files) cpSync(join(from, f), join(to, f));
  return files;
}

// ── 音频 ────────────────────────────────────────────────
const audioOut = join(pub, 'audio');
if (existsSync(audioOut)) rmSync(audioOut, { recursive: true, force: true });
mkdirSync(audioOut, { recursive: true });

const sfxFiles = copyFiles(join(assets, 'audio', 'export', 'sfx'), join(audioOut, 'sfx'), /\.(ogg|mp3)$/i);
const bgmFiles = copyFiles(join(assets, 'audio', 'export', 'bgm'), join(audioOut, 'bgm'), /\.(ogg|mp3)$/i);

// 若没有 export 运行时导出，退回 wav 母带
if (sfxFiles.length === 0) {
  const wav = copyFiles(join(assets, 'audio', 'sfx'), join(audioOut, 'sfx'), /\.wav$/i);
  sfxFiles.push(...wav);
}
if (bgmFiles.length === 0) {
  const wav = copyFiles(join(assets, 'audio', 'bgm'), join(audioOut, 'bgm'), /\.wav$/i);
  bgmFiles.push(...wav);
}

const baseNames = (files) => [...new Set(files.map((f) => f.replace(/\.[a-z0-9]+$/i, '')))];
const formats = (files, ext) => files.filter((f) => f.toLowerCase().endsWith(ext)).length;

let manifest = null;
for (const candidate of [join(assets, 'audio', 'audio-manifest.json'), join(assets, 'audio-manifest.json')]) {
  if (existsSync(candidate)) {
    try {
      manifest = JSON.parse(readFileSync(candidate, 'utf8'));
      writeFileSync(join(audioOut, 'audio-manifest.json'), JSON.stringify(manifest, null, 2));
      break;
    } catch (e) {
      console.warn('[sync-assets] audio-manifest.json 解析失败，已忽略:', e.message);
    }
  }
}
writeFileSync(
  join(audioOut, 'index.json'),
  JSON.stringify(
    {
      generatedAt: new Date().toISOString(),
      sfx: baseNames(sfxFiles),
      bgm: baseNames(bgmFiles),
      ogg: formats(sfxFiles, '.ogg') + formats(bgmFiles, '.ogg'),
      mp3: formats(sfxFiles, '.mp3') + formats(bgmFiles, '.mp3'),
      hasManifest: !!manifest,
    },
    null,
    2,
  ),
);

// ── 3D 模型（GLB）────────────────────────────────────────
const modelsOut = join(pub, 'models');
const glbs = copyFiles(join(assets, 'export'), modelsOut, /\.glb$/i);
// 外部贴图和 UI/特效图集的切片坐标与模型同步
if (glbs.length > 0) {
  for (const f of readdirSync(join(assets, 'export'))) {
    if (/\.(bin|png|jpg|jpeg|webp)$/i.test(f) || /^(ui|fx)_(atlas|panels|tutorial)\.json$/i.test(f)) {
      cpSync(join(assets, 'export', f), join(modelsOut, f));
    }
  }
}
writeFileSync(join(modelsOut, 'index.json'), JSON.stringify({ generatedAt: new Date().toISOString(), models: baseNames(glbs) }, null, 2));

console.log(
  `[sync-assets] sfx=${baseNames(sfxFiles).length} (ogg ${formats(sfxFiles, '.ogg')}/mp3 ${formats(sfxFiles, '.mp3')}) ` +
    `bgm=${baseNames(bgmFiles).length} manifest=${manifest ? 'yes' : 'no'} models=${baseNames(glbs).length}`,
);
