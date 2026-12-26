import { defineConfig } from 'vite';

// 《一口求生》纯前端静态站点：Three.js 渲染 + 无头逻辑模拟（src/core）。
// base: './' 让 dist/ 可以部署到任意子路径（或直接由静态服务器托管）。
export default defineConfig({
  base: './',
  define: { __XHS_BUILD__: 'false' },
  server: { host: '0.0.0.0', port: 5173, strictPort: false },
  preview: { host: '0.0.0.0', port: 4173 },
  build: {
    outDir: 'dist',
    target: 'es2020',
    assetsInlineLimit: 4096,
    chunkSizeWarningLimit: 1600,
    sourcemap: false,
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
