// Test range selection against the current MVP camera-side corners without touching game code.
import {build} from 'esbuild';
import {Scene,Vector3} from 'three';
import {readFile} from 'node:fs/promises';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {strict as assert} from 'node:assert';
const source=await readFile('src/render/humanRig.ts','utf8');
async function compile(source){
 const res=await build({stdin:{contents:source,loader:'ts',resolveDir:process.cwd()+'/src/render'},bundle:true,write:false,format:'esm',minify:true});
 return (await import('data:text/javascript;base64,'+Buffer.from(res.outputFiles[0].contents).toString('base64'))).HumanRig;
}
const loader=new GLTFLoader();
async function model(id){
 const b=await readFile('assets/export/'+id+'.glb');
 return loader.parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'');
}
async function probe(Rig){
 const [z,c,f]=await Promise.all(['chr_zhou','prp_cleaver','prp_fork'].map(model));
 const scene=new Scene();
 const rig=new Rig(scene,{zhou:z.scene,zhouClips:z.animations,cleaver:c.scene,fork:f.scene});
 const report={};
 let time=0;
 for(const kind of ['slow','fast']){
   const tool=kind==='slow'?c.scene:f.scene;
   const tip=tool.getObjectByName(kind==='slow'?'edge':'tip');
   const row={count:0,min:1,max:1,miss:0,tiers:{}};
   for(let x=10;x<=90;x+=4)for(let j=0;j<=20;j++){
     const depth=8+82*j/20;
     time+=3;
     rig.setWindup(kind,0,x,depth,time,1);
     rig.update(.016,time+.25);
     rig.update(.016,time+1.005);
     const p=tip.getWorldPosition(new Vector3());
     const err=p.distanceTo(new Vector3((x-50)/10,.12,(depth-50)/10))*10;
     row.miss=Math.max(row.miss,err);
     row.min=Math.min(row.min,tool.scale.y);
     row.max=Math.max(row.max,tool.scale.y);
     const name=rig.currentName;
     row.tiers[name]=(row.tiers[name]||0)+1;
     row.count++;
     assert.ok(err < .001, `${kind} x=${x}, z=${depth}, error=${err}`);
     rig.update(.016,time+1.14);
     assert.equal(rig.currentName,name.replace('strike','recover'));
     rig.update(.016,time+2);
   }
   assert.equal(Object.keys(row.tiers).length,3);
   assert.ok(row.min>=.90 && row.max<=1.12);
   report[kind]=row;
 }
 return report;
}
const existing=await probe(await compile(source));
console.log('MVP',existing);

