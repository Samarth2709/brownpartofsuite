"""Convert CC0 garments, hair, eyes and brows for the walkthrough.

  private/venv/bin/python scripts/people/wear.py [id ...]

A garment vertex hangs from a triangle of the shared human: three base
vertices, their shares and an offset. The browser repeats that sum for any body
shape, so one file fits everyone. Skin weights come from the same triangle.

Clothes start as coarse MakeHuman garments. Each is subdivided and draped on
an ordinary body by cloth.py, then hung on the body again. Those files carry
`rest`, the draped shape, and `slack`: the browser smooths how the cloth
follows a different body, so it bridges a chest instead of shrink-wrapping it.
"""
import hashlib,json,subprocess,sys,tempfile
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage
from scipy.spatial import cKDTree
import base,pack

root=Path(__file__).resolve().parents[2]
src=root/'private/people/sources'
packs=src/'packs'
system=packs/'makehuman_system_assets'
# One flat folder, shared with the residents. Names start with wear-.
out=root/'public/life'
blender='/opt/homebrew/bin/blender'

def fitting(path):
    """Read a .mhclo: base triangle, shares and offset for every vertex."""
    scale=[None]*3;ref,share,offset,hide,mode=[],[],[],[],None
    for line in open(path,encoding='utf8',errors='replace'):
        p=line.split()
        if not p or p[0][0]=='#':continue
        if p[0] in('x_scale','y_scale','z_scale'):
            scale['xyz'.index(p[0][0])]=[int(p[1]),int(p[2]),float(p[3])*.1];continue
        if p[0] in('verts','delete_verts'):mode=p[0];continue
        # Other keywords can sit between the heading and its rows.
        if not p[0].lstrip('-').replace('.','').isdigit():continue
        if mode=='verts':
            if len(p)==1:ref.append([int(p[0])]*3);share.append([1,0,0]);offset.append([0,0,0])
            else:ref.append([int(x) for x in p[:3]]);share.append([float(x) for x in p[3:6]]);offset.append([float(x)*.1 for x in p[6:9]])
        elif mode=='delete_verts':
            i=0
            while i<len(p):
                a=int(p[i])
                if i+2<len(p) and p[i+1]=='-':hide+=range(a,int(p[i+2])+1);i+=3
                else:hide.append(a);i+=1
    return scale,np.array(ref),np.array(share),np.array(offset),np.array(sorted(set(hide)),int)

def place(P,scale,ref,share,offset):
    """The same sum the browser makes."""
    k=np.array([abs(P[s[0],i]-P[s[1],i])/s[2] if s else 1 for i,s in enumerate(scale)])
    return (P[ref]*share[...,None]).sum(1)+offset*k

def turn(x,y,z):
    """Three's XYZ Euler order."""
    a,b,c,d,e,f=np.cos(x),np.sin(x),np.cos(y),np.sin(y),np.cos(z),np.sin(z)
    return np.array([[1,0,0],[0,a,-b],[0,b,a]])@np.array([[c,0,d],[0,1,0],[-d,0,c]])@np.array([[e,-f,0],[f,e,0],[0,0,1]])
def roll(R,axis,share):
    """The part of a turn that goes round `axis`, scaled."""
    from scipy.spatial.transform import Rotation as Q
    x,y,z,w=Q.from_matrix(R).as_quat();d=axis@[x,y,z];a=2*np.arctan2(d,w);a=(a+np.pi)%(2*np.pi)-np.pi
    return Q.from_rotvec(axis*a*share).as_matrix()
def skinned(V,M,skin,weight,back=False):
    A=(M[skin]*(weight/255)[...,None,None]).sum(1)
    if back:return np.linalg.solve(A[:,:,:3],(V-A[:,:,3])[...,None])[...,0]
    return (A[:,:,:3]@V[...,None])[...,0]+A[:,:,3]
# Clothes hang on somebody standing at ease. The A-shaped rest stance the file
# is stored in is never seen, so any strain from lifting the arms stays there.
# The arms hang a little wide of figure.js's `ease`, to leave the armpit open.
EASE={'clavicle_l':(0,0,-.16),'clavicle_r':(0,0,.16),'upperarm_l':(0,0,-.3),'upperarm_r':(0,0,.3),
    'lowerarm_l':(-.2,0,0),'lowerarm_r':(-.2,0,0),'thigh_l':(0,0,-.07),'thigh_r':(0,0,.07)}

class Human:
    """The shared body, its shapes and its skin."""
    def __init__(self):
        self.info,a=pack.read(out/'human-base.mesh');s,b=pack.read(out/'human-shape.mesh')
        self.P=a['position'].reshape(-1,3).astype(float)
        self.skin=a['skin'].reshape(-1,4);self.weight=a['weight'].reshape(-1,4)
        self.joints=a['joints'].astype(int)
        self.tris=a['source'][a['index']].reshape(-1,3).astype(int)
        self.rows={r[0]:r[1:] for r in s['targets']};self.index=b['index'];self.delta=b['delta'].reshape(-1,3)
        self.names=[x[0] for x in self.info['bones']]
        self.count=self.info['groups']['body'][0][1]+1
    def body(self,gender=.5,age=.08,muscle=.5,weight=.5,height=.5,proportions=.7,race=(1/3,1/3,1/3),shape={}):
        mix={}
        def add(k,w):
            if w>1e-6:mix[k]=mix.get(k,0)+w
        split=lambda x,a,b,c:[(a,1-2*x),(b,2*x)] if x<.5 else [(b,2-2*x),(c,2*x-1)]
        for sex,s in(('female',1-gender),('male',gender)):
            for era,y in(('young',1-age),('old',age)):
                w,k=s*y,f'{sex}-{era}'
                if not w:continue
                for r,x in zip(('african','asian','caucasian'),race):add(f'{r}-{k}',w*x/sum(race))
                for m,mw in split(muscle,'min','average','max'):
                    for f,fw in split(weight,'min','average','max'):add(f'{k}-{m}muscle-{f}weight',w*mw*fw)
                h,p=.36*(2*height-1),2*proportions-1
                add(f"{k}-{'min' if h<0 else 'max'}height",w*abs(h));add(f"{k}-{'uncommon' if p<0 else 'ideal'}proportions",w*abs(p))
        P=self.P.copy()
        for k,w in {**shape,**mix}.items():
            at,n,step=self.rows[k];P[self.index[at:at+n]]+=w*step*self.delta[at:at+n]
        P[:,1]-=P[:self.count,1].min();return P
    def pose(self,P,turns):
        """Joint matrices that take the rest stance to a pose, as figure.js does."""
        J=self.info['bones'];at,tails=self.joints,self.info['tails']
        mean=lambda a,n:P[at[a:a+n]].mean(0)
        rest,tip,own,span={},{},{},{}
        for name,parent,a,n,b,m,between in J:
            if between is not None:
                p,q=span[J[parent][0]];rest[name]=p+(q-p)*between;tip[name]=q
            else:rest[name]=mean(a,n);tip[name]=mean(tails+b,m);span[name]=(rest[name],tip[name])
            own[name]=turn(*turns.get(name,(0,0,0)))
        for s in'lr':
            for k in('upperarm','thigh'):
                d=tip[f'{k}_{s}']-rest[f'{k}_{s}'];own[f'{k}_twist_01_{s}']=roll(own[f'{k}_{s}'],d/np.linalg.norm(d),.8).T
        world={};M=np.zeros((len(J),3,4))
        for i,(name,parent,*_) in enumerate(J):
            if parent<0:R,t=own[name],rest[name]
            else:
                p=J[parent][0];R0,t0=world[p];R=R0@own[name];t=t0+R0@(rest[name]-rest[p])
            world[name]=(R,t);M[i,:,:3]=R;M[i,:,3]=t-R@rest[name]
        return M
    def limb(self,ref,share):
        """0 trunk and head, 1 to 4 the arms and legs, for each hung vertex."""
        kind=np.zeros(len(self.names),int)
        for i,n in enumerate(self.names):
            if n.startswith(('upperarm','lowerarm','hand','index','middle','ring','pinky','thumb')):kind[i]=1 if n.endswith('l') else 2
            if n.startswith(('thigh','calf','foot','ball')):kind[i]=3 if n.endswith('l') else 4
        vote=np.zeros((len(self.skin),5))
        for k in range(4):np.add.at(vote,(np.arange(len(vote)),kind[self.skin[:,k]]),self.weight[:,k])
        v=(vote[ref]*np.clip(share,0,None)[...,None]).sum(1)
        return v.argmax(1)

def weights(ref,share,human,soften=0,edges=None):
    """Blend the joints of each base triangle and keep the strongest four."""
    n=len(ref);M=np.zeros((n,len(human.names)));rows=np.arange(n)
    share=np.clip(share,0,None);share=share/share.sum(1,keepdims=True)
    for c in range(3):
        for k in range(4):np.add.at(M,(rows,human.skin[ref[:,c],k]),share[:,c]*human.weight[ref[:,c],k]/255)
    if soften:
        # Loose cloth bends over a wider stretch than the skin beneath it.
        count=np.zeros(n);np.add.at(count,edges[:,0],1);np.add.at(count,edges[:,1],1)
        for _ in range(soften):
            S=np.zeros_like(M);np.add.at(S,edges[:,0],M[edges[:,1]]);np.add.at(S,edges[:,1],M[edges[:,0]])
            M=.5*M+.5*S/count[:,None]
    top=np.argsort(-M,1)[:,:4];w=np.take_along_axis(M,top,1);w/=w.sum(1,keepdims=True)
    q=np.round(w*255).astype(int);q[:,0]+=255-q.sum(1)
    return top.astype(np.uint8),q.astype(np.uint8)

def nearest(Q,A,B,C):
    """Shares of the closest point on each triangle to its own query point."""
    ab,ac,ap=B-A,C-A,Q-A
    d1,d2=(ab*ap).sum(-1),(ac*ap).sum(-1);d00,d01,d11=(ab*ab).sum(-1),(ab*ac).sum(-1),(ac*ac).sum(-1)
    det=np.maximum(d00*d11-d01*d01,1e-18);v=(d11*d1-d01*d2)/det;w=(d00*d2-d01*d1)/det
    inside=(v>=0)&(w>=0)&(v+w<=1)
    best=np.stack([1-v-w,v,w],-1);far=np.where(inside,((Q-(A+v[...,None]*ab+w[...,None]*ac))**2).sum(-1),np.inf)
    for i,(X,Y) in enumerate(((A,B),(B,C),(C,A))):
        d=Y-X;t=np.clip(((Q-X)*d).sum(-1)/np.maximum((d*d).sum(-1),1e-18),0,1);e=((Q-(X+t[...,None]*d))**2).sum(-1)
        s=np.zeros_like(best);s[...,i]=1-t;s[...,(i+1)%3]=t
        k=e<far;best=np.where(k[...,None],s,best);far=np.where(k,e,far)
    return best,far

def hang(Q,limb,P,human):
    """Tie every vertex to the closest skin of its own limb."""
    T=human.tris;bary=np.full((len(T),3),1/3);side=human.limb(T,bary)
    ref=np.zeros((len(Q),3),int);share=np.zeros((len(Q),3))
    for part in range(5):
        i=np.nonzero(limb==part)[0]
        if not len(i):continue
        own=T[(side==part)|((side==0)&(part>0))|((part==0)&(side>0))] if part else T[side==0]
        own=T[side==part] if part else own
        tree=cKDTree(P[own].mean(1));_,near=tree.query(Q[i],k=24)
        s,d=nearest(Q[i][:,None],P[own[near,0]],P[own[near,1]],P[own[near,2]])
        b=d.argmin(1);r=np.arange(len(i));ref[i]=own[near[r,b]];share[i]=s[r,b]
    return ref,share

def sleeves(Q,T,lining,limb,reach=.045):
    """The underside of a wide short sleeve lies as close to the ribs as to the
    arm. It belongs to the arm all the way round, or its hem tears when the arm
    is lifted."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import dijkstra
    E=edgesOf(T);d=np.linalg.norm(Q[E[:,0]]-Q[E[:,1]],axis=1);G=coo_matrix((d,E.T),(len(Q),)*2).tocsr();G=G+G.T
    limb=limb.copy()
    for ring in loops(Q,T,lining)[1]:
        c=Q[ring].mean(0)
        if abs(c[0])<.15:continue
        near=dijkstra(G,directed=False,indices=ring,limit=reach,min_only=True)<reach
        print('  sleeve',c.round(2),'given to the arm',(limb[near]==0).sum());limb[near]=1 if c[0]>0 else 2
    # Stray corners follow their neighbours.
    for _ in range(4):
        vote=np.zeros((len(Q),5))
        for a,b in ((0,1),(1,0)):np.add.at(vote,(E[:,a],limb[E[:,b]]),1)
        vote[np.arange(len(Q)),limb]+=.5;limb=vote.argmax(1)
    return limb

def inside(Q,T,lining,S,human,limb,hidden,far=.045):
    """Skin that is never seen: what the drape found under the cloth, and the
    armpits, sides and hips well away from every opening of a garment. Those
    must not come through when a limb is raised."""
    _,rings=loops(Q,T,lining);n=human.count;near,k=np.full(n,9.),np.zeros(n,int);own=human.limb(np.arange(n)[:,None].repeat(3,1),np.tile([1.,0,0],(n,1)))
    for part in range(5):
        # An elbow at the side is close to the shirt, but not inside it.
        c=np.nonzero(limb==part)[0];b=np.nonzero(own==part)[0]
        if len(c):near[b],j=cKDTree(Q[c]).query(S[b]);k[b]=c[j]
    # A turned cuff has its open edge up the sleeve, so its fold counts as one too.
    rim=[np.concatenate(rings)];joint=np.array(human.names)[human.skin[:n,0]]
    for part,q in ((1,'l'),(2,'r')):
        c=np.nonzero(limb==part)[0]
        if not len(c):continue
        a,b,h=[S[:n][joint==j+q].mean(0) for j in('upperarm_','lowerarm_','hand_')]
        axis=h-b if ((Q[c]-b)@(h-b)).max()>.3*((h-b)@(h-b)) else b-a;t=Q[c]@axis/np.linalg.norm(axis);tree=cKDTree(Q[c])
        rim.append(c[[t[i]>max(t[j].max()-.004,t.max()-.12) for i,j in enumerate(tree.query_ball_point(Q[c],.03))]])
    edge,_=cKDTree(Q[np.concatenate(rim)]).query(Q)
    B=human.P[:n];arm=np.array([x.startswith(('upperarm','lowerarm','clavicle')) for x in human.names])[human.skin[:n,0]]
    zone=arm|(np.abs(B[:,0])>.10)&(B[:,1]>.1)|(B[:,1]<.02)
    # A palm at the side faces a shirt without being in it, and a loose cuff
    # shows the wrist. Skin of an arm stays unless its own sleeve is over it.
    # In the armpit the cloth folds into the skin, so there only the rim keeps it.
    pit,_=cKDTree(S[:n][own==0]).query(S[:n]);pit=(pit<.05)&np.char.startswith(joint,'upperarm')
    show=(own!=0)&arm_or_hand(human)&(edge[k]<np.where(pit,.007,.018+near))
    # Never leave it to chance whether the trunk is covered. Below the collar and
    # between the legs there is nothing to see under any of these clothes.
    height=B[:,1]-B[:,1].min();back=np.array([x.startswith('spine') for x in human.names])[human.skin[:n,0]];hips=np.array([x.startswith(('pelvis','thigh')) for x in human.names])[human.skin[:n,0]]
    high,low=Q[:,1].max()>1.2,Q[:,1].min()<.6
    never=high&back&(height>1.02)&(height<1.205)&(np.abs(B[:,0])<.12)|low&hips&(height>.68)&(height<.9)&((np.abs(B[:,0])<.045)|high&(height>.76))
    if high and not low:
        # What a top hides is cut from the trousers too, so it stops above the hem.
        way=lambda A:((np.arctan2(A[:,0],A[:,2])+np.pi)/(2*np.pi)*36).astype(int)%36
        c=np.nonzero(limb==0)[0];hem=np.full(36,-9.);np.maximum.at(hem,way(Q[c]),-Q[c,1]);hem=-np.minimum(np.minimum(hem,np.roll(hem,1)),np.roll(hem,-1))[way(S[:n])]
        show|=(height<1.02)&(S[:n,1]<hem+.05)
    return np.setdiff1d(np.union1d(hidden,np.nonzero(zone&(near<.06)&(edge[k]>far)|high&(back|arm)&(height>1.02)&(near<.1)&(edge[k]>.028)|high&pit&(near<.06)&(edge[k]>.007)|never)[0]),np.nonzero(show)[0])

def arm_or_hand(human):
    return np.array([x.startswith(('upperarm','lowerarm','hand','thumb','index','middle','ring','pinky')) for x in human.names])[human.skin[:human.count,0]]

def edgesOf(T):
    e=np.sort(np.concatenate([T[:,[0,1]],T[:,[1,2]],T[:,[2,0]]]),1);return np.unique(e,axis=0)

def save(ident,kind,info,arrays):
    n=pack.write(out/f'wear-{ident}.mesh',{'version':1,'id':ident,'kind':kind,**info},arrays)
    print(f"{ident}: {len(arrays['source'])} vertices, {len(arrays['index'])//3} triangles, {n} bytes",info.get('maps'))

def keep(im,name,quality=90):
    im.save(out/name,quality=quality,method=6,exact=True);return name

# --- hard and hairy things, used as they are ---------------------------------

def picture(folder,ident,size,used=None):
    """Colour, normal and occlusion maps, named by what they hold.

    `used` holds the texture triangles. Everything outside them is wiped, which
    removes the web address printed in the corner of several source maps."""
    maps={}
    for p in sorted(folder.glob('*.png')):
        n=p.stem.lower()
        if 'copy' in n:continue
        role='normal' if 'normal' in n else 'ao' if n.endswith('_ao') else None if 'spec' in n or 'bump' in n else 'albedo'
        if not role or role in maps:continue
        im=Image.open(p);im=im.convert('RGBA' if role=='albedo' and im.mode in('RGBA','LA','P') else 'RGB')
        if max(im.size)>size:im=im.resize([max(1,round(x*size/max(im.size))) for x in im.size],Image.LANCZOS)
        if used is not None:
            seen=ndimage.binary_dilation(raster(used,np.zeros((len(used),3,1)),size)[1],iterations=10)
            a=np.asarray(im).copy();a[~np.asarray(Image.fromarray(seen).resize(im.size))]={'albedo':0,'normal':(128,128,255),'ao':255}[role];im=Image.fromarray(a)
        maps[role]=keep(im,f'wear-{ident}-{role}.webp',88 if role=='albedo' else 92)
    return maps

def convert(ident,kind,folder,size,options,human):
    V,uv,faces=base.obj(next(folder.glob('*.obj')))
    scale,ref,share,offset,hide=fitting(next(folder.glob('*.mhclo')))
    assert len(ref)==len(V),(ident,len(ref),len(V))
    source,tex,tris=base.triangles([f for g,f in faces])
    skin,weight=weights(ref,share,human)
    maps=picture(folder,ident,size,uv[tex][tris] if kind=='hair' else None) if size else {}
    save(ident,kind,{'scale':scale,'maps':maps,**options},{
        'ref':ref.astype(np.uint16),'share':share.astype(np.float32),'offset':offset.astype(np.float32),
        'source':source.astype(np.uint16),'uv':(uv[tex] if len(uv) else np.zeros((len(tex),2))).astype(np.float32),
        'index':tris.astype(np.uint16),'skin':skin,'weight':weight,'hide':hide.astype(np.uint16)})

# --- what is sewn on ---------------------------------------------------------

def raster(uv,values,size):
    """Spread values at triangle corners over a texture. Returns map and mask."""
    K=values.shape[-1];img=np.zeros((size,size,K),np.float32);seen=np.zeros((size,size),bool)
    for t,v in zip(uv*[size,size],values):
        lo=np.floor(t.min(0)-.5).astype(int);hi=np.ceil(t.max(0)+.5).astype(int)
        lo=np.clip(lo,0,size-1);hi=np.clip(hi,1,size)
        x,y=np.meshgrid(np.arange(lo[0],hi[0])+.5,np.arange(lo[1],hi[1])+.5)
        (ax,ay),(bx,by),(cx,cy)=t;det=(bx-ax)*(cy-ay)-(cx-ax)*(by-ay)
        if abs(det)<1e-9:continue
        b=((x-ax)*(cy-ay)-(cx-ax)*(y-ay))/det;c=((bx-ax)*(y-ay)-(x-ax)*(by-ay))/det;a=1-b-c
        e=-.08;k=(a>=e)&(b>=e)&(c>=e)
        if k.any():
            r=size-1-(y[k]-.5).astype(int),(x[k]-.5).astype(int)
            img[r]=a[k][:,None]*v[0]+b[k][:,None]*v[1]+c[k][:,None]*v[2];seen[r]=True
    return img,seen
def spill(img,seen):
    i=ndimage.distance_transform_edt(~seen,return_distances=False,return_indices=True);return img[i[0],i[1]]

def loops(Q,T,lining):
    """Open edges of the outer cloth as ordered rings."""
    F=T[(lining[T]==0).all(1)];e=np.concatenate([F[:,[0,1]],F[:,[1,2]],F[:,[2,0]]])
    u,first,n=np.unique(np.sort(e,1),axis=0,return_index=True,return_counts=True);after=dict(map(tuple,e[first[n==1]]))
    rings=[]
    while after:
        a,b=after.popitem();ring=[a]
        while b in after:ring.append(b);b=after.pop(b)
        if len(ring)>8:rings.append(np.array(ring))
    return F,rings

def edging(Q,T,uv,lining,bands,size):
    """Height of ribbing, hems and stitches along each opening, in metres.

    `bands` maps neck, hem, cuff, waist or front to (kind, width)."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import dijkstra
    F,rings=loops(Q,T,lining);E=edgesOf(F);d=np.linalg.norm(Q[E[:,0]]-Q[E[:,1]],axis=1)
    G=coo_matrix((d,E.T),(len(Q),)*2).tocsr();G=G+G.T
    U=uv.reshape(-1,3,2);outer=(lining[T]==0).all(1);height=np.zeros((size,size),np.float32);line=np.zeros_like(height)
    mid=Q[:,1].mean();half=np.abs(Q[:,0]).max()
    for ring in rings:
        c=Q[ring].mean(0);length=np.linalg.norm(Q[ring]-Q[np.roll(ring,-1)],axis=1);along=np.concatenate([[0],np.cumsum(length)[:-1]])
        kind='cuff' if abs(c[0])>.09 else 'neck' if c[1]>mid else 'hem'
        if kind=='cuff' and c[1]<.4:kind='foot'
        if kind=='neck' and 'waist' in bands:kind='waist'
        if kind not in bands:continue
        style,width=bands[kind];far,_,root_=dijkstra(G,indices=ring,min_only=True,return_predecessors=True,limit=width*2.5)
        s=np.zeros(len(Q));pos=dict(zip(ring,along));ok=np.isfinite(far);s[ok]=[pos[r] for r in root_[ok]]
        far=np.where(ok,far,9)
        t=outer&(far[T].min(1)<width*1.6);v=np.stack([far[T[t]],s[T[t]]],-1)
        # The ring closes where the count restarts.
        for q in v:
            if np.ptp(q[:,1])>length.sum()/2:q[q[:,1]<length.sum()/2,1]+=length.sum()
        img,seen=raster(U[t],v,size);img=spill(img,ndimage.binary_dilation(seen,iterations=0)|seen) if seen.any() else img
        near=ndimage.binary_dilation(seen,iterations=5);f,a=img[...,0],img[...,1]
        edge=lambda x,w:np.clip(.5-(f-x)/w,0,1)
        if style=='rib':
            body=edge(width,.0012);h=body*(.0009+.00055*np.abs(np.sin(np.pi*a/.0032))**.6)-.0005*np.exp(-((f-width)/.0009)**2)
            line=np.maximum(line,near*body)
        else:
            h=.0005*edge(width,.0012)-.0005*np.exp(-((f-width+.0015)/.0008)**2)
            for w0 in ((width-.0015,) if style=='hem' else (width-.0015,width-.0075)):
                h+=.0004*np.exp(-((f-w0)/.0006)**2)*(np.sin(np.pi*a/.0018)>-.3)-.0002*np.exp(-((f-w0)/.0012)**2)
        height+=np.where(near,h,0)
    return height,line

def stitched(Q,T,d,bands,sewn,weave,size):
    height,line=edging(Q,T,d['uv'],d['lining'],bands,size)
    if sewn:
        # Pockets and plackets are drawn where they lie on the body.
        n=np.cross(Q[T[:,1]]-Q[T[:,0]],Q[T[:,2]]-Q[T[:,0]]);n/=np.linalg.norm(n,axis=1,keepdims=True)+1e-12
        v=np.concatenate([Q[T],np.repeat(n[:,None],3,1)],-1);keep_=(d['lining'][T]==0).all(1)
        img,seen=raster(d['uv'].reshape(-1,3,2)[keep_],v[keep_],size);img=spill(img,seen)
        if sewn.__name__=='draw':
            class Frames(list):pass
            r=Frames(feet(Q,T[(d['two'][np.minimum(T,len(d['two'])-1)]<2).all(1)&(T.max(1)<len(d['two']))]));r.low=Q[:,1].min();it=sewn(img[...,:3],img[...,3:],r)
        else:it=sewn(img[...,:3],img[...,3:])
        height=height+it*ndimage.binary_dilation(seen,iterations=4)
    return height,line
def seam(dist,width=.0008,depth=.0006):return -depth*np.exp(-(dist/width)**2)
def outline(x,y,poly):
    """Signed distance to a polygon in metres, negative inside."""
    d=np.full(x.shape,9.);inside=np.zeros(x.shape,bool)
    for (ax,ay),(bx,by) in zip(poly,poly[1:]+poly[:1]):
        t=np.clip(((x-ax)*(bx-ax)+(y-ay)*(by-ay))/((bx-ax)**2+(by-ay)**2),0,1);d=np.minimum(d,np.hypot(x-ax-t*(bx-ax),y-ay-t*(by-ay)))
        k=(ay>y)!=(by>y);inside^=k&(x<(bx-ax)*(y-ay)/((by-ay) or 1e-9)+ax)
    return np.where(inside,-d,d)
def patch(s,thick=.0012):
    """A sewn-on piece with a row of stitches inside its edge."""
    return thick*np.clip(.5-s/.0012,0,1)+seam(s+.004,.0007,.0005)+seam(s,.0009,.0004)

def bumps(height,weave,size,under=None,amount=1):
    """Normal map of a height field, on top of a painted one."""
    gy,gx=np.gradient(height*amount,weave/size);n=np.stack([-gx,gy,np.ones_like(gx)],-1)
    if under is not None:
        n[...,:2]+=under[...,:2]/np.maximum(under[...,2:],.2)
    n/=np.linalg.norm(n,axis=-1,keepdims=True)
    return Image.fromarray(np.round((n*.5+.5)*255).astype(np.uint8))
def flat(path,size,strength=1):
    n=np.asarray(Image.open(path).convert('RGB').resize((size,size),Image.LANCZOS),float)/127.5-1;n[...,:2]*=strength;return n

# --- cloth -------------------------------------------------------------------

BODIES={'m':dict(gender=1,muscle=.52,weight=.5),'f':dict(gender=0,muscle=.48,weight=.5),'u':dict(gender=.7,muscle=.5,weight=.52)}

def garment(folder,part=None):
    """Chosen connected parts of a suit, with their fitting and part number."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    V,uv,faces=base.obj(next(folder.glob('*.obj')));faces=[f for g,f in faces]
    scale,ref,share,offset,hide=fitting(next(folder.glob('*.mhclo')))
    e=np.array([(a[0],b[0]) for c in faces for a,b in zip(c,c[1:]+c[:1])])
    _,l=connected_components(coo_matrix((np.ones(len(e)),e.T),(len(V),)*2),directed=False)
    if part is not None:faces=[f for f in faces if l[f[0][0]] in part]
    used=np.unique([c[0] for f in faces for c in f]);to=np.full(len(V),-1);to[used]=np.arange(len(used))
    faces=[[(to[a],b) for a,b in f] for f in faces]
    return faces,uv,scale,ref[used],share[used],offset[used],l[used]

def drape(ident,V,faces,uv,P,human,options,under=None,held=None):
    """Run cloth.py, reusing the last result while nothing has changed."""
    cache=root/'private/people/characters/drape';cache.mkdir(parents=True,exist_ok=True)
    B=human.tris;used=np.unique(B);to=np.full(len(P),-1);to[used]=np.arange(len(used))
    data=dict(V=V,faces=np.array([c[0] for f in faces for c in f]),faceSizes=np.array([len(f) for f in faces]),
        uv=np.array([uv[c[1]] for f in faces for c in f]),body=P[used],bodyFaces=to[B],
        under=under[0] if under else np.zeros((0,3)),underFaces=under[1] if under else np.zeros((0,3),int),held=held if held is not None else np.zeros(0),options=json.dumps(options,sort_keys=True))
    h=hashlib.sha1((Path(__file__).with_name('cloth.py')).read_bytes())
    for k in sorted(data):h.update(np.asarray(data[k]).tobytes() if k!='options' else data[k].encode())
    f=cache/f'{ident}-{h.hexdigest()[:12]}.npz'
    if not f.exists():
        for old in cache.glob(f'{ident}-????????????.npz'):old.unlink()
        a=cache/f'{ident}-in.npz';np.savez(a,**data)
        r=subprocess.run([blender,'-b','-P',str(Path(__file__).with_name('cloth.py')),'--',str(a),str(f)],capture_output=True,text=True)
        if not f.exists():print(r.stdout[-3000:],r.stderr[-3000:]);raise RuntimeError('Blender failed on '+ident)
        print('  ',*[l for l in r.stdout.splitlines() if l.startswith('moved')])
    d=dict(np.load(f));d['hide']=used[d['hide']];return d

def cloth(ident,kind,human,*,fabric,shape='m',options={},faces,uv,V,ref,share,maps=None,under=None,info={},soften=6,slack=1.,gap=None,smooth=30,add=None,held=None,trim=None,rooms=None,layers=None,bands={},sewn=None,size=1024):
    """Drape, hang and store one garment. V fits the body `shape` at rest."""
    P=human.body(**BODIES[shape]);M=human.pose(P,EASE)
    now=lambda X,r,w,**k:skinned(X,M,*weights(r,w,human),**k)
    S=skinned(P,M,human.skin,human.weight);limb=human.limb(ref,share)
    options=dict(options);start=now(V,ref,share)
    if options.get('longer'):
        # Let the body of a shirt down, below the chest. Its sleeves keep their length.
        y=start[:,1];top,low=y.max(),y[limb==0].min();start[:,1]-=options.pop('longer')*np.clip((top-.3*(top-low)-y)/(.7*(top-low)),0,1)*(limb==0)
    d=drape(ident,start,faces,uv,S,human,options,lying(under),held)
    Q,T=d['V'],d['T'];k=d['parent'];L=limb[k];two=np.maximum(trim[k] if trim is not None else 0,d['two'].astype(float));own=k
    if len(Q)>len(L):
        _,k=cKDTree(Q[:len(L)]).query(Q[len(L):]);L=np.concatenate([L,L[k]]);two=np.concatenate([two,two[k]]);own=np.concatenate([own,own[k]])
    # Metres of cloth per unit of texture, for thread detail.
    U=d['uv'].reshape(-1,3,2);p,q=U[:,1]-U[:,0],U[:,2]-U[:,0];au=np.abs(p[:,0]*q[:,1]-p[:,1]*q[:,0])/2
    ax=np.linalg.norm(np.cross(Q[T[:,1]]-Q[T[:,0]],Q[T[:,2]]-Q[T[:,0]]),axis=1)/2
    d['metres']=weave=float(np.sqrt(ax.sum()/max(au.sum(),1e-9)))
    turned=np.asarray(d['lining'])>0
    if add:
        # Parts modelled here rather than draped, hung on the trunk.
        for v,t,u,mark,*side in add(Q,T,d,S,human):
            T=np.concatenate([T,t+len(Q)]);Q=np.concatenate([Q,v]);d['uv']=np.concatenate([d['uv'],u])
            L=np.concatenate([L,np.full(len(v),side[0] if side else 0)]);two=np.concatenate([two,np.full(len(v),mark)]);own=np.concatenate([own,np.zeros(len(v),int)]);d['lining']=np.concatenate([d['lining'],np.ones(len(v),np.uint8)])
        d['V'],d['T']=Q,T
    if kind=='top':L=sleeves(Q,T,d['lining'],L)
    ref,share=hang(Q,L,S,human)
    E=edgesOf(T);skin,weight=weights(ref,share,human,soften,E)
    REFERENCE[ident]=(Q,T)
    if kind=='shoes':
        # Nothing of a foot is ever seen inside a shoe.
        foot=np.isin(human.skin[:human.count,0],[i for i,n in enumerate(human.names) if n.startswith(('foot','ball'))])
        d['hide']=np.union1d(d['hide'],np.nonzero(foot&(P[:human.count,1]<Q[:,1].max()-.03))[0])
    if kind!='shoes':d['hide']=inside(Q,T,d['lining'],S,human,L,d['hide'])
    Q=skinned(Q,M,skin,weight,back=True)
    at=(P[ref]*share[...,None]).sum(1);n=np.cross(P[ref[:,1]]-P[ref[:,0]],P[ref[:,2]]-P[ref[:,0]]);n/=np.linalg.norm(n,axis=1,keepdims=True)
    off=Q-at;room=(off*n).sum(1);least=gap if gap is not None else {'bottom':.003,'top':.0055,'outfit':.004,'shoes':.002}.get(kind,.003)
    if rooms is not None and rooms.any():r=rooms[own];least=np.where(r>0,r,least)
    # A turned hem lies closer to the body than the cloth in front of it.
    turned=np.concatenate([turned,np.zeros(len(Q)-len(turned),bool)]);least=np.where(turned,.4*least,least)
    tie=None
    if layers is not None and layers.any():
        # Two layers of one outfit move together on a different body.
        up,low=np.nonzero(layers[own]==2)[0],np.nonzero(layers[own]==1)[0];now_=REFERENCE[ident][0];dist,k=cKDTree(now_[low]).query(now_[up]);tie=np.arange(len(Q));tie[up[dist<.03]]=low[k[dist<.03]]
    # Only the first strip of a turned hem is ever seen. The rest could come
    # through the cloth on another body.
    kept=~turned[T].all(1)
    if kind=='bottom':
        # The flap behind a fly faces inwards and is never wanted in front of it.
        W=REFERENCE[ident][0];q=W[T];f=np.cross(q[:,1]-q[:,0],q[:,2]-q[:,0]);m=q.mean(1);ground=P[:human.count,1].min()
        kept&=~((np.abs(m[:,0])<.07)&(m[:,2]>.02)&(m[:,1]>ground+.6)&(m[:,1]<W[:,1].max()-.04)&(f[:,2]<-.2*np.linalg.norm(f,axis=1)));print('  ',(~kept).sum(),'hidden faces dropped')
    corners=np.concatenate([T.reshape(-1,1),np.round(d['uv']*65536).astype(np.int64)],1)
    pairs,first,index=np.unique(corners,axis=0,return_index=True,return_inverse=True)
    maps=maps(ident,REFERENCE[ident][0],d,weave,stitched(REFERENCE[ident][0],T,d,bands,sewn,weave,size)) if maps else {}
    step=float(max(5e-5,np.abs(Q).max()/32000))
    save(ident,kind,{'scale':[None]*3,'maps':maps,'cloth':fabric,'weave':round(weave,3),'smooth':smooth,'step':step,**info},{
        'ref':ref.astype(np.uint16),'share':np.round(share*65535).astype(np.uint16),'offset':np.round(off/step).astype(np.int16),
        'rest':np.round(Q/step).astype(np.int16),'gap':np.clip(np.round(np.minimum(room,least)*1e4),-127,127).astype(np.int8),
        'slack':np.full(len(Q),round(255*slack),np.uint8),**({'trim':np.round(255*two).astype(np.uint8)} if two.any() else {}),**({'tie':tie.astype(np.uint16)} if tie is not None else {}),
        'source':pairs[:,0].astype(np.uint16),'uv':np.round(d['uv'][first],5).astype(np.float32),
        'index':index.reshape(-1,3)[kept].reshape(-1).astype(np.uint16),'skin':skin,'weight':weight,'hide':d['hide'].astype(np.uint16)})
    np.savez(root/f'private/people/characters/drape/{ident}-ref.npz',Q=REFERENCE[ident][0],T=T)
REFERENCE={}
def lying(ident):
    """A garment draped earlier, for the next layer to rest on."""
    if not ident:return None
    f=root/f'private/people/characters/drape/{ident}-ref.npz'
    if ident not in REFERENCE:a=np.load(f);REFERENCE[ident]=(a['Q'],a['T'])
    return REFERENCE[ident]

def plain_cloth(normal=None,strength=.6,size=1024):
    """No colour map: thread detail and tint come from the material."""
    def make(ident,Q,d,weave,sewn):
        height,trim=sewn
        n=bumps(height,weave,size,flat(normal,size,strength) if normal else None)
        return {'normal':keep(n,f'wear-{ident}-normal.webp',88)}
    return make
def grain(path,normal=None,strength=.8,size=1024,low=.45,box=None):
    """A photographed cloth with its own colour divided out."""
    def make(ident,Q,d,weave,sewn):
        a=np.asarray(Image.open(path).convert('RGB').resize((size,size),Image.LANCZOS),float)/255
        L=(a**2.2)@[.2126,.7152,.0722];img,seen=raster(d['uv'].reshape(-1,3,2),np.ones((len(d['T']),3,1)),size)
        L=spill(L,ndimage.binary_erosion(seen,iterations=1));m=np.median(L[seen]);top=np.percentile(L[seen],98)
        L=np.clip(L/top,0,1);g=np.round(np.clip(L**(1/2.2),low*.5,1)*255).astype(np.uint8)
        maps={'albedo':keep(Image.fromarray(np.repeat(g[...,None],3,2)),f'wear-{ident}-albedo.webp',86)}
        maps['normal']=keep(bumps(sewn[0],weave,size,flat(normal,size,strength) if normal else None),f'wear-{ident}-normal.webp',88)
        return maps
    return make

def unlined(V,faces,P,human):
    """Drop hems already turned under. The cloth gets its own after draping."""
    T=human.tris;n=np.cross(P[T[:,1]]-P[T[:,0]],P[T[:,2]]-P[T[:,0]]);N=np.zeros_like(P)
    for k in range(3):np.add.at(N,T[:,k],n)
    used=np.unique(T);tree=cKDTree(P[used]);inward=[]
    for f in faces:
        q=V[[c[0] for c in f]];m=np.cross(q[2]-q[0],q[-1]-q[1]);a=N[used[tree.query(q.mean(0))[1]]]
        inward.append(m@a<-.15*np.linalg.norm(m)*np.linalg.norm(a))
    alive=set(range(len(faces)))
    while True:
        count={}
        for i in alive:
            f=faces[i]
            for a,b in zip(f,f[1:]+f[:1]):count.setdefault(frozenset((a[0],b[0])),[]).append(i)
        gone={i for e,l in count.items() if len(l)==1 for i in l if inward[i]}
        if not gone:break
        alive-=gone
    return [faces[i] for i in sorted(alive)]
def used_only(faces,*rows):
    used=np.unique([c[0] for f in faces for c in f]);to=np.full(len(rows[0]),-1);to[used]=np.arange(len(used))
    return [[(int(to[a]),b) for a,b in f] for f in faces],*[r[used] for r in rows]

def covered(V,faces,l,inner,outer,P,human,keep_=1):
    """Drop cloth that lies wholly under another layer of the same outfit. It
    can't be seen, and could only come through on somebody rounder."""
    part=np.array([l[f[0][0]] for f in faces]);corner=lambda f:[c[0] for c in f];S=[]
    for i in np.nonzero(np.isin(part,outer))[0]:
        q=V[corner(faces[i])];q=q if len(q)==4 else np.concatenate([q,q[-1:]])
        for a in np.linspace(0,1,5):
            for b in np.linspace(0,1,5):S.append((q[0]*(1-a)+q[1]*a)*(1-b)+(q[3]*(1-a)+q[2]*a)*b)
    S=np.array(S);tree=cKDTree(S);T=human.tris;n=np.cross(P[T[:,1]]-P[T[:,0]],P[T[:,2]]-P[T[:,0]]);skin_=cKDTree(P[T].mean(1))
    seen=np.ones(len(V),bool);own=np.unique([c for i in np.nonzero(np.isin(part,inner))[0] for c in corner(faces[i])])
    for v in own:
        m=n[skin_.query(V[v],8)[1]].sum(0);m/=np.linalg.norm(m);d=S[tree.query_ball_point(V[v],.06)]-V[v]
        if len(d):up=d@m;seen[v]=not((up>-.012)&(np.linalg.norm(d-up[:,None]*m,axis=1)<.012)).any()
    for _ in range(keep_):
        more=seen.copy()
        for i in np.nonzero(np.isin(part,inner))[0]:
            c=corner(faces[i])
            if seen[c].any():more[c]=True
        seen=more
    left=[f for f,p in zip(faces,part) if p not in inner or seen[corner(f)].any()];print('  ',len(faces)-len(left),'hidden faces dropped');return left

def open_sleeve(V,faces,P):
    """This shirt's sleeve is turned in as far as the elbow, and the inner layer
    comes through when the arm bends. Keep only the turn at the cuff."""
    h=open_sleeve.human;joint=np.array(h.names)[h.skin[:h.count,0]];left=[];gone=0
    at=lambda n,q:P[:h.count][joint==n+q].mean(0);bones=[(at('lowerarm_',q),at('hand_',q)) for q in 'lr']
    for f in faces:
        q=V[[c[0] for c in f]];m=q.mean(0);a,b=bones[0 if m[0]>0 else 1];d=b-a;t=(m-a)@d/(d@d)
        if .1<t<.74 and np.linalg.norm(m-a-t*d)<.12:
            r=m-a-t*d;n=np.cross(q[2]-q[0],q[-1]-q[1] if len(q)==4 else q[1]-q[0]);n=n if len(q)==4 else -n
            if n@r<-.2*np.linalg.norm(n)*np.linalg.norm(r):gone+=1;continue
        left.append(f)
    print('  ',gone,'faces inside the sleeves dropped');return V,left

def longer_front(V,faces,P):
    """The shirt in these suits is a short insert. Pull its lower end down, so
    that it still fills the opening on a rounder chest."""
    V=V.copy();part=longer_front.part;q=np.nonzero((part==7)&(V[:,2]>.05))[0];low,high=V[q,1].min(),V[q,1].min()+.11
    t=np.clip((high-V[q,1])/(high-low),0,1);V[q,1]-=.075*t*t;V[q,0]*=1+.7*t
    # It lies between the skin and the jacket. Where there is no room for all
    # three, the skin gives way, for it is never drawn there.
    near=lambda A:(lambda A:A[cKDTree(A[:,:2]).query(V[q,:2],6)[1]][:,:,2])(A[(A[:,2]>.03)&(np.abs(A[:,0])<.2)])
    z=np.minimum(near(P).max(1)+.005,near(V[part==8]).min(1)-.009)
    V[q,2]=np.where(t>.02,z,V[q,2]);return V,faces

def suit(ident,kind,human,folder,part,fabric,shape='m',options={},turned=True,held=(),second=(),edit=None,hold=None,rooms={},hidden=None,whole=(),push={},**more):
    """`held` parts keep their place instead of falling. `second` parts take
    the trim colour. `edit` may move or drop faces before draping. `whole`
    parts of a lower layer stay complete under the one above. `push` moves a
    part further from the body."""
    faces,uv,scale,ref,share,offset,l=garment(folder,part);P=human.body(**BODIES[shape])
    V=place(P,scale,ref,share,offset)
    longer_front.part=l
    if edit:V,faces=edit(V,faces,P)
    if push:
        T=human.tris;n=np.cross(P[T[:,1]]-P[T[:,0]],P[T[:,2]]-P[T[:,0]]);skin_=cKDTree(P[T].mean(1));m=n[skin_.query(V,12)[1]].sum(1);m/=np.linalg.norm(m,axis=1,keepdims=True)
        V=V+m*np.array([push.get(int(k),0) for k in l])[:,None]
    if hidden:faces=covered(V,faces,l,[p for p in hidden[0] if p not in whole],hidden[1],P,human)
    if turned:faces=unlined(V,faces,P,human)
    faces,V,ref,share,l=used_only(faces,V,ref,share,l)
    return cloth(ident,kind,human,fabric=fabric,shape=shape,options=options,faces=faces,uv=uv,V=V,ref=ref,share=share,
        held=(np.isin(l,held)|(np.bincount(l)[l]<100)|(hold(V) if hold else False)).astype(float),rooms=np.array([rooms.get(int(k),0) for k in l]),layers=(np.isin(l,hidden[0])*1+np.isin(l,hidden[1])*2) if hidden else None,trim=np.isin(l,second).astype(float),**more)

C=system/'clothes'
HAIR=system/'hair'

O=packs/'hair01/hair'
STYLES={'short-01':HAIR/'short01','short-02':HAIR/'short02','short-03':HAIR/'short03','short-04':HAIR/'short04',
    'crop-01':O/'culturalibre_hair_02','bob-01':HAIR/'bob01','bob-02':HAIR/'bob02','long-01':HAIR/'long01','long-03':O/'culturalibre_hair_01',
    'ponytail-01':HAIR/'ponytail01','bun-01':O/'rehmanpolanski_hair_bun_brown','braid-01':HAIR/'braid01','braids-02':O/'elvs_double_mh_braid','braid-03':O/'elvs_french_braid_variation'}

def tube(points,r,n=8):
    """A cord along a curve, with texture coordinates in metres."""
    P=np.array(points,float);t=np.gradient(P,axis=0);t/=np.linalg.norm(t,axis=1,keepdims=True)
    a=np.cross(t,[0,0,1.]);a/=np.linalg.norm(a,axis=1,keepdims=True)+1e-9;b=np.cross(t,a)
    q=np.arange(n)*2*np.pi/n;V=(P[:,None]+r*(np.cos(q)[None,:,None]*a[:,None]+np.sin(q)[None,:,None]*b[:,None])).reshape(-1,3)
    T=[];U=[]
    for i in range(len(P)-1):
        for j in range(n):
            k=(j+1)%n;A,B,C_,D=i*n+j,i*n+k,(i+1)*n+k,(i+1)*n+j
            T+=[(A,B,C_),(A,C_,D)];u=lambda y,x:(x*2*np.pi*r/n,y*.01);U+=[u(i,j),u(i,j+1),u(i+1,j+1),u(i,j),u(i+1,j+1),u(i+1,j)]
    return V,np.array(T),np.array(U)

# Rings of the lowered hood, outside to in: half width, then height and depth
# at the chest, shoulder and back, in millimetres.
HOOD=[[114,936,122,1032,46,924,-61],[132,944,139,1052,43,889,-83],[139,951,150,1063,41,874,-98],[143,959,154,1070,42,877,-112],
 [145,966,155,1075,44,895,-122],[143,970,153,1077,47,924,-121],[139,973,150,1077,50,948,-109],[134,975,148,1076,52,958,-95],[133,976,151,1080,53,961,-103],
 [130,980,154,1086,55,975,-105],[126,984,155,1090,58,989,-92],[121,987,153,1091,61,998,-79],[117,989,151,1090,63,1002,-74],[115,990,156,1094,65,1005,-81],
 [111,993,159,1099,67,1010,-84],[106,997,159,1103,70,1018,-81],[103,1000,158,1106,72,1022,-77],[101,1002,158,1108,73,1025,-76],[95,1005,155,1110,76,1028,-69],
 [90,1004,149,1109,78,1027,-62],[86,998,144,1105,79,1020,-41],[83,988,136,1102,81,1078,-6],[78,975,128,1098,82,1111,17],[72,965,121,1095,83,1118,27],[64,953,114,1064,78,1106,53]]
def hood(at,scale,n=56):
    def make(Q,T,d,S,human):
        H=np.array(HOOD,float)/1000;V=[];run=np.zeros(n+1);last=None;U=np.zeros((len(H),n+1,2))
        for j,(w,fy,fz,sy,sz,by,bz) in enumerate(H):
            i=np.arange(n+1);u=i/n;off=i-np.round(2*u)*n/2;st=np.abs(off)==1
            a=2*np.pi*((i%n-np.where(st,.76*off,0))/n-.5);s,c=np.sin(a),np.cos(a);back=c<0
            x=w*s;y=sy+(np.where(back,by,fy)-sy)*c*c;z=sz+(np.where(back,bz,fz)-sz)*np.abs(c)*(1+.42*s*s)
            drop=(1.09-y)/.22;f=.004*np.sin(5*a+drop*4)+.0026*np.cos(9*a-drop*3)+.0016*np.sin(13*a+drop*6)
            x=x+s*f+np.where(back,.012*drop*c*c,0);y=y+(.005+.005*drop)*s+.003*np.sin(3*a+drop*3)+.55*f-np.where(back,0,.009*(1-np.abs(s))**3)
            z=z+c*(f*np.where(back,1,1-.63*c*c)+np.where(st,.0011,np.where(off==0,-.0016,0)))
            q=(np.stack([x,y,z],1)-[0,1.05,.045])*scale+at
            if last is not None:run=run+np.linalg.norm(q-last,axis=1)
            U[j]=np.stack([u*.672,run],1);V.append(q);last=q
        T2,U2=[],[]
        for j in range(len(H)-1):
            for i in range(n):
                A,B,C_,D=(j,i),(j,i+1),(j+1,i+1),(j+1,i)
                for t in((A,B,C_),(A,C_,D)):T2.append([q[0]*n+q[1]%n for q in t]);U2+=[U[q] for q in t]
        V=np.concatenate([v[:n] for v in V]);T2=np.array(T2);U2=np.array(U2)
        if ((np.cross(V[T2[:,1]]-V[T2[:,0]],V[T2[:,2]]-V[T2[:,0]]))[:n*6].sum(0)*(V[T2[:n*6,0]].mean(0)-at)).sum()<0:pass
        m=1/d['metres'];yield V,T2,U2*m+[.02,.02],0.
        # Two cords hang from the front of the opening.
        for x,l in((-.034,.2),(.036,.185)):
            top=at+[x,-.055*scale,.0];y=np.linspace(top[1],top[1]-l,16);front=Q[(np.abs(Q[:,0]-x)<.03)&(Q[:,2]>at[2])]
            z=np.array([front[np.argsort(np.abs(front[:,1]-v))[:6],2].max() for v in y])+.006;z[0]+=.012;z[1]+=.006
            for _ in range(3):z[1:-1]=np.maximum(z[1:-1],(z[:-2]+z[2:])/2)
            v,t,u=tube(np.stack([np.full(16,x)+.004*np.sin(y*22),y,z],1),.0026);yield v,t,u*m+[.02,.45],1.
    return make

def feet(Q,T,ankle=.1):
    """Each shoe's own frame: heel, direction to the toe, length, and the
    height of its upper surface over that plan."""
    from scipy.interpolate import LinearNDInterpolator
    n=np.zeros_like(Q);f=np.cross(Q[T[:,1]]-Q[T[:,0]],Q[T[:,2]]-Q[T[:,0]])
    for k in range(3):np.add.at(n,T[:,k],f)
    n/=np.linalg.norm(n,axis=1,keepdims=True)+1e-12;low=Q[:,1].min();r=[]
    for side in(1,-1):
        k=(Q[:,0]*side>0)&(Q[:,1]<low+ankle);q=Q[k];z=np.argsort(q[:,2]);c=len(z)//6
        a=q[z[-c:]].mean(0)-q[z[:c]].mean(0);a[1]=0;a/=np.linalg.norm(a);b=np.array([a[2],0,-a[0]]);t=q@a
        heel=a*t.min()+b*np.median((q@b)[t>np.quantile(t,.5)]);up=k&(n[:,1]>.12)&(Q[:,1]>low+.03);u=Q[up]-heel
        r.append((side,heel,a,b,np.ptp(t),LinearNDInterpolator(np.stack([u@a,u@b],1),Q[up][:,1])))
    return r
def laces(first=.40,last=.665,rows=6,half=(.021,.015),r=.0021,bow=True):
    """Crossed laces and a bow, laid on the instep."""
    def make(Q,T,d,S,human):
        for side,heel,a,b,L,top in feet(Q,T):
            m=1/d['metres']
            def lay(f,l,lift):
                f,l=np.broadcast_arrays(np.asarray(f,float),np.asarray(l,float));y=top(f,l);y=np.where(np.isfinite(y),y,np.nanmax(y))
                for _ in range(2):y[1:-1]=np.maximum(y[1:-1],(y[:-2]+y[2:])/2)
                p=heel+f[:,None]*a+l[:,None]*b;p[:,1]=y+lift;return p
            f=np.linspace(last,first,rows)*L;w=np.linspace(half[1],half[0],rows);t=np.linspace(-1,1,13)
            paths=[lay(f[0]+0*t,t*w[0],.0016+.0008*(1-t*t))]
            for i in range(rows-1):
                for s_ in(1,-1):paths.append(lay(f[i]+(f[i+1]-f[i])*(t+1)/2,s_*t*(w[i]+(w[i+1]-w[i])*(t+1)/2),.0016+(.0032 if s_>0 else .0008)*(1-t*t)))
            if bow:
                u=np.linspace(0,1,22);c=f[0]-.002
                for s_ in(1,-1):
                    paths.append(lay(c-.011*np.sin(2*np.pi*u)-.012*np.sin(np.pi*u),s_*.03*np.sin(np.pi*u),.004+.004*np.sin(np.pi*u)))
                    paths.append(lay(c-.036*u[:16],s_*(.004+.03*u[:16]**1.3),.0035+.001*np.cos(9*u[:16])))
            for q in paths:
                v,tr,uv=tube(q,r,6);yield v,tr,uv*m+[.02,.02],1.,3 if side>0 else 4
    return make
def panels(kind):
    """Stitched seams of a trainer, drawn in the shoe's own plan."""
    def draw(p,n,frames):
        h=np.zeros(p.shape[:2])
        for side,heel,a,b,L,_ in frames:
            u=p-heel;f,l,y=u@a,u@b*side,p[...,1]-frames.low;on=(p[...,0]*side>0)&(y<.12)
            stay=outline(f,np.abs(l),[(.37*L,-.1),(.37*L,.029),(.55*L,.026),(.735*L,.019),(.735*L,-.1)]);throat=outline(f,np.abs(l),[(.3*L,-.1),(.3*L,.011),(.70*L,.0075),(.70*L,-.1)])
            g=np.where(n[...,1]>.05,patch(stay,.0011)-.0014*np.clip(.5-throat/.0012,0,1),0)
            back=outline(f,y,[(-.02,-.02),(-.02,.075),(.02*L,.082),(.12*L,.062),(.23*L,.02),(.23*L,-.02)]);g+=np.where(n[...,1]<.75,patch(back,.0009),0)
            if kind=='runner':
                g+=np.where(np.abs(n[...,1])<.8,seam((l*0+y)-(.034+.11*(f/L-.35)),.0011,.0007)*((f>.28*L)&(f<.62*L)),0)
                # Open knit over the toes.
                k=(f>.72*L)&(n[...,1]>.1);g+=np.where(k,-.0006*np.clip(np.cos(2*np.pi*f/.0052)*np.cos(2*np.pi*l/.0052)-.45,0,1),0)
            h=np.where(on,g,h)
        return h
    return draw

def jobs(h):
    open_sleeve.human=h
    plain=lambda *a:lambda:convert(*a,h)
    made=lambda *a,**k:lambda:suit(a[0],a[1],h,*a[2:],**k)
    S=lambda n,k:C/n/f'{n}_{k}.png'
    top=dict(frames=80,extra=.025,ease=.003,bend=.35,mass=.2,presmooth=2,gap=.005,flare=.02)
    trouser=dict(levels=1,frames=60,extra=.012,bend=3,mass=.4,stiff=25,pin=[['top',0,.05,1]],presmooth=1)
    M4,F1,WOOL='male_casualsuit04','female_casualsuit01',packs/'pants01/clothes/toigo_wool_pants'
    SHOE=dict(levels=1,lining=0,frames=0,reach=.03,erode=1);foot=dict(turned=False,soften=2,smooth=4)
    placket=lambda V:(np.abs(V[:,0])<.022)&(V[:,2]>.02)
    def cuffed(V,faces,P):
        # Gathered at the ankle instead of hanging over the shoe.
        faces=[q for q in faces if np.mean([V[c[0],1] for c in q])>.085];V=V.copy()
        for side in(-1,1):
            k=(V[:,0]*side>0)&(V[:,1]<.3);c=np.median(V[k&(V[:,1]<.16)],0);t=np.clip((.17-V[k,1])/.05,0,1)*.3-.1*np.clip(1-abs(V[k,1]-.2)/.08,0,1)
            V[k,0]+=(c[0]-V[k,0])*t;V[k,2]+=(c[2]-V[k,2])*t
        return V,faces
    ring={'neck':('rib',.02),'hem':('double',.024),'cuff':('double',.022)}
    ribbed={'neck':('rib',.026),'hem':('rib',.055),'cuff':('rib',.06)}
    def kangaroo(p,n):
        x,y,z=p[...,0],p[...,1],p[...,2];s=outline(np.abs(x),y,[(-.1,.95),(.158,.95),(.158,1.0),(.105,1.125),(-.1,1.125)])
        return np.where((n[...,2]>.25),patch(s,.0018),0)
    def slit(p,n):
        # Slanted hand pockets, a fly and back welts.
        x,y=np.abs(p[...,0]),p[...,1];front=n[...,2]>.1
        a=(x-.105)*.86-(y-.985)*-.5;h=np.where(front&(y>.86)&(y<1.0),seam(a,.0012,.0014)+seam(a+.006,.0006,.0004),0)
        h+=np.where(front&(p[...,0]<.04)&(y>.84),seam(np.abs(p[...,0]-.0),.0009,.0009),0)
        w=outline(x,y,[(.045,.925),(.155,.93),(.155,.937),(.045,.932)]);return h+np.where(n[...,2]<-.1,patch(w,.0012),0)
    return {
      'eyes':plain('eyes','eyes',src/'makehuman/makehuman/data/eyes/high-poly',0,{}),
      'teeth':plain('teeth','teeth',system/'teeth/teeth_base',512,{}),
      **{f'lashes-0{i+1}':plain(f'lashes-0{i+1}','lashes',system/f'eyelashes/{n}',512,{}) for i,n in enumerate(('eyelashes01','eyelashes02'))},
      **{f'brows-0{i+1}':plain(f'brows-0{i+1}','brows',system/f'eyebrows/eyebrow{n:03}',512,{}) for i,n in enumerate((1,5,7,9,10,6))},
      **{'hair-'+k:plain('hair-'+k,'hair',f,1024,{}) for k,f in STYLES.items()},
      'jeans':made('jeans','bottom',C/'male_casualsuit06',[1],'denim','m',trouser,maps=grain(S('male_casualsuit06','diffuse'),S('male_casualsuit06','normal'),.8),bands={'foot':('hem',.014)}),
      'jeans-slim':made('jeans-slim','bottom',C/F1,[1],'denim','f',trouser,maps=grain(S(F1,'diffuse'),S(F1,'normal'),.7),bands={'foot':('hem',.012)}),
      'chinos':made('chinos','bottom',WOOL,None,'twill','m',{**trouser,'extra':.02,'bend':1.5},maps=plain_cloth(),bands={'foot':('hem',.03),'waist':('double',.034)},sewn=slit),
      'joggers':made('joggers','bottom',WOOL,None,'fleece','m',{**trouser,'ease':.006,'extra':.03,'bend':1},edit=cuffed,maps=plain_cloth(),bands={'foot':('rib',.05),'waist':('rib',.035)}),
      'shorts':made('shorts','bottom',WOOL,None,'twill','m',{**trouser,'extra':.02,'bend':1.5,'ease':.004},edit=lambda V,f,P:(V,[q for q in f if np.mean([V[c[0],1] for c in q])>.5]),maps=plain_cloth(),bands={'cuff':('hem',.03),'foot':('hem',.03),'hem':('hem',.03),'waist':('double',.034)},sewn=slit),
      'leggings':made('leggings','bottom',C/'female_sportsuit01',[1],'jersey','f',{**trouser,'extra':0,'frames':0},maps=plain_cloth(),bands={'foot':('double',.02),'waist':('double',.05)}),
      'tee':made('tee','top',C/M4,[0],'jersey','m',{**top,'levels':2,'longer':.05},under='jeans',maps=plain_cloth(S(M4,'normal'),.35),bands=ring,soften=24),
      'tee-fit':made('tee-fit','top',C/F1,[0],'jersey','f',{**top,'levels':1,'longer':.1},under='jeans-slim',maps=plain_cloth(S(F1,'normal'),.35),bands=ring,soften=8),
      'longsleeve':made('longsleeve','top',C/'male_casualsuit02',[1],'jersey','m',{**top,'levels':1},under='jeans',maps=plain_cloth(S('male_casualsuit02','normal'),.5),bands=ring),
      'sweater':made('sweater','top',packs/'shirts01/clothes/toigo_fisherman_sweater',None,'knit','m',{**top,'levels':1,'ease':.008,'bend':2,'mass':.35,'thick':.004},under='jeans',maps=plain_cloth(),bands=ribbed),
      'hoodie':made('hoodie','top',C/'male_casualsuit02',[1],'fleece','m',{**top,'levels':1,'ease':.014,'longer':.03,'extra':.04,'bend':2,'mass':.35,'thick':.004},under='jeans',maps=plain_cloth(),bands={'hem':('rib',.05),'cuff':('rib',.055)},sewn=kangaroo,add=hood(np.array([0,1.455,.02]),1.02)),
      'shirt':made('shirt','top',C/'male_casualsuit03',[0],'twill','m',{**top,'levels':1,'lining':0,'bend':1.2,'pin':[['top',0,.075,1]]},turned=False,edit=open_sleeve,hold=placket,under='jeans',maps=plain_cloth(S('male_casualsuit03','normal'),.8)),
      'shirt-fit':made('shirt-fit','top',C/'female_elegantsuit01',[1],'twill','f',{**top,'levels':1,'lining':0,'bend':1.2,'longer':.09,'pin':[['top',0,.075,1]]},turned=False,hold=placket,under='jeans-slim',maps=plain_cloth(S('female_elegantsuit01','normal'),.8)),
      'jacket':made('jacket','top',C/'male_casualsuit05',[0,1,2],'canvas','m',{**top,'levels':1,'lining':0,'bend':6,'frames':0},turned=False,second=(0,2),held=(0,2),hidden=((2,),(1,)),rooms={1:.014,0:.005,2:.004},under='jeans',maps=plain_cloth(S('male_casualsuit05','normal'),1)),
      # Its hem band is a separate hoop, so the shirt turns its own hem instead.
      'polo':made('polo','top',packs/'shirts01/clothes/namuhekam_male_polo_shirt',[0,1,3,4],'jersey','m',{**top,'levels':1,'lining':0,'longer':.03,'pin':[['top',0,.07,1]]},turned=False,held=(0,),under='jeans',maps=plain_cloth(),bands={'hem':('double',.024)},soften=8),
      'derby':made('derby','shoes',C/'shoes01',None,'leather','m',SHOE,second=(2,3),info={'second':0x4a4c52},maps=grain(S('shoes01','diffuse'),S('shoes01','normal'),.8),**foot),
      'boots':made('boots','shoes',packs/'shoes01/clothes/toigo_ankle_boots_male',None,'leather','m',{**SHOE,'sole':dict(y=.022,out=.002,rake=.03)},info={'second':0x24211f},maps=plain_cloth(),**foot),
      'sneakers':made('sneakers','shoes',C/'shoes05',None,'canvas','m',{**SHOE,'sole':dict(y=.03,out=.0028,cap=.042)},second=(2,3),maps=plain_cloth(),add=laces(),sewn=panels('canvas'),**foot),
      'trainers':made('trainers','shoes',C/'shoes05',None,'knit','m',{**SHOE,'sole':dict(y=.037,out=.0042,rake=.075)},second=(2,3),maps=plain_cloth(),add=laces(.42,.655,5),sewn=panels('runner'),**foot),
      'dungarees':made('dungarees','outfit',C/'male_worksuit01',None,'denim','m',{**trouser,'levels':1,'lining':0,'frames':0},turned=False,second=(0,),hidden=((0,),(2,)),rooms={2:.014,0:.003},push={2:.005},maps=grain(S('male_worksuit01','diffuse'),S('male_worksuit01','normal'),.8)),
      'suit':made('suit','outfit',packs/'suits01/clothes/toigo_male_suit_3',None,'wool','m',{**trouser,'levels':0,'lining':0,'frames':0},turned=False,second=(7,),hidden=((6,7,12),(8,)),rooms={8:.013,12:.004,6:.008,7:.007},whole=(6,7),edit=longer_front,push={8:.003},maps=plain_cloth()),
      'suit-fit':made('suit-fit','outfit',packs/'suits01/clothes/toigo_female_suit_2',None,'wool','f',{**trouser,'levels':0,'lining':0,'frames':0},turned=False,second=(7,),hidden=((6,7,12),(8,)),rooms={8:.013,12:.004,6:.008,7:.007},whole=(6,7),edit=longer_front,push={8:.003},maps=plain_cloth()),
    }

if __name__=='__main__':
    human=Human();todo=jobs(human)
    names=sys.argv[1:] or list(todo)
    for name in names:
        # Trousers first: shirts are laid over them.
        try:todo[name]()
        except Exception as e:
            if len(names)==1:raise
            print('FAILED',name,repr(e)[:300])
