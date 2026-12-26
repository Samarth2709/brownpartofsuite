"""Drape one garment over a body in Blender. Called by wear.py.

  blender -b -P scripts/people/cloth.py -- IN.npz OUT.npz

The input is a coarse garment already placed on the body. It is subdivided,
given a little extra cloth, and left to fall. The result keeps its texture
coordinates and gains a turned hem, so no opening is paper thin.
"""
import json,sys
import bpy,bmesh
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

src,out=sys.argv[sys.argv.index('--')+1:][:2]
D=np.load(src);o=json.loads(str(D['options']))
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
# The figure is Y up. Blender's gravity is turned to match instead.
scene.gravity=(0,-9.81*o.get('gravity',1),0)

def mesh(name,V,faces):
    m=bpy.data.meshes.new(name);m.from_pydata([tuple(map(float,v)) for v in V],[],faces);m.update()
    ob=bpy.data.objects.new(name,m);scene.collection.objects.link(ob);return ob
def apply(ob,name):
    bpy.context.view_layer.objects.active=ob
    bpy.ops.object.modifier_apply(modifier=name)

body_V=D['body'];body_F=D['bodyFaces'].tolist()
body=mesh('body',body_V,body_F)
tree=BVHTree.FromPolygons([Vector(v) for v in body_V],body_F)
# Fall onto one smooth, closed shape: the body, whatever is worn beneath, and
# no narrow creases for the cloth to be pinched in.
solid=mesh('solid',body_V,body_F)
if len(D['under']):
    lower=mesh('under',D['under'],D['underFaces'].tolist())
    t=lower.modifiers.new('t','SOLIDIFY');t.thickness=.012;t.offset=-1;apply(lower,'t')
    bpy.ops.object.select_all(action='DESELECT');lower.select_set(True);solid.select_set(True);bpy.context.view_layer.objects.active=solid
    bpy.ops.object.join()
r=solid.modifiers.new('r','REMESH');r.mode='VOXEL';r.voxel_size=o.get('voxel',.007);apply(solid,'r')
r=solid.modifiers.new('s','LAPLACIANSMOOTH');r.iterations=2;r.lambda_factor=.6;apply(solid,'s')
solid.data.update();tree=BVHTree.FromObject(solid,bpy.context.evaluated_depsgraph_get())

sizes=D['faceSizes'];flat=D['faces'];at=np.concatenate([[0],np.cumsum(sizes)])
faces=[flat[a:b].tolist() for a,b in zip(at[:-1],at[1:])]
ob=mesh('cloth',D['V'],faces)
uv=ob.data.uv_layers.new(name='uv');uv.data.foreach_set('uv',D['uv'].astype(np.float32).reshape(-1))
for p in ob.data.polygons:p.use_smooth=True
if o.get('levels',1):
    s=ob.modifiers.new('s','SUBSURF');s.levels=s.render_levels=o['levels'];s.uv_smooth='PRESERVE_BOUNDARIES'
    s.boundary_smooth='PRESERVE_CORNERS'
    apply(ob,'s')

def co(m):
    a=np.empty(3*len(m.vertices),np.float32);m.vertices.foreach_get('co',a);return a.reshape(-1,3).astype(float)
def put(m,V):m.vertices.foreach_set('co',V.astype(np.float32).reshape(-1));m.update()
def edges(m):
    a=np.empty(2*len(m.edges),np.int32);m.edges.foreach_get('vertices',a);return a.reshape(-1,2)
def rim(m):
    n=np.zeros(len(m.edges),int);lo=np.empty(len(m.loops),np.int32);m.loops.foreach_get('edge_index',lo);np.add.at(n,lo,1)
    return edges(m)[n==1]
def smooth(V,E,k,amount=.5,free=None):
    n=len(V);count=np.zeros(n);np.add.at(count,E[:,0],1);np.add.at(count,E[:,1],1)
    for _ in range(k):
        S=np.zeros_like(V);np.add.at(S,E[:,0],V[E[:,1]]);np.add.at(S,E[:,1],V[E[:,0]])
        d=S/count[:,None]-V
        if free is not None:d*=free[:,None]
        V=V+amount*d
    return V
def clear(V,gap):
    """Move anything inside the body, or closer than the gap, straight out."""
    V=V.copy()
    for i,v in enumerate(V):
        p,n,_,dist=tree.find_nearest(Vector(v))
        if p is None:continue
        h=(Vector(v)-p).dot(n);g=gap[i] if hasattr(gap,'__len__') else gap
        if h<g:V[i]=np.array(p+n*max(h,g) if h>-.0 or dist<.06 else v)
    return V

m=ob.data;V=co(m);E=edges(m);R=rim(m)
# Each new vertex belongs to the limb of the coarse vertex it came from.
# Layers can touch, so the search stays within one connected piece.
def pieces(n,E):
    l=np.arange(n)
    while True:
        a=np.minimum(l[E[:,0]],l[E[:,1]]);q=l.copy();np.minimum.at(q,E[:,0],a);np.minimum.at(q,E[:,1],a);q=q[q]
        if (q==l).all():return l
        l=q
def trees(ids):
    t=KDTree(len(ids))
    for i in ids:t.insert(Vector(D['V'][i]),int(i))
    t.balance();return t
coarse=pieces(len(D['V']),np.array([(a,b) for f in faces for a,b in zip(f,f[1:]+f[:1])]));fine=pieces(len(V),E)
whole=trees(range(len(D['V'])));parent=np.zeros(len(V),int);own={c:trees(np.nonzero(coarse==c)[0]) for c in np.unique(coarse)}
for c in np.unique(fine):
    ids=np.nonzero(fine==c)[0];votes=[coarse[whole.find(Vector(V[i]))[1]] for i in ids]
    k=max(set(votes),key=votes.count)
    for i in ids:parent[i]=own[k].find(Vector(V[i]))[1]
edge=np.zeros(len(V),bool);edge[R]=True
free=np.where(edge,0,1.) if len(R) else np.ones(len(V))
if o.get('presmooth'):V=smooth(V,E,o['presmooth'],.5,free)
if o.get('ease'):
    # Extra room between body and cloth before it falls.
    normals=np.array([v.normal[:] for v in m.vertices]);V=V+normals*o['ease']
if o.get('longer'):
    # Let the body of it down, below the chest and between the arms.
    top,low=V[:,1].max(),V[:,1].min();t=np.clip((top-.3*(top-low)-V[:,1])/(.7*(top-low)),0,1)
    V[:,1]-=o['longer']*t*(np.abs(V[:,0])<.3)
if o.get('flare'):
    # Start the tail well clear of the hips so it slides down over them.
    top,low=V[:,1].max(),V[:,1].min();t=np.clip(1-(V[:,1]-low)/(.45*(top-low)),0,1);c=V[V[:,1]<low+.2].mean(0)
    d=V-c;d[:,1]=0;d/=np.linalg.norm(d,axis=1,keepdims=True)+1e-9;V+=d*(o['flare']*t)[:,None]
V=clear(V,.004)
V=clear(smooth(V,E,2,.5,free),.005)
put(m,V)
start=V.copy()

if o.get('frames',60):
    height=V[:,1]
    g=ob.vertex_groups.new(name='pin')
    # Bands held in place, measured down from the top or up from the foot.
    for side,a,b,w in o.get('pin',[]):
        d=height.max()-height if side=='top' else height-height.min()
        for i in np.nonzero((d>=a)&(d<=b))[0]:g.add([int(i)],w,'REPLACE')
    if D['held'].size and D['held'].any():
        for i in np.nonzero(D['held'][parent]>0)[0]:g.add([int(i)],1,'REPLACE')
    for q,thick in((solid,o.get('gap',.004)),):
        c=q.modifiers.new('c','COLLISION');q.collision.thickness_outer=thick;q.collision.thickness_inner=.02
        q.collision.cloth_friction=o.get('friction',1)
    c=ob.modifiers.new('cloth','CLOTH');s=c.settings
    s.quality=o.get('quality',8);s.mass=o.get('mass',.25)
    s.tension_stiffness=s.compression_stiffness=o.get('stiff',18);s.shear_stiffness=o.get('shear',8)
    s.bending_stiffness=o.get('bend',.6);s.bending_damping=.5;s.air_damping=1.5
    s.tension_damping=s.compression_damping=s.shear_damping=8
    s.shrink_min=-o.get('extra',.02)
    if o.get('pin') or D['held'].any():s.vertex_group_mass='pin';s.pin_stiffness=o.get('hold',1)
    k=c.collision_settings;k.distance_min=.003;k.collision_quality=4;k.use_self_collision=bool(o.get('self',False));k.self_distance_min=.003;k.impulse_clamp=o.get('clamp',4)
    n=o.get('frames',60);c.point_cache.frame_start=1;c.point_cache.frame_end=n;scene.frame_end=n
    for f in range(1,n+1):scene.frame_set(f)
    ev=ob.evaluated_get(bpy.context.evaluated_depsgraph_get());V=co(ev.to_mesh())
    print('moved',np.abs(V-start).max(0).round(3),'height',V[:,1].min().round(3),V[:,1].max().round(3))
    assert np.isfinite(V).all() and np.abs(V-start).max()<.4,'the cloth blew up'
    ob.modifiers.remove(c)
V=smooth(V,E,o.get('settle',2),.4,np.where(edge,.35,1.))
V=clear(V,o.get('gap',.004)*.8);put(m,V)

def soled(ob,k):
    """Cut a rubber sole, and perhaps a toe cap, from a plain shoe."""
    bm=bmesh.new();bm.from_mesh(ob.data);bm.normal_update();mark=bm.verts.layers.int.new('mark');src=bm.verts.layers.int.new('from')
    for v in bm.verts:v[src]=int(parent[v.index])
    low=min(v.co.y for v in bm.verts);up=Vector((0,1,k.get('rake',.05))).normalized();at=Vector((0,low+k['y'],.08))
    def cut(co,no,keep):
        g=[f for f in bm.faces if keep(f.calc_center_median())];g+=list({e for f in g for e in f.edges})+list({v for f in g for v in f.verts})
        r=bmesh.ops.bisect_plane(bm,geom=g,dist=1e-5,plane_co=co,plane_no=no)
        e=[x for x in r['geom_cut'] if isinstance(x,bmesh.types.BMEdge)];bmesh.ops.split_edges(bm,edges=e);bm.normal_update()
    cut(at,up,lambda c:c.y<low+.07)
    # The rubber is the piece whose faces lie under the cut.
    rubber=[f for f in bm.faces if (f.calc_center_median()-at).dot(up)<0];rv={v for f in rubber for v in f.verts};flatn={}
    for v in rv:
        n=Vector((v.normal.x,0,v.normal.z));flatn[v]=n.normalized() if n.length>.35 else Vector((0,0,0))
    for v in rv:v[mark]=1;v.co+=flatn[v]*k['out']
    edge_=[e for e in bm.edges if e.is_boundary and all(v in rv for v in e.verts)]
    new=bmesh.ops.extrude_edge_only(bm,edges=edge_)['geom'];lay=bm.loops.layers.uv[0]
    for v in new:
        if isinstance(v,bmesh.types.BMVert):
            o_=min(rv,key=lambda q:(q.co-v.co).length_squared) if False else None
            near=[e.other_vert(v) for e in v.link_edges if e.other_vert(v) in rv]
            if near:v.co-=flatn[near[0]]*(k['out']+.004);v[mark]=1;v[src]=near[0][src]
    for f in new:
        if isinstance(f,bmesh.types.BMFace):f.smooth=True
    if k.get('cap'):
        for side in(-1,1):
            vs=[v.co for v in bm.verts if v.co.x*side>0 and v.co.y<low+.08];z=sorted(c.z for c in vs);a=[c for c in vs if c.z<z[len(z)//6]];b=[c for c in vs if c.z>z[-len(z)//6]]
            mean=lambda q:sum(q,Vector())/len(q);d=mean(b)-mean(a);d.y=0;d.normalize();tip=max(c.dot(d) for c in vs)
            no=(d+Vector((0,.35,0))).normalized();co=d*(tip-k['cap'])+Vector((0,low+.045,0))
            cut(co,no,lambda c:c.x*side>0 and c.y<low+.09 and (c-at).dot(up)>0)
            for f in bm.faces:
                c=f.calc_center_median()
                if c.x*side>0 and c.y<low+.09 and (c-at).dot(up)>0 and (c-co).dot(no)>0:
                    for v in f.verts:
                        if not v[mark]:v[mark]=2
        for v in bm.verts:
            if v[mark]==2:v.co+=v.normal*.0009;v[mark]=1
    for v in bm.verts:
        if v[src]<0 or v[src]>=len(D['V']):v[src]=0
    # New vertices on the cut take a neighbour's place in the coarse shoe.
    tree_=KDTree(len(D['V']))
    for i,v in enumerate(D['V']):tree_.insert(Vector(v),i)
    tree_.balance();bm.verts.index_update()
    m2=np.array([v[mark] for v in bm.verts],np.uint8);p2=np.array([tree_.find(v.co)[1] for v in bm.verts])
    bm.to_mesh(ob.data);bm.free();return m2,p2
two=np.zeros(len(parent),np.uint8)
if o.get('sole'):two,parent=soled(ob,o['sole'])

# Turn the hem: a strip of lining behind every open edge.
def lining(ob,rings,thick):
    bm=bmesh.new();bm.from_mesh(ob.data);bm.normal_update();layer=bm.loops.layers.uv[0]
    tag=bm.verts.layers.int.new('lining')
    border=[e for e in bm.edges if e.is_boundary]
    near={v:0 for e in border for v in e.verts};wave=list(near)
    for k in range(1,rings+1):
        wave=[e.other_vert(v) for v in wave for e in v.link_edges if e.other_vert(v) not in near]
        for v in wave:near.setdefault(v,k)
    todo=[f for f in bm.faces if all(v in near for v in f.verts)]
    copy={}
    for v in {v for f in todo for v in f.verts}:
        c=bm.verts.new(v.co-v.normal*thick);c[tag]=1;copy[v]=c
    for f in todo:
        q=bm.faces.new([copy[v] for v in reversed(f.verts)]);q.smooth=True
        for l,s in zip(q.loops,reversed(f.loops[:])):l[layer].uv=s[layer].uv
    for e in border:
        l=e.link_loops[0];a,b=l.vert,l.link_loop_next.vert
        if a not in copy or b not in copy:continue
        q=bm.faces.new([b,a,copy[a],copy[b]]);q.smooth=True
        ua,ub=l[layer].uv.copy(),l.link_loop_next[layer].uv.copy()
        for k,u in zip(q.loops,(ub,ua,ua,ub)):k[layer].uv=u
    bm.verts.index_update()
    mark=np.array([v[tag] for v in bm.verts],np.uint8)
    bm.to_mesh(ob.data);bm.free();return mark
mark=lining(ob,o.get('lining',3),o.get('thick',.0025)) if o.get('lining',3) else np.zeros(len(ob.data.vertices),np.uint8)

m=ob.data;V=co(m)
bmt=bmesh.new();bmt.from_mesh(m);bmesh.ops.triangulate(bmt,faces=bmt.faces[:],quad_method='SHORT_EDGE',ngon_method='BEAUTY');bmt.to_mesh(m);bmt.free()
T=np.empty(3*len(m.polygons),np.int32);m.loops.foreach_get('vertex_index',T)
U=np.empty(2*len(m.loops),np.float32);m.uv_layers[0].data.foreach_get('uv',U)

# Skin well inside the cloth is never seen. A ray from the skin finds the
# cloth over it, and a few rows next to each opening stay.
cover=BVHTree.FromPolygons([Vector(v) for v in V],T.reshape(-1,3).tolist())
N=np.array([v.normal[:] for v in body.data.vertices]);hid=np.zeros(len(body_V),np.uint8)
for i,(v,n) in enumerate(zip(body_V,N)):
    a=Vector(v);d=Vector(n)
    if cover.ray_cast(a+d*.0005,d,o.get('reach',.09))[0] is not None:hid[i]=1
be=np.array([e.vertices[:] for e in body.data.edges])
for _ in range(o.get('erode',2)):
    drop=hid.copy();drop[be[hid[be[:,1]]==0,0]]=0;drop[be[hid[be[:,0]]==0,1]]=0;hid=drop
np.savez(out,V=V,T=T.reshape(-1,3),uv=U.reshape(-1,2),lining=mark,two=two,parent=parent,hide=np.nonzero(hid)[0])
