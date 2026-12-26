// npm run build && node assets/scripts/test-dinner.mjs
import { chromium } from 'playwright-core';
import { strict as assert } from 'node:assert';
import { readFile } from 'node:fs/promises';
import { preview } from 'vite';
import { Box3, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const glb = async (id) => {
  const b = await readFile('dist/models/'+id+'.glb');
  return (await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'')).scene;
};
const group = await glb('env_dinner');
const parts = JSON.parse(await readFile('assets/anim/environment.json','utf8'));
assert.equal(group.children.length,7);
for(const [name,spec] of Object.entries(parts)){
  const mesh=group.getObjectByName(name);
  const part=(await glb(name)).getObjectByName(name);
  assert(mesh.isMesh && part.isMesh && mesh.material.vertexColors,name);
  assert.equal(mesh.geometry.index.count/3,spec.triangles);
  const box=new Box3().setFromObject(mesh);
  const single=new Box3().setFromObject(part);
  assert(single.min.distanceTo(box.min)<1e-6 && single.max.distanceTo(box.max)<1e-6,name);
  if(name==='env_mat'){
    for (let i=0;i<mesh.geometry.index.count;i+=3){
      const triangle=new Box3();
      for(let j=0;j<3;j++)triangle.expandByPoint(new Vector3().fromBufferAttribute(mesh.geometry.attributes.position,mesh.geometry.index.getX(i+j)));
      assert(triangle.max.x<-.40 || triangle.min.x>.40 || triangle.max.z<-.42 || triangle.min.z>.4,'mat meets play area');
    }
  }else if(name!=='env_table'){
    assert(box.max.x<-.40 || box.min.x>.40 || box.max.z<-.42 || box.min.z>.40,name);
  }
  console.log(name,spec.triangles);
}
const vite=await preview({preview:{host:'127.0.0.1',port:0,open:false}});
let browser;
try{
  const base='http://127.0.0.1:'+vite.httpServer.address().port;
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  for(const [missing,dpr] of [[false,2],[false,3],[true,2]]){
    const page=await browser.newPage({viewport:{width:360,height:640},deviceScaleFactor:dpr,hasTouch:true,isMobile:true});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    if(missing) await page.route(/models\/(env_dinner\.glb|[a-z]+_(atlas|panels|tutorial)\.(json|png))/,r=>r.abort());
    await page.goto(base,{waitUntil:'networkidle'});
    await page.waitForFunction(()=>window.__app?.foodView);
    await page.tap('#btn-start');
    await page.waitForFunction(()=>window.__app?.sim?.elapsed>.32);
    const state=await page.evaluate(()=>{
      const app=window.__app;
      const tut=document.querySelector('.tutorial');
      const ghost=document.querySelector('.tutorial .tut-ghost');
      const gr=ghost?.getBoundingClientRect();
      const tr=tut?.getBoundingClientRect();
      return {
        env:!!app.scene.scene.getObjectByName('env_mat'),
        ui:getComputedStyle(document.querySelector('.heart')).backgroundImage.includes('ui_atlas'),
        fx:app.vfx.starPool.mat.uniforms.uMap.value.userData.atlasFrame ?? '',
        birds:app.assetMode,
        panels:document.documentElement.classList.contains('panels-art'),
        panelBorder:getComputedStyle(document.querySelector('.howto')).borderImageSource.includes('data:image/png'),
        tutorial:document.documentElement.classList.contains('tutorial-art'),
        tutGhost:!!ghost&&getComputedStyle(ghost).display!=='none',
        tutGhostAbove:gr&&tr?gr.bottom<=tr.top+1:null,
        tutSafe:gr?gr.bottom<=window.innerHeight*0.44:null,
        tutSvg:!!document.querySelector('.tutorial .tut-ico svg'),
      };
    });
    console.log({missing,dpr,state,errors});
    assert.equal(state.env,!missing);
    assert.equal(state.ui,!missing);
    assert.equal(state.fx,missing ? '' : 'star');
    assert.equal(state.birds,'glb');
    assert.equal(state.panels,!missing);
    assert.equal(state.panelBorder,!missing);
    assert.equal(state.tutorial,!missing);
    assert.equal(state.tutGhost,!missing);
    if(!missing){
      assert.equal(state.tutGhostAbove,true);
      assert.equal(state.tutSafe,true);
    }else{
      assert.equal(state.tutSvg,true);
    }
    assert.deepEqual(errors,[]);
    if(!missing && dpr===2){
      await page.screenshot({path:'assets/concept/dinner_tutorial.png'});
      await page.screenshot({path:'assets/concept/dinner_mvp.png'});
      await page.waitForFunction(()=>window.__app.sim.elapsed>2.58);
      await page.screenshot({path:'assets/concept/dinner_slow.png'});
    }else if(!missing){
      await page.waitForFunction(()=>window.__app.sim.elapsed>5.30);
      await page.screenshot({path:'assets/concept/dinner_fast.png'});
    }
    assert.deepEqual(errors,[]);
    await page.close();
  }
}finally{
  if(browser)await browser.close();
  vite.httpServer.close();
}

