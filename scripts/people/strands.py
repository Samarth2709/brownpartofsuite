"""Beards, close crops and curls, grown from the head itself.

  private/venv/bin/python scripts/people/strands.py [id ...]

Small cards with a few painted strands each are rooted on the skin and combed
along it. Every card hangs from its own triangle of the shared human, so it
follows any face. The strands are drawn here; no picture is copied.
"""
import sys
import numpy as np
from PIL import Image,ImageDraw,ImageFilter
import pack,wear

def smooth(a,b,x):
    t=np.clip((x-a)/(b-a),0,1);return t*t*(3-2*t)

# --- where hair grows ----------------------------------------------------------

# Height of the hairline round the head, from the forehead (0) to the nape (180).
LINE=[(0,.797),(18,.800),(30,.796),(40,.781),(48,.765),(54,.738),(59,.716),(66,.717),(70,.731),(75,.742),(92,.742),(100,.728),(112,.704),(130,.674),(180,.662)]
def above(p):
    """Metres above the hairline."""
    a=np.degrees(np.abs(np.arctan2(p[:,0],p[:,2]-.035)));x,y=zip(*LINE);return p[:,1]-np.interp(a,x,y)
def scalp(p,soft=.008):
    """1 well inside the hairline, fading to 0 over `soft` metres."""
    return smooth(0,soft,above(p))
def height(p,sides,top):
    """Longer on top than at the sides."""
    return sides+(top-sides)*smooth(.775,.825,p[:,1])

def roots(human,mask,count,rng):
    """Random points of the skin, `mask` deciding how many grow where."""
    P=human.P;T=human.tris;T=T[P[T][:,:,1].min(1)>.55]
    A,B,C=P[T[:,0]],P[T[:,1]],P[T[:,2]];n=np.cross(B-A,C-A);area=np.linalg.norm(n,axis=1)/2
    w=mask(np.concatenate([P[T].mean(1)]),T)*area;pick=rng.choice(len(T),count,p=w/w.sum())
    u,v=rng.random((2,count));flip=u+v>1;u[flip],v[flip]=1-u[flip],1-v[flip]
    share=np.stack([1-u-v,u,v],1);ref=T[pick]
    N=np.zeros_like(P);f=np.cross(P[human.tris[:,1]]-P[human.tris[:,0]],P[human.tris[:,2]]-P[human.tris[:,0]])
    for k in range(3):np.add.at(N,human.tris[:,k],f)
    N/=np.linalg.norm(N,axis=1,keepdims=True)+1e-12
    normal=(N[ref]*share[...,None]).sum(1);normal/=np.linalg.norm(normal,axis=1,keepdims=True)
    return ref,share,(P[ref]*share[...,None]).sum(1),normal,N

# --- painted strands -----------------------------------------------------------

def paint(kind,columns,strands,rng,size=512,thick=1.):
    """An atlas of `columns` tufts, roots at the bottom."""
    k=4;S=size*k;im=Image.new('L',(S,S),0);tone=Image.new('L',(S,S),120);a,b=ImageDraw.Draw(im),ImageDraw.Draw(tone);w=.75*S/columns
    for c in range(columns):
        for _ in range(strands):
            x=(c+.5+rng.normal(0,.17))*w;reach=rng.uniform(.45,1)*S*.97;lum=int(np.clip(rng.normal(128,48),36,240));t=np.linspace(0,1,48)
            if kind=='curl':
                # A loose coil seen from the side.
                x=(c+.5+rng.uniform(-.26,.26))*w;r=w*rng.uniform(.07,.17);turns=rng.uniform(2.2,4.2);q=rng.uniform(0,6.3);t=np.linspace(0,1,150)
                px=x+r*np.sin(turns*2*np.pi*t+q)*smooth(0,.12,t)+rng.normal(0,.05)*w*t;py=S-t*reach+r*.9*np.cos(turns*2*np.pi*t+q)
            else:
                bend=rng.normal(0,.10)*w;px=x+bend*t**2+rng.normal(0,.012)*w*np.sin(5*t+rng.uniform(0,6));py=S-t*reach
            px=np.clip(px,c*w+k*2,(c+1)*w-k*2)
            for i in range(len(t)-1):
                f=thick*k*(1.25 if kind=='curl' else 1.5)*(1-.75*t[i]**2)
                q=[(px[i],py[i]),(px[i+1],py[i+1])];a.line(q,fill=255,width=max(1,round(f)));b.line(q,fill=lum,width=max(1,round(f+k)))
    # The last quarter of the picture is a shadow of cropped hair for the layer
    # that lies on the skin: from none at the bottom to dense at the top.
    n=size//4*k;b.rectangle([S-n,0,S,S],fill=110);a.rectangle([S-n,0,S,S],fill=0)
    for _ in range(15000):
        x,q=S-rng.uniform(0,n-k),rng.random();y=(1-q**.6)*S;l=k*rng.uniform(3,8);a.line([(x,y),(x+rng.normal(0,k*1.5),y+l)],fill=int(255*min(1,.15+3.2*(1-y/S)**1.5)),width=round(k*rng.uniform(1.,2.)));b.line([(x,y),(x,y+l)],fill=int(np.clip(rng.normal(120,44),40,225)),width=2*k)
    # Where it is dense there are no gaps left, or they would show as lines
    # that follow the border of the hair.
    v=np.clip((1-np.arange(S)/S-.22)/.36,0,1);v=255*v*v*(3-2*v);A=np.asarray(im).copy();A[:,S-n:]=np.maximum(A[:,S-n:],np.round(v)[:,None].astype(np.uint8));im=Image.fromarray(A)
    im=im.resize((size,size),Image.LANCZOS);tone=tone.filter(ImageFilter.GaussianBlur(k)).resize((size,size),Image.LANCZOS)
    # Nothing is left under clear pixels, as in the painted hair. The material
    # reads the mean shade of a tuft from the smaller copies of this picture.
    tone=Image.fromarray(np.round(np.asarray(tone)*np.clip(np.asarray(im)/80.,0,1)).astype(np.uint8))
    return Image.merge('RGBA',(tone,tone,tone,im))

# --- cards ---------------------------------------------------------------------

def grow(ident,kind,human,*,mask,count,length,width,comb,lift,out=lambda p:0*p[:,0],wild=.25,rows=3,columns=6,picture,seed=5,shade=1.,fine=1):
    """`comb` gives the way the hair is brushed, `lift` how far the tips stand
    off the skin and `out` how far from it the roots begin."""
    rng=np.random.default_rng(seed);ref,share,p,n,N0=roots(human,mask,count,rng)
    f=comb(p,n)+wild*rng.normal(size=p.shape);f-=n*(f*n).sum(1,keepdims=True);f/=np.linalg.norm(f,axis=1,keepdims=True)+1e-9
    side=np.cross(f,n);L=(length(p) if callable(length) else np.full(count,length))*rng.uniform(.75,1.2,count);W=width*rng.uniform(.8,1.2,count)
    rise=(lift(p) if callable(lift) else np.full(count,lift))*rng.uniform(.6,1.3,count);begin=out(p)*rng.uniform(.35,1.,count) if callable(out) else out
    col=rng.integers(0,columns,count);Q,uv,T=[],[],[]
    for r in range(rows):
        t=r/(rows-1);mid=p+n*(begin-.0008+rise*np.sin(t*np.pi*.62))[:,None]+f*(L*t)[:,None]
        for s in(-1,1):Q.append(mid+side*(s*W*.5)[:,None]);uv.append(np.stack([.75*(col+.5+s*.48)/columns,np.full(count,.004+.985*t)],1))
    Q=np.stack(Q,1);uv=np.stack(uv,1);k=2*rows;i=np.arange(count)[:,None]*k
    for r in range(rows-1):a=2*r;T+=[np.concatenate([i+a,i+a+1,i+a+3],1),np.concatenate([i+a,i+a+3,i+a+2],1)]
    # The shares come from the root's triangle, the rest is offset.
    ref=np.repeat(ref,k,0);share=np.repeat(share,k,0);Q=Q.reshape(-1,3);uv=uv.reshape(-1,2)
    if shade:
        # The skin under the hair carries a thin layer of its own, twice as
        # fine as the head, so that its border can follow a clean line.
        F=human.tris[human.P[human.tris][:,:,1].min(1)>.55];keep=np.clip(mask(human.P[F].mean(1),F),0,1)>.01
        for _ in range(3):v_=np.unique(F[keep]);keep=keep|np.isin(F,v_).any(1)
        F=F[keep];R=np.stack([F]*3,1);Sh=np.tile(np.eye(3),(len(F),1,1));tri=[(0,3,5),(3,1,4),(5,4,2),(3,4,5)]
        for _ in range(fine):
            half=lambda i,j:(Sh[:,i]+Sh[:,j])/2
            c=np.concatenate([Sh,half(0,1)[:,None],half(1,2)[:,None],half(2,0)[:,None]],1);Sh=np.concatenate([c[:,list(t)] for t in tri]);R=np.concatenate([R]*4)
        r,w=R.reshape(-1,3),Sh.reshape(-1,3);at=(human.P[r]*w[...,None]).sum(1);key=np.round(at*1e6).astype(np.int64);_,first,index=np.unique(key,axis=0,return_index=True,return_inverse=True);index=index.reshape(-1,3)
        r,w,at=r[first],w[first],at[first];dense=np.clip(mask(at,r),0,1);m=(N0[r]*w[...,None]).sum(1);m/=np.linalg.norm(m,axis=1,keepdims=True)
        index=index[dense[index].max(1)>.015];use,index=np.unique(index,return_inverse=True);index=index.reshape(-1,3);r,w,at,dense,m=r[use],w[use],at[use],dense[use],m[use]
        x=(at@[1,.37,.53])/.045;x=np.abs(x%2-1);uv=np.concatenate([uv,np.stack([.805+.13*x,.03+.94*dense*shade],1)])
        T.append(index+len(Q));Q=np.concatenate([Q,at+.0009*m]);ref=np.concatenate([ref,r]);share=np.concatenate([share,w])
    off=Q-(human.P[ref]*share[...,None]).sum(1)
    skin,weight=wear.weights(ref,share,human);T=np.concatenate(T[::-1])
    maps={'albedo':wear.keep(picture(rng),f'wear-{ident}-albedo.webp',84)};step=2e-5
    wear.save(ident,kind,{'scale':[None]*3,'maps':maps,'step':step,'lie':1},{'ref':ref.astype(np.uint16),'share':np.round(share*65535).astype(np.uint16),
        'offset':np.round(off/step).astype(np.int16),'source':np.arange(len(ref)).astype(np.uint16),'uv':np.round(uv,4).astype(np.float32),
        'index':T.astype(np.uint16),'skin':skin,'weight':weight,'hide':np.zeros(0,np.uint16)})

def jobs(human):
    form=pack.read(wear.out/'skin-form.mesh')[1];chin=form['beard'].astype(float)/255
    P=human.P;v=lambda T,a:a[T].mean(1)
    # Where the lips are, as curves over the width of the mouth.
    over,under=lambda x:.6785-18*x*x,lambda x:.6462+17*x*x
    lip=lambda c:smooth(0,.0025,c[:,1]-over(c[:,0]))*smooth(0,.004,.6895-11*c[:,0]**2-c[:,1])*smooth(.043,.033,np.abs(c[:,0]))*smooth(.108,.118,c[:,2])
    mouth=lambda c:(np.abs(c[:,0])<.031)&(c[:,1]>under(c[:,0]))&(c[:,1]<over(c[:,0]))&(c[:,2]>.12)
    def jaw(c,T):
        # Cheeks thin out upwards, and the neck stays shaved.
        x=np.abs(c[:,0]);cheek=smooth(.006,-.007,c[:,1]-.674-.62*(.133-c[:,2]));burn=(c[:,2]<.083)&(c[:,1]<.75)
        ear=(c[:,2]<.0675)&(c[:,1]>.678);low=smooth(.0,.018,c[:,1]-.606-.35*np.clip(.105-c[:,2],0,.05))
        return v(T,chin)*np.where(burn,1,cheek)*~ear*low*smooth(.612,.622,c[:,1])*~mouth(c)*((c[:,1]<over(c[:,0]))|(x>.029))
    whole=lambda c,T:np.maximum(jaw(c,T),1.3*lip(c))
    small=lambda c,T:np.maximum(jaw(c,T)*smooth(.036,.026,np.abs(c[:,0])),1.3*lip(c))
    down=lambda p,n:np.stack([.35*np.sign(p[:,0])*(p[:,2]>.12)*(p[:,1]>.67),np.full(len(p),-1.),np.where(p[:,1]<.625,.8,.1)],1)
    tash=lambda p,n:np.stack([np.sign(p[:,0])*np.clip(np.abs(p[:,0])/.012,.25,1.3),np.full(len(p),-.8),0*p[:,0]],1)
    combed=lambda p,n:np.where(((p[:,1]>.676)&(np.abs(p[:,0])<.036))[:,None],tash(p,n),down(p,n))
    long=lambda p:np.where((p[:,1]>.676)&(np.abs(p[:,0])<.036),.0085,.010+.016*smooth(.665,.630,p[:,1])*smooth(.10,.14,p[:,2]))
    crown=lambda p,n:np.stack([p[:,0]*6,.2-np.abs(p[:,1]-.8)*0-1.*(p[:,1]<.80),np.where(p[:,1]<.80,-.25,.9)],1)
    hair=lambda c,T:scalp(c)
    # Curls fall any way they like, but along the border they turn back from the face.
    away=lambda p,n:np.stack([.2*np.sign(p[:,0]),np.full(len(p),1.),np.full(len(p),-1.2)],1)*(4*smooth(.022,.004,above(p)))[:,None]
    tuft=lambda kind,strands,thick=1.:lambda rng:paint(kind,6,strands,rng,512,thick)
    return {
      'beard-short':lambda:grow('beard-short','beard',human,mask=whole,count=2300,length=lambda p:np.where((p[:,1]>.676)&(np.abs(p[:,0])<.036),.0065,.0085),width=.008,comb=combed,lift=.0022,rows=2,shade=.8,picture=tuft('hair',15)),
      'beard-full':lambda:grow('beard-full','beard',human,mask=whole,count=2600,length=long,width=.010,comb=combed,lift=lambda p:.003+.007*smooth(.68,.63,p[:,1]),picture=tuft('hair',17)),
      'beard-chin':lambda:grow('beard-chin','beard',human,mask=small,count=1000,length=lambda p:np.where(p[:,1]>.676,.0068,.011),width=.008,comb=combed,lift=.003,picture=tuft('hair',15)),
      'moustache':lambda:grow('moustache','beard',human,mask=lambda c,T:lip(c),count=420,length=.0085,width=.0075,comb=tash,lift=.0025,picture=tuft('hair',15)),
      'hair-buzz':lambda:grow('hair-buzz','hair',human,mask=hair,count=5200,length=.0085,width=.0125,comb=crown,lift=.0026,wild=.2,rows=2,picture=tuft('hair',26,.9)),
      'hair-curls':lambda:grow('hair-curls','hair',human,mask=hair,count=3600,length=lambda p:height(p,.012,.030),width=.017,comb=away,lift=lambda p:height(p,.003,.016),out=lambda p:height(p,.002,.018)*smooth(0,.03,above(p)),wild=1,picture=tuft('curl',11,1.1)),
      'hair-afro':lambda:grow('hair-afro','hair',human,mask=hair,count=3600,length=.030,width=.026,comb=away,lift=lambda p:.010+0*p[:,0],out=lambda p:.055*smooth(-.01,.055,above(p))+.003,wild=1,picture=tuft('curl',12,1.)),
    }

if __name__=='__main__':
    human=wear.Human();todo=jobs(human)
    for name in sys.argv[1:] or todo:todo[name]()
