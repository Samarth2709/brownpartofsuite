"""Retarget motion capture onto the shared human skeleton.

  private/venv/bin/python scripts/people/motion.py          build public/life/motion.mesh
  private/venv/bin/python scripts/people/motion.py --look   and draw source and result side by side

The clips are Microsoft Rocketbox motion capture (MIT licence), FBX files for
a 3ds Max Biped, in private/people/sources/rocketbox. Blender only reads them.
Everything after that is plain arithmetic on joint positions and rotations.

Our bones rest at identity in an A-shaped stance. Each limb is matched by its
own direction and hinge, never by bone roll, so a knee bends about the knee.
Clips store the turn of each joint relative to its parent. src/people/motion
adapts them to the proportions of the figure at hand.
"""
import json,subprocess,sys
from pathlib import Path
import numpy as np
from scipy.spatial.transform import Rotation as Ro
import pack

root=Path(__file__).resolve().parents[2]
src=root/'private/people/sources/rocketbox'
raw=root/'private/people/movement/raw'
out=root/'public/life/motion.mesh'
blender='/opt/homebrew/bin/blender'

BONES=['pelvis','spine_01','spine_02','spine_03','neck_01','head',
    'clavicle_l','upperarm_l','lowerarm_l','hand_l','clavicle_r','upperarm_r','lowerarm_r','hand_r',
    'thigh_l','calf_l','foot_l','ball_l','thigh_r','calf_r','foot_r','ball_r']
PARENT={'pelvis':None,'spine_01':'pelvis','spine_02':'spine_01','spine_03':'spine_02','neck_01':'spine_03','head':'neck_01'}
for s in 'lr':
    PARENT|={'clavicle_'+s:'spine_03','upperarm_'+s:'clavicle_'+s,'lowerarm_'+s:'upperarm_'+s,'hand_'+s:'lowerarm_'+s,
        'thigh_'+s:'pelvis','calf_'+s:'thigh_'+s,'foot_'+s:'calf_'+s,'ball_'+s:'foot_'+s}

# Walks, by pace. Each is one stride of two steps, ready to be blended.
WALKS={'f':['walk_slow_01','walk_neutral','walk_fast_01'],'m':['walk_slow_01','walk_neutral','walk_fast_01']}
CYCLE=32
# [output, clip, frames per second]
CLIPS=[('stand1','idle_neutral_01',10),('stand2','idle_neutral_02',10),('stand3','idle_neutral_03',10),
    ('look','idle_look_around_01',10),('crouch','crouch_in',15),('crouching','crouch_idle',10),
    ('sitdown','sit_down_chair_01',15),('situp','sit_stand_up_chair_01',15),('sit','sit_chair_idle_neutral_01',10),
    ('table1','sit_table_idle_neutral_01',10),('table2','sit_table_idle_neutral_02',10),
    ('thoughtful','sit_table_gestic_thoughtful',10),('face','sit_table_idle_touch_face',12),
    ('scratch','sit_table_idle_scratch_head',12),('around','sit_table_idle_look_around',10)]

# Blender is Z up with the performer facing -Y. The figure faces +Z.
AXES=np.array([[1,0,0],[0,0,1],[0,-1,0]],float)

DUMP='''
import bpy,sys
import numpy as np
from pathlib import Path
src,out=map(Path,sys.argv[sys.argv.index('--')+1:])
keep=('Pelvis','Spine','Neck','Head','Clavicle','UpperArm','Forearm','Hand','Finger','Thigh','Calf','Foot','Toe')
for f in sorted(src.glob('*.fbx')):
    o=out/(f.name.split('.')[0]+'.npz')
    if o.exists():continue
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=str(f),use_anim=True)
    sc=bpy.context.scene;arm=bpy.data.objects['Bip01']
    names=[b.name for b in arm.pose.bones if any(k in b.name for k in keep)]
    a,b=arm.animation_data.action.frame_range
    P=[];R=[]
    for t in range(int(a),int(b)+1):
        sc.frame_set(t)
        M=np.array([arm.matrix_world@arm.pose.bones[n].matrix for n in names])
        P.append(M[:,:3,3]);A=M[:,:3,:3];R.append(A/np.linalg.norm(A,axis=1,keepdims=True))
    np.savez_compressed(o,names=np.array(names),pos=np.array(P,np.float32),rot=np.array(R,np.float32),fps=sc.render.fps)
'''

def dump():
    raw.mkdir(parents=True,exist_ok=True)
    if len(list(raw.glob('*.npz')))>=len(list(src.glob('*.fbx'))):return
    script=raw/'dump.py';script.write_text(DUMP)
    subprocess.run([blender,'-b','--factory-startup','-P',str(script),'--',str(src),str(raw)],check=True,stdout=subprocess.DEVNULL)

class Clip:
    """World positions and rotations of the performer, in the figure's axes."""
    def __init__(self,name):
        d=np.load(raw/(name+'.npz'))
        self.ix={n.replace('Bip01 ',''):i for i,n in enumerate(d['names'])}
        self.P=d['pos'].astype(float)@AXES.T
        self.R=np.einsum('ij,tbjk->tbik',AXES,d['rot'].astype(float))
        self.name,self.fps,self.n=name,int(d['fps']),len(self.P)
    def at(self,b):return self.P[:,self.ix[b]]
    def axis(self,b,k):return self.R[:,self.ix[b],:,k]

unit=lambda v:v/np.linalg.norm(v,axis=-1,keepdims=True)
def frame(along,side):
    """Columns: hinge or side, the bone, and their cross product."""
    y=unit(along);x=unit(side-(side*y).sum(-1,keepdims=True)*y)
    return np.stack([x,y,np.cross(x,y)],-1)
T=lambda m:np.swapaxes(m,-1,-2)
def pitch(deg):return Ro.from_rotvec(np.multiply.outer(np.radians(deg),[1.,0,0])).as_matrix()

def canon():
    """Rest joints of the unshaped base mesh, and the frame of each limb there."""
    info,a=pack.read(root/'public/life/human-base.mesh')
    V=a['position'].reshape(-1,3);J=a['joints'];rest={}
    for name,parent,h,n,t,m,between in info['bones']:
        if between is None:rest[name]=(V[J[h:h+n]].mean(0),V[J[info['tails']+t:info['tails']+t+m]].mean(0))
    return rest

def limbs(rest):
    """Rest frame of every limb bone. motion/rig.js derives the same frames."""
    F={};x=np.array([1.,0,0])
    d=lambda a,b:rest[b][0]-rest[a][0]
    for s in 'lr':
        F['thigh_'+s]=frame(d('thigh_'+s,'calf_'+s),x);F['calf_'+s]=frame(d('calf_'+s,'foot_'+s),x)
        u,l=d('upperarm_'+s,'lowerarm_'+s),d('lowerarm_'+s,'hand_'+s)
        h=np.cross(u,l);F['upperarm_'+s]=frame(u,h);F['lowerarm_'+s]=frame(l,h)
        F['hand_'+s]=frame(d('hand_'+s,'middle_01_'+s),d('pinky_01_'+s,'index_01_'+s))
        F['clavicle_'+s]=frame(d('clavicle_'+s,'upperarm_'+s),np.array([0,0,1.]))
        f=d('foot_'+s,'ball_'+s);f[1]=0;F['foot_'+s]=frame(f,x)
    return F

# Forward lean of each torso bone when the performers stand upright.
UPRIGHT={'Pelvis':0,'Spine':0,'Spine1':-2,'Spine2':-3,'Neck':17,'Head':12}

def retarget(c,F):
    """Rotation of each bone in the figure's axes, relative to rest."""
    G={};n=c.n
    for b,t in zip(['Pelvis','Spine','Spine1','Spine2','Neck','Head'],BONES):
        up,fwd=c.axis(b,0),c.axis(b,1)
        G[t]=np.stack([np.cross(up,fwd),up,fwd],-1)@pitch(-UPRIGHT[b])
    for s,S in (('l','L '),('r','R ')):
        def limb(name,b,to,side):G[name]=frame(c.at(S+to)-c.at(S+b),side)@F[name].T
        # Biped knees and elbows both bend about their own -Z.
        limb('thigh_'+s,'Thigh','Calf',-c.axis(S+'Calf',2));limb('calf_'+s,'Calf','Foot',-c.axis(S+'Calf',2))
        limb('upperarm_'+s,'UpperArm','Forearm',-c.axis(S+'Forearm',2));limb('lowerarm_'+s,'Forearm','Hand',-c.axis(S+'Forearm',2))
        limb('hand_'+s,'Hand','Finger2',c.at(S+'Finger1')-c.at(S+'Finger4'))
        chest=G['spine_03']
        limb('clavicle_'+s,'Clavicle','UpperArm',chest[:,:,2])
        up,fwd=-c.axis(S+'Foot',0),c.axis(S+'Foot',1)
        G['foot_'+s]=np.stack([np.cross(up,fwd),up,fwd],-1)
        q=Ro.from_matrix(T(c.R[:,c.ix[S+'Foot']])@c.R[:,c.ix[S+'Toe0']]).as_rotvec(degrees=True)
        # Positive when the toes bend up from the ball.
        bend=np.clip(q[:,2]-90,-10,60)
        G['ball_'+s]=G['foot_'+s]@pitch(-bend)
    return G

def local(G):
    L={}
    for b in BONES:L[b]=G[b] if PARENT[b] is None else T(G[PARENT[b]])@G[b]
    return np.stack([Ro.from_matrix(L[b]).as_quat() for b in BONES],1)

def continuous(q):
    """Keep each joint on one side of the quaternion sphere."""
    for t in range(1,len(q)):q[t][(q[t]*q[t-1]).sum(-1)<0]*=-1
    return q
def resample(q,at):
    i=np.clip(np.floor(at).astype(int),0,len(q)-2);f=(at-i)[:,None,None]
    m=q[i]*(1-f)+q[i+1]*f
    return m/np.linalg.norm(m,axis=-1,keepdims=True)
def lerp(p,at):
    i=np.clip(np.floor(at).astype(int),0,len(p)-2);f=(at-i).reshape(-1,*[1]*(p.ndim-1))
    return p[i]*(1-f)+p[i+1]*f

def leg(c,s='L '):
    return np.linalg.norm(c.at(s+'Calf')-c.at(s+'Thigh'),axis=1).mean()+np.linalg.norm(c.at(s+'Foot')-c.at(s+'Calf'),axis=1).mean()

def pitchOf(c,S):
    y=c.axis(S+'Foot',1);return np.degrees(np.arctan2(y[:,1],np.hypot(y[:,0],y[:,2])))
def toeOf(c,S):
    q=Ro.from_matrix(T(c.R[:,c.ix[S+'Foot']])@c.R[:,c.ix[S+'Toe0']]).as_rotvec(degrees=True);return q[:,2]-90

def stride(name,F):
    """One stride, sampled so that 0 is midstance on the right foot and 1/2
    midstance on the left, as in src/gait.js. Also the path of a foot."""
    c=Clip(name);n=c.n-1
    q=continuous(local(retarget(c,F)));travel=(c.at('Pelvis')[-1]-c.at('Pelvis')[0])[2]
    pel=c.at('Pelvis');mids={}
    for S in ('L ','R '):
        mid=(c.at(S+'Foot')[:,2]+c.at(S+'Toe0')[:,2])/2-pel[:,2];low=c.at(S+'Foot')[:,1]
        k=[i for i in range(n) if mid[i]>=0>mid[i+1] and low[i]<.17][0]
        mids[S]=k+mid[k]/(mid[k]-mid[k+1])
    # The two midstances sit half a stride apart to within a frame or two.
    d=(mids['L ']-mids['R '])%n;start=mids['R ']+(d-n/2)/2
    at=(start+np.arange(CYCLE)/CYCLE*n)%n
    wrap=lambda a:lerp(a,at)
    drift=np.arange(c.n)[:,None]/n*(pel[-1]-pel[0])
    L=leg(c);p=wrap((pel-drift)-(pel-drift)[:-1].mean(0))/L
    foot=[]
    for k,S in enumerate(('R ','L ')):
        roll=lambda a:np.roll(a,-k*CYCLE//2)
        rel=lambda b:c.at(S+b)[:,2]-pel[:,2]
        flat=np.sort(c.at(S+'Foot')[:-1,1])[:n//3].mean()
        foot.append(np.stack([roll(wrap(pitchOf(c,S))),roll(wrap(toeOf(c,S))),roll(wrap(rel('Foot')))/(travel/2),
            roll(wrap(c.at(S+'Foot')[:,1]-flat))/L]))
    print(f'  {name:22} {travel/n*c.fps:.2f} m/s  step {travel/2:.3f} m  midstances {d/n:.3f} apart')
    return resample(q,at),p,np.mean(foot,0),travel/n*c.fps/L,travel/2/L

def clip(name,fps,F):
    c=Clip(name);q=continuous(local(retarget(c,F)))
    at=np.linspace(0,c.n-1,max(2,round((c.n-1)/c.fps*fps)+1))
    ground=min(c.at('L Toe0')[:,1].min(),c.at('R Toe0')[:,1].min())
    feet=(c.at('L Foot')+c.at('R Foot'))/2
    base=np.array([feet[0,0],ground,feet[0,2]])
    L=leg(c)
    return resample(q,at),lerp(c.at('Pelvis')-base,at)/L,(c.n-1)/c.fps

def main():
    dump()
    rest=canon();F=limbs(rest)
    rows=[];Q=[];P=[];feet=[]
    def add(name,who,q,p,seconds,loop,**more):
        rows.append({'name':name,'who':who,'at':sum(len(x) for x in Q),'count':len(q),'seconds':round(seconds,4),'loop':loop,**more})
        Q.append(q);P.append(p)
    for g,names in WALKS.items():
        for k,name in enumerate(names):
            q,p,foot,speed,step=stride(g+'_'+name,F)
            # Speed and step length in leg lengths.
            add('walk'+str(k),g,q,p,1,True,speed=round(speed,4),step=round(step,4))
            feet.append(foot)
    for g in 'fm':
        for name,clipname,fps in CLIPS:
            q,p,s=clip(g+'_'+clipname,fps,F);add(name,g,q,p,s,False)
    q=np.concatenate(Q);p=np.concatenate(P)
    # Differences between frames, one joint after another, compress far better.
    iq=np.round(q*32767).astype(np.int32);ip=np.round(p*16384).astype(np.int32)
    dq,dp=[],[]
    for r in rows:
        a=iq[r['at']:r['at']+r['count']].reshape(r['count'],-1);b=ip[r['at']:r['at']+r['count']]
        dq.append(np.diff(a,axis=0,prepend=0).T.reshape(-1));dp.append(np.diff(b,axis=0,prepend=0).T.reshape(-1))
    half=lambda a:((np.concatenate(a)+32768)%65536-32768).astype(np.int16)
    info={'version':1,'source':'Microsoft Rocketbox (MIT)','bones':BONES,'cycle':CYCLE,'clips':rows,
        'rest':{b:[np.round(v,5).tolist() for v in rest[b]] for b in rest if b in BONES or b.startswith(('middle_01','index_01','pinky_01'))}}
    size=pack.write(out,info,{'turn':half(dq),'shift':half(dp),'foot':np.array(feet).astype(np.float32)})
    print(len(rows),'clips',len(q),'poses',size,'bytes')
    if '--look' in sys.argv:look(rest,F)

def forward(q,shift,rest,L):
    """Joint positions of the retargeted figure."""
    G={};X={};tip={}
    for i,b in enumerate(BONES):
        R=Ro.from_quat(q[:,i]).as_matrix();p=PARENT[b]
        if p is None:G[b]=R;X[b]=shift*L
        else:
            G[b]=G[p]@R;X[b]=X[p]+(G[p]@(rest[b][0]-rest[p][0]))
        tip[b]=X[b]+G[b]@(rest[b][1]-rest[b][0])
    return X,tip

def look(rest,F):
    from PIL import Image,ImageDraw
    o=root/'private/people/movement/retarget';o.mkdir(parents=True,exist_ok=True)
    L=sum(np.linalg.norm(rest[a][0]-rest[b][0]) for a,b in(('thigh_l','calf_l'),('calf_l','foot_l')))
    SRC=[('Pelvis','Spine1'),('Spine1','Spine2'),('Spine2','Neck'),('Neck','Head'),('Head','HeadNub')]
    for S in('L ','R '):
        SRC+=[('Neck',S+'UpperArm'),(S+'UpperArm',S+'Forearm'),(S+'Forearm',S+'Hand'),(S+'Hand',S+'Finger2'),(S+'Hand',S+'Finger0'),
            ('Pelvis',S+'Thigh'),(S+'Thigh',S+'Calf'),(S+'Calf',S+'Foot'),(S+'Foot',S+'Toe0'),(S+'Toe0',S+'Toe0Nub')]
    for name in [g+'_'+n for g in 'fm' for n in ('walk_neutral','walk_slow_01','crouch_in','sit_down_chair_01','sit_table_idle_touch_face','idle_neutral_01')]:
        c=Clip(name);q=local(retarget(c,F));k=leg(c)
        shift=(c.at('Pelvis')-[0,min(c.at('L Toe0')[:,1].min(),c.at('R Toe0')[:,1].min()),0])/k
        X,tip=forward(q,shift,rest,L)
        W,H=190,260;im=Image.new('RGB',(W*8,H*4),'#14181c');d=ImageDraw.Draw(im)
        for i,t in enumerate(np.linspace(0,c.n-1,8).astype(int)):
            for view in range(2):
                def put(p,row,scale,o=c.at('Pelvis')[t]/k):
                    u=(p[0]-o[0] if view==0 else p[2]-o[2])
                    return (W*i+W/2+u*scale,H*(row*2+view)+H-20-p[1]*scale)
                for a,b in SRC:
                    col='#ff9a5a' if a.startswith('L') or b.startswith('L') else '#5ab4ff' if a.startswith('R') or b.startswith('R') else '#ddd'
                    d.line([put(c.at(a)[t]/k,0,118),put(c.at(b)[t]/k,0,118)],fill=col,width=2)
                for b in BONES:
                    if b.startswith('ball'):pass
                    col='#ff9a5a' if b.endswith('_l') else '#5ab4ff' if b.endswith('_r') else '#ddd'
                    a=X[b][t]/L;e=tip[b][t]/L
                    kid=[j for j in BONES if PARENT[j]==b]
                    d.line([put(a,1,118),put(e,1,118)],fill=col,width=2)
                    for j in kid:d.line([put(a,1,118),put(X[j][t]/L,1,118)],fill=col,width=2)
        im.save(o/(name+'.png'))
    print('drawn in',o)

if __name__=='__main__':main()
