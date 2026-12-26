import {BONES,PARENT,at} from './clips.js'
import {clamp,qaxis,qdiv,qframe,qmul,qrot} from './maths.js'

// Joint turns and positions of one figure, in flat arrays. All of it is in the
// space the figure's root stands in, normally the world. `G` holds the turn of
// each joint from the rest stance and `X` where it is.
const {sqrt,max,min,hypot}=Math
const n=BONES.length
const q=new Float64Array(16),v=new Float64Array(9),w=new Float64Array(6)
export const FINGERS=['thumb','index','middle','ring','pinky']

// Rest frame of every limb bone: its hinge and its length. The same frames as
// limbs() in scripts/people/motion.py, so captured limbs fit any proportions.
function frames(joint){
  const F=new Float64Array(4*n)
  for(let i=0;i<n;i++)F[4*i+3]=1
  const d=(a,b)=>{const p=joint(a),r=joint(b);return [r[0]-p[0],r[1]-p[1],r[2]-p[2]]}
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
  for(const s of ['_l','_r']){
    const put=(name,along,side)=>qframe(F,4*at[name+s],...side,...along)
    put('thigh',d('thigh'+s,'calf'+s),[1,0,0])
    put('calf',d('calf'+s,'foot'+s),[1,0,0])
    const u=d('upperarm'+s,'lowerarm'+s),l=d('lowerarm'+s,'hand'+s),h=cross(u,l)
    put('upperarm',u,h);put('lowerarm',l,h)
    put('hand',d('hand'+s,'middle_01'+s),d('pinky_01'+s,'index_01'+s))
    put('clavicle',d('clavicle'+s,'upperarm'+s),[0,0,1])
  }
  return F
}

export class Rig{
  constructor(figure,library){
    this.figure=figure
    const {rest,bones}=figure,to=name=>[rest[name].x,rest[name].y,rest[name].z]
    this.G=new Float64Array(4*n);this.X=new Float64Array(3*n);this.off=new Float64Array(3*n)
    for(let i=0;i<n;i++){
      this.G[4*i+3]=1
      const a=to(BONES[i]),b=PARENT[i]<0?[0,0,0]:to(BONES[PARENT[i]])
      for(let k=0;k<3;k++)this.off[3*i+k]=a[k]-b[k]
    }
    this.F=frames(to)
    const S=frames(name=>library.rest[name][0])
    // What a captured turn has to be followed by on this body's own bones.
    this.C=new Float64Array(4*n)
    for(let i=0;i<4*n;i+=4){
      q[0]=-this.F[i];q[1]=-this.F[i+1];q[2]=-this.F[i+2];q[3]=this.F[i+3]
      qmul(this.C,i,S,i,q,0)
    }
    const far=(a,b)=>rest[a].distanceTo(rest[b])
    this.length=new Float64Array(n)
    for(const s of ['_l','_r'])for(const [a,b] of [['thigh','calf'],['calf','foot'],['upperarm','lowerarm'],['lowerarm','hand']])
      this.length[at[a+s]]=far(a+s,b+s)
    this.leg=(this.length[at.thigh_l]+this.length[at.calf_l]+this.length[at.thigh_r]+this.length[at.calf_r])/2
    this.arm=this.length[at.upperarm_l]+this.length[at.lowerarm_l]
    this.bone=BONES.map(name=>bones[name])
    this.eye=[figure.eye.x-rest.head.x,figure.eye.y-rest.head.y,figure.eye.z-rest.head.z]
    this.hands=['_l','_r'].map(s=>new Hand(figure,s))
    this.eyes=[bones.eye_l,bones.eye_r]
    this.base=rest.Root??{x:0,y:0,z:0}
  }
  // Follow the parent and add the turn stored in `pose`.
  fk(i,pose){
    const {G,X,C,off}=this,p=PARENT[i],a=4*i
    if(p>=0){
      this.place(i)
      qdiv(q,0,C,4*p,pose,a);qmul(q,4,q,0,C,a);qmul(G,a,G,4*p,q,4)
    }else{qmul(q,0,pose,a,C,a);qmul(G,a,G,a,q,0)}
  }
  place(i){
    const {X,off}=this,p=PARENT[i]
    qrot(v,0,this.G,4*p,off[3*i],off[3*i+1],off[3*i+2])
    X[3*i]=X[3*p]+v[0];X[3*i+1]=X[3*p+1]+v[1];X[3*i+2]=X[3*p+2]+v[2]
  }
  // Turn one joint further, about axes of the space the figure is in.
  pre(i,r,j=0){qmul(this.G,4*i,r,j,this.G,4*i)}
  shift(dx,dy,dz,list){
    for(const i of list){this.X[3*i]+=dx;this.X[3*i+1]+=dy;this.X[3*i+2]+=dz}
  }
  // Point on a bone, given where it is at rest relative to the joint.
  on(o,j,i,x,y,z){
    qrot(o,j,this.G,4*i,x,y,z)
    o[j]+=this.X[3*i];o[j+1]+=this.X[3*i+1];o[j+2]+=this.X[3*i+2]
  }
  // Two bones reaching from joint `a` to a point. (hx,hy,hz) is the axis the
  // elbow or knee bends about: straight up and down, the middle joint moves
  // towards cross(limb, hinge). Out of reach the limb goes nearly straight.
  limb(a,tx,ty,tz,hx,hy,hz){
    const {G,X,F,length}=this,b=a+1,c=a+2,i=3*a
    const l1=length[a],l2=length[b],x=X[i],y=X[i+1],z=X[i+2]
    let ux=tx-x,uy=ty-y,uz=tz-z
    let d=hypot(ux,uy,uz)||1e-6
    ux/=d;uy/=d;uz/=d
    const most=(l1+l2)*.9995,least=Math.abs(l1-l2)+.02
    d=clamp(d,least,most)
    const k=hx*ux+hy*uy+hz*uz
    hx-=k*ux;hy-=k*uy;hz-=k*uz
    let l=hypot(hx,hy,hz)
    if(l<1e-5){hx=1;hy=0;hz=0;l=1}
    hx/=l;hy/=l;hz/=l
    const px=uy*hz-uz*hy,py=uz*hx-ux*hz,pz=ux*hy-uy*hx
    const m=(l1*l1-l2*l2+d*d)/(2*d),h=sqrt(max(0,l1*l1-m*m))
    X[3*b]=x+m*ux+h*px;X[3*b+1]=y+m*uy+h*py;X[3*b+2]=z+m*uz+h*pz
    X[3*c]=x+d*ux;X[3*c+1]=y+d*uy;X[3*c+2]=z+d*uz
    for(let e=a;e<=b;e++){
      const f=e+1
      qframe(q,0,hx,hy,hz,X[3*f]-X[3*e],X[3*f+1]-X[3*e+1],X[3*f+2]-X[3*e+2])
      q[4]=-F[4*e];q[5]=-F[4*e+1];q[6]=-F[4*e+2];q[7]=F[4*e+3]
      qmul(G,4*e,q,0,q,4)
    }
  }
  // Hinge axis of a limb as it is posed now.
  hinge(o,j,i){
    qmul(q,0,this.G,4*i,this.F,4*i)
    qrot(o,j,q,0,1,0,0)
  }
  // Turn of a hand whose fingers point along f with the back of the hand
  // facing b.
  grip(o,j,side,fx,fy,fz,bx,by,bz){
    const i=side?at.hand_r:at.hand_l,k=side?-1:1
    // side = along × back for the left hand, mirrored for the right.
    qframe(q,0,k*(fy*bz-fz*by),k*(fz*bx-fx*bz),k*(fx*by-fy*bx),fx,fy,fz)
    q[4]=-this.F[4*i];q[5]=-this.F[4*i+1];q[6]=-this.F[4*i+2];q[7]=this.F[4*i+3]
    qmul(o,j,q,0,q,4)
  }
  // Hand the pose to the drawn skeleton, with the root at (x,y,z) facing `yaw`.
  write(x,y,z,yaw){
    const {G,X,bone,figure}=this,{root}=figure
    root.position.set(x,y,z);root.rotation.set(0,yaw,0)
    qaxis(q,8,0,1,0,-yaw)
    for(let i=0;i<n;i++){
      const p=PARENT[i],o=bone[i].quaternion
      if(p<0){
        qmul(q,0,q,8,G,0)
        qrot(v,0,q,8,X[0]-x,X[1]-y,X[2]-z)
        bone[0].position.set(v[0]-this.base.x,v[1]-this.base.y,v[2]-this.base.z)
      }else qdiv(q,0,G,4*p,G,4*i)
      o.set(q[0],q[1],q[2],q[3])
    }
  }
}

// Fingers. Curl bends towards the palm, spread moves away from the middle
// finger. The thumb has a base that swings across the palm and out of it.
class Hand{
  constructor({rest,tips,bones},s){
    const sub=(a,b)=>a.clone().sub(b).normalize()
    const along=sub(rest['middle_01'+s],rest['hand'+s]),across=sub(rest['index_01'+s],rest['pinky_01'+s])
    const back=across.clone().cross(along).normalize()
    if(s==='_r')back.negate()
    this.back=back;this.along=along;this.across=across;this.way=s==='_r'?-1:1
    this.size=tips['middle_03'+s].distanceTo(rest['hand'+s])
    this.joints=FINGERS.map((f,k)=>['_01','_02','_03'].map(j=>{
      const name=f+j+s,dir=sub(tips[name],rest[name])
      // The pad of the thumb faces the side of the index finger, half turned.
      const pad=k?back.clone().negate():back.clone().negate().add(along.clone().multiplyScalar(.25)).addScaledVector(across,-1.1).normalize()
      const curl=dir.clone().cross(pad).normalize()
      return {bone:bones[name],curl,from:rest[name].clone().sub(rest['hand'+s]),to:tips[name].clone().sub(rest['hand'+s])}
    }))
  }
  // Curl each finger from its first joint until the tip rests on a surface.
  // The surface passes through (px,py,pz), seen from the wrist, and faces the
  // hand along (nx,ny,nz). Both are in the space the figure stands in.
  touch(G,i,p,px,py,pz,nx,ny,nz,first=1,last=4,least=-.5,most=1.4){
    q[0]=-G[i];q[1]=-G[i+1];q[2]=-G[i+2];q[3]=G[i+3]
    qrot(w,0,q,0,px,py,pz);qrot(w,3,q,0,nx,ny,nz)
    for(let f=first;f<=last;f++){
      let a=least,b=most
      for(let k=0;k<9;k++){
        const c=(a+b)/2
        // Curling brings the tip closer until it is a finger's breadth away.
        if(this.gap(f,p,c)>.0078)a=c;else b=c
      }
      p[4*f+1]=(a+b)/2
    }
  }
  gap(f,p,c){
    const [a,b,d]=this.joints[f],N=this.back
    const u=f?N:this.along
    qaxis(q,0,a.curl.x,a.curl.y,a.curl.z,c);qaxis(q,4,u.x,u.y,u.z,p[4*f]*this.way*(f?1:-1));qmul(q,0,q,4,q,0)
    let x=a.from.x,y=a.from.y,z=a.from.z
    qrot(v,0,q,0,b.from.x-a.from.x,b.from.y-a.from.y,b.from.z-a.from.z);x+=v[0];y+=v[1];z+=v[2]
    qaxis(q,4,b.curl.x,b.curl.y,b.curl.z,p[4*f+2]);qmul(q,0,q,0,q,4)
    qrot(v,0,q,0,d.from.x-b.from.x,d.from.y-b.from.y,d.from.z-b.from.z);x+=v[0];y+=v[1];z+=v[2]
    qaxis(q,4,d.curl.x,d.curl.y,d.curl.z,p[4*f+3]);qmul(q,0,q,0,q,4)
    qrot(v,0,q,0,.8*(d.to.x-d.from.x),.8*(d.to.y-d.from.y),.8*(d.to.z-d.from.z));x+=v[0];y+=v[1];z+=v[2]
    return (x-w[0])*w[3]+(y-w[1])*w[4]+(z-w[2])*w[5]
  }
  // `p` holds five rows of [spread, first, middle, last joint] in radians.
  set(p){
    const N=this.back,k=this.way
    for(let f=0;f<5;f++){
      const row=this.joints[f],[a,b,c]=row,i=4*f
      if(f){
        qaxis(q,0,a.curl.x,a.curl.y,a.curl.z,p[i+1]);qaxis(q,4,N.x,N.y,N.z,k*p[i])
        qmul(q,8,q,4,q,0)
      }else{
        // Spread: away from the palm plane, about the length of the hand.
        const u=this.along
        qaxis(q,0,a.curl.x,a.curl.y,a.curl.z,p[i+1]);qaxis(q,4,u.x,u.y,u.z,-k*p[i])
        qmul(q,8,q,4,q,0)
      }
      a.bone.quaternion.set(q[8],q[9],q[10],q[11])
      qaxis(q,0,b.curl.x,b.curl.y,b.curl.z,p[i+2]);b.bone.quaternion.set(q[0],q[1],q[2],q[3])
      qaxis(q,0,c.curl.x,c.curl.y,c.curl.z,p[i+3]);c.bone.quaternion.set(q[0],q[1],q[2],q[3])
    }
  }
}
