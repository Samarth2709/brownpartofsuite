"""Skin for the figures: pigment, blood, relief and how light passes through.

  private/venv/bin/python scripts/people/skin.py [form tones hands grain]

Every picture shares one layout, so the shader reads them all alike:
  red    blood, relative to the cheek
  green  relief in millimetres. Green keeps full resolution in a lossy WebP
  blue   melanin, relative to the cheek
None of them holds a skin colour. The colour is a number in the person's
description, and these fields move it the way pigment and blood would.

skin-form.mesh        per vertex: openness, thickness, curvature, special areas
skin-<tone>.webp      head and limbs. Areas under clothing are left blank
skin-hand.webp        one hand at five times the density of the shared layout
skin-grain.webp       tiling pores and fine lines for close views

Tones start from the CC0 MakeHuman skins, which are photographs. Their baked
light is removed by splitting each texel into melanin, blood and shading after
Tsumura et al., "Image-based skin color and texture analysis" (2003).
"""
import subprocess,sys,tempfile
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter,distance_transform_edt,median_filter,map_coordinates
import base,pack

root=Path(__file__).resolve().parents[2]
src=root/'private/people/sources'
photos=src/'py3-assets/base/skins/textures'
masks=src/'mpfb2/src/mpfb/data/textures'
out=root/'public/life'
rng=np.random.default_rng(206)

# Which photograph supplies each complexion.
TONES={
    'clear':'young_lightskinned_female_diffuse3',
    'natural':'young_lightskinned_male_diffuse',
    'mature':'middleage_lightskinned_male_diffuse',
    'weathered':'old_lightskinned_male_diffuse2',
}
# Encoding of the three fields. look/skin.js repeats these numbers.
BLOOD,MELANIN,RELIEF=1.6,1.2,.8        # full range from 0 to 255
# Corner and side of the left hand in the shared layout.
CROP=(.5655,0.,.203)

smooth=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
bell=lambda x:np.exp(-x*x)
unit=lambda v:v/np.maximum(np.linalg.norm(v,axis=-1,keepdims=True),1e-12)

class Human:
    """An average young adult on the shared mesh."""
    def __init__(s):
        s.info,a=pack.read(out/'human-base.mesh')
        s.P=a['position'].reshape(-1,3).copy();s.uv=a['uv'].reshape(-1,2);s.source=a['source']
        s.tri=a['index'].reshape(-1,3);s.skin=a['skin'].reshape(-1,4);s.weight=a['weight'].reshape(-1,4)/255
        s.names=[b[0] for b in s.info['bones']]
        listing,b=pack.read(out/'human-shape.mesh');rows={r[0]:r[1:] for r in listing['targets']}
        delta=b['delta'].reshape(-1,3)
        for sex in('male','female'):
            for name,w in[(f'{r}-{sex}-young',1/6) for r in('african','asian','caucasian')]+[(f'{sex}-young-averagemuscle-averageweight',.5)]:
                at,count,step=rows[name];s.P[b['index'][at:at+count]]+=w*step*delta[at:at+count]
        s.P[:,1]-=s.P[:13380,1].min()
        s.F=s.source[s.tri];s.n=len(s.P)
        p=s.P;n=np.cross(p[s.F[:,1]]-p[s.F[:,0]],p[s.F[:,2]]-p[s.F[:,0]]);N=np.zeros_like(p)
        for k in range(3):np.add.at(N,s.F[:,k],n)
        s.N=unit(N)
        s.joint={}
        for name,parent,a0,m,b0,mm,between in s.info['bones']:
            if between is not None:continue
            t=s.info['tails'];s.joint[name]=(p[a['joints'][a0:a0+m]].mean(0),p[a['joints'][t+b0:t+b0+mm]].mean(0))
    def share(s,test):
        """How far each vertex follows the bones that pass a test."""
        return (np.array([test(n) for n in s.names])[s.skin]*s.weight).sum(1)

def raster(points,values,size):
    """Paint per-corner values into a picture. Returns values and coverage."""
    c=values.shape[-1];img=np.zeros((size,size,c),np.float32);hit=np.zeros((size,size),bool)
    for q,v in zip(points,values):
        lo=np.maximum(np.floor(q.min(0)-1).astype(int),0);hi=np.minimum(np.ceil(q.max(0)+1).astype(int),size-1)
        if (hi<lo).any():continue
        d=(q[1,0]-q[0,0])*(q[2,1]-q[0,1])-(q[2,0]-q[0,0])*(q[1,1]-q[0,1])
        if abs(d)<1e-9:continue
        x,y=np.meshgrid(np.arange(lo[0],hi[0]+1)+.5,np.arange(lo[1],hi[1]+1)+.5)
        b=((x-q[0,0])*(q[2,1]-q[0,1])-(q[2,0]-q[0,0])*(y-q[0,1]))/d
        k=((q[1,0]-q[0,0])*(y-q[0,1])-(x-q[0,0])*(q[1,1]-q[0,1]))/d
        w=np.stack([1-b-k,b,k],-1);ok=(w>-.02).all(-1)
        if not ok.any():continue
        yy,xx=(y[ok]-.5).astype(int),(x[ok]-.5).astype(int)
        img[yy,xx]=w[ok]@v;hit[yy,xx]=True
    return img,hit

def spread(img,hit):
    """Carry the edge outwards so that mipmaps never reach the background."""
    i=distance_transform_edt(~hit,return_distances=False,return_indices=True)
    return img[tuple(i)]

def encode(blood,relief,melanin):
    e=lambda x,full:np.uint8(np.clip(np.round(127.5+255*x/full),0,255))
    return Image.fromarray(np.stack([e(blood,BLOOD),e(relief,RELIEF),e(melanin,MELANIN)],-1))

def save(im,name,quality):
    im.save(out/name,quality=quality,method=6);print(name,im.size,(out/name).stat().st_size)

# ------------------------------------------------------------------ form

def picture_at(name,uv):
    m=np.asarray(Image.open(masks/name).convert('L'),np.float32)/255;h,w=m.shape
    return map_coordinates(m,[(1-uv[:,1])*h-.5,uv[:,0]*w-.5],order=1,mode='nearest')

def form(h):
    """Slow-changing properties, stored once for each vertex of the body."""
    body=(h.F<13380).all(1);F=h.F[body];n=h.n;P,N=h.P,h.N
    hands=h.share(lambda b:b.split('_')[0] in('hand','thumb','index','middle','ring','pinky'))
    head=h.share(lambda b:b in('head','neck_01'))
    used=np.zeros(n,bool);used[F]=True
    reach=np.where(hands>.5,.012,np.where(head>.5,.05,.06))*used
    # Eyeballs close the sockets. Take them from the fitted eyes.
    e,x=pack.read(out/'wear-eyes.mesh');ref=x['ref'].reshape(-1,3)
    scale=[abs(P[s[0],k]-P[s[1],k])/s[2] for k,s in enumerate(e['scale'])]
    Q=(P[ref]*x['share'].reshape(-1,3)[...,None]).sum(1)+x['offset'].reshape(-1,3)*scale
    G=x['source'][x['index']].reshape(-1,3)+n
    with tempfile.TemporaryDirectory() as t:
        a,b=t+'/in.npz',t+'/out.npz'
        np.savez(a,P=np.concatenate([P,Q]),N=N,F=np.concatenate([F,G]),reach=reach)
        subprocess.run(['/opt/homebrew/bin/blender','-b','--factory-startup','-P',str(Path(__file__).with_name('occlude.py')),'--',a,b],check=True,stdout=subprocess.DEVNULL)
        r=np.load(b);ao,thick=r['ao'],r['thick']
    # Mean curvature from the turn of the normal along each edge.
    E=np.unique(np.sort(np.concatenate([F[:,[0,1]],F[:,[1,2]],F[:,[2,0]]]),1),axis=0)
    d=P[E[:,0]]-P[E[:,1]];k=((N[E[:,0]]-N[E[:,1]])*d).sum(1)/np.maximum((d*d).sum(1),1e-10)
    total,count=np.zeros(n),np.zeros(n)
    def blur(v):
        s,c=v.copy(),np.ones(n)
        for a_,b_ in((0,1),(1,0)):np.add.at(s,E[:,a_],v[E[:,b_]]);np.add.at(c,E[:,a_],1)
        return s/c
    for a_ in(0,1):np.add.at(total,E[:,a_],np.abs(k));np.add.at(count,E[:,a_],1)
    curve=blur(total/np.maximum(count,1));ao=.5*ao+.5*blur(ao)
    # Region masks are pictures in the shared layout. Take the strongest corner.
    def region(name):
        v=picture_at(name,h.uv);r=np.zeros(n);np.maximum.at(r,h.source,v);return r*used
    lips,mouth,nails=region('mpfb_lips.jpg'),region('mpfb_inside-mouth.jpg'),np.maximum(region('mpfb_fingernails.jpg'),region('mpfb_toenails.jpg'))
    ears=region('mpfb_ears.jpg')
    eyes=[P[np.arange(a,b+1)].mean(0) for a,b in(h.info['groups']['helper-l-eye'][0],h.info['groups']['helper-r-eye'][0])]
    r0=np.median(np.linalg.norm(P[14598:14670]-eyes[0],axis=1))
    lid=np.min([np.linalg.norm(P-c,axis=1) for c in eyes],0)-r0
    rim=(1-smooth(.0008,.0022,lid))*(head>.5)
    wet=np.clip(np.maximum(rim,mouth*(1-lips)),0,1)*used
    # Oily centre of the face: forehead, nose and chin.
    x,y,z=P.T;tip=P[np.argmax(np.where(head>.9,z,-9))]
    brow=eyes[0][1]+.03
    mid=bell((x-0)/.03)*smooth(.02,.06,z)*(head>.5)
    nose=bell(np.linalg.norm((P-tip-[0,.012,-.008])/[.019,.026,.03],axis=1))
    front=smooth(brow-.004,brow+.012,y)*smooth(brow+.075,brow+.05,y)*bell(x/.055)*smooth(.02,.06,z)
    chin=bell(np.linalg.norm((P-[0,tip[1]-.066,tip[2]-.016])/[.026,.02,.03],axis=1))
    oil=np.clip(np.maximum.reduce([nose,.8*front,.55*chin,.35*mid]),0,1)*(head>.5)
    flush=np.clip(np.maximum.reduce([.75*nose,ears*(head>.5)*.9]+[bell(np.linalg.norm((P-[s*.043,tip[1]+.004,tip[2]-.038])/[.024,.02,.034],axis=1)) for s in(-1,1)]),0,1)*(head>.5)
    # Where shaved hair shows: upper lip, chin, jaw to the ear, top of the neck.
    ear=np.average(z,weights=ears*(head>.5)+1e-9);t=np.clip((z-ear)/(tip[2]-.022-ear),0,1)
    line=tip[1]+.004-.034*t*t
    jaw=smooth(line+.007,line-.007,y)*smooth(ear-.012,ear+.006,z)
    lip=smooth(tip[1]-.006,tip[1]-.014,y)*smooth(.034,.024,np.abs(x))*smooth(ear,ear+.03,z)
    beard=np.maximum(jaw,lip)*smooth(tip[1]-.128,tip[1]-.095,y)*(1-smooth(.15,.5,lips+mouth))*(head>.5)
    palm=palmar(h)
    byte=lambda v:np.uint8(np.clip(np.round(v*255),0,255))
    size=pack.write(out/'skin-form.mesh',{'version':1,'thickness':.03,'curvature':500,'hand':{'crop':CROP,'mirror':float(MIRROR(h))}},{
        'flesh':np.stack([byte(ao),byte(thick/.03),byte(curve/500),byte(oil)],1).reshape(-1),
        'zone':np.stack([byte(lips),byte(wet),byte(palm),byte(nails)],1).reshape(-1),
        'flush':byte(flush),'beard':byte(beard)})
    print('form',size,'ao',ao[used].min().round(2),'thick',np.percentile(thick[used],[1,50]).round(4),'curve',np.percentile(curve[used],[50,99]).round(1))

def MIRROR(h):
    """The right hand is the left one reflected in the layout."""
    a=h.uv[:,0][h.share(lambda b:b=='hand_l')[h.source]>.9];b=h.uv[:,0][h.share(lambda b:b=='hand_r')[h.source]>.9]
    b=b[b>.3];a=a[a<.8]
    return a.max()+b.min()

class Hand:
    """Directions and lengths along the left hand at rest."""
    fingers=('thumb','index','middle','ring','pinky')
    def __init__(s,h):
        J=h.joint;s.wrist=J['hand_l'][0]
        s.mcp={f:J[f+('_02_l' if f=='thumb' else '_01_l')][0] for f in s.fingers}
        s.along=unit(J['middle_01_l'][0]-s.wrist)
        across=J['index_01_l'][0]-J['pinky_01_l'][0]
        s.back=unit(np.cross(s.along,across));s.across=unit(np.cross(s.back,s.along))
        nails=picture_at('mpfb_fingernails.jpg',h.uv);per=np.zeros(h.n);np.maximum.at(per,h.source,nails)
        # The nails show which way is up, whatever the sign above came out as.
        look=h.share(lambda b:b in('index_03_l','middle_03_l','ring_03_l'))>.8
        if ((h.N[look&(per>.5)]).mean(0)@s.back)<0:s.back=-s.back
        s.chain={}
        for f in s.fingers:
            a=[J[f'{f}_0{k}_l'][0] for k in(1,2,3)]+[J[f+'_03_l'][1]]
            v=h.share(lambda b:b==f+'_03_l')>.6;nail=v&(per>.5)
            axis=unit(a[3]-a[2]);up=h.N[nail].mean(0);up=unit(up-axis*(up@axis))
            tip=((h.P[v]-a[2])@axis).max()
            q=(h.P[nail]-a[2])@axis;side=np.cross(axis,up);w=(h.P[nail]-a[2])@side
            s.chain[f]={'joint':a,'up':up,'tip':tip,'nail':(q.min(),q.max(),w.min(),w.max())}
        s.span=np.linalg.norm(J['middle_01_l'][0]-s.wrist)

def palmar(h):
    """Palms and soles, which stay pale in dark skin."""
    H=Hand(h);r=np.zeros(h.n)
    side=h.P[:,0]>0;P=h.P.copy();P[:,0]=np.abs(P[:,0]);N=h.N.copy();N[:,0]*=np.where(side,1,-1)
    for f in H.fingers:
        w=h.share(lambda b:b.startswith(f)and(f!='thumb'or b[7]!='1'))
        r+=w*smooth(-.05,.55,-(N@H.chain[f]['up']))
    palm=h.share(lambda b:b.startswith(('hand_','thumb_01')))
    ahead=(P-H.wrist)@H.along
    r+=palm*smooth(-.05,.55,-(N@H.back))*smooth(-.012,.012,ahead)
    foot=h.share(lambda b:b.startswith(('foot','ball')))
    return np.clip(r+foot*smooth(.2,.8,-N[:,1]),0,1)

# ------------------------------------------------------------------ noise

def noise(p,seed):
    """Smooth value noise at any set of points."""
    i=np.floor(p).astype(np.int64);f=p-i;f=f*f*(3-2*f);v=0
    for c in np.ndindex(2,2,2):
        q=i+np.array(c);n=(q[...,0]*374761393+q[...,1]*668265263+q[...,2]*2147483647+seed*1274126177)&0xffffffff
        n=((n^(n>>13))*1274126177)&0xffffffff;n=(n^(n>>16))&0xffff
        w=np.prod(np.where(np.array(c)==1,f,1-f),-1);v=v+w*n/65535
    return v*2-1

def cells(p,seed):
    """Distances to the two nearest of a scatter of points."""
    i=np.floor(p).astype(np.int64);a=np.full(p.shape[:-1],9.,np.float32);b=a.copy()
    for c in np.ndindex(3,3,3):
        q=i+np.array(c)-1;j=[]
        for k in range(3):
            n=(q[...,0]*374761393+q[...,1]*668265263+q[...,2]*1440662683+(seed+k)*1274126177)&0xffffffff
            n=((n^(n>>13))*1274126177)&0xffffffff;j.append(((n^(n>>16))&0xffff)/65535)
        d=np.linalg.norm(q+np.stack(j,-1)-p,axis=-1).astype(np.float32)
        b=np.where(d<a,a,np.minimum(b,d));a=np.minimum(a,d)
    return a,b

# ------------------------------------------------------------------ tones

PIGMENT=np.array([[.4143,.2988,1],[.3570,.6838,1],[.8372,.6657,1]])
def split(name):
    a=np.asarray(Image.open(photos/(name+'.png')).convert('RGB'),np.float32)/255
    a=np.where(a<.04045,a/12.92,((a+.055)/1.055)**2.4)
    L=-np.log(np.clip(a,.004,1))
    m,b,s=np.moveaxis(L@np.linalg.inv(PIGMENT).T.astype(np.float32),-1,0)
    return m,b,s,L@np.array([.3,.6,.1],np.float32)

def tones(h):
    size=2048
    P=h.P;y=P[:,1];neck=h.joint['neck_01'][0][1];knee=h.joint['calf_l'][0][1]
    head=h.share(lambda b:b in('head','neck_01'));arm=h.share(lambda b:'arm' in b);leg=h.share(lambda b:b[:4] in('calf','foot','ball','thig'))
    hand=h.share(lambda b:b.split('_')[0] in('hand','thumb','index','middle','ring','pinky'))
    # Clothing always covers the trunk and hips. Nothing is stored there.
    keep=np.maximum.reduce([head,arm,hand,smooth(neck-.10,neck-.05,y),leg*smooth(knee+.17,knee+.09,y)])
    keep=np.clip(keep,0,1);keep[P[:,1]>neck-.02]=1
    e,_=pack.read(out/'skin-form.mesh');zone=_['zone'].reshape(-1,4)/255
    per=np.stack([keep,zone[:,1],zone[:,0],zone[:,3],head],1)
    px=np.stack([h.uv[:,0]*size,(1-h.uv[:,1])*size],1)
    img,hit=raster(px[h.tri],per[h.F],size);img=spread(img,hit)
    kept,wet,lips,nails,face=np.moveaxis(img,-1,0);inside=distance_transform_edt(hit)
    kept=np.where(hit,kept,0)
    # Fade within a few texels of the seams, where the photographs are smeared.
    cheek=(slice(700,1400),slice(1420,1880))
    for name,photo in TONES.items():
        m,b,s,L=split(photo)
        safe=hit&(inside>3)
        m,b,s,L=[spread(v,safe) for v in(m,b,s,L)]
        ref=[np.median(v[cheek]) for v in(m,b)]
        m,b=m-ref[0],b-ref[1]
        # Limbs were photographed separately. Bring them near the face.
        limb=(face<.5)&hit&(kept>.5)
        for v in(m,b):v-=np.where(face<.5,.75*np.median(v[limb]),0)
        # Photographed eyeballs, teeth and glints are not skin.
        soft=lambda v,r:median_filter(v,r)
        special=np.clip(smooth(.7,1.,wet)+smooth(.3,.7,nails),0,1)
        m,b=[v*(1-special)+special*t for v,t in((m,-.05),(b,.42))]
        m=np.clip(m,-.45,.5);b=np.clip(b,-.62,.78)
        fine=lambda v,r:v-gaussian_filter(v,r)
        # Creases are dark in shading and in overall depth alike.
        dark=.6*fine(L,5)+.4*fine(s,5)+.35*(gaussian_filter(L,2)-gaussian_filter(L,16))
        relief=-np.clip(dark,-.3,.3)*.9*(1-special)
        relief*=np.where(face<.5,.7,1)
        # Fine grain of the photograph is left to the tiling detail.
        m,b=gaussian_filter(m,.8),gaussian_filter(b,.8)
        quiet=kept;m,b,relief=m*quiet,b*quiet,relief*quiet
        fill=smooth(0,6,distance_transform_edt(~hit))
        m,b,relief=[v*(1-fill) for v in(m,b,relief)]
        save(encode(b,relief,m),f'skin-{name}.webp',86)

# ------------------------------------------------------------------ hands

def polyline(q,points):
    """Distance to a smooth curve through points, and the way along it."""
    pts=np.array(points,float);t=np.linspace(0,len(pts)-1,24*(len(pts)-1)+1)
    from scipy.interpolate import CubicSpline
    c=CubicSpline(np.arange(len(pts)),pts)(t);best=np.full(q.shape[:-1],9.);where=np.zeros_like(best)
    for i in range(len(c)-1):
        a,b=c[i],c[i+1];d=b-a;k=np.clip(((q-a)@d)/(d@d),0,1);r=np.linalg.norm(q-a-k[...,None]*d,axis=-1)
        near=r<best;best=np.where(near,r,best);where=np.where(near,(i+k)/(len(c)-1),where)
    return best,where

def hands(h):
    size=2048;H=Hand(h);x0,y0,w=CROP
    left=h.share(lambda b:b.endswith('_l') and b.split('_')[0] in('hand','thumb','index','middle','ring','pinky'))
    use=(left[h.F]>.02).sum(1)>=1
    px=np.stack([(h.uv[:,0]-x0)/w*size,(1-(h.uv[:,1]-y0)/w)*size],1)
    ok=use&(px[h.tri].min((1,2))>-60)&(px[h.tri].max((1,2))<size+60)
    fingers=np.stack([h.share(lambda b,f=f:b.startswith(f) and b.endswith('_l') and not(f=='thumb' and b[7]=='1')) for f in H.fingers],1)
    nail=np.zeros(h.n);np.maximum.at(nail,h.source,picture_at('mpfb_fingernails.jpg',h.uv))
    per=np.concatenate([h.P,h.N,fingers,nail[:,None],palmar(h)[:,None]],1)
    img,hit=raster(px[h.tri[ok]],per[h.F[ok]],size)
    keep=np.flatnonzero(hit);v=img.reshape(-1,img.shape[-1])[keep].astype(np.float64)
    P,N,share,nails,palm=v[:,:3],unit(v[:,3:6]),v[:,6:11],v[:,11],v[:,12]
    mm=P*1000
    d=P-H.wrist;a=d@H.along/H.span
    # Across the hand: 0 at the edge of the little finger, 1 at the index.
    lo,hi=[(H.mcp[f]-H.wrist)@H.across for f in('pinky','index')]
    c=(d@H.across-lo)/(hi-lo)
    dorsal=smooth(.05,-.05,palm-.5)*1.;q=np.stack([c,a],-1);trunk=1-np.clip(share.sum(1),0,1)
    wob=lambda s,k,seed:k*noise(mm/s,seed)
    relief=np.zeros(len(P));blood=np.zeros(len(P));melanin=np.zeros(len(P));plate=np.zeros(len(P))
    # Fine criss-cross lines: rhombic and open on the back, tight on the palm.
    f1,f2=cells(mm*[.95,.95,.95]+.35*np.stack([noise(mm/2.4,k) for k in(5,6,7)],-1),11)
    net=smooth(.0,.22,f2-f1)
    f3,f4=cells(mm*2.1,17);tiny=smooth(.0,.3,f4-f3)
    # Rougher where the skin folds over the knuckles.
    fold=np.zeros(len(P))
    groove=lambda x,wide:-bell(x/wide)
    for i,f in enumerate(H.fingers):
        C=H.chain[f];g=np.clip(share[:,i]*1.25,0,1)
        J=C['joint'];up=C['up'];lengths=[np.linalg.norm(J[k+1]-J[k]) for k in range(3)]
        # Millimetres from the last joint, and the angle around the finger.
        axes=[unit(J[k+1]-J[k]) for k in range(3)]
        def local(k):
            r=P-J[k];s=(r@axes[k])*1000;e=np.cross(axes[k],up);w_=(r@e)*1000;u_=(r@up)*1000
            return s,w_,u_,np.arctan2(w_,u_)
        s3,w3,u3,phi=local(2);s2,w2,u2,phi2=local(1)
        under=smooth(.1,-.35,np.cos(phi));under2=smooth(.1,-.35,np.cos(phi2));over=smooth(.15,.6,np.cos(phi));over2=smooth(.0,.55,np.cos(phi2))
        warp=wob(5,.55,40+i)+wob(1.7,.22,50+i)
        depth=np.ones(len(P))
        # Flexion creases. The middle joint has a pair, the end joint one.
        r_=-.30*g*under*bell((s3+warp+.6)/.62)-.10*g*under*bell((s3+warp-1.9)/.45)
        if f!='thumb':
            r_+=g*under2*(-.32*bell((s2+warp+.9)/.7)-.24*bell((s2-warp*.7-1.9)/.6))
            s1,_,_,phi1=local(0);u1=smooth(.1,-.35,np.cos(phi1));base_=lengths[0]*1000*.52
            r_+=g*u1*(-.30*bell((s1-base_+warp)/.8)-.12*bell((s1-base_-2.6+warp)/.5))
        # Loose skin gathered over the joints on the back.
        def gather(s,w_,over,n,step,deep,seed):
            t=np.zeros(len(P))
            for k in range(-n,n+1):
                bow=k*step*(1+.02*w_**2/ max(1,abs(k)))+.35*noise(np.stack([mm[:,0]/3+k*9,mm[:,1]/3,mm[:,2]/3],-1),seed)
                t-=deep*(1-abs(k)/(n+1.6))*bell((s-bow)/.42)*bell(w_/7.5)
            return t*over
        end=gather(s3,w3,over,2,1.35,.12,60+i);r_+=g*end
        if f!='thumb':
            mid=gather(s2,w2,over2,4,1.75,.20,70+i);r_+=g*mid
            fold=np.maximum(fold,g*over2*bell(s2/9))
        fold=np.maximum(fold,g*over*bell(s3/6)*.7)
        # Ridges of the finger pads around a gentle whorl.
        core=np.stack([(s3-C['tip']*1000*.56),w3*1.25],-1);rad=np.linalg.norm(core,axis=1)
        turn=np.arctan2(core[:,1],core[:,0]);loop=rad+1.1*np.sin(turn+.5)+.5*noise(mm/3.4,80+i)
        pad=g*smooth(-.15,-.55,np.cos(phi))*smooth(2.,5.,s3)
        r_+=pad*.030*np.sin(2*np.pi*loop/.52)
        # Nail: a smooth plate, sunk at the root and sides.
        n0,n1,m0,m1=[1000*x for x in C['nail']];n_=np.clip(nails*g*1.05,0,1);on=smooth(.45,.8,n_)
        t=(s3-n0)/(n1-n0);half=.5*(m1-m0);z=(w3-.5*(m0+m1))/half
        edge=smooth(.12,.5,n_)*smooth(.95,.55,n_)
        r_=r_*(1-on)-.16*edge*smooth(.9,.2,t)
        r_+=on*(.010*np.sin(z*half*6.1+2*noise(np.stack([w3,w3*0,w3*0],-1),90+i))+.012*noise(mm/2.1,95+i))
        # Cuticle: a thin rim of pale skin that has crept onto the plate.
        rim=bell((t-.05-.10*z*z)/.05)*smooth(.2,.5,n_)*(np.abs(z)<1.1)
        r_+=.07*rim
        relief+=r_
        moon=on*smooth(.30,.22,t+.42*z*z)*({'thumb':1,'index':.75,'middle':.8,'ring':.55,'pinky':.15}[f])
        free=on*smooth(.84,.90,t-.06*z*z)
        bed=on*(1-free)
        blood+=bed*(.17-.13*moon+.10*smooth(.62,.8,t))-free*.50+.16*edge*(1-on)
        melanin+=-on*.10-free*.24-moon*.05-.05*rim
        plate=np.maximum(plate,on)
        # Blood sits close under the knuckles, the pads and around the nail.
        blood+=g*(1-on)*(.16*over*bell(s3/5.5)+.10*under*smooth(4,9,s3)+(.18*over2*bell(s2/7) if f!='thumb' else 0))
        melanin+=g*(1-on)*(.10*over*bell(s3/5)+(.13*over2*bell(s2/6.5) if f!='thumb' else 0))
    # Lines of the palm in hand coordinates.
    within=trunk*smooth(.45,.8,palm)+np.clip(share.sum(1),0,1)*smooth(.45,.8,palm)*smooth(1.12,1.0,a)
    lines=[([(-.18,.80),(.12,.80),(.42,.86),(.66,.99),(.76,1.07)],.36,.85),
           ([(1.10,.83),(.82,.74),(.52,.64),(.24,.52),(.02,.40)],.34,.8),
           ([(1.12,.80),(.90,.70),(.73,.52),(.66,.30),(.72,.08)],.42,1.),
           ([(.44,.10),(.47,.36),(.42,.62),(.45,.84)],.12,.6),([(.12,.12),(.20,.36),(.30,.56)],.08,.5),
           ([(.80,.92),(.62,.93),(.50,1.0)],.10,.5)]
    unit_mm=np.array([(hi-lo)*1000,H.span*1000]);jig=np.stack([noise(mm/6,k) for k in(101,102)],-1)*1.1+np.stack([noise(mm/1.6,k) for k in(103,104)],-1)*.25
    for pts,deep,wide in lines:
        r,t=polyline(q*unit_mm+jig,np.array(pts)*unit_mm)
        taper=smooth(0,.1,t)*smooth(1,.82,t)
        relief-=within*deep*taper*(.75*bell(r/wide)+.25*bell(r/(3.2*wide)))
        blood+=within*.12*taper*bell(r/(1.5*wide));melanin+=within*.05*taper*bell(r/(1.3*wide))
    # Short, faint creases in every direction.
    for k in range(46):
        o=np.array([rng.uniform(-.1,1.15),rng.uniform(.05,1.02)]);g_=rng.uniform(0,np.pi);l=rng.uniform(.05,.16)
        e=np.array([np.cos(g_),np.sin(g_)])*l
        r,t=polyline(q*unit_mm+jig,np.array([o-e,o+[.02,-.015],o+e])*unit_mm)
        relief-=within*rng.uniform(.03,.09)*smooth(0,.3,t)*smooth(1,.7,t)*bell(r/.42)
    # Creases around the wrist.
    for at,deep in((-.02,.30),(-.085,.20),(-.15,.08)):
        relief-=trunk*smooth(.3,.7,palm+.5*smooth(.15,-.5,N@H.back)*smooth(.02,-.02,a))*deep*bell((d@H.along*1000-at*H.span*1000+1.6*noise(mm/9,111)+.8*np.cos(c*3))/.75)
    # Tendons fan out from the wrist, and veins cross between them.
    back=trunk*smooth(.15,.75,N@H.back)
    for f,high in(('index',.26),('middle',.30),('ring',.25),('pinky',.18)):
        m_=H.mcp[f]-H.wrist;end=np.array([(m_@H.across-lo)/(hi-lo),m_@H.along/H.span]);start=np.array([.47+.42*(end[0]-.5),.02])
        r,t=polyline(q*unit_mm,np.array([start,.55*start+.45*end+[.02*(end[0]-.5),0],end])*unit_mm)
        relief+=back*high*bell(r/2.7)*smooth(0,.45,t)*smooth(1.0,.80,t)
        # The heads of the long bones push through behind the fingers.
        z=np.linalg.norm((q-end-[0,.015])*unit_mm/[7.2,8.5],axis=1)
        relief+=back*.35*bell(z);blood+=back*.17*bell(z*1.05);melanin+=back*.10*bell(z*1.1);fold=np.maximum(fold,back*bell(z*.95))
    veins=[([(.12,.12),(.16,.34),(.30,.52),(.34,.72),(.30,.90)],1.),([(.30,.52),(.13,.66),(.08,.86)],.8),
           ([(.62,.14),(.66,.36),(.56,.54),(.60,.74),(.66,.92)],.9),([(.56,.54),(.42,.62),(.34,.72)],.7),([(.92,.30),(.82,.46),(.88,.66),(.92,.84)],.8)]
    sway=np.stack([noise(mm/14,k) for k in(121,122)],-1)*2.4
    for pts,high in veins:
        r,t=polyline(q*unit_mm+sway,np.array(pts)*unit_mm);taper=smooth(0,.12,t)*smooth(1,.8,t)
        relief+=back*.34*high*taper*bell(r/1.35)
        blood-=back*.13*high*taper*bell(r/1.7);melanin+=back*.035*high*taper*bell(r/1.7)
    # Woven surface. Leave the plates of the nails clear.
    skin=1-plate
    relief+=skin*((1-palm)*(.050+.055*fold)*(net-.7)+(.012+.012*palm)*(tiny-.7)+palm*.018*(net-.7))
    relief+=skin*.05*noise(mm/3.1,131)
    # Knuckle skin crinkles crosswise.
    cross=noise(np.stack([d@H.along*1000/1.05,d@H.across*1000/4.2,d@H.back*1000/4.2],-1),141)
    relief+=skin*(1-palm)*fold*.055*cross
    # Broad mottling, from the photograph of a hand.
    m,b,s,L=split(TONES['natural'])
    at=[(1-(y0+w*(1-(keep//size+.5)/size)))*2048-.5,(x0+w*(keep%size+.5)/size)*2048-.5]
    pick=lambda t,r:map_coordinates(gaussian_filter(t,r),at,order=1)
    inner=dorsal>.5
    for t,store,k in((m,melanin,.75),(b,blood,.75)):
        z=pick(t,1.6);z=z-np.median(z[plate<.1]);store+=skin*np.clip(z,-.35,.35)*k
    relief-=skin*np.clip(pick(L,.7)-pick(L,5),-.12,.12)*1.1
    blood+=skin*.035*noise(mm/2.6,151);melanin+=skin*.03*noise(mm/1.7,152)
    # The heel, the ball of the thumb and the pads carry more blood.
    blood+=skin*palm*trunk*.12*(bell((c-.95)/.35)*bell((a-.35)/.3)+bell((c-.02)/.3)*bell((a-.3)/.35)+.8*bell((a-.95)/.12))
    fields=[]
    for z in(blood,relief,melanin):
        g=np.zeros((size,size));g.reshape(-1)[keep]=z;fields.append(spread(g,hit))
    fields[1]=np.clip(fields[1],-.4,.4)
    save(encode(*fields),'skin-hand.webp',90)

# ------------------------------------------------------------------ grain

def grain(h):
    """Pores and the lines between them. Repeats every 40 mm."""
    size=512;scale=40/size
    y,x=np.mgrid[0:size,0:size];p=np.stack([x,y],-1)*scale
    def tiled(count,seed,squash=(1,1)):
        r=np.random.default_rng(seed);pts=r.uniform(0,40,(count,2));a=np.full((size,size),99.);b=a.copy();who=np.zeros((size,size),int)
        for i,q in enumerate(pts):
            d=(p-q+20)%40-20;d=np.hypot(d[...,0]*squash[0],d[...,1]*squash[1])
            near=d<a;b=np.where(near,a,np.minimum(b,d));a=np.where(near,d,a);who=np.where(near,i,who)
        return a,b,who
    a,b,who=tiled(1500,1);ridge=np.clip((b-a)/.45,0,1)
    height=.028*(ridge*ridge*(3-2*ridge)-.7)
    c,e,_=tiled(420,2,(1,.72));lines=np.clip((e-c)/.5,0,1);height+=.026*(lines-.8)
    r=np.random.default_rng(3);pore=np.zeros((size,size))
    for q in r.uniform(0,40,(620,2)):
        d=(p-q+20)%40-20;pore=np.maximum(pore,r.uniform(.4,1)*bell(np.hypot(*np.moveaxis(d,-1,0))/r.uniform(.13,.22)))
    height-=.055*pore
    wrap=lambda v,s:gaussian_filter(v,s,mode='wrap')
    speck=wrap(r.normal(size=(size,size)),6);speck/=speck.std();spot=wrap(r.normal(size=(size,size)),2.2);spot/=spot.std()
    save(encode(.05*speck+.03*spot+.05*pore,wrap(height,.6)*4,.03*spot-.02*speck+.05*pore),'skin-grain.webp',88)

# ------------------------------------------------------------------ folds

def folds(h):
    """Folds of cloth. Across is once round a limb and up is half a metre.
    Red holds the short ones pressed together at a joint, which run round the
    limb. Green holds the long ones that hang from a shoulder or a waist. Blue
    is how worn cloth lies in between, a quarter of a metre to a side."""
    size=512;y,x=np.mgrid[0:size,0:size]/size
    def strokes(count,seed,lean,length,width,trough,wander=.24):
        """Each fold is a ridge with a sharper side, thinning out at its ends."""
        r=np.random.default_rng(seed);out=np.zeros((size,size));near=[]
        while len(near)<count:
            # Keep the ridges apart from each other, as real folds are.
            q=r.uniform(0,1,2);d=[np.hypot(*(((q-p+.5)%1-.5)*trough)) for p in near]
            if not d or min(d)>r.uniform(.02,.11):near.append(q)
        for i,(cx,cy) in enumerate(near):
            a=lean+r.normal(0,wander);l=r.uniform(*length);w=r.uniform(*width);bow=r.normal(0,.22);high=r.uniform(.45,1)
            dx=(x-cx+.5)%1-.5;dy=(y-cy+.5)%1-.5
            along=dx*np.cos(a)+dy*np.sin(a);off=-dx*np.sin(a)+dy*np.cos(a)-bow*along*np.abs(along)/l*2.4-.012*np.sin(along*21+i)
            t=np.clip(1-(along/l)**2,0,1);thin=w*(.55+.45*t);s=off/thin
            ridge=np.exp(-np.abs(s)**1.7*np.where(s>0,1.5,.8))-.42*bell((s+2.1)/1.25)
            out+=high*t**1.3*ridge*(1-.55*np.clip(out,0,1))
        return out
    wrap=lambda v,s:gaussian_filter(v,s,mode='wrap')
    r=np.random.default_rng(8);slack=wrap(r.normal(size=(size,size)),30);slack/=slack.std()
    short=strokes(54,5,0,(.10,.30),(.013,.026),(1,2.2));long=strokes(20,6,np.pi/2,(.24,.44),(.026,.05),(2.2,1))
    out=[]
    for v,s in((short,1.6),(long,3)):
        v=wrap(v,s)+.05*slack;v-=np.median(v);out.append(np.clip(.5+v/(2*np.percentile(np.abs(v),99.7)),0,1))
    lie=wrap(r.normal(size=(size,size)),42);lie/=lie.std();fine=wrap(r.normal(size=(size,size)),11);fine/=fine.std()
    v=wrap(strokes(46,11,.9,(.08,.26),(.010,.030),(1,1),1.1),1.6)+.50*lie+.13*fine;v-=np.median(v)
    out.append(np.clip(.5+v/(2*np.percentile(np.abs(v),99.8)),0,1))
    im=np.stack(out,-1)
    save(Image.fromarray(np.round(im*255).astype(np.uint8)),'skin-folds.webp',97)

if __name__=='__main__':
    steps={'form':form,'tones':tones,'hands':hands,'grain':grain,'folds':folds};h=Human()
    for name in sys.argv[1:] or steps:steps[name](h)
