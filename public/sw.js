/*
 * 《一口求生》Service Worker
 * 策略：
 *  - 页面导航（HTML）：网络优先，失败回退缓存 → 保证新版本发布后用户能及时拿到新 index.html
 *  - 静态资源（带 hash 的 js/css、models/*.glb、audio/*、icons/*）：缓存优先 + 后台更新（stale-while-revalidate）
 *  - Range 请求（音频拖动/流式）不拦截，交给浏览器默认处理
 *  - 版本更新：修改 CACHE_VERSION（或任意内容）→ 浏览器检测到 sw.js 变化后安装新 SW，
 *    新 SW skipWaiting + clients.claim 并清理旧缓存；页面会收到 controllerchange 并显示“新版本 · 刷新”提示
 */
const CACHE_VERSION = 'v1';
const CACHE = `onebite-${CACHE_VERSION}`;
const CORE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(CORE).catch(() => undefined))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k.startsWith('onebite-') && k !== CACHE).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  if (req.headers.has('range')) return; // 音频 Range 请求不拦截
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // 只缓存 http(s)
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  // 页面导航：网络优先，离线回退缓存的 index.html
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put('./index.html', copy)).catch(() => undefined);
          return res;
        })
        .catch(() =>
          caches.match('./index.html').then((cached) => cached || caches.match('./')),
        ),
    );
    return;
  }

  // 静态资源：缓存优先 + 后台更新
  event.respondWith(
    caches.match(req).then((cached) => {
      const network = fetch(req)
        .then((res) => {
          if (res && res.ok && res.type === 'basic') {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => undefined);
          }
          return res;
        })
        .catch(() => null);
      if (cached) {
        event.waitUntil(network.catch(() => undefined));
        return cached;
      }
      return network.then((res) => res || new Response('', { status: 504, statusText: 'offline' }));
    }),
  );
});
