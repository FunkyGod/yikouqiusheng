import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';

/** 小红书离线构建：模型以 base64 预置在 window.__ONEBITE_MODELS__，使用 GLTFLoader.parse 解析，无任何网络请求 */
function b64ToBuf(b64: string): ArrayBuffer {
  const bin = atob(b64);
  const len = bin.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

export async function loadGltf(name: string): Promise<GLTF> {
  const map = (window as any).__ONEBITE_MODELS__ || {};
  const b64 = map[name];
  if (!b64) throw new Error('missing embedded model: ' + name);
  const loader = new GLTFLoader();
  return await new Promise<GLTF>((resolve, reject) => {
    try {
      loader.parse(b64ToBuf(b64), '', (gltf) => resolve(gltf), (err) => reject(err));
    } catch (e) {
      reject(e);
    }
  });
}
