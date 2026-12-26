"""Build the shared human in public/life from the CC0 MakeHuman assets.

  private/venv/bin/python scripts/people/base.py

Sources sit in private/people/sources. Nothing here comes from MakeHuman's
program code. It reads the released mesh, shape targets, rig and weights.
Units become metres. The figure stands on y=0, faces +Z, with its left at +X.

human-base.mesh    mesh, skin weights, joint anchors and expressions
human-shape.mesh   adult body and face shapes for the editor
"""
import gzip,json,re
from pathlib import Path
import numpy as np
import pack

root=Path(__file__).resolve().parents[2]
src=root/'private/people/sources'
mpfb=src/'mpfb2/src/mpfb/data'
out=root/'public/life'

def obj(path):
    """Vertices, texture coordinates and faces as [group, [(v,vt)...]]."""
    v,vt,faces,group=[],[],[],''
    for line in open(path,encoding='utf8',errors='replace'):
        p=line.split()
        if not p:continue
        if p[0]=='v':v.append([float(x) for x in p[1:4]])
        elif p[0]=='vt':vt.append([float(x) for x in p[1:3]])
        elif p[0]=='g':group=p[1] if len(p)>1 else ''
        elif p[0]=='f':
            c=[(q.split('/')+[''])[:2] for q in p[1:]]
            faces.append((group,[(int(a)-1,int(b)-1 if b else -1) for a,b in c]))
    return np.array(v),np.array(vt),faces

def target(path):
    """Moved vertices and displacement in metres."""
    op=gzip.open if str(path).endswith('.gz') else open
    rows=[l.split() for l in op(path,'rt') if l.strip() and l[0] not in '#"']
    ids=np.array([int(r[0]) for r in rows],int)
    return ids,np.array([[float(x) for x in r[1:4]] for r in rows]).reshape(-1,3)*.1

def triangles(faces):
    """Split seams into render vertices. Returns source, uv index, triangles."""
    seen,source,tex,tris={},[],[],[]
    for corners in faces:
        ids=[]
        for c in corners:
            if c not in seen:
                seen[c]=len(source);source.append(c[0]);tex.append(c[1])
            ids.append(seen[c])
        for k in range(1,len(ids)-1):tris.append((ids[0],ids[k],ids[k+1]))
    return np.array(source),np.array(tex),np.array(tris)

def expand(ranges):
    return np.concatenate([np.arange(a,b+1) for a,b in ranges])

groups=json.load(open(mpfb/'mesh_metadata/basemesh_vertex_groups.json'))

def quantise(items):
    """Sparse targets in one index and one delta array, each with its own step."""
    listing,index,delta,at=[],[],[],0
    for name,(ids,d) in items.items():
        keep=np.abs(d).max(1)>2e-5
        ids,d=ids[keep],d[keep]
        # A hundredth of a millimetre, or the finest that still fits.
        step=max(1e-5,np.abs(d).max(initial=0)/32000)
        listing.append([name,at,len(ids),step])
        index.append(ids);delta.append(np.round(d/step));at+=len(ids)
    return listing,np.concatenate(index).astype(np.uint16),np.concatenate(delta).astype(np.int16).reshape(-1)

def skeleton(V):
    rig=json.load(open(mpfb/'rigs/standard/rig.game_engine.json'))
    weights=json.load(open(mpfb/'rigs/standard/weights.game_engine.json'))['weights']
    def anchor(e):
        if e['strategy']=='CUBE':return expand(groups[e['cube_name']]).tolist()
        if e['strategy']=='VERTEX':return [e['vertex_index']]
        return e['vertex_indices']
    order=[]
    def add(name):
        if name in order:return
        if rig[name]['parent']:add(rig[name]['parent'])
        order.append(name)
    for n in rig:add(n)
    bones={n:{'parent':rig[n]['parent'] or None,'head':anchor(rig[n]['head']),'tail':anchor(rig[n]['tail'])} for n in order}
    n=len(V);W={k:np.zeros(n) for k in bones}
    for k,rows in weights.items():
        ids=np.array([r[0] for r in rows],int)
        if len(ids):W[k][ids]=[r[1] for r in rows]
    at=lambda ids:V[ids].mean(0)
    smooth=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
    for s in 'lr':
        # Turning the wrist turns the skin of the whole forearm. Spread it over
        # two extra joints. `between` places a joint along its parent bone.
        def along(bone):
            a,b=at(bones[bone]['head']),at(bones[bone]['tail'])
            return (V-a)@(b-a)/((b-a)@(b-a))
        t=along('lowerarm_'+s);w=W['lowerarm_'+s];h=W['hand_'+s]
        first=smooth(.05,.55,t)*(1-smooth(.5,.97,t));last=smooth(.5,.97,t)
        for name,share,k in(('lowerarm_twist_01_'+s,first,.5),('lowerarm_twist_02_'+s,last,.92)):
            bones[name]={'parent':'lowerarm_'+s,'between':k};W[name]=w*share
        W['lowerarm_'+s]=w*(1-first-last)
        # The skin over a shoulder or hip doesn't roll with the limb.
        for limb,far in(('upperarm',.72),('thigh',.62)):
            t=along(limb+'_'+s);w=W[limb+'_'+s];share=1-smooth(.02,far,t)
            bones[limb+'_twist_01_'+s]={'parent':limb+'_'+s,'between':0};W[limb+'_twist_01_'+s]=w*share
            W[limb+'_'+s]=w*(1-share)
        ids=expand(groups[f'helper-{s}-eye'])
        bones['eye_'+s]={'parent':'head','head':ids.tolist(),'tail':ids.tolist()}
        W['eye_'+s]=np.zeros(n)
        for k in W:W[k][ids]=0
        W['eye_'+s][ids]=1
    names=list(bones);M=np.stack([W[k] for k in names],1)
    # Four strongest joints at every vertex.
    top=np.argsort(-M,1)[:,:4];w=np.take_along_axis(M,top,1)
    assert (w.sum(1)>.2).all()
    w/=w.sum(1,keepdims=True)
    q=np.round(w*255).astype(int);q[:,0]+=255-q.sum(1)
    assert (q>=0).all()
    parents=[names.index(b['parent']) if b['parent'] else -1 for b in bones.values()]
    assert all(p<i for i,p in enumerate(parents))
    head,tail,start=[],[],[[],[]]
    for b in bones.values():
        for k,(ids,store) in enumerate(((b.get('head',[]),head),(b.get('tail',[]),tail))):
            start[k].append([len(store),len(ids)]);store+=ids
    rows=[[k,parents[i],*start[0][i],*start[1][i],bones[k].get('between')] for i,k in enumerate(names)]
    return names,rows,np.array(head+tail,np.uint16),len(head),top.astype(np.uint8),q.astype(np.uint8)

def macros():
    d=mpfb/'targets/macrodetails';items={}
    get=lambda f:target(d/(f+'.target.gz'))
    for g in('female','male'):
        for a in('young','old'):
            for r in('african','asian','caucasian'):items[f'{r}-{g}-{a}']=get(f'{r}-{g}-{a}')
            for m in('min','average','max'):
                for w in('min','average','max'):
                    k=f'{g}-{a}-{m}muscle-{w}weight';items[k]=get('universal-'+k)
            for h in('min','max'):items[f'{g}-{a}-{h}height']=get(f'height/{g}-{a}-averagemuscle-averageweight-{h}height')
            for p in('ideal','uncommon'):items[f'{g}-{a}-{p}proportions']=get(f'proportions/{g}-{a}-averagemuscle-averageweight-{p}proportions')
    return items

# Every other shape the editor may offer. Left and right are stored together
# under the plain name. Files that alter covered anatomy are left out.
FOLDERS=['arms','cheek','chin','ears','eyebrows','eyes','feet','forehead','hands','head','hip','legs','mouth','neck','nose','stomach','torso']
def details():
    items={}
    for f in FOLDERS:
        for p in sorted((mpfb/'targets'/f).glob('*.target.gz')):
            name=p.name[:-len('.target.gz')]
            if name.startswith('r-') or 'pregnant' in name or 'bust' in name or 'navel' in name:continue
            parts=[target(p)]
            if name.startswith('l-'):parts.append(target(p.with_name('r'+p.name[1:])));name=name[2:]
            total={}
            for ids,d in parts:
                for i,x in zip(ids,d):total[i]=total.get(i,0)+x
            if total:
                ids=np.array(sorted(total));items[name]=(ids,np.array([total[i] for i in ids]))
    return items

def main():
    V,uv,faces=obj(src/'makehuman/makehuman/data/3dobjs/base.obj');V*=.1
    assert len(V)==19158
    source,tex,tris=triangles([f for g,f in faces if g=='body'])
    names,bones,joints,split,skin,weight=skeleton(V)
    units={p.name.split('.')[0]:target(p) for p in sorted((src/'extra-targets/assets/faceunits01/targets/faceunits').glob('*.target'))}
    face,fi,fd=quantise(units)
    info={'version':1,'bones':bones,'tails':split,'faces':face,
        'groups':{k:v for k,v in groups.items() if k.startswith(('body','helper'))}}
    size=pack.write(out/'human-base.mesh',info,{'position':V.astype(np.float32),'source':source.astype(np.uint16),
        'uv':uv[tex].astype(np.float32),'index':tris.astype(np.uint16),'joints':joints,'skin':skin,'weight':weight,
        'faceIndex':fi,'faceDelta':fd})
    print('base',len(source),'vertices',len(tris),'triangles',len(names),'bones',len(units),'expressions',size)
    m,d=macros(),details()
    listing,i,q=quantise({**m,**d})
    size=pack.write(out/'human-shape.mesh',{'version':1,'targets':listing,'macros':len(m)},{'index':i,'delta':q})
    print('shape',len(m),'macros',len(d),'details',size)

if __name__=='__main__':main()
