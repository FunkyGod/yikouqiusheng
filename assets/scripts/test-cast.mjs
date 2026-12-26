// Run from the project root with node assets/scripts/test-cast.mjs.
import { readFile } from 'node:fs/promises';
import { strict as assert } from 'node:assert';
import { AnimationMixer, LoopOnce, Vector3, REVISION } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const loader = new GLTFLoader();
const get = async (path) => readFile(new URL('../' + path, import.meta.url));
const plan = JSON.parse(await get('anim/cast.json'));
const glbs = new Map();
for (const file of ['chr_zhou','chr_tuanzi',...Object.keys(plan.attachments), ...Object.values(plan.foodModels)]) {
  const buf = await get('export/' + file + '.glb');
  const gltf = await loader.parseAsync(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '');
  glbs.set(file, gltf);
  gltf.scene.traverse(o => {
    if (!o.isMesh) return;
    assert.ok(o.material.vertexColors, file);
    if (file.startsWith('chr_')) assert.ok(o.isSkinnedMesh && o.skeleton.bones.length > 0, file);
  });
}
const human = glbs.get('chr_zhou');
for (const [name, { joint, contact }] of Object.entries(plan.attachments)) {
  const bone = human.scene.getObjectByName(joint.replaceAll('.', ''));
  assert.ok(bone?.isBone, joint);
  const prop = glbs.get(name).scene;
  bone.add(prop);
  assert.ok(prop.getObjectByName(contact), name);
  console.log(name, 'mounted on', bone.name);
}
for (const { scene, animations } of [human, glbs.get('chr_tuanzi')]) {
  assert.equal(animations.length, scene===human.scene ? 17 : 9);
  const mixer = new AnimationMixer(scene);
  for (const clip of animations) {
    assert.ok(Math.abs(plan.clips[clip.name].seconds - clip.duration) < 1e-5);
    const action = mixer.clipAction(clip);
    action.clampWhenFinished = true;
    action.reset().setLoop(LoopOnce, 1).play();
    mixer.update(clip.duration);
    scene.updateMatrixWorld(true);
    scene.traverse(o => {
      if (!o.isSkinnedMesh) return;
      o.skeleton.update();
      o.computeBoundingBox();
      assert.ok(Number.isFinite(o.boundingBox.getSize(new Vector3()).length()));
    });
    if (clip.name.includes('_strike')) {
      const id = 'prp_' + clip.name.split('_')[0];
      const spec = plan.attachments[id];
      const actual = scene.getObjectByName(spec.contact).getWorldPosition(new Vector3()).multiplyScalar(100);
      const [kind,,tier='mid']=clip.name.split('_');
      const error = actual.distanceTo(new Vector3(0,0,plan.strikeDepthCm[kind][tier]));
      assert.ok(error < .01, clip.name + ' ' + error);
      console.log(clip.name, 'contact in cm', actual.toArray().map(n => +n.toFixed(4)));
    }
    mixer.stopAllAction();
  }
}
console.log('Three.js r' + REVISION, glbs.size, 'models, 26 clips OK');

