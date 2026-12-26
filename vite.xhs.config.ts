import { defineConfig } from 'vite';
import path from 'node:path';

// 小红书小工具离线构建：IIFE 经典脚本（无 type=module）、无 fetch、资源从 window 全局读取
const root = process.cwd();
const xhs = (p: string) => path.resolve(root, 'src/xhs', p);

export default defineConfig({
  base: './',
  publicDir: false,
  define: { __XHS_BUILD__: 'true' },
  resolve: {
    alias: [
      { find: /^\.\/audio\/audio$/, replacement: xhs('audio.ts') },
      { find: /^\.\/render\/assets$/, replacement: xhs('assets.ts') },
      { find: /^\.\/render\/atlas$/, replacement: xhs('atlas.ts') },
      { find: /^\.\/gltf$/, replacement: xhs('gltf.ts') },
    ],
  },
  build: {
    outDir: 'dist/xhs-build',
    emptyOutDir: true,
    target: 'es2017',
    cssCodeSplit: false,
    lib: {
      entry: path.resolve(root, 'src/main.ts'),
      name: 'OneBiteSurvival',
      formats: ['iife'],
      fileName: () => 'app.js',
    },
    rollupOptions: {
      output: {
        inlineDynamicImports: true,
        assetFileNames: 'assets/[name][extname]',
      },
    },
    assetsInlineLimit: 4096,
    minify: 'esbuild',
    sourcemap: false,
  },
});
