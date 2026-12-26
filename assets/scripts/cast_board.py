"""Render key poses from the skinned sources. Blender -b -P assets/scripts/cast_board.py"""
import bpy
import sys
from mathutils import Vector as V,Matrix as M
from math import radians
from pathlib import Path
BASE=Path(__file__).resolve().parents[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
s=bpy.context.scene
s.render.engine='CYCLES'
s.cycles.samples=10; s.cycles.use_denoising=True; s.cycles.max_bounces=3
s.render.resolution_x=1680; s.render.resolution_y=1960
s.render.resolution_percentage=100
s.view_settings.view_transform='AgX'
s.view_settings.look='AgX - Medium High Contrast'
s.world=bpy.data.worlds.new('Night'); s.world.use_nodes=True
s.world.node_tree.nodes['Background'].inputs['Color'].default_value=(.34,.48,.61,1)
s.world.node_tree.nodes['Background'].inputs['Strength'].default_value=.74
s.render.fps=100
bpy.ops.object.camera_add(location=(0,-9,0),rotation=(radians(90),0,0))
cam=bpy.context.object
cam.data.type='ORTHO';cam.data.ortho_scale=3.50
s.camera=cam
def add_light(loc,power,color,size):
    bpy.ops.object.light_add(type='AREA',location=loc)
    lamp=bpy.context.object
    lamp.data.energy=power; lamp.data.shape='DISK'; lamp.data.size=size
    lamp.data.color=color; lamp.rotation_euler=(-V(loc)).to_track_quat('-Z','Y').to_euler()
add_light((-3,-4,4),495,(1,.84,.67),3.25)
add_light((3,-2,1.5),215,(.8,.92,1),3.2)
add_light((-1,1.2,2.9),350,(1,.78,.55),2.4)
def bar(x,z,w,h,color):
    bpy.ops.mesh.primitive_cube_add(size=1,location=(x,1,z))
    plane=bpy.context.object; plane.dimensions=(w,.01,h)
    mat=bpy.data.materials.new('panel');mat.use_nodes=True
    bs=mat.node_tree.nodes['Principled BSDF'];bs.inputs['Base Color'].default_value=(*color,1)
    plane.data.materials.append(mat)
bar(0,.91,3.5,1.7,(.011,.046,.052))
bar(0,-.515,3.5,1.15,(.64,.52,.374))
bar(0,-1.45,3.5,.72,(.013,.073,.087))
def label(x,z,word,size=.045,dark=False):
    bpy.ops.object.text_add(location=(x,-1.0,z),rotation=(radians(90),0,0))
    ob=bpy.context.object; ob.data.body=word; ob.data.align_x='CENTER'; ob.data.size=size
    ob.data.space_character=1.12
    mat=bpy.data.materials.new('ink');mat.use_nodes=True
    e=mat.node_tree.nodes.new('ShaderNodeEmission');e.inputs['Color'].default_value=(.012,.043,.043,1) if dark else (1,.79,.5,1)
    e.inputs['Strength'].default_value=2
    mat.node_tree.links.new(e.outputs[0],mat.node_tree.nodes['Material Output'].inputs[0])
    ob.data.materials.append(mat)
def append(name):
    d='rigged' if name.startswith('chr_') else 'models'
    rev='v003' if name=='chr_zhou' else 'v002'
    with bpy.data.libraries.load(str(BASE/d/(name+'_'+rev+'.blend'))) as (data,target):
        target.objects=[name]
        target.actions=list(data.actions)
    mesh=target.objects[0]; s.collection.objects.link(mesh)
    if mesh.parent:s.collection.objects.link(mesh.parent)
    return mesh,target.actions
def turn(ax,az):
    return M.Rotation(radians(ax),4,'X')@M.Rotation(radians(az),4,'Z')
def pose(name,clip,f,x,z,zoom,ax,az,tools=False):
    mesh,actions=append(name)
    a=mesh.parent
    a.animation_data.action=next(i for i in actions if i.name.split('.')[0]==clip)
    s.frame_set(f)
    # Snapshot evaluated deform mesh before resetting the clock for the next pose.
    dg=bpy.context.evaluated_depsgraph_get()
    q=bpy.data.meshes.new_from_object(mesh.evaluated_get(dg),depsgraph=dg)
    ob=bpy.data.objects.new(clip,q);s.collection.objects.link(ob)
    base=M.Translation((x,0,z))@turn(ax,az)@M.Scale(zoom,4)
    ob.matrix_world=base
    if tools:
        for prop,bone in [('prp_cleaver','grip.R'),('prp_fork','grip.L')]:
            matrix=a.pose.bones[bone].matrix.copy()
            obj,_=append(prop)
            obj.matrix_world=base@matrix@turn(-90,0)
    mesh.hide_render=True; a.hide_render=True
if '--small' in sys.argv:
    s.render.resolution_x=320
    s.render.resolution_y=64
    cam.data.ortho_scale=3.1
    for j,(clip,frame) in enumerate([('idle',50),('run',0),('dash',7),('air',6),('hit',4)]):
        pose('chr_tuanzi','bird_'+clip,frame,(j-2)*.6,-.18-(.11 if j==3 else 0),3.55,26,30)
    s.render.filepath=str(BASE/'concept'/'tuanzi_320.png')
    bpy.ops.render.render(write_still=True)
    sys.exit(0)
for j,(clip,f,ax,az) in enumerate([('zhou_idle',0,7,0),('cleaver_windup',130,6,0),('fork_windup',69,8,0),
        ('zhou_put_away',48,12,0),('cleaver_strike',10,23,-20),('fork_strike',6,24,23)]):
    x=(j%3-1)*.98; z=1.07-(j//3)*.77
    pose('chr_zhou',clip,f,x,z+.03*(j//3),.88 if j<3 else .82,ax,az,True)
    label(x,z-.174,clip.upper().replace('_','  /  '),.041)
for j,(clip,f) in enumerate([('idle',50),('run',0),('dash',7),('jump_up',3),('air',6),('land',2),('peck',5),('hit',4),('end',42),('air',12)]):
    x=(j%5-2)*.589;z=-.407-(j//5)*.558
    pose('chr_tuanzi','bird_'+clip,f,x,z-(.145 if clip=='air' else 0),3.35 if clip in ("air","hit") else 3.66,6 if clip in ("run","idle") else 14,(-30 if j in (0,4,7,8,9) else 58))
    label(x,z-.081,('AIR  /  UP' if j==4 else 'AIR  /  APEX' if j==9 else clip.upper().replace('_','  ')),.042,True)
for j,name in enumerate(['bread','cookie','rice','cake','cheese','jam']):
    x=(j-2.5)*.49
    ob,_=append('food_'+name)
    ob.matrix_world=M.Translation((x,0,-1.519))@turn(29,-28 if name!='rice' else 76)@M.Scale(6.8,4)
    label(x,-1.656,name.upper(),.04)
s.render.filepath=str(BASE/'concept'/'cast_board.png')
bpy.ops.render.render(write_still=True)



