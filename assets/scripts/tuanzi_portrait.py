"""Render the hero preview with Blender -b -P assets/scripts/tuanzi_portrait.py"""
import bpy
from mathutils import Vector as V,Matrix as M
from math import radians
from pathlib import Path
BASE=Path(__file__).resolve().parents[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
s=bpy.context.scene
s.render.engine='CYCLES'
s.cycles.use_denoising=True; s.cycles.max_bounces=3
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
add_light((-3,-4,4),340,(1,.86,.73),3.25)
add_light((3,-2,1.5),155,(.8,.92,1),3.2)
add_light((-1,1.2,2.9),295,(1,.82,.64),2.4)
def append(name):
    d='rigged' if name.startswith('chr_') else 'models'
    with bpy.data.libraries.load(str(BASE/d/(name+'_v002.blend'))) as (data,target):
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
    mesh.hide_render=True; a.hide_render=True
s.render.resolution_x=s.render.resolution_y=960
s.cycles.samples=18
s.world.node_tree.nodes['Background'].inputs['Strength'].default_value=.41
cam.location=(0,-8,1.6)
cam.rotation_euler=(V((0,0,.02))-cam.location).to_track_quat('-Z','Y').to_euler()
cam.data.ortho_scale=2.22
bpy.ops.mesh.primitive_plane_add(size=45,location=(0,0,-.776))
floor=bpy.context.object; m=bpy.data.materials.new('petal'); m.use_nodes=True
m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value=(.72,.38,.25,1)
floor.data.materials.append(m)
pose('chr_tuanzi','bird_idle',50,0,-.766,14.7,0,13)
def glint(x,y,z,r):
    mesh=bpy.data.meshes.new('pin')
    verts=[(0,0,1),(.16,0,.19),(.78,0,0),(.16,0,-.19),(0,0,-1),(-.16,0,-.19),(-.78,0,0),(-.16,0,.19)]
    mesh.from_pydata(verts,[],[tuple(range(8))])
    ob=bpy.data.objects.new('spark',mesh); s.collection.objects.link(ob)
    ob.location=(x,y,z); ob.scale=(r,r,r)
    mat=bpy.data.materials.new('gold');mat.use_nodes=True
    e=mat.node_tree.nodes.new('ShaderNodeEmission');e.inputs['Color'].default_value=(1,.72,.32,1)
    e.inputs['Strength'].default_value=3.7
    mat.node_tree.links.new(e.outputs[0],mat.node_tree.nodes['Material Output'].inputs[0])
    mesh.materials.append(mat)
glint(-.81,0,.46,.114)
glint(-.69,0,.62,.046)
glint(.78,0,.2,.065)
glint(.87,0,.38,.113)
s.render.filepath=str(BASE/'concept'/'tuanzi_3d.png')
bpy.ops.render.render(write_still=True)



