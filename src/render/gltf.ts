import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';

/** 通过相对路径加载 GLB（普通 Web 构建） */
export async function loadGltf(name: string): Promise<GLTF> {
  const url = (import.meta.env.BASE_URL || './') + 'models/' + name + '.glb';
  return await new GLTFLoader().loadAsync(url);
}
