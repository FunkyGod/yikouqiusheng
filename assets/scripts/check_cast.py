"""Validate the shipping GLBs independently by reimporting each into an empty scene."""
import bpy, json, struct, math
from pathlib import Path
from mathutils import Matrix, Vector
BASE=Path(__file__).resolve().parents[1]
spec=json.loads((BASE/'anim'/'cast.json').read_text(encoding='utf8'))
report={}
budgets={'chr_zhou':12000,'chr_tuanzi':4000,'prp_cleaver':600,'prp_fork':900,
         'food_bread':240,'food_cookie':300,'food_rice':128,'food_cake':300,'food_cheese':300,'food_jam':200}
def coords(mesh):
    m=mesh.evaluated_get(bpy.context.evaluated_depsgraph_get())
    return [v.co.copy() for v in m.data.vertices]
contacts={}
for id in sorted(budgets,reverse=True):
    path=BASE/'export'/(id+'.glb')
    f=path.read_bytes()
    assert struct.unpack_from('<4sII',f)==(b'glTF',2,len(f))
    data=json.loads(f[20:20+struct.unpack_from('<I',f,12)[0]])
    assert not any('uri' in b for b in data['buffers'])
    prim=[p for mesh in data['meshes'] for p in mesh['primitives']]
    assert all('COLOR_0' in p['attributes'] for p in prim)
    tri=sum(data['accessors'][p['indices']]['count']//3 for p in prim)
    assert 0<tri<=budgets[id],(id,tri)
    report[id]={'bytes':len(f),'triangles':tri}
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene=bpy.context.scene
    scene.render.fps=100
    bpy.ops.import_scene.gltf(filepath=str(path),bone_heuristic='BLENDER')
    mesh=next(o for o in scene.objects if o.type=='MESH')
    if id.startswith('prp_'):
        n=spec['attachments'][id]['contact']
        contacts[id]=bpy.data.objects[n].matrix_world.translation.copy()
    if id.startswith('food_'):
        assert abs(min(v.co.z for v in mesh.data.vertices))<1e-6
    if not id.startswith('chr_'): continue
    arm=next(o for o in scene.objects if o.type=='ARMATURE')
    assert mesh.find_armature()==arm
    assert all(1<=len(v.groups)<=4 and abs(sum(g.weight for g in v.groups)-1)<.001 for v in mesh.data.vertices)
    report[id]['bones']=len(arm.pose.bones)
    report[id]['blendedVertices']=sum(len(v.groups)>1 for v in mesh.data.vertices)
    assert 0<report[id]['blendedVertices']
    assert report[id]['bones']<=(32 if id=='chr_zhou' else 18)
    assert len(bpy.data.actions)==(17 if id=='chr_zhou' else 9)
    clips={a['name'] for a in data['animations']}
    assert clips=={k for k in spec['clips'] if k.startswith('bird_')==(id=='chr_tuanzi')}
    arm.animation_data.use_nla=False
    report[id]['clips']={}
    ends={}
    def state():
        return {b.name:b.matrix.copy() for b in arm.pose.bones}
    def sample(frame):
        scene.frame_set(frame)
        return state()
    for n in sorted(clips):
        action=next(a for a in bpy.data.actions if a.name.startswith(n+'_'))
        a,b=map(round,action.frame_range)
        assert a==0 and abs(b/100-spec['clips'][n]['seconds'])<1e-6
        arm.animation_data.action=None
        for bone in arm.pose.bones: bone.matrix_basis=Matrix.Identity(4)
        arm.animation_data.action=action
        start=sample(a); first=coords(mesh); end=sample(b)
        ends[n]=(start,end)
        changed=0
        for frame in {a,b,(a+b)//2,round(b*.2),round(b*.8)}:
            pose=sample(frame)
            assert (pose['root'].translation-start['root'].translation).length<1e-6
            pts=coords(mesh)
            assert all(math.isfinite(p.length) for p in pts)
            changed=max(changed,max((v-w).length for v,w in zip(first,pts)))
        assert changed>.00001,n
        report[id]['clips'][n]=b/100
        if '_strike' in n:
            prop='prp_'+n.split('_')[0]; socket=spec['attachments'][prop]
            m=end[socket['joint']]@Matrix.Rotation(-math.pi/2,4,'X')
            p=m@contacts[prop]
            pos=Vector((p.x,p.z,-p.y))*100
            tier=n.split('_')[2] if n.count('_')==2 else 'mid'
            depth=spec['strikeDepthCm'][n.split('_')[0]][tier]
            error=(pos-Vector((0,0,depth))).length
            assert error<.01,(n,pos,error)
            report[id][n+'_cm']=[round(x,4) for x in pos]
    pairs=[(n,n) for n in clips if spec['clips'][n]['loop']]
    if id=='chr_zhou':
        assert ends['zhou_idle'][0]['grip.R'].translation.x<0<ends['zhou_idle'][0]['grip.L'].translation.x
        for t in ('fork','cleaver'):
            for suffix in ('','_near','_far'):
                pairs.extend([(t+'_windup',t+'_strike'+suffix),(t+'_strike'+suffix,t+'_recover'+suffix),
                              (t+'_recover'+suffix,'zhou_idle')])
    else:
        pairs.extend([('bird_jump_up','bird_air'),('bird_air','bird_land')])
        assert sum(report[id]['clips'][n] for n in spec['jump']['clips'])==.35
    for p,q in pairs:
        for bone,m in ends[p][1].items():
            assert max(abs(v) for row in m-ends[q][0][bone] for v in row)<1e-4,(p,q,bone)
print(json.dumps(report,indent=2))
(BASE/'anim'/'cast-validation.json').write_text(json.dumps(report,indent=2)+'\n',encoding='utf8')

