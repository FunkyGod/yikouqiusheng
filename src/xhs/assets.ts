import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { FoodType } from '../core/types';
import { loadGltf } from './gltf';

export interface AtlasFrame {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface UiAtlas {
  url: string;
  frames: Record<string, AtlasFrame>;
}
export interface FxAtlas {
  texture: THREE.Texture;
  frames: Record<string, AtlasFrame>;
}
export interface ModelPack {
  zhou: THREE.Group;
  zhouClips: THREE.AnimationClip[];
  tuanzi: THREE.Group;
  tuanziClips: THREE.AnimationClip[];
  cleaver: THREE.Object3D;
  fork: THREE.Object3D;
  foods: Partial<Record<FoodType, THREE.Object3D>>;
  foodScales: Partial<Record<FoodType, number>>;
  env: THREE.Object3D | null;
  uiAtlas: UiAtlas | null;
  fxAtlas: FxAtlas | null;
}

function prepare(obj: THREE.Object3D): void {
  obj.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      m.castShadow = true;
      m.receiveShadow = false;
      m.frustumCulled = false;
      const mat = m.material as THREE.MeshStandardMaterial;
      if (mat && (mat as any).isMeshStandardMaterial) {
        if (mat.vertexColors) mat.roughness = Math.max(0.35, Math.min(0.9, mat.roughness ?? 0.6));
      }
    }
  });
}

function parseFrames(json: any): Record<string, AtlasFrame> | null {
  if (!json || !json.frames) return null;
  const out: Record<string, AtlasFrame> = {};
  for (const [name, v] of Object.entries<any>(json.frames)) {
    const f = v && v.frame;
    if (f && typeof f.x === 'number') out[name] = { x: f.x, y: f.y, w: f.w, h: f.h };
  }
  return Object.keys(out).length > 0 ? out : null;
}

async function loadUiAtlas(base: string): Promise<UiAtlas | null> {
  try {
    const data = (window as any).__ONEBITE_DATA__ || {};
    const frames = parseFrames(data.uiAtlas);
    if (!frames) return null;
    const url = `${base}models/ui_atlas.png`;
    const ok = await new Promise<boolean>((resolve) => {
      const img = new Image();
      img.onload = () => resolve(true);
      img.onerror = () => resolve(false);
      img.src = url;
    });
    return ok ? { url, frames } : null;
  } catch {
    return null;
  }
}

async function loadFxAtlas(base: string): Promise<FxAtlas | null> {
  try {
    const data = (window as any).__ONEBITE_DATA__ || {};
    const frames = parseFrames(data.fxAtlas);
    if (!frames) return null;
    const tex = await new Promise<THREE.Texture | null>((resolve) => {
      new THREE.TextureLoader().load(
        `${base}models/fx_atlas.png`,
        (t) => {
          t.colorSpace = THREE.SRGBColorSpace;
          t.flipY = true;
          resolve(t);
        },
        undefined,
        () => resolve(null),
      );
    });
    return tex ? { texture: tex, frames } : null;
  } catch {
    return null;
  }
}

export async function loadModels(): Promise<ModelPack | null> {
  const base = import.meta.env.BASE_URL || './';
  const load = async (name: string): Promise<GLTF | null> => {
    try {
      return await loadGltf(name);
    } catch (e) {
      console.warn(`[assets] 模型 ${name}.glb 未就绪，使用程序占位`, e);
      return null;
    }
  };
  const [zhou, tuanzi, cleaver, fork, bread, cookie, rice, cake, envGltf, uiAtlas, fxAtlas] = await Promise.all([
    load('chr_zhou'),
    load('chr_tuanzi'),
    load('prp_cleaver'),
    load('prp_fork'),
    load('food_bread'),
    load('food_cookie'),
    load('food_rice'),
    load('food_cake'),
    load('env_dinner'),
    loadUiAtlas(base),
    loadFxAtlas(base),
  ]);
  if (!zhou || !tuanzi || !cleaver || !fork) return null;
  prepare(zhou.scene);
  prepare(tuanzi.scene);
  prepare(cleaver.scene);
  prepare(fork.scene);
  let env: THREE.Object3D | null = null;
  if (envGltf) {
    env = envGltf.scene;
    env.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.frustumCulled = false;
      m.castShadow = m.name === 'env_table' || m.name.startsWith('env_p') || m.name === 'env_glass' || m.name === 'env_napkin' || m.name === 'env_salt';
      m.receiveShadow = m.name === 'env_table' || m.name === 'env_mat';
      const mat = m.material as THREE.MeshStandardMaterial;
      if (mat && (mat as any).isMeshStandardMaterial) {
        if (mat.vertexColors) mat.roughness = Math.max(0.4, Math.min(0.95, mat.roughness ?? 0.65));
        if (m.name === 'env_mat') mat.roughness = 0.85;
      }
    });
  }
  const foods: Partial<Record<FoodType, THREE.Object3D>> = {};
  const foodScales: Partial<Record<FoodType, number>> = {};
  const foodGlts: [FoodType, GLTF | null][] = [
    ['crumb', bread],
    ['biscuit', cookie],
    ['rice', rice],
    ['golden', cake],
  ];
  for (const [type, g] of foodGlts) {
    if (g) {
      prepare(g.scene);
      foods[type] = g.scene;
      foodScales[type] = 12.5;
    }
  }
  return {
    zhou: zhou.scene,
    zhouClips: zhou.animations,
    tuanzi: tuanzi.scene,
    tuanziClips: tuanzi.animations,
    cleaver: cleaver.scene,
    fork: fork.scene,
    foods,
    foodScales,
    env,
    uiAtlas,
    fxAtlas,
  };
}
