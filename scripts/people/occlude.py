"""Ray casts for skin.py, run inside Blender for its fast mesh tree.

  blender -b -P scripts/people/occlude.py -- IN.npz OUT.npz

For every vertex: how open it is to its surroundings, and how much flesh lies
behind it. Each vertex brings its own reach, so a finger is shaded by its own
creases here and by its neighbours while walking.
"""
import sys
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

source,out=sys.argv[sys.argv.index('--')+1:]
d=np.load(source);P,N,F,reach=d['P'],d['N'],d['F'],d['reach']
tree=BVHTree.FromPolygons([tuple(p) for p in P],[tuple(int(i) for i in f) for f in F])
# Cosine-weighted directions on a spiral.
def spiral(n,widest=1.):
    k=np.arange(n)+.5;r=np.sqrt(k/n)*widest;a=k*2.399963
    return np.stack([r*np.cos(a),r*np.sin(a),np.sqrt(1-r*r)],1)
up,inner=spiral(160),spiral(24,.75)
n=len(reach);ao=np.ones(n);thick=np.full(n,.05)
for i in range(n):
    if reach[i]<=0:continue
    z=Vector(N[i]);x=z.orthogonal().normalized();y=z.cross(x);p=Vector(P[i])
    start=p+z*.00025;open_=0.
    for a,b,c in up:
        hit=tree.ray_cast(start,x*a+y*b+z*c,reach[i])[3]
        # A distant wall of flesh still passes light around it.
        open_+=1 if hit is None else (hit/reach[i])**2*.8
    ao[i]=open_/len(up)
    start=p-z*.0002;far=[]
    for a,b,c in inner:
        hit=tree.ray_cast(start,x*a+y*b-z*c,.05)[3]
        far.append(.05 if hit is None else hit)
    thick[i]=np.mean(far)
np.savez(out,ao=ao,thick=thick)
