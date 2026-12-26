"""Build color-matched dinner scene for the MVP. Blender 4.2 LTS."""
import sys, math, json, random
from pathlib import Path
sys.dont_write_bytecode=True
sys.path.insert(0,str(Path(__file__).resolve().parent))
from build_cast import bpy, BASE, OUT, S, Geo, V, R, sin, cos, pi, linear, reset
reset()
limits={'table':400,'mat':200,'plate':600,'glass':300,'napkin':120,'salt':200,'kitchen':2000}
report={}
cream='FFF1CF'
jade='2D7975'
gold='ECB365'
def finish(g,loc=(0,0,0)):
    name=g.name
    ob=g.make()
    ob.location=V(loc)*S
    ob.data.calc_loop_triangles()
    tris=len(ob.data.loop_triangles)
    report[name]={'triangles':tris,'centerCm':[loc[0],loc[2],-loc[1]]}
    print('PART',name,tris,flush=True)
    assert tris<=limits[name[4:]],name
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    bpy.context.view_layer.objects.active=ob
    bpy.ops.export_scene.gltf(filepath=str(OUT/(name+'.glb')),export_format='GLB',
        use_selection=True,export_vertex_color='ACTIVE',export_animations=False)
    return ob

def lathe(g,profile,n=14,center=(0,0,0),squash=1):
    v=[];f=[]
    for k,(r,h,col) in enumerate(profile):
        for j in range(n):
            a=j*2*pi/n
            v.append(V(center)+V((r*cos(a),r*sin(a)*squash,h)))
            if k:
                i=(k-1)*n; b=(j+1)%n
                f.append((i+j,i+b,i+b+n,i+j+n))
    f.extend([tuple(reversed(range(n))),tuple(range(len(v)-n,len(v)))])
    g.piece(v,f,cream)
    g.tint[-len(v):]=[linear(row[2]) for row in profile for _ in range(n)]

def slab(g,loc,dims,col):
    x,y,z=loc;a,b,c=[k/2 for k in dims]
    g.piece([(x+i*a,y+j*b,z+k*c) for k in (-1,1) for i,j in [(-1,-1),(1,-1),(1,1),(-1,1)]],
            [(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],col,smooth=False)

def frame(g,cx,cy,profiles,n=4):
    rings=[]
    for w,d,r,z,col in profiles:
        pts=[]
        for side,(u,v) in enumerate(((1,1),(-1,1),(-1,-1),(1,-1))):
            for j in range(n+1):
                a=(side+j/n)*pi/2
                pts.append((cx+u*(w-r)+r*cos(a),cy+v*(d-r)+r*sin(a),z))
        rings.append(pts)
    count=len(pts)
    for outer,inner,p in zip(rings,rings[1:],profiles):
        g.piece(outer+inner,[(i,(i+1)%count,(i+1)%count+count,i+count) for i in range(count)],p[-1],smooth=False)

g=Geo('env_table')
g.box((0,-3,-2.52),(136,130,5),1.26,'A96943')
slab(g,(0,-3,-25),(135,128,42),'17383A')
# Subtle grain in a vertex-color grid to keep the play surface unobstructed.
pts=[];faces=[];colors=[]
rng=random.Random(102)
for j in range(24):
    shade=rng.choice(['D8A674','DBAD7A','D7A370','DCA878'])
    for k in range(5):
        y=-66+j*126/23+(.89*sin(k*1.8+.69*j) if 0<j<23 else 0)
        pts.append(((k-2)*33,y,0));colors.append(linear(shade))
        if k and j:
            i=len(pts)-1;faces.append((i-6,i-5,i,i-1))
g.piece(pts,faces,cream);g.tint[-len(pts):]=colors
frame(g,0,-3,[(69,66,4,-3,'215153'),(69,66,4,.22,jade),(68,65,3,1.1,gold),(67.4,64.4,2.8,1.1,jade),(65.6,62.6,1.5,-.03,jade)],3)
finish(g)
g=Geo('env_mat')
frame(g,0,1,[(44.2,45.2,3.8,.025,'215C5A'),(43.6,44.6,3.2,.085,'73A99A'),(43.28,44.28,2.88,.085,'347874'),(40.82,41.82,.42,.085,'2E6762'),(40.2,41.2,.20,.02,jade)])
finish(g)
g=Geo('env_plate')
lathe(g,[(6.1,0,'759E99'),(9.5,1.16,'EAD9AD'),(9.7,1.8,cream),(9.25,2.03,cream),
         (8.94,1.94,jade),(8.68,1.91,cream),(7.11,1.06,'FAE8CA'),(6.41,.87,'E8C59F')],20,squash=.86)
g.oval((-.7,0,2.29),(5.9,4.16,1.54),'9E502C',n=12,r=6,rot=R(0,0,15),power=.74)
for x in [-2.6,-.3,2.1]:
    g.link((x-1,-2.44,3.57),(x+1,2.34,3.58),.25,'643528',n=6,r=3)
for i in range(2):
    g.oval((4.7+i,1.7-i*1.4,1.86),(1.38,.86,.74),['83A746','659138'][i],n=7,r=4)
finish(g,(-54.5,46.4,0))
g=Geo('env_glass')
lathe(g,[(3.1,0,'6DBFC8'),(3.4,.95,cream),(3.5,1.5,'7ABAC4'),(3.88,9.9,'84D9E0'),
         (4,10,'E1F4EA'),(4.31,14,'6EA9B1'),(4.38,14.53,cream),(4.01,14.5,'E9FFF7'),(3.63,10.23,'8DCCCF')],14)
g.link((-2.4,-2.84,3.2),(-2.61,-3.54,13.54),.29,'F5FFF5',n=6,r=3)
finish(g,(50.6,44.1,0))
g=Geo('env_napkin')
g.box((0,0,.52),(13,9,1),.38,'D89772',rot=R(0,0,14))
g.box((-.5,.11,1.44),(13,9,.92),.4,'FFE7BB',rot=R(0,0,7))
for x in [-5,-4.32]:
    g.piece([(x+dx-y*.123,y,1.91) for dx,y in [(0,-4.34),(.29,-4.34),(.29,4.2),(0,4.2)]],[(0,1,2,3)],'D58159')
finish(g,(-48,-48.6,0))
g=Geo('env_salt')
lathe(g,[(2.67,0,'E9C695'),(3.2,.56,cream),(3.09,7.24,'FFF6D5'),(2.38,8.2,'FFF1DB'),
         (2.55,8.39,'427D7A'),(2.73,9.57,jade),(2.48,10.4,'679F98'),(1.81,10.64,'92C0AC')],10)
for x,y in [(-.67,-.33),(.67,-.33),(0,.84)]:
    g.piece([(x+.27*cos(i*pi/3),y+.27*sin(i*pi/3),10.66) for i in range(6)],[tuple(range(6))],'203C39')
finish(g,(47,-47,0))
g=Geo('env_kitchen')
slab(g,(0,128,13),(400,3,230),'254C50')
slab(g,(0,95,-32),(350,95,3),'1B3538')
slab(g,(0,110,-7),(270,27,54),'20494C')
g.box((0,106,21),(255,35,4),1.4,'AC7047')
for i in range(-3,4):
    x=i*22
    g.box((x,95.4,6),(21,2.4,25),.96,'397575')
    g.oval((x,93,13),(1.45,1.05,1.45),gold,n=6,r=4)
slab(g,(-10,118,53),(117,14,51),'264749')
for i in [-2,-1,0,1]:
    x=i*22-9
    g.box((x,109,54),(21,4,43),1.44,'34635E')
    slab(g,(x,106.7,54),(16,.9,38),'366D63')
    g.oval((x+5,105,40),(1.18,.8,1.3),gold,n=6,r=3)
# The window and suspended petal lamp stay behind Zhou.
slab(g,(39,105,51),(44,2,47),'1B4665')
for x in (17,39,61): slab(g,(x,103,51),(2.4,3,48),'B27A4B')
for h in (28,52,74): slab(g,(39,103,h),(46,3,2.3),'B27A4B')
# A crescent silhouette cut directly into the night sky.
moon=[]
for j in range(15):
    a=pi*(.5+j/14)
    for width in (5.1,1.35):
        u,v=width*cos(a),5.6*sin(a)
        moon.append((47+u*.86-v*.51,103.7,40+u*.51+v*.86))
g.piece(moon[1:-1],[(0,1,2)]+[(i,i+2,i+3,i+1) for i in range(1,25,2)]+[(25,27,26)],'FFE7A0',smooth=False)
def star(x,y,z,r):
    pts=[(x+r*(.55 if i%2 else 1)*sin(i*pi/5),y,z+r*(.55 if i%2 else 1)*cos(i*pi/5)) for i in range(10)]
    g.piece([(x,y-.55,z)]+pts,[(0,1+(j+1)%10,1+j) for j in range(10)],'FFDB79',smooth=False)
for x,z in [(22,66),(29,58),(35,68),(52,46),(54,38),(57,57)]:
    star(x,103,z,1.18)
slab(g,(-20,89,80),(.67,.67,47),'CFA064')
lathe(g,[(7,0,'FFE598'),(7,.86,'F0AE51'),(5.5,5,'DE834C'),(2.4,8,'FFD677')],12,(-20,89,58))
star(-20,84,55,5)
for j,col in enumerate(['EC9865','86B29B','D3A854']):
    x=-49+j*9
    lathe(g,[(3,0,col),(3.52,1,col),(3.3,7+j*1.66,col),(2.7,8+j*1.66,'EED598'),(2.8,9+j*1.66,'654437')],8,(x,97,23))
finish(g)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.wm.save_as_mainfile(filepath=str(BASE/'models'/'env_dinner_v001.blend'),compress=True)
bpy.ops.export_scene.gltf(filepath=str(OUT/'env_dinner.glb'),export_format='GLB',export_vertex_color='ACTIVE',export_animations=False)
(BASE/'anim'/'environment.json').write_text(json.dumps(report,indent=2)+'\n',encoding='utf8')
print('ENV',report)

