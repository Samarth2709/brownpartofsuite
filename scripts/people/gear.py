"""Hats, headphones and glasses.

  private/venv/bin/python scripts/people/gear.py [id ...]

The beanie, cap and headphones are modelled here round the shared head. The
glasses are CC0 frames without their lenses, which would need sorting with the
eyes and lashes behind them. The first `crown` corners of a hat are the part
that presses the hair down (see `tuck` in src/people/figure.js).
"""
import sys
import numpy as np
from scipy.interpolate import RBFInterpolator
import wear
from strands import smooth

class Skull:
    """Distance to the skin in any direction from the middle of the head."""
    middle=np.array([0,.765,.035])
    def __init__(self,human):
        P=human.P[:human.count];x=np.abs(P[:,0]);ear=(x>.0735)&(P[:,1]<.79)&(P[:,2]<.075)
        k=np.unique(human.tris);k=k[(k<human.count)];k=k[(P[k,1]>.655)&~ear[k]&(P[k,2]<.152)]
        d=P[k]-self.middle;r=np.linalg.norm(d,axis=1);d/=r[:,None]
        # The outermost skin in each direction, not the mouth or ear canal.
        near=(d@d.T)>.9965;top=np.where(near,r[None],0).max(1);k=r>top-.004
        self.fit=RBFInterpolator(d[k],r[k],neighbors=40,smoothing=2e-4,kernel='thin_plate_spline')
    def __call__(self,d):return self.fit(np.asarray(d).reshape(-1,3)).reshape(np.shape(d)[:-1])

class Mesh:
    def __init__(self):self.V,self.T,self.uv,self.mark,self.n,self.tied=[],[],[],[],0,[]
    def grid(self,P,uv,mark=0.,wrap=False,flip=False):
        """A sheet of points, first axis up, second along."""
        a,b=P.shape[:2];i=np.arange(a*b).reshape(a,b)+self.n;j=np.roll(i,-1,1) if wrap else i[:,1:];i0=i if wrap else i[:,:-1]
        q=np.stack([i0[:-1],j[:-1],j[1:],i0[1:]],-1).reshape(-1,4);t=np.concatenate([q[:,[0,1,2]],q[:,[0,2,3]]]);c=np.asarray(uv).reshape(a,-1,2)
        w=c.shape[1];ij=np.arange(a*w).reshape(a,w);u=np.stack([ij[:-1,:-1],ij[:-1,1:],ij[1:,1:],ij[1:,:-1]],-1)[:,:b if wrap else b-1].reshape(-1,4);u=np.concatenate([u[:,[0,1,2]],u[:,[0,2,3]]])
        if flip:t,u=t[:,::-1],u[:,::-1]
        self.V.append(P.reshape(-1,3));self.T.append(t);self.uv.append(c.reshape(-1,2)[u]);self.mark.append(np.broadcast_to(np.asarray(mark,float),(a,b)).ravel());self.n+=a*b
    def save(self,ident,kind,human,fabric,weave,maps={},**info):
        V,T,uv,two=np.concatenate(self.V),np.concatenate(self.T),np.concatenate([u.reshape(-1,2) for u in self.uv]),np.concatenate(self.mark)
        ref,share=wear.hang(V,np.zeros(len(V),int),human.P,human)
        # A stiff piece follows one place on the head, or it would crumple.
        for a,b,at in self.tied:ref[a:b],share[a:b]=wear.hang(np.array([at]),np.zeros(1,int),human.P,human)
        head=human.names.index('head')
        off=V-(human.P[ref]*share[...,None]).sum(1);pairs,first,index=np.unique(np.concatenate([T.reshape(-1,1),np.round(uv*65536).astype(np.int64)],1),axis=0,return_index=True,return_inverse=True)
        skin=np.zeros((len(V),4),np.uint8);skin[:,0]=head;weight=np.zeros((len(V),4),np.uint8);weight[:,0]=255
        wear.save(ident,kind,{'scale':[None]*3,'maps':maps,'cloth':fabric,'weave':weave,'step':2e-5,**info},{'ref':ref.astype(np.uint16),'share':np.round(share*65535).astype(np.uint16),
            'offset':np.round(off/2e-5).astype(np.int16),**({'trim':np.round(255*two).astype(np.uint8)} if two.any() else {}),'source':pairs[:,0].astype(np.uint16),'uv':np.round(uv[first],5).astype(np.float32),
            'index':index.reshape(-1).astype(np.uint16),'skin':skin,'weight':weight,'hide':np.zeros(0,np.uint16)})

def level(a,front,side,back):
    """Height of a rim that dips behind the ears."""
    c=np.cos(a);return np.where(c>0,side+(front-side)*np.abs(c)**1.5,side+(back-side)*np.abs(c)**1.3)

def dome(skull,rim,gap,n,m):
    """Rings of points from the rim to the crown, `gap` metres off the skin."""
    a=np.linspace(0,2*np.pi,n,endpoint=False);y0=rim(a);c=skull.middle
    # Start where a level ray at each angle leaves the skull at the rim's height.
    e0=np.arctan2(y0-c[1],.088);P=np.zeros((m,n,3))
    for i,t in enumerate(np.linspace(0,1,m)):
        e=e0+(np.pi/2-e0)*t;d=np.stack([np.cos(e)*np.sin(a),np.sin(e),np.cos(e)*np.cos(a)],-1);P[i]=c+d*(skull(d)+gap(a,t))[:,None]
    return a,P
def measured(P,weave,at=(0,0)):
    """Texture coordinates in metres: round the rim, then up the side."""
    n=P.shape[1];ring=np.linalg.norm(P[0]-np.roll(P[0],-1,0),axis=1);x=np.concatenate([[0],np.cumsum(ring)]);y=np.concatenate([[0],np.cumsum(np.linalg.norm(np.diff(P,axis=0),axis=-1).mean(1))])
    return np.stack([np.broadcast_to(x,(len(P),n+1)),np.broadcast_to(y[:,None],(len(P),n+1))],-1)/weave+np.array(at)

def beanie(h):
    s=Skull(h);n,weave=72,.68;rim=lambda a:level(a,.793,.774,.716)
    a,top=dome(s,rim,lambda a,t:.0095+.013*smooth(.3,1,t)*(1-.6*np.cos(a)*np.sin(np.pi*t))+.0008*np.sin(5*a)*np.sin(np.pi*t),n,16)
    # The turned-up edge: out, up the outside and back in over the knit.
    out=lambda P,k:P+k*((P-s.middle)/np.linalg.norm(P-s.middle,axis=-1,keepdims=True))
    level_=np.linspace(0,1,16);want=np.linspace(0,.30,7);side=np.stack([np.stack([np.interp(want,level_,top[:,j,k]) for k in range(3)],-1) for j in range(n)],1)
    fold=np.concatenate([out(side[:1],-.003),out(side[:1],.0015),out(side,.0068),out(side[-1:],.0035),out(side[-1:],-.001)]);fold[2]=(fold[2]+out(side[1:2],.0068)[0])/2*1.0;fold[1,:,1]-=.002
    m=Mesh();m.grid(top,measured(top,weave,(.02,.30)),0.,True);m.grid(fold,measured(fold,weave,(.02,.03)),0.,True)
    size=1024;y,x=np.mgrid[0:size,0:size];x=(x+.5)/size*weave;v=1-(y+.5)/size
    rib=.0011*np.abs(np.sin(np.pi*x/.0075))**.7;rib=rib*np.where(v<.24,1.15,.8)
    maps={'normal':wear.keep(wear.bumps(rib,weave,size),'wear-beanie-normal.webp',86)}
    m.save('beanie','hat',h,'knit',weave,maps,crown=16*n)

def cap(h):
    s=Skull(h);n,weave=72,.80;rim=lambda a:level(a,.798,.782,.744)
    # Stiff front panels stand up before they turn over the crown.
    gap=lambda a,t:.0085+.017*np.exp(-((t-.42)/.30)**2)*np.clip(np.cos(a),0,1)**1.2+.006*smooth(.2,.9,t)
    a,top=dome(s,rim,gap,n,16);m=Mesh();m.grid(top,measured(top,weave,(.02,.45)),0.,True)
    inside=top[:3]-.0022*((top[:3]-s.middle)/np.linalg.norm(top[:3]-s.middle,axis=-1,keepdims=True));m.grid(inside,measured(inside,weave,(.02,.40)),0.,True,True)
    # Peak: from the front of the rim outwards, bent down at both sides.
    k=25;b=np.linspace(-1.02,1.02,k);root=np.stack([np.interp(np.sin(b)*0+b,np.concatenate([a[n//2:]-2*np.pi,a[:n//2]]),np.concatenate([top[0,n//2:,j],top[0,:n//2,j]])) for j in range(3)],-1)
    t=np.linspace(0,1,8)[:,None];reach=.074*np.clip(np.cos(b*1.38),0,1)**.55;x=root[:,0]*(1+.02*t)
    z=root[:,2]+reach*t;yy=root[:,1]+.002-.010*t-.17*t**1.2*np.maximum(np.abs(x)-.012,0)**1.35*3.2+.0
    peak=np.stack([x,yy,z],-1);w=np.stack([.12+x/weave,.05+(z-root[:,2].min())/weave],-1)
    m.grid(peak+[0,.0014,0],w,0.,False,True);m.grid(peak-[0,.0014,0],w+[.25,0],0.)
    edge=np.stack([peak[-1]+[0,.0014,0],peak[-1]+[0,0,.0014],peak[-1]-[0,.0014,0]]);m.grid(edge,np.stack([np.stack([.6+edge[0][:,0]/weave,np.full(k,.05+.002*i)],-1) for i in range(3)]),0.,False,True)
    pole=top[-1].mean(0);q=np.linspace(0,np.pi/2,5)[:,None];r=np.linspace(0,2*np.pi,14,endpoint=False);knob=np.stack([.0065*np.cos(q)*np.sin(r),.0045*np.sin(q)+0*r,.0065*np.cos(q)*np.cos(r)],-1)+pole;m.grid(knob,measured(knob,weave,(.9,.9)),0.,True)
    size=1024;y,x=np.mgrid[0:size,0:size];u,v=(x+.5)/size,1-(y+.5)/size;round_=np.linalg.norm(top[0]-np.roll(top[0],-1,0),axis=1).sum()/weave;g=(u-.02)/round_*6;d=np.abs(g-np.round(g))/6*round_*weave
    d=d*np.clip(1-(v-.45)*weave/.17,.03,1);f=wear.seam(d,.0009,.0010)+sum(wear.seam(np.abs(d-.0035),.0005,.0004) for _ in (0,));f=np.where(v>.44,f,0)
    f+=np.where((v>.44)&(v<.52),wear.seam((v-.45)*weave-.020,.0007,.0005),0)
    # Rows of stitching on the peak.
    px,pz=(u-.12)*weave,(v-.05)*weave;f+=np.where((v<.25)&(u<.36),sum(wear.seam(pz-c-.55*np.minimum(0,.0-2.2*px**2)*0-.0,.0006,.0004) for c in np.arange(.02,.12,.0085)),0)
    maps={'normal':wear.keep(wear.bumps(f,weave,size),'wear-cap-normal.webp',86)}
    m.save('cap','hat',h,'twill',weave,maps,crown=16*n)

def headphones(h):
    s=Skull(h);m=Mesh();weave=.5;c=s.middle;cup=np.array([.0,.7335,.046])
    # Band over the crown, leaning back a little, with a padded underside.
    q=np.linspace(-1.42,1.42,41);d=np.stack([np.sin(q),np.cos(q),-.10*np.cos(q)],-1);d/=np.linalg.norm(d,axis=1,keepdims=True);r=s(d)
    r=r+.013;ends=np.abs(q)>1.0;r=np.where(ends,r+.010*smooth(1.0,1.42,np.abs(q)),r);line=c+d*r[:,None];tangent=np.gradient(line,axis=0);tangent/=np.linalg.norm(tangent,axis=1,keepdims=True);side=np.cross(tangent,d);side/=np.linalg.norm(side,axis=1,keepdims=True)
    o=np.linspace(0,2*np.pi,16,endpoint=False);wide=.0135-.006*smooth(.7,1.4,np.abs(q))
    def bar(lift,w,t,keep_=slice(None),mark=0.):
        P=(line+d*lift)[keep_,None]+side[keep_,None]*(np.sign(np.cos(o))*np.abs(np.cos(o))**.6)[None,:,None]*np.broadcast_to(w,q.shape)[keep_,None,None]+d[keep_,None]*(np.sign(np.sin(o))*np.abs(np.sin(o))**.8)[None,:,None]*t
        m.grid(P,measured(P,weave,(.05,.05)),mark,True)
    bar(.005,wide,.0022);first=m.n;bar(-.0005,wide*.9,.0046,slice(7,34),1.)
    for x in(1,-1):
        begin=m.n
        f=np.array([[x,0,0],[0,1,0],[0,0,1.]]);lean=np.array([[1,.10*x,0],[-.10*x,1,0],[0,0,1]])
        def ring(rows,mark):
            P=np.stack([np.stack([np.full(28,u),a_*np.cos(e:=np.linspace(0,2*np.pi,28,endpoint=False)),b_*np.sin(e)],-1) for u,a_,b_ in rows])@f@lean+[x*.0765,cup[1],cup[2]]
            m.grid(P,measured(P,weave,(.05,.4)),mark,True,x<0)
        # Soft cushion, then the hard shell with a rounded rim.
        ring([(.006,.018,.014),(.0035,.024,.019),(.003,.030,.024),(.006,.0345,.0285),(.012,.0355,.0295),(.017,.034,.028),(.0185,.031,.025)],1.)
        ring([(.0175,.029,.024),(.018,.0325,.0265),(.0205,.0335,.0275),(.027,.0325,.0265),(.0315,.0285,.0225),(.0335,.019,.015),(.0342,.0,.0)],0.)
        ends=np.array([line[-1 if x>0 else 0],cup+[x*.1035,.018,0],cup+[x*.1075,.0,0]]);t=np.linspace(0,1,7);path=np.stack([np.interp(t,[0,.55,1],ends[:,k]) for k in range(3)],-1)
        v,tr,uv=wear.tube(path,.0042,8);m.V.append(v);m.T.append(tr+m.n);m.uv.append(uv/weave+[.3,.6]);m.mark.append(np.zeros(len(v)));m.n+=len(v)
        m.tied.append((begin,m.n,[x*.0735,.752,.078]))
    m.save('headphones','headphones',h,'plastic',weave,crown=first,second=0x1b1b1d)

def spectacles(h,ident,folder,part,fabric):
    faces,uv,scale,ref,share,off,l=wear.garment(wear.packs/'glasses01/clothes'/folder,part);V=wear.place(h.P,scale,ref,share,off)
    T=[];U=[]
    for f in faces:
        for i in range(1,len(f)-1):T.append([f[0][0],f[i][0],f[i+1][0]]);U.append([uv[f[k][1]] for k in(0,i,i+1)])
    used,back=np.unique(np.array(T),return_inverse=True);m=Mesh();m.V=[V[used]];m.T=[back.reshape(-1,3)];m.uv=[np.array(U)];m.mark=[np.zeros(len(used))]
    # Arms are tied to the temples, the front to the bridge of the nose.
    m.save(ident,'glasses',h,fabric,.3)

if __name__=='__main__':
    human=wear.Human()
    todo={'beanie':lambda:beanie(human),'cap':lambda:cap(human),'headphones':lambda:headphones(human),
        'glasses-01':lambda:spectacles(human,'glasses-01','spamrakuen_tbm_glasses_frames_01',None,'plastic'),
        'glasses-02':lambda:spectacles(human,'glasses-02','kwnet_at_optical_glasses',[2,3,4],'metal')}
    for name in sys.argv[1:] or todo:todo[name]()
