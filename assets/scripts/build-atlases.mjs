// Rebuild both transparent sprite sheets with the local project Playwright install.
import { chromium } from 'playwright-core';
import { writeFile } from 'node:fs/promises';
import { strict as assert } from 'node:assert';

const root=new URL('../',import.meta.url);
const ink='#473037', milk='#FFF2CC', dark='#124D56';
const palettes={
  honey:['#FFF496','#FFAB28'],cream:['#FFFFF6','#FFD99B'],coral:['#FF9782','#EB3349'],
  mint:['#88F7DC','#1CA9AE'],blue:['#E7FFFF','#81BECF'],bun:['#FFDB88','#C16D2F'],
  white:['#FFFFFF','#D5F7FB'],berry:['#FF94A5','#D83D59']
};
const gradients=Object.entries(palettes).map(([id,[a,b]])=>`<linearGradient id="${id}" x2="0" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`).join('')+
`<radialGradient id="soft"><stop stop-color="white"/><stop offset=".49" stop-color="white" stop-opacity=".72"/><stop offset="1" stop-color="white" stop-opacity="0"/></radialGradient>
<linearGradient id="ray" x2="0" y2="1"><stop stop-color="white" stop-opacity="0"/><stop offset=".95" stop-color="white" stop-opacity=".84"/><stop offset="1" stop-color="white" stop-opacity="0"/></linearGradient>
<radialGradient id="goldGlow"><stop stop-color="#FFE38B" stop-opacity=".55"/><stop offset=".6" stop-color="#FFD166" stop-opacity=".22"/><stop offset="1" stop-color="#FFD166" stop-opacity="0"/></radialGradient>
<linearGradient id="pgGlass" x2="0" y2="1"><stop stop-color="#0B2429" stop-opacity=".82"/><stop offset="1" stop-color="#07191D" stop-opacity=".84"/></linearGradient>
<linearGradient id="pgPause" x2="0" y2="1"><stop stop-color="#18454C"/><stop offset="1" stop-color="#0E2D32"/></linearGradient>
<linearGradient id="pgResult" x2="0" y2="1"><stop stop-color="#16414A" stop-opacity=".94"/><stop offset="1" stop-color="#0C2A30" stop-opacity=".94"/></linearGradient>
<linearGradient id="pgPill" x2="0" y2="1"><stop stop-color="#3A2523" stop-opacity=".95"/><stop offset="1" stop-color="#261715" stop-opacity=".95"/></linearGradient>
<linearGradient id="pgBtn" x2="0" y2="1"><stop stop-color="#FFC65C"/><stop offset=".55" stop-color="#F9A63C"/><stop offset="1" stop-color="#EF8A24"/></linearGradient>`;
const fill=c=>palettes[c]||['soft','ray'].includes(c)?'url(#'+c+')':c;
const shape=(tag,data,c,stroke='none',width=0)=>`<${tag} ${data} fill="${fill(c)}" stroke="${stroke}" stroke-width="${width}"/>`;
const path=(d,c,stroke,w)=>shape('path',`d="${d}"`,c,stroke,w);
const line=(d,c,w)=>path(d,'none',c,w);
const dot=(x,y,r,c,stroke,w)=>shape('circle',`cx="${x}" cy="${y}" r="${r}"`,c,stroke,w);
const oval=(x,y,rx,ry,c,stroke,w)=>shape('ellipse',`cx="${x}" cy="${y}" rx="${rx}" ry="${ry}"`,c,stroke,w);
const box=(x,y,w,h,r,c,stroke,sw)=>shape('rect',`x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}"`,c,stroke,sw);
const group=(transform,s)=>`<g transform="${transform}">${s}</g>`;
const star=(x,y,r,c)=>group('translate('+x+' '+y+') scale('+r/40+')',path('M0 -40 Q4 -5 35 0 Q4 4 0 40 Q-4 4 -35 0 Q-4 -5 0 -40Z',c));
const heart='M64 112C41 96 13 77 13 47C13 18 46 8 64 35C82 8 115 18 115 47C115 77 87 96 64 112Z';
const shine=line('M28 48 Q29 34 42 33','#FFF4DD',7);
const wing=path('M54 95 C21 93 12 71 13 42 Q15 34 23 40 Q52 53 54 95Z','mint',dark,6)+line('M26 63L39 75',milk,6);
const ui={
 heart_full:path(heart,'coral',ink,7)+shine+dot(29,59,3,milk),
 heart_empty:path(heart,'#375660',ink,7)+line(heart,milk,3)+line('M33 48 Q35 38 43 37','#81ACA8',6),
 heart_broken:group('translate(-4 -3)',path('M57 109Q13 78 13 49C13 17 40 16 57 30L43 62L61 66L49 82Z','coral',ink,6)+shine)+
 group('translate(5 3)',path('M65 107L61 84L77 60L59 54L70 32C91 8 115 25 115 47Q115 78 65 107Z','coral',ink,6)),
 pause:dot(64,64,51,'mint',dark,6)+dot(64,64,41,'none',milk,3)+[43,70].map(x=>box(x,40,15,48,6,'cream',dark,4)).join(''),
 timer:box(49,11,30,16,6,'honey',ink,6)+line('M93 36L103 25',ink,10)+dot(64,70,46,'honey',ink,7)+
 dot(64,70,35,'cream',ink,4)+line('M64 47V70L80 82',dark,8)+dot(64,70,6,'#E16B32'),
 dodge:path('M60 13Q64 9 68 13L82 41L112 52Q118 55 114 62L83 80L69 113Q64 119 59 113L45 80L14 62Q10 55 16 52L46 41Z','honey',ink,7)+star(62,56,22,milk),
 dash:line('M15 48H37M11 68H28M22 87H40',dark,10)+line('M15 48H37M11 68H28M22 87H40','#8FFFE4',5)+
 path('M71 14H101L77 53H115L47 114L57 73H32Z','honey',ink,7)+line('M76 26L58 51',milk,5),
 jump:wing+group('translate(128 0) scale(-1 1)',wing)+line('M42 39L64 15L86 39M64 18V85',dark,18)+line('M42 39L64 15L86 39M64 18V85','#FFDC66',9)+line('M49 108H79',dark,8),
 crumb:path('M14 74Q8 56 28 43Q29 24 55 24Q68 9 92 27Q120 31 114 59L107 91Q88 93 81 109L42 102Q16 109 14 74Z','bun',ink,7)+
 path('M20 76Q15 58 33 53Q41 31 61 45Q70 23 92 44L105 61L89 86L68 102L44 96L30 99Z','cream')+
 dot(44,69,6,'#D8914F')+dot(69,79,8,'#EAA65B')+dot(77,56,4,'#F6B45C'),
 biscuit:group('rotate(-12 64 64)',box(21,26,86,85,18,'#A05228',ink,7)+box(21,19,86,80,17,'bun',ink,6)+
 line('M33 42Q34 30 49 30',milk,5)+[dot(46,56,10,ink),dot(81,44,9,ink),dot(75,79,11,ink)].join('')),
 rice:group('rotate(38 64 64)',oval(64,64,27,56,'white',dark,7)+line('M69 29Q82 57 69 85','#A7D3D1',5)),
 golden:path('M15 46L75 24L113 44V95L56 113L15 90Z','honey',ink,7)+path('M17 47L56 66L111 44L75 24Z','cream',ink,5)+
 line('M56 66V108M19 71L54 88L108 69',milk,6)+dot(36,72,4,'#BC662B')+dot(81,87,4,'#C96D2C')+star(86,31,25,'#FFF8BD')+star(29,25,15,'#FFDA62'),
 fast:group('rotate(37 64 64)',box(54,47,20,70,10,'blue',dark,6)+path('M41 21V45Q41 61 64 61Q87 61 87 45V21','blue',dark,7)+line('M56 21V44M71 21V44',dark,7)+line('M41 20V42M87 20V42','#EDFFFF',2))+star(47,23,15,'#FFD755'),
 slow:group('rotate(32 64 64)',box(33,64,20,55,8,'bun',ink,6)+dot(43,99,4,milk)+box(29,14,68,64,8,'blue',ink,7)+line('M86 24V65',milk,7)+dot(43,27,4,dark)),
 sound:path('M15 46H34L63 21V107L34 82H15Z','cream',dark,7)+line('M78 43Q98 64 78 85M92 27Q131 64 92 101',dark,12)+line('M78 43Q98 64 78 85M92 27Q131 64 92 101','#66E4CD',6),
 vibration:box(37,16,54,96,11,'mint',dark,7)+box(46,29,36,59,4,'cream')+dot(64,99,5,dark)+line('M20 40Q5 63 20 88M108 40Q123 63 108 88',dark,10)+line('M20 40Q5 63 20 88M108 40Q123 63 108 88','#FFE38B',5)
};
const fx={
 feather:path('M22 104Q10 80 26 60L42 56L31 49Q47 16 113 12Q115 49 91 69L75 68L84 78Q65 102 22 104Z','white')+line('M14 115Q49 63 94 35','#75BFB9',5),
 dust:dot(64,64,59,'soft'),
 star:path('M64 8L81 43L120 48L92 77L99 115L64 97L29 115L36 77L8 48L47 43Z','#fff'),
 crumb:group('rotate(-19 64 64)',box(23,26,82,76,19,'white')),
 flash:star(64,64,58,'white')+dot(64,64,37,'soft'),
 trail:path('M9 65L93 42Q123 42 118 64T92 83Z','white')+line('M26 36L77 27M24 96L86 99','white',6),
 shadow:oval(64,64,60,54,'soft'),
 pillar:path('M47 6H81L111 115Q63 128 17 115Z','ray')+oval(64,111,54,13,'soft')
};
// ── ui_panels：512×256，4×2 格，每格 128×128，九宫格拉伸，文字实时排版 ──
const panelRect=(rx,fillAttr,stroke,sw,extra='')=>`<rect x="5" y="5" width="118" height="118" rx="${rx}" ${fillAttr} stroke="${stroke}" stroke-width="${sw}" ${extra}/>`;
const panelGloss='<path d="M30 15 Q64 8 98 15" fill="none" stroke="#FFF3D6" stroke-opacity=".12" stroke-width="3"/>';
const panels={
 panel_glass:panelRect(25,'fill="url(#pgGlass)"','#70E0CB',2.5,'stroke-opacity=".34"')+panelGloss,
 panel_pause:panelRect(27,'fill="url(#pgPause)"','#70E0CB',3,'stroke-opacity=".42"')+
   '<rect x="12" y="12" width="104" height="104" rx="20" fill="none" stroke="#FFFFFF" stroke-opacity=".05" stroke-width="2"/>'+panelGloss,
 panel_result:panelRect(23,'fill="url(#pgResult)"','#70E0CB',2.5,'stroke-opacity=".28"')+panelGloss,
 pill_tutorial:panelRect(54,'fill="url(#pgPill)"','#FFF3D6',2.5,'stroke-opacity=".18"')+
   '<path d="M26 14 Q64 8 102 14" fill="none" stroke="#FFF3D6" stroke-opacity=".1" stroke-width="3"/>',
 btn_primary:panelRect(54,'fill="#B4551A"','#B4551A',0)+panelRect(54,'fill="url(#pgBtn)"','#C96A22',2.5)+
   '<path d="M24 36 Q30 13 64 13 Q98 13 104 36 Q64 24 24 36Z" fill="#FFF3D6" fill-opacity=".3"/>',
 btn_secondary:panelRect(54,'fill="#70E0CB" fill-opacity=".13"','#70E0CB',2.5,'stroke-opacity=".62"')+
   '<path d="M28 14 Q64 8 100 14" fill="none" stroke="#D6FFF2" stroke-opacity=".32" stroke-width="3"/>',
 pill_slow:panelRect(54,'fill="#E63946" fill-opacity=".22"','#E63946',3,'stroke-dasharray="9 7"'),
 pill_fast:panelRect(54,'fill="#FF9F1C" fill-opacity=".2"','#FF9F1C',3),
};

// ── ui_tutorial：512×256，4×2 格，每格 128×128，六条教学提示的手势残影 + 2 枚辅助 ──
const birdGhost=(x,y,o)=>`<g opacity="${o}">`+oval(x,y,12,10,'mint',dark,4)+oval(x,y+3,7,5,'cream')+
 dot(x+4,y-2,2.4,dark)+path('M'+(x-3)+' '+(y-3)+' Q'+(x-13)+' '+(y-13)+' '+(x-14)+' '+(y-1)+' Q'+(x-8)+' '+(y-2)+' '+(x-3)+' '+(y-3)+'Z','mint',dark,3)+'</g>';
const tutorial={
 tut_drag:'<g opacity=".14">'+dot(92,84,11,'#FFF2CC')+'</g>'+
   '<g opacity=".28">'+dot(76,80,12,'#FFF2CC')+'</g><g opacity=".46">'+dot(60,74,13,'#FFF2CC')+'</g>'+
   oval(38,66,17,20,'cream',ink,5)+oval(38,67,9,11,'#FFD99B')+dot(35,60,3.5,'#FFFDF2')+
   path('M106 52 Q70 18 22 40','none','#70E0CB',7)+path('M22 40 L38 30 M22 40 L39 51','none','#70E0CB',7)+
   line('M58 98 Q74 102 92 97','#FFF2CC',5),
 tut_eat:dot(64,64,58,'url(#goldGlow)')+
   '<circle cx="64" cy="64" r="42" fill="none" stroke="#FFE38B" stroke-opacity=".55" stroke-width="5"/>'+
   '<circle cx="64" cy="64" r="52" fill="none" stroke="#FFF3D6" stroke-opacity=".35" stroke-width="3" stroke-dasharray="4 8"/>'+
   star(64,64,22,'#FFF6C9')+star(94,38,10,'#FFD166')+star(32,92,8,'#FFD166'),
 tut_slow:'<g opacity=".18">'+dot(64,64,20,'#E63946')+'</g>'+
   '<circle cx="64" cy="64" r="32" fill="none" stroke="#E63946" stroke-width="6" stroke-dasharray="10 7"/>'+
   path('M52 40 L64 24 L76 40 M52 88 L64 104 L76 88 M40 52 L24 64 L40 76 M88 52 L104 64 L88 76','none','#FF8A8A',8),
 tut_fast:line('M12 100 H116','#FF9F1C',9)+line('M18 100 H110','#FFD166',3.5)+
   path('M44 40 L26 52 L44 64 M84 40 L102 52 L84 64','none','#FFC069',8)+
   dot(64,52,6,'#FFF3D6')+'<circle cx="64" cy="52" r="12" fill="none" stroke="#FFF3D6" stroke-opacity=".65" stroke-width="4"/>'+
   '<circle cx="64" cy="52" r="20" fill="none" stroke="#FFF3D6" stroke-opacity=".32" stroke-width="3"/>',
 tut_dash:'<circle cx="64" cy="64" r="46" fill="none" stroke="#70E0CB" stroke-opacity=".65" stroke-width="4" stroke-dasharray="10 8"/>'+
   '<circle cx="64" cy="64" r="22" fill="none" stroke="#FFF3D6" stroke-opacity=".22" stroke-width="3"/>'+
   path('M87 27 A46 46 0 0 1 87 101','none','#FFD166',5)+
   line('M28 53 H64 M36 64 H72 M28 75 H64','#70E0CB',5)+line('M36 64 H72','#FFF3D6',5)+
   dot(96,64,15,'cream',dark,5)+dot(92,59,4,'#FFFFFF'),
 tut_jump:'<line x1="8" y1="104" x2="120" y2="104" stroke="#FF9F1C" stroke-width="7" stroke-linecap="round" stroke-dasharray="10 8"/>'+
   '<path d="M16 96 Q64 -22 112 96" fill="none" stroke="#88F7DC" stroke-opacity=".8" stroke-width="5" stroke-dasharray="6 8"/>'+
   birdGhost(40,50,.28)+birdGhost(64,38,.55)+birdGhost(88,50,1)+star(106,30,9,'#FFF6C9'),
 tut_tap:dot(64,76,6,'#FFF3D6')+
   '<circle cx="64" cy="76" r="14" fill="none" stroke="#70E0CB" stroke-width="5"/>'+
   '<circle cx="64" cy="76" r="28" fill="none" stroke="#70E0CB" stroke-opacity=".55" stroke-width="4"/>'+
   '<circle cx="64" cy="76" r="42" fill="none" stroke="#70E0CB" stroke-opacity=".3" stroke-width="3"/>'+
   line('M64 14 V40','#FFF3D6',7)+path('M52 30 L64 42 L76 30','none','#FFF3D6',7),
 tut_move:path('M74 64 H22 M46 38 L20 64 L46 90','none','#FFF3D6',10)+
   line('M78 46 H108 M86 64 H118 M78 82 H108','#70E0CB',7)+star(108,32,8,'#FFD166'),
};

const sheets=[
 ['ui_atlas',ui,1024,1024,4,4],
 ['fx_atlas',fx,512,512,4,4],
 ['ui_panels',panels,512,256,4,2],
 ['ui_tutorial',tutorial,512,256,4,2],
];
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
 const page=await browser.newPage();
 for (const [name,items,width,height,cols,rows] of sheets){
   const side=width/cols; assert.equal(side,height/rows);
   const frames={};
   let body='';
   for (const [index,[key,svg]] of Object.entries(items).entries()){
     assert(index<cols*rows,name+' overflow');
     const x=index%cols*side,y=Math.floor(index/cols)*side;
     frames[key]={frame:{x,y,w:side,h:side},rotated:false,trimmed:false,
       spriteSourceSize:{x:0,y:0,w:side,h:side},sourceSize:{w:side,h:side},pivot:{x:.5,y:.5}};
     body+=group('translate('+x+' '+y+') scale('+side/128+')',svg);
   }
   const src=`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" stroke-linejoin="round" stroke-linecap="round"><defs>${gradients}</defs>${body}</svg>`;
   const data=await page.evaluate(async ({src,width,height,frames})=>{
     const img=new Image();img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(src);await img.decode();
     const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
     const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0);
     const borders=[];
     for(const [name,{frame:{x,y,w,h}}] of Object.entries(frames)){
       const d=ctx.getImageData(x,y,w,h).data;let margin=w;
       for(let j=0;j<h;j++)for(let i=0;i<w;i++)if(d[(j*w+i)*4+3]>0)
          margin=Math.min(margin,j,h-j-1,i,w-i-1);
       if(margin<2||margin===w)borders.push([name,margin]);
     }
     return {png:canvas.toDataURL().split(',')[1],borders};
   },{src,width,height,frames});
   assert.deepEqual(data.borders,[],name+' needs >=2px transparent margin');
   await writeFile(new URL('export/'+name+'.png',root),Buffer.from(data.png,'base64'));
   const meta={image:name+'.png',format:'RGBA8888',size:{w:width,h:height},scale:'1'};
   if(name==='ui_panels')meta.slices={panel_glass:36,panel_pause:36,panel_result:36,pill_tutorial:60,btn_primary:60,btn_secondary:60,pill_slow:60,pill_fast:60};
   await writeFile(new URL('export/'+name+'.json',root),JSON.stringify({frames,meta},null,2)+'\n');
   console.log(name,width+'x'+height,Object.keys(frames).length);
 }
}finally{await browser.close()}

