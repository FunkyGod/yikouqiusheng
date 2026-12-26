import { defineConfig } from 'vite';
import path from 'node:path';

const root = process.cwd();
const xhs = (p: string) => path.resolve(root, 'src/xhs', p);
const three160 = path.resolve(root, 'vendor/three160');

// 抖音小站 Three.js r160 适配构建（Feed/Detail 分包 + 离线模型/音频/图集）
export default defineConfig({
  base: './',
  publicDir: false,
  define: { __XHS_BUILD__: 'true' },
  resolve: {
    alias: [
      { find: /^three\/examples\/jsm\//, replacement: path.join(three160, 'examples/jsm') + '/' },
      { find: /^three$/, replacement: path.join(three160, 'build/three.module.js') },
      { find: /^\.\.\/audio\/audio$/, replacement: xhs('audio.ts') },
      { find: /^\.\.\/render\/assets$/, replacement: xhs('assets.ts') },
      { find: /^\.\.\/render\/atlas$/, replacement: xhs('atlas.ts') },
      { find: /^\.\/gltf$/, replacement: xhs('gltf.ts') },
    ],
  },
  build: {
    outDir: 'dist/douyin-build',
    emptyOutDir: true,
    target: 'es2020',
    assetsInlineLimit: 4096,
    minify: 'esbuild',
    sourcemap: false,
    modulePreload: false,
    rollupOptions: {
      input: {
        main: path.resolve(root, 'src/douyin/main.ts'),
        'scenes/feed': path.resolve(root, 'src/douyin/scenes/feed.ts'),
        'scenes/detail': path.resolve(root, 'src/douyin/scenes/detail.ts'),
      },
      output: {
        format: 'es',
        entryFileNames: '[name].js',
        chunkFileNames: 'game/[name]-[hash].js',
        assetFileNames: 'assets/[name][extname]',
      },
    },
  },
});
