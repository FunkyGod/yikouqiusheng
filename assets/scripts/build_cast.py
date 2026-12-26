# Blender 4.2 LTS | blender -b --factory-startup --python-exit-code 1 -P assets/scripts/build_cast.py
"""Build original color-blocked skinned characters, props and in-place actions for One Bite Survival."""
from pathlib import Path
import json, math, random, sys
from math import sin, cos, pi, radians as rad
import bpy, bmesh
from mathutils import Vector as V, Euler, Matrix as M

BASE = Path(__file__).resolve().parents[1]
OUT = BASE / 'export'
S = 0.01  # cm to m
TIMING = {}
IDENT = M.Identity(4)
def T(xyz): return M.Translation(V(xyz)*S)
def R(x=0,y=0,z=0): return Euler(tuple(map(rad,(x,y,z)))).to_matrix().to_4x4()
def scale(x,y,z): return M.Diagonal((x,y,z,1))
def linear(h):
    def one(i):
        v=int(h[i:i+2],16)/255
        return v/12.92 if v <= .04045 else ((v+.055)/1.055)**2.4
    return tuple(one(i) for i in (0,2,4))+(1,)
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version=0
    scene=bpy.context.scene
    scene.render.fps=100
    scene.frame_start=0
    scene.frame_end=200
    scene.view_settings.view_transform='Standard'

def shader(name,metal=False,alpha=1):
    mat=bpy.data.materials.new(name)
    mat.use_nodes=True
    bs=mat.node_tree.nodes['Principled BSDF']
    col=mat.node_tree.nodes.new('ShaderNodeVertexColor')
    col.layer_name='Tint'
    mat.node_tree.links.new(col.outputs[0],bs.inputs['Base Color'])
    bs.inputs['Metallic'].default_value=.49 if metal else 0
    bs.inputs['Roughness'].default_value=.29 if metal else (.21 if alpha<1 else .61)
    if alpha<1:
        bs.inputs['Alpha'].default_value=alpha
        mat.surface_render_method='BLENDED'
    return mat

class Geo:
    def __init__(self,name):
        self.name=name
        self.vertices=[]; self.faces=[]; self.tint=[]; self.groups=[]; self.smooth=[]; self.metal=[]
    def piece(self,points,faces,color,bone=None,blend=None,metal=False,smooth=True):
        start=len(self.vertices)
        for p in points:
            self.vertices.append(V(p)*S)
            self.tint.append(linear(color(p) if callable(color) else color))
            self.groups.append(blend(p) if blend else ({bone:1} if bone else {}))
        self.faces.extend([tuple(start+i for i in f) for f in faces])
        self.smooth.extend([smooth]*len(faces))
        self.metal.extend([int(metal)]*len(faces))
    def oval(self,loc,sz,color,bone=None,n=10,r=6,rot=None,power=1,jitter=0,**opts):
        def sp(x): return math.copysign(abs(x)**power,x)
        pts=[]; fs=[]
        for i in range(r+1):
            a=pi*(i/r-.5)
            for j in range(n if i not in (0,r) else 1):
                b=2*pi*j/n
                p=V((sp(cos(a)*cos(b))*sz[0],sp(cos(a)*sin(b))*sz[1],sp(sin(a))*sz[2]))
                if jitter: p*=1+random.uniform(-jitter,jitter)
                pts.append(V(loc)+(rot.to_3x3()@p if rot else p))
        for j in range(n):
            k=(j+1)%n
            fs.append((0,1+k,1+j))
            for i in range(r-2):
                h=1+i*n
                fs.append((h+j,h+k,h+n+k,h+n+j))
            h=1+(r-2)*n
            fs.append((h+j,h+k,len(pts)-1))
        self.piece(pts,fs,color,bone,**opts)
    def link(self,a,b,width,color,bone=None,extra=.15,**opts):
        v=V(b)-V(a)
        self.oval((V(a)+V(b))*.5,(width,width,v.length*.5+extra),color,bone,
                  rot=v.to_track_quat('Z','Y').to_matrix(),**opts)
    def box(self,loc,dims,bevel,color,rot=None,segments=1,**opts):
        bm=bmesh.new()
        bmesh.ops.create_cube(bm,size=1)
        for v in bm.verts: v.co=V([x*d for x,d in zip(v.co,dims)])
        bmesh.ops.bevel(bm,geom=list(bm.edges),offset=bevel,segments=segments,affect='EDGES',profile=.5)
        bm.verts.index_update()
        self.piece([V(loc)+((rot.to_3x3()@v.co) if rot else v.co) for v in bm.verts],
                   [[v.index for v in f.verts] for f in bm.faces],color,smooth=False,**opts)
        bm.free()
    def make(self,arm=None,alpha=1):
        mesh=bpy.data.meshes.new(self.name+'_mesh')
        mesh.from_pydata(self.vertices,[],self.faces); mesh.update()
        ob=bpy.data.objects.new(self.name,mesh)
        bpy.context.collection.objects.link(ob)
        mesh.materials.append(shader(self.name+'_mat',alpha=alpha))
        if any(self.metal): mesh.materials.append(shader(self.name+'_steel',True))
        attr=mesh.color_attributes.new(name='Tint',type='BYTE_COLOR',domain='POINT')
        mesh.color_attributes.active_color=attr
        for i,c in enumerate(self.tint): attr.data[i].color=c
        for p,s,m in zip(mesh.polygons,self.smooth,self.metal):
            p.use_smooth=s; p.material_index=m
        if arm:
            ob.parent=arm
            mod=ob.modifiers.new('Skin','ARMATURE'); mod.object=arm
            vg={b.name:ob.vertex_groups.new(name=b.name) for b in arm.data.bones}
            for i,weights in enumerate(self.groups):
                assert weights and abs(sum(weights.values())-1)<1e-5
                for bone,w in weights.items():
                    if w>0: vg[bone].add([i],w,'REPLACE')
        return ob

def armature(name,defs):
    data=bpy.data.armatures.new(name+'_rig')
    ob=bpy.data.objects.new(name+'_rig',data)
    bpy.context.collection.objects.link(ob)
    bpy.context.view_layer.objects.active=ob
    bpy.ops.object.mode_set(mode='EDIT')
    for bone,parent,pos in defs:
        b=data.edit_bones.new(bone); b.head=V(pos)*S
        b.tail=b.head+V((0,0,S) if bone.startswith('grip') else (0,S,0))
        if parent: b.parent=data.edit_bones[parent]
    bpy.ops.object.mode_set(mode='OBJECT')
    data.display_type='STICK'
    ob.animation_data_create()
    return ob

def save(name,rig=False):
    sub='rigged' if rig else 'models'
    rev='v003' if name=='chr_zhou' else 'v002'
    bpy.ops.wm.save_as_mainfile(filepath=str(BASE/sub/(name+'_'+rev+'.blend')),compress=True)
    bpy.ops.export_scene.gltf(filepath=str(OUT/(name+'.glb')),export_format='GLB',
        export_vertex_color='ACTIVE',export_animations=rig,export_frame_range=False,
        export_animation_mode='ACTIONS',export_force_sampling=False,export_yup=True,
        export_optimize_animation_size=False,export_rest_position_armature=True,export_extras=True)

def action(arm,name,keys,loop=False):
    # Basis-space channels only. No constraint or runtime IK dependency.
    a=bpy.data.actions.new(name); a.use_fake_user=True
    arm.animation_data.action=a
    names=set().union(*(key.keys() for _,key in keys))
    TIMING[name]={'seconds':keys[-1][0]/100,'loop':loop,'bones':sorted(names)}
    prev={}
    for frame,pose in keys:
        for n in names:
            b=arm.pose.bones[n]
            b.matrix_basis=pose.get(n,IDENT)
            q=b.rotation_quaternion
            if n in prev and q.dot(prev[n])<0: q.negate()
            prev[n]=q.copy()
            for path in ('location','rotation_quaternion','scale'):
                b.keyframe_insert(data_path=path,frame=frame,group=n)
    for c in a.fcurves:
        for k in c.keyframe_points: k.interpolation='LINEAR'
    arm.animation_data.action=None
    for b in arm.pose.bones: b.matrix_basis=IDENT

def finish(arm,name,idle):
    arm.animation_data.action=bpy.data.actions[idle]
    bpy.context.scene.frame_set(0)
    bpy.context.scene.frame_end=int(bpy.data.actions[idle].frame_range[1])
    save(name,True)

def bird():
    reset()
    name='chr_tuanzi'
    defs=[('root',None,(0,0,0)),('body','root',(0,0,.4)),('head','body',(0,-.1,4.5)),
          ('beak','head',(0,-3.34,5.12)),('tail','body',(0,2.6,2.8)),('crest','head',(0,-.55,8.7))]
    g=Geo(name); o=g.oval
    # A continuous shell. The paired front arcs above the beak give a heart-shaped mask.
    def plumage(p):
        t=min(1,max(0,(p.z-3.02)/1.95))
        return {'body':1-t,'head':t}
    def turquoise(p):
        return ['12558B','0E7498','0B96A6','0AB1AD','1CC8B8','37D9C6','66EACE'][max(0,min(6,int(p.z*.73)))]
    def iris(p):
        return '195E80' if p.z<5.29 else '122E50' if p.z<5.67 else '0E162C'
    rings=[(.38,.80,.12,62),(.60,1.90,.13,58),(1.04,2.72,.19,54),(1.72,3.30,.22,49),
           (2.5,3.54,.18,46),(3.24,3.48,.08,43),(3.96,3.30,-.07,42),
           (4.36,3.34,-.19,53),(4.87,3.51,-.32,62),(5.45,3.55,-.42,67),
           (6.08,3.45,-.48,65),(6.63,3.23,-.49,60),(7.03,3.00,-.45,54),
           (7.41,2.68,-.41,44),(7.84,2.25,-.35,37),(8.23,1.74,-.29,37),
           (8.52,1.10,-.23,37),(8.67,.55,-.20,37)]
    pts=[]; faces=[]; colors=[]
    # Allocate a very narrow strip between cream and teal, even at the temples.
    count=28
    for row,(z,r,off,angle) in enumerate(rings):
        edge=rad(angle)
        th=[j*edge/7 for j in range(8)]+[edge+.037]+[edge+.037+(pi-edge-.037)*j/6 for j in range(1,7)]
        for j in range(count):
            k=min(j,count-j); a=th[k]*(1 if j<=14 else -1)
            x=r*sin(a); y=off-.88*r*cos(a)
            peak=max(0,1-abs(row-13)/3)*max(0,1-abs(a)/.99)
            zz=z+peak*(-.68+1.26*sin(min(pi,abs(a)*3.30)))
            p=V((x,y,zz)); pts.append(p)
            if k<8 and row<14:
                if row in (8,9) and 4<=k<=6:
                    colors.append('FFABA1' if k==5 else 'FFCBAD')
                else: colors.append('FFF2D4' if row>4 else 'FFE9C2')
            else: colors.append(turquoise(p))
            if row:
                h=(row-1)*count; m=(j+1)%count
                faces.append((h+j,h+m,h+count+m,h+count+j))
    faces.extend([tuple(reversed(range(count))),tuple(range(len(pts)-count,len(pts)))])
    g.piece(pts,faces,'FFFFFF',blend=plumage)
    g.tint[:]=[linear(c) for c in colors]
    def feather(bone,path,colors,n=9):
        # Tapered elliptical sections along the plume, front faces toward the camera.
        verts=[]; fs=[]
        for k,(x,y,z,w) in enumerate(path):
            p=V((x,y,z)); tangent=V(path[min(k+1,len(path)-1)][:3])-V(path[max(0,k-1)][:3])
            side=V((tangent.z,0,-tangent.x)).normalized()
            depth=tangent.normalized().cross(side)
            for j in range(n):
                a=2*pi*j/n
                verts.append(p+w*(cos(a)*side+.66*sin(a)*depth))
                if k:
                    i=(k-1)*n; b=(j+1)%n
                    fs.append((i+j,i+b,i+b+n,i+j+n))
        fs.extend([tuple(reversed(range(n))),tuple(range(len(verts)-n,len(verts)))])
        g.piece(verts,fs,'FFFFFF',bone)
        g.tint[-len(verts):]=[linear(c) for c in colors for j in range(n)]
    for i in (-1,0,1):
        g.link((0,2.4,2.5),(i*1.05,5.13-abs(i)*.64,4.05-abs(i)*.62),.58,('2067A8' if i else '10ABBD'),'tail',n=6,r=4)
    for i,s in [(-1,'.R'),(1,'.L')]:
        defs.extend([('eye'+s,'head',(i*1.40,-3.28,5.79)),('wing'+s,'body',(i*2.94,-.66,4.35)),
                     ('wing_tip'+s,'wing'+s,(i*3.64,.28,3.13)),('thigh'+s,'body',(i*1.32,0,1.58)),
                     ('foot'+s,'thigh'+s,(i*1.32,0,.38))])
        # Sclera, dark upper rim, iris and paired highlights.
        o((i*1.41,-3.128,5.808),(.91,.376,.929),'392331','eye'+s,13,6,rot=R(0,-i*7,i*23))
        o((i*1.41,-3.225,5.746),(.879,.409,.897),'FFF6E3','eye'+s,14,7,rot=R(0,-i*7,i*23))
        o((i*1.40,-3.420,5.726),(.739,.422,.812),iris,'eye'+s,14,8,rot=R(0,0,i*22))
        o((i*1.54-.132,-3.801,6.056),(.181,.105,.194),'FFFFFF','eye'+s,8,4)
        o((i*1.54+.16,-3.824,5.875),(.076,.067,.081),'C6F8FF','eye'+s,6,3)
        # Overlap three sapphirine flight feathers with a round shoulder.
        def plume(p):
            return ['4056AA','266CB3','108DB4','0CA7AF','19BAAE','53D5BE'][max(0,min(5,int((p.z-1.47)*1.91)))]
        o((i*3.39,-.64,3.27),(.93,1.78,1.54),plume,'wing'+s,12,7,rot=R(29,-i*7,0))
        for j in range(3):
            g.link((i*(3.59+j*.18),-.81+j*.28,3.68-j*.26),(i*(3.59+j*.16),1.79-j*.51,1.82-j*.23),
                   .53,plume,'wing_tip'+s,n=7,r=5)
        for j in range(2):
            x=i*(3.73+j*.40); y=-2.19+.55*j; z=3.79-.21*j
            feather('wing'+s,[(x,y,z-.16,.04),(x,y,z-.04,.172),(x,y,z+.14,.186),
                     (x-i*.035,y+.06,z+.36,.10),(x-i*.077,y+.11,z+.51,.012)],
                    ['FFB53F','FFD364','FFE98E','FFDC74','FFDD87'],6)
        g.link((i*1.32,0,1.58),(i*1.32,0,.36),.30,'F28A36','thigh'+s,n=5,r=4)
        for j in (-1,0,1):
            g.link((i*1.32,0,.34),(i*1.32+j*.56,-1.80+abs(j)*.34,.33),.32,'FF933C','foot'+s,n=6,r=4)
        feather('crest',[(i*.02,-.56,8.38,.08),(i*.19,-.57,8.79,.20),(i*.43,-.55,9.24,.37),
               (i*.84,-.51,9.59+i*.15,.61),(i*1.24,-.49,9.78+i*.18,.659),
               (i*1.56,-.46,9.83+i*.21,.55),(i*1.80,-.44,9.85+i*.23,.31),
               (i*1.89,-.42,9.84+i*.24,.04)],
               ['09899B','10AAAB','15C5AF','46D9B1','E7ED7C','FFDB52','FFC332','FFB835'],10)
    o((0,-3.62,5.098),(.47,.356,.427),'982F2A','head',10,5)
    o((0,-3.93,4.96),(.318,.091,.159),'FF9890','beak',8,4)
    o((0,-3.74,5.40),(.552,.55,.318),'FF922A','head',10,5)
    o((0,-3.74,4.805),(.461,.398,.18),'F9842D','beak',10,5)
    arm=armature(name,defs); g.make(arm)
    def pose(bend=0,height=0,stretch=(1,1,1),wing=0,stride=0,tilt=0,blink=1,tail=0):
        k={'body':T((0,0,height))@R(bend)@scale(*stretch),'head':R(-bend*.45,tilt),
           'tail':R(tail),'crest':R(-bend*.4)}
        for i,s in [(-1,'.R'),(1,'.L')]:
            k.update({'wing'+s:T((i*.0013*wing,-.002*wing,.001*wing))@R(0,-i*wing*.34,-i*wing*.72)@scale(1,1+max(0,wing)*.004,1),'wing_tip'+s:R(wing*.12,-i*wing*.30),
                'thigh'+s:T((0,-.021*stride*i,-abs(stride)*.017))@R(-stride*i*.69-bend),'foot'+s:R(stride*i*.79),
                'eye'+s:scale(1,1,blink)})
        return k
    def act(n,k,loop=False): action(arm,'bird_'+n,k,loop)
    act('idle',[(0,pose()),(50,pose(-2,.04,(1,1,1.035),5,tilt=-13)),(78,pose(tilt=-4)),
        (82,pose(tilt=-4,blink=.10)),(86,pose(tilt=-4)),(125,pose(-2,0,(1,1,1.03),3,tilt=8)),(160,pose())],True)
    act('run',[(i*4,pose(11,.55+.10*abs(sin(i*pi/4)),wing=24+7*sin(i*pi/2),stride=49*cos(i*pi/4),tail=-9*cos(i*pi/2))) for i in range(9)],True)
    act('dash',[(0,pose()),(3,pose(18,.22,(.93,1.23,.74),-14,18)),(13,pose(16,.24,(.89,1.32,.73),-17,-20)),(18,pose())])
    take=pose(-3,.06,wing=36)
    act('jump_up',[(0,pose()),(3,pose(5,0,(1.1,1.1,.76),18)),(5,take)])
    act('air',[(0,take),(6,pose(-9,4,wing=88,stride=13)),(12,pose(-4,5.3,wing=14)),
               (19,pose(6,4,wing=94,stride=-13)),(25,take)])
    act('land',[(0,take),(2,pose(6,0,(1.15,1.10,.77),21)),(5,pose())])
    act('peck',[(0,{}),(5,{'head':T((0,-.3,-.90))@R(60),'beak':R(10)}),(10,{'head':R(-8)}),(15,{})])
    act('hit',[(0,pose()),(4,pose(0,0,(1.35,1.3,.38),45,blink=.1)),
               (12,pose(-7,1.8,(.92,.93,1.12),63,tilt=-16)),(20,pose(0,0,(1.08,1.1,.88),18)),(28,pose())])
    act('end',[(0,pose()),(18,pose(-8,.06,(1.1,1.1,.8),12,tilt=-18)),(42,pose(-5,0,(1.1,1.1,.84),4,tilt=12,blink=.23))])
    finish(arm,name,'bird_idle')

def human():
    reset()
    name='chr_zhou'
    g=Geo(name); o=g.oval; link=g.link
    skin='F5A574'; blush='E8895A'; brown='38212A'; hair='291E27'; apron='D9772B'
    tee='F2E3C6'; cuff='FFEFD5'; light='FFF0CE'
    defs=[('root',None,(0,0,0)),('pelvis','root',(0,0,1)),('spine','pelvis',(0,0,7)),
          ('chest','spine',(0,0,19)),('neck','chest',(0,-2,28)),('head','neck',(0,-3,32)),
          ('jaw','head',(0,-14,34))]
    def shirt(p):
        t=min(1,max(0,(p.z-10)/13))
        return {'spine':1-t,'chest':t}
    o((0,0,11),(25,14,19),tee,'chest',20,12,power=.79,blend=shirt)
    o((0,-2.3,26.9),(10,8,5),skin,'neck',14,7)
    o((0,-8.2,7),(18.4,7.3,15.6),apron,'spine',18,10,power=.61,blend=shirt)
    o((0,-15.22,7),(8.4,.68,5.5),'C7662C','spine',12,6,power=.42)
    o((0,-4,40),(15.65,12.7,14.5),skin,'head',24,16,power=.90)
    o((0,-7.85,34.7),(14.18,9.47,8.73),skin,'head',20,10)
    o((0,-16.9,38.3),(3.27,2.6,2.31),'F69562','head',14,8)
    o((0,-17.32,33.23),(1.71,.63,1.69),'682D28','jaw',14,6,power=.76)
    o((0,-17.8,32.75),(1.17,.33,.63),'F78D7F','jaw',14,5)
    o((0,-15.89,7),(4.8,.34,3.84),'FFF1C9','spine',16,8,power=.78)
    o((0,-16.17,7),(2.51,.39,2.44),'FFB72D','spine',14,7)
    o((0,-2.6,49.0),(15.4,12.8,7.80),hair,'head',20,9)
    for j in range(-3,4):
        o((j*3.55,-11.3+.22*j*j,51.3-.26*j*j),(3.4,4.6,5.9-.24*abs(j)),
          ['3E2A2C','33212A','483136'][j%3],'head',11,6,rot=R(14,38 if j<1 else -44))
    for j in range(-2,3):
        o((j*4.20,-6.9+.2*j*j,53.84-.32*j*j),(5.11,5.49,4.52-.12*abs(j)),
          ['452B29','372427'][j%2],'head',12,7,rot=R(12,-23*j))
    o((1.6,-12.74,53.32),(4.2,3.14,6.22),'49302E','head',13,7,rot=R(23,55))
    o((-7.41,-11.68,52.89),(4.11,4.4,4.7),'513630','head',13,7,rot=R(23,-32))
    for j in range(-4,5):
        x=j*1.51
        z=28.43+.059*x*x+(.38 if j%2 else 0)
        y=-7.85-9.47*math.sqrt(max(0,1-(x/14.18)**2-((z-34.7)/8.73)**2))
        link((x,y-.14,z),(x+.13,y-.49,z+.62),.135,'90523D','head',n=5,r=3)
    arms={}
    for i,s in [(-1,'.R'),(1,'.L')]:
        shoulder=V((i*22,0,23.5)); hand=V((i*30,-22,24))
        def elbow_at(A,H,side):
            v=H-A
            l=v.length
            d=v.normalized()
            pole=V((side*.88,.18,-1))
            normal=(pole-d*pole.dot(d)).normalized()
            return (A+H)*.5+normal*math.sqrt(max(0,22.75**2-.25*l*l))
        elbow=elbow_at(shoulder,hand,i)
        arms[s]=(i,shoulder,elbow,hand)
        defs.extend([('brow'+s,'head',(i*5.6,-15.8,45)),('eye'+s,'head',(i*5.7,-15.7,41.3)),
                     ('clavicle'+s,'chest',(i*8,0,23)),('upper_arm'+s,'clavicle'+s,shoulder),
                     ('forearm'+s,'upper_arm'+s,elbow),('hand'+s,'forearm'+s,hand),
                     ('grip'+s,'hand'+s,hand),('thumb'+s,'hand'+s,hand+V((-i*4,0,0)))])
        o((i*14.9,-3.7,38.7),(3.3,2.8,4.36),skin,'head',11,7)
        o((i*15.8,-5.62,38.7),(1.68,1.15,2.62),blush,'head',9,6)
        o((i*5.8,-15.41,41.35),(3.56,1.68,3.45),'FFF7E4','head',14,7,rot=R(0,-i*7,i*15))
        o((i*4.98,-17.02,40.24),(2.23,.76,2.44),'321F24','eye'+s,12,7)
        o((i*5.02-.53,-17.69,41.19),(.69,.29,.74),'FFF8EC','eye'+s,8,5)
        o((i*9.09,-14.45,36.63),(2.67,.48,1.24),'F58B76','head',12,6,rot=R(0,0,i*34))
        link((i*1.73,-16.06,47.20-i*.58),(i*8.37,-14.78,47.55-i*1.11),1.29,brown,'brow'+s,n=10,r=6,power=.74)
        link((i*7.72,-14.86,47.5-i*1.11),(i*10.42,-13.34,46.11-i*.93),.91,brown,'brow'+s,n=8,r=4)
        o((i*13.8,-5.7,45.0),(1.8,4.4,4.63),hair,'head',10,6)
        link((i*10.9,-13.52,16),(i*13.8,-9.45,28),1.83,apron,'chest',extra=.85,n=9,r=5,power=.69)
        o((i*11.1,-15.16,18.6),(1.21,.54,1.22),'FFB854','chest',9,5)
        mid=shoulder.lerp(elbow,.53)
        fore='forearm'+s; up='upper_arm'+s; palm='hand'+s
        link(shoulder,elbow,6.25,skin,up,extra=4,n=12,r=7,power=.81)
        link(shoulder,mid,8.03,tee,up,extra=5.8,n=14,r=7,power=.72)
        link(shoulder.lerp(elbow,.44),shoulder.lerp(elbow,.60),8.22,cuff,up,extra=.65,n=12,r=5,power=.58)
        link(elbow,hand,6.22,skin,fore,extra=4.52,n=14,r=8,power=.82)
        o(hand+V((0,1.25,0)),(5.36,4.72,6.08),skin,palm,12,8,power=.76)
        for j in range(4):
            o(hand+V((i*.49,-2.48,3.93-2.6*j)),(4.6-.20*j,2.22,1.63),
              skin,palm,11,5,rot=R(0,-i*3),power=.80)
        o(hand+V((-i*3.64,-2,1.45)),(2.08,2.38,3.77),skin,'thumb'+s,10,6,rot=R(0,i*26))
    arm=armature(name,defs); g.make(arm)
    # Solve each arm analytically. Bake world-space poles into local channels.
    def pose(f=0,c=0,hit_f=0,hit_c=0,rest=0,breath=0,tier='mid'):
        k={}
        reach=(hit_c+hit_f) if tier=='far' else 0
        lean=-11*c+18*hit_c+4*rest+reach*(22 if hit_c else 33)
        k['spine']=R(lean*.35)
        k['chest']=T((0,-6*reach,breath+1.3*c-rest))@R(lean*.65)
        k['head']=R(-lean*.50+3*f+8*hit_f+5*hit_c-12*reach,-5+3*c+7*f)
        k['jaw']=T((0,0,-.97*c-.34*hit_c))@scale(1,1,1+.43*c)
        world_sp=T((0,0,7))@k['spine']@T((0,0,-7))
        world_ch=world_sp@T((0,0,19))@k['chest']@T((0,0,-19))
        for s,(i,A,E,H) in arms.items():
            fast=i>0
            k['brow'+s]=T((0,0,.92*c+(.78 if fast else -.26)*f))@R(0,i*(7*c-4*f))
            k['eye'+s]=T((-i*.36*hit_c,0,-.39*hit_f))@scale(1,1,1+.17*c-.11*f)
            w=f if fast else c
            h=hit_f if fast else hit_c
            raised=V((26,-6,42) if fast else (-28,-7,48))
            pitch,yaw=(106,-14) if tier!='far' else (106,-11)
            blade_yaw=-50 if tier!='far' else -67
            at=R(pitch,0,yaw) if fast else R(0,90,blade_yaw)
            depth=RANGES['fork' if fast else 'cleaver'][tier]
            contact=V((0,-depth,0))
            contact-=at.to_3x3()@V((0,0,19) if fast else (11,0,15))
            hand=H*(1-w-h)+raised*w+contact*h+V((0,1,-13))*rest+V((0,0,breath))
            orient=R(70*f+pitch*hit_f+45*rest,0,42*f+yaw*hit_f)@R(0,0,69*f) if fast else R(0,-10*c+90*hit_c+53*rest,blade_yaw*hit_c-12*rest)
            # Advance the active shoulder for a long reach. Both arm bones and the tool keep their rest lengths.
            amount=h if tier=='far' else 0
            clav=V((i*8,0,23))
            k['clavicle'+s]=T((0,-3*amount,6*amount))@R(0,0,-i*71*amount)
            parent=world_ch@T(clav)@k['clavicle'+s]@T(-clav)
            a=(parent@(A*S))/S
            elbow=elbow_at(a,hand,i)
            def move(v0,v1,p0,p1):
                q=(p1-p0).rotation_difference(v1-v0)
                return T(v0)@q.to_matrix().to_4x4()@T(-p0)
            upper=move(a,elbow,A,E)
            lower=move(elbow,hand,E,H)
            palm=T(hand)@orient@T(-H)
            assert (hand-a).length<=45.51,(tier,s,h,a,hand,(hand-a).length)
            for bn,p,world,par in [('upper_arm',A,upper,parent),('forearm',E,lower,upper),('hand',H,palm,lower)]:
                k[bn+s]=T(-p)@par.inverted()@world@T(p)
        return k
    def bake(n,samples,loop=False):
        action(arm,n,[(t,pose(**p)) for t,p in samples],loop)
    bake('zhou_idle',[(0,{}),(50,{'breath':.58}),(100,{}),(150,{'breath':-.32}),(200,{})],True)
    for prefix,w,h,duration,strike,back in [('fork','f','hit_f',69,6,21),('cleaver','c','hit_c',130,10,31)]:
        bake(prefix+'_windup',[(round(t*duration),{w:v}) for t,v in [(0,0),(.18,.23),(.38,.62),(.63,.9),(.81,.97),(1,1)]])
        for tier in RANGES[prefix]:
            suffix='' if tier=='mid' else '_'+tier
            bake(prefix+'_strike'+suffix,[(t,{w:1-t/strike,h:t/strike,'tier':tier}) for t in range(strike+1)])
            bake(prefix+'_recover'+suffix,[(round(t*back),{h:v,'tier':tier}) for t,v in [(0,1),(.12,1),(.22,.90),(.46,.6),(.77,.18),(1,0)]])
    action(arm,'zhou_react',[(0,{}),(12,{'head':R(-10,0,-6),'jaw':T((0,0,.34))}),(34,{})])
    bake('zhou_put_away',[(0,{}),(15,{'rest':.10}),(36,{'rest':.78}),(48,{'rest':1}),(68,{'rest':1,'breath':.4})])
    finish(arm,name,'zhou_idle')

def prop(id):
    reset()
    g=Geo(id)
    steel='C8DFEA'; highlight='F4F8FB'
    socket=None
    if id=='prp_cleaver':
        g.box((0,0,-.6),(4.1,3.0,16.8),.82,'864527',segments=2)
        for z in (-7.1,5.7):
            g.oval((0,0,z),(.72,1.69,.72),'FFBC51',n=8,r=4,metal=True)
        g.box((4,0,15),(14,.91,18.6),.39,steel,metal=True,segments=2)
        g.box((10.25,0,15),(1.50,.94,17.9),.16,highlight,metal=True)
        socket=('edge',(11,0,15))
    elif id=='prp_fork':
        g.oval((0,0,-1.35),(1.48,.82,8.8),steel,n=10,r=7,power=.70,metal=True)
        g.box((0,0,6.2),(1.5,.82,8.5),.36,steel,metal=True)
        g.oval((0,0,10.95),(3.54,.73,2.62),steel,n=14,r=7,power=.68,metal=True)
        for x in (-2.82,-.94,.94,2.82):
            g.oval((x,0,15.25),(.56,.41,3.75),highlight,n=8,r=6,power=.65,metal=True)
        socket=('tip',(0,0,19))
    elif id=='food_bread':
        random.seed(203)
        g.oval((0,0,1.75),(2.5,1.8,1.62),lambda p:'BC6A2D' if p.z>2.54 and p.x>.32 else 'FFE0A0',
               n=11,r=7,power=.73,jitter=.13,smooth=True)
        for x,y,z in [(-2,.4,1),(-1,-1,2.56),(1.45,-1.16,1.30)]:
            g.oval((x,y,z),(.85,.79,.87),'F9CE83',n=6,r=4,jitter=.12,smooth=True)
    elif id=='food_cookie':
        g.box((0,0,.72),(4.1,3.98,1.44),.52,'D68B42',segments=2)
        for x,y in [(-.91,.76),(1.07,.59),(.16,-.94)]:
            g.oval((x,y,1.42),(.54,.57,.32),'532F2B',n=8,r=4)
    elif id=='food_rice':
        g.oval((0,0,.85),(.84,2.53,.85),'FFFAE5',n=10,r=6,rot=R(0,0,-32))
        g.oval((.12,-.29,1.61),(.14,1,.10),'FFFFFF',n=5,r=3,rot=R(0,0,-32))
    elif id=='food_cake':
        g.box((0,0,1.65),(4.2,4.2,3.3),.50,'FFD166',segments=2)
        g.box((0,0,3.26),(4.08,4.08,.68),.29,'F4A72F')
        for x,z in [(-.97,1),(.46,2.3),(1.31,1.56)]:
            g.oval((x,-2.09,z),(.24,.08,.20),'EDAA37',n=6,r=4)
    elif id=='food_cheese':
        g.box((0,0,1.7),(4,4,3.4),.30,'FFDA48')
        for x,y in [(-.83,.87),(.72,-.65)]:
            g.oval((x,y,3.39),(.62,.62,.08),'CF7727',n=11,r=4)
    elif id=='food_jam':
        g.oval((0,0,1.95),(2.14,2.14,1.98),'F33458',n=11,r=7)
        g.vertices=[V((v.x*(1-.62*max(0,v.z/.039)**2),v.y*(1-.62*max(0,v.z/.039)**2),v.z*(1+.32*(v.z/.039)**4))) for v in g.vertices]
        g.oval((-.81,-1.45,2.57),(.37,.15,.62),'FFF1D8',n=7,r=4)
    if id.startswith('food_'):
        floor=min(p.z for p in g.vertices)
        for v in g.vertices: v.z-=floor
    ob=g.make(alpha=.84 if id=='food_jam' else 1)
    if socket:
        node=bpy.data.objects.new(socket[0],None)
        bpy.context.collection.objects.link(node); node.parent=ob
        node.location=V(socket[1])*S; node.empty_display_size=.012
    save(id)

PROPS=['prp_cleaver','prp_fork','food_bread','food_cookie','food_rice','food_cake','food_cheese','food_jam']
RANGES={'fork':{'near':26,'mid':47,'far':70},'cleaver':{'near':26,'mid':42,'far':69}}
if __name__=='__main__':
    if '--zhou-only' in sys.argv:
        old=json.loads((BASE/'anim'/'cast.json').read_text(encoding='utf8'))
        TIMING.update({k:v for k,v in old['clips'].items() if k.startswith('bird_')})
    else:
        bird()
        for id in PROPS: prop(id)
    human()
    spec={'version':'0.3','unitsPerMeter':100,'strikeDepthCm':RANGES,'attachments':{
        'prp_cleaver':{'joint':'grip.R','contact':'edge','sampleTargetCm':[0,0,42]},
        'prp_fork':{'joint':'grip.L','contact':'tip','sampleTargetCm':[0,0,47]}},
        'attacks':{'fork':{'windupTotal':[.75,.68,.62,.55],'strike':.06,'anchor':[64,0],'radius':7},
                   'cleaver':{'windupTotal':[1.4,1.3,1.2,1.1],'strike':.10,'radius':28}},
        'jump':{'clips':['bird_jump_up','bird_air','bird_land'],'fastImmuneSeconds':[.05,.30]},
        'foodModels':{'crumb':'food_bread','biscuit':'food_cookie','rice':'food_rice',
                      'golden':'food_cake','cheese':'food_cheese','jam':'food_jam'},
        'clips':TIMING}
    (BASE/'anim'/'cast.json').write_text(json.dumps(spec,indent=2)+'\n',encoding='utf8')
