import {Matrix4,Quaternion,Vector3} from 'three'
import {at} from './clips.js'
import {joints,newReach} from './arms.js'
import {poses} from './poses.js'
import {clamp,glide,mix,qdiv,qlerp,qmul,smooth} from './maths.js'
import {padGrip,play} from './grip.js'

// Things the hands are asked to do. Each gives a place and a turn for one or
// both wrists, a hand pose, and how much of it counts just now. An arm goes
// from what it was doing to that, and back again when it is done.
const {sin,cos,hypot,min,floor}=Math
const v=new Vector3(),d=new Vector3(),p=new Vector3(),undo=new Matrix4()
const order=()=>Object.assign(newReach(),{fingers:poses.relaxed})
// The flat of the hand, from the wrist: how far along it and how thick.
const palm=.082,thick=.021

class Task{
  constructor(body){this.body=body;this.hand=[order(),order()]}
  get rig(){return this.body.rig}
  // Take over halfway from somebody else.
  follow(o){for(const k of this.keeps??[])this[k]=o[k]}
  shoulder(s){
    const {X}=this.rig,i=3*joints[s][1]
    return v.set(X[i],X[i+1],X[i+2])
  }
  // Wrist for a palm laid at (x,y,z), fingers along f and the back towards b.
  lay(s,x,y,z,fx,fy,fz,bx,by,bz,along=palm,off=thick){
    const o=this.hand[s],size=this.body.size,f=along*size/(hypot(fx,fy,fz)||1),b=off*size/(hypot(bx,by,bz)||1)
    o.x=x-fx*f+bx*b;o.y=y-fy*f+by*b;o.z=z-fz*f+bz*b
    this.rig.grip(o.turn,0,s,fx,fy,fz,bx,by,bz)
    return o
  }
}

// Hands on the thighs while squatting. On both knees they rest on the floor.
export class Kneel extends Task{
  update(){
    const {body,rig:{X}}=this,k=body.squat*(1-clamp(body.walk[0])),ground=body.walker.viewY
    const yaw=body.hips[0],fx=sin(yaw),fz=cos(yaw)
    for(let s=0;s<2;s++){
      const o=this.hand[s];o.w=k
      if(k<.002)continue
      const side=s?-1:1,a=3*(s?at.thigh_r:at.thigh_l),c=a+3,lx=side*fz,lz=-side*fx
      let tx=X[c]-X[a],ty=X[c+1]-X[a+1],tz=X[c+2]-X[a+2]
      const l=hypot(tx,ty,tz);tx/=l;ty/=l;tz/=l
      // Up from the thigh, away from the bone.
      const up=1/hypot(tx*ty,1-ty*ty,tz*ty),ux=-tx*ty*up,uy=(1-ty*ty)*up,uz=-tz*ty*up
      const m=.80*l
      this.lay(s,X[a]+tx*m+ux*.062,X[a+1]+ty*m+uy*.062,X[a+2]+tz*m+uz*.062,tx-.25*lx,ty,tz-.25*lz,ux+.3*lx,uy,uz+.3*lz)
      const q=body.kneel
      if(q>0){
        const x=o.x,y=o.y,z=o.z,u=3*joints[s][1]
        const gx=X[u]+.10*fx+.05*lx,gz=X[u+2]+.10*fz+.05*lz
        this.lay(s,gx,ground+.002,gz,fx+.2*lx,0,fz+.2*lz,0,1,0)
        o.x=mix(x,o.x,q);o.y=mix(y,o.y,q);o.z=mix(z,o.z,q)
      }
      o.elbow[0]=.8*lx-.3*fx;o.elbow[1]=-.2;o.elbow[2]=.8*lz-.3*fz
      o.fingers=poses.rest
    }
  }
}

// Both hands on Poppy. Seen from the side one goes behind her forelegs and
// one below her hips. Facing the visitor she is taken by the ribs.
export class Cradle extends Task{
  update(){
    const {body}=this,{cat,walker}=body,w=cat?.carryWeight??0
    for(const o of this.hand)o.w=w<=0?0:smooth(w,0,.92)
    this.busy=w>0
    if(w<=0)return
    const {root}=cat,turn=root.rotation.y,view=walker.yaw+Math.PI
    const fx=sin(view),fz=cos(view),lx=fz,lz=-fx,open=1-smooth(w,.35,1)
    const across=smooth(Math.abs(sin(turn)*lx+cos(turn)*lz),.35,.85)
    // On the floor there is no room below her for a hand.
    const low=1-smooth(root.position.y-walker.viewY,.03,.17),y=root.position.y+.157
    for(let s=0;s<2;s++){
      const k=s?-1:1,side=k*(mix(.066,.057,across)+.10*open),near=mix(.035,0,across)+.03*low+.05*open
      const o=this.lay(s,root.position.x+side*lx-near*fx,y+mix(-.012,s?-.079:-.066,across)+.045*low*across-.02*open,
        root.position.z+side*lz-near*fz,fx-.26*k*lx,.12-.25*low,fz-.26*k*lz,
        k*lx*mix(1,.12,across),mix(-.42,-1,across),k*lz*mix(1,.12,across),palm,0)
      // Elbows stay by the ribs, below the weight.
      const h=body.hips[0]
      o.elbow[0]=.35*k*cos(h)-.35*sin(h);o.elbow[1]=-1;o.elbow[2]=-.35*k*sin(h)-.35*cos(h)
      o.fingers=poses.cradle
    }
  }
}

// A hand goes over her head and down her back.
const bones=['head','ribs','hip'],over=[[.104,.022],[.058,0],[.042,-.012]]
export class Petting extends Task{
  keeps=['t','long','points','s']
  constructor(body){super(body);this.t=9;this.long=1.24;this.points=null;this.s=1}
  start(seconds=1.24){this.t=0;this.long=seconds;this.s=null}
  update(dt){
    const o0=this.hand[0],o1=this.hand[1];o0.w=o1.w=0
    this.busy=this.t<this.long+.3
    if(!this.busy)return
    this.t+=dt
    const {body}=this,{cat}=body
    if(!cat){this.t=9;return}
    this.points??=bones.map(b=>cat.root.getObjectByName(b))
    if(this.points.some(b=>!b)){this.t=9;return}
    const turn=cat.root.rotation.y,hx=sin(turn),hz=cos(turn)
    if(this.s===null){
      // The hand on the side she is on.
      const yaw=body.walker.yaw+Math.PI,x=cat.root.position.x-body.walker.x,z=cat.root.position.z-body.walker.z
      this.s=x*cos(yaw)-z*sin(yaw)>.06?0:1
    }
    const s=this.s,t=this.t,begin=.40,w=glide(t,0,begin+.04)*(1-glide(t,this.long-.12,this.long+.28))
    // From behind the ears to the hips, then once more a little lighter.
    const u=clamp((t-begin+.06)/(this.long-begin)),q=2*smooth(u,0,.86)
    const i=min(1,floor(q)),k=q-i
    const spot=j=>{this.points[j].getWorldPosition(p);p.x+=over[j][1]*hx;p.z+=over[j][1]*hz;p.y+=over[j][0];return p}
    spot(i);const ax=p.x,ay=p.y,az=p.z;spot(i+1)
    const x=mix(ax,p.x,k),y=mix(ay,p.y,k)+.05*glide(t,begin+.1,0)+.06*glide(t,this.long-.2,this.long+.1),z=mix(az,p.z,k)
    const a=this.shoulder(s);let fx=x-a.x,fz=z-a.z;const l=hypot(fx,fz)||1;fx/=l;fz/=l
    const tip=-.26-.14*q
    const o=this.lay(s,x,y,z,fx,tip,fz,-tip*fx,1,-tip*fz,.118,.012)
    o.w=w;o.fingers=poses.pet
    const h=body.hips[0],side=s?-1:1
    o.elbow[0]=.7*side*cos(h);o.elbow[1]=-.8;o.elbow[2]=-.7*side*sin(h)
  }
}

// A hand on the door. The nearer one goes to the lever, or lies flat on the
// leaf when the lever is out of reach, and goes along with it for a while.
const face=new Vector3(),bar=new Vector3()
export class Doorway extends Task{
  keeps=['t','off','used','levers','lever','leaf','s','w','most','way']
  constructor(body){super(body);this.t=9;this.off=9;this.used=body.walker.used;this.levers=new Map();this.s=1;this.w=0;this.vw=0}
  latches(leaf){
    let list=this.levers.get(leaf)
    if(!list){
      list=[];leaf.node.updateWorldMatrix(true,true)
      leaf.node.traverse(o=>{if(o.name==='Latch')list.push(o)})
      this.levers.set(leaf,list)
    }
    return list
  }
  // Where the hand belongs on this leaf now, in `bar`, and the way out of the
  // surface in `face`. The lever if `lever`, otherwise the nearest of the leaf.
  spot(leaf,lever,from){
    const {walker}=this.body
    if(lever){
      face.setFromMatrixColumn(lever.matrixWorld,2).normalize()
      const way=-Math.sign(lever.position.x)||1
      this.way=way
      return bar.set(way*.068,0,.050).applyMatrix4(lever.matrixWorld)
    }
    const {node}=leaf,q=node.userData.leaf
    if(!q)return null
    // Hinge space: x along the leaf, z through it.
    p.copy(from);node.worldToLocal(p)
    const side=d.set(walker.x,walker.y,walker.z).applyMatrix4(undo.copy(node.matrixWorld).invert()).z>q.z?1:-1
    bar.set(clamp(p.x,q.x-q.w/2+.10,q.x+q.w/2-.10),0,q.z+side*q.half)
    face.set(0,0,side).transformDirection(node.matrixWorld)
    // Inside the bathroom the towel rail is in the way, so below that.
    const most=leaf.id==='PL'&&side<0?1.12:1.22*this.body.size
    bar.applyMatrix4(node.matrixWorld);bar.y=min(walker.viewY+most,from.y-.08)
    return bar
  }
  begin(leaf){
    const {body,rig}=this,{walker}=body
    this.leaf=leaf;this.lever=null;this.t=0;this.off=9;this.most=0
    let best=9
    for(const l of this.latches(leaf)){
      const o=this.spot(leaf,l,v)
      if((walker.x-o.x)*face.x+(walker.z-o.z)*face.z<.05)continue
      for(let s=0;s<2;s++){
        const a=this.shoulder(s),far=hypot(o.x+.08*face.x-a.x,o.y-a.y,o.z+.08*face.z-a.z)+(s?0:.05)
        if(far<best){best=far;this.lever=l;this.s=s}
      }
    }
    // Shutting a leaf that stands open, a push anywhere on it will do.
    if(this.lever&&(leaf.target||best<rig.arm+.12))return
    this.lever=null;best=9
    for(let s=0;s<2;s++){
      const a=this.shoulder(s),o=this.spot(leaf,null,a);if(!o)break
      const far=hypot(o.x-a.x,o.y-a.y,o.z-a.z)
      if(far<best){best=far;this.s=s}
    }
  }
  update(dt){
    const {body,rig}=this,{walker}=body
    if(this.used!==walker.used){
      this.used=walker.used
      if(walker.leaf&&!body.cat?.held)this.begin(walker.leaf)
    }
    this.hand[0].w=this.hand[1].w=0;this.busy=this.t<5&&this.w>.001||this.t===0
    this.reachOut=this.ahead=0
    if(this.t>5)return
    this.t+=dt
    const {leaf,lever,s}=this,a=this.shoulder(s),sx=v.x,sy=v.y,sz=v.z,o=this.spot(leaf,lever,a)
    if(!o){this.t=9;return}
    const far=hypot(o.x-sx,o.y-sy,o.z-sz),moving=leaf.fraction!==leaf.target
    // Let go once it has swung out of reach, past the shoulder or home.
    const past=(sx-o.x)*face.x+(sz-o.z)*face.z<.10
    if(this.off>5&&(this.t>1.05||this.t>.42&&(!moving||this.most>.9&&far>rig.arm+.20||past&&lever||leaf.fraction>.62&&leaf.target)))this.off=0
    if(this.off<5)this.off+=dt
    // From further off the arm only goes out towards it, and gets there if the
    // visitor walks on. Out of the corner of the eye that is what people do.
    const near=1-.45*smooth(far,rig.arm+.10,rig.arm+.42)-.55*smooth(far,rig.arm+.42,rig.arm+.95)
    this.most+=(near-this.most)*(this.t<=dt?1:min(1,9*dt))
    this.w=glide(this.t,0,.30)*(this.off<5?1-glide(this.off,0,.36):1)*this.most
    if(this.off>.36&&this.off<5){this.t=9;this.w=0;return}
    const k=s?-1:1,h=body.hips[0],lx=k*cos(h),lz=-k*sin(h)
    let r
    if(lever){
      // Over the bar from above, the palm down and the fingers behind it.
      const {x,y,z}=o,go=leaf.fraction
      r=this.lay(s,x,y+.004,z,-.80*face.x,-.42,-.80*face.z,.40*face.x,.86,.40*face.z,.060,.031)
      r.fingers=this.t<.2||this.off<5?poses.open:poses.lever
    }else{
      const {x,y,z}=o
      r=this.lay(s,x,y,z,-.10*lx-.25*face.x,1,-.10*lz-.25*face.z,face.x,.12,face.z,.07,.020)
      r.fingers=poses.push
    }
    r.w=this.w
    r.elbow[0]=.55*lx-.25*sin(h);r.elbow[1]=-1;r.elbow[2]=.55*lz-.25*cos(h)
    // The shoulder goes a little way along with the hand.
    this.reachOut=-k*.16*this.w;r.shrug=1.5
    this.ahead=.06*this.w*smooth(far,rig.arm-.02,rig.arm+.16)
  }
}

// The game controller. One hand picks it up from above, the other joins on the
// way to the lap, and both keep their thumbs on it. The pad goes wherever the
// first hand really got to, so there is never a gap between them.
const hold=new Vector3(),level=new Quaternion(),q=new Float64Array(12)
export class Pad extends Task{
  keeps=['on','lifted','s','first']
  constructor(body){
    super(body)
    const {hands}=body.rig
    this.grip=padGrip((hands[0].size+hands[1].size)/2)
    this.taken=this.grip.map(g=>({turn:new Float64Array(4),fingers:g.fingers.slice()}))
    this.grip.forEach((g,s)=>this.rig.grip(this.taken[s].turn,0,s,...g.along,...g.back))
    // The first hold on it, seen from the pad.
    this.first={at:new Vector3(),turn:new Float64Array([0,0,0,1])};this.fingers=poses.open.slice()
    this.s=1;this.on=this.lifted=false
  }
  update(){
    const {body,rig}=this,{sits}=body,[l,r]=this.hand
    l.w=r.w=0;this.busy=!!sits?.lap
    if(!this.busy){this.on=this.lifted=false;return}
    const {lap,take,reach,close}=sits,{node,rest}=lap,{cam}=body
    if(!this.on){
      // Whichever shoulder is nearer.
      const far=s=>this.shoulder(s).distanceTo(rest.position)
      this.on=true;this.s=far(0)<far(1)-.03?0:1
    }
    lap.hold(cam,body.size,hold,level)
    const up=take*(1-take)
    node.position.lerpVectors(rest.position,hold,take);node.position.y+=.16*up
    node.quaternion.slerpQuaternions(rest.quaternion,level,take)
    const {s}=this,o=this.hand[s],{first}=this,N=node.quaternion
    q[0]=N.x;q[1]=N.y;q[2]=N.z;q[3]=N.w
    if(take>=.004)this.lifted=true
    const fresh=!this.lifted
    if(fresh){
      // Fingers over the far edge and the thumb at the near one.
      const a=this.shoulder(s),p=rest.position;let fx=p.x-a.x,fz=p.z-a.z;const n=hypot(fx,fz)||1;fx/=n;fz/=n
      const lift=.07*(1-smooth(close,.45,.9))
      this.lay(s,p.x,p.y+.050+lift,p.z,.62*fx,-.78,.62*fz,.78*fx,.62,.78*fz,.100,.016)
      first.at.set(o.x,o.y-lift,o.z).sub(p).applyQuaternion(undoTurn.copy(rest.quaternion).conjugate())
      q[4]=rest.quaternion.x;q[5]=rest.quaternion.y;q[6]=rest.quaternion.z;q[7]=rest.quaternion.w
      qdiv(first.turn,0,q,4,o.turn,0)
    }
    const shift=glide(take,.10,.62),two=smooth(take,.4,.95)
    pull.set(0,0,0)
    for(let k=0;k<2;k++){
      const h=this.hand[k],g=this.grip[k],t=this.taken[k],lead=k===s
      if(lead&&fresh)continue
      // The grip in use, or on the way into it from the first hold.
      v.set(...g.wrist)
      if(lead){v.lerpVectors(first.at,v,shift);qlerp(q,4,first.turn,0,t.turn,0,shift)}
      else for(let i=0;i<4;i++)q[4+i]=t.turn[i]
      v.applyQuaternion(N)
      h.x=node.position.x+v.x;h.y=node.position.y+v.y;h.z=node.position.z+v.z
      qmul(h.turn,0,q,0,q,4)
      // Carried close to the body, not at arm's length, and in both hands
      // in front of the middle.
      const a=this.shoulder(k),far=hypot(a.x-h.x,a.y-h.y,a.z-h.z),most=rig.arm*mix(1.25,.84,shift)
      if(far>most)pull.addScaledVector(a.sub(place.set(h.x,h.y,h.z)),(1-most/far)*(lead?1-.5*two:.5*two))
    }
    if(!fresh)node.position.add(pull)
    for(let k=0;k<2;k++){
      const h=this.hand[k],g=this.grip[k],t=this.taken[k],lead=k===s
      if(lead&&fresh)h.fingers=pinch(this.fingers,smooth(close,.55,1))
      else{
        h.x+=pull.x;h.y+=pull.y;h.z+=pull.z
        play(t.fingers,g.fingers,k,lap.inputs.now)
        if(lead&&shift<=0)h.fingers=pinch(this.fingers,smooth(close,.55,1))
        else if(lead){const F=this.fingers,to=t.fingers;for(let i=0;i<20;i++)F[i]=mix(poses.pinch[i],to[i],shift);h.fingers=F}
        else h.fingers=t.fingers
      }
      h.w=lead?take>=.004?1:reach:glide(take,.28,.78)
      const side=k?-1:1,b=body.hips[0]
      h.elbow[0]=.42*side*cos(b)-.35*sin(b);h.elbow[1]=-1;h.elbow[2]=-.42*side*sin(b)-.35*cos(b)
      h.shrug=lead?1.4:1
    }
  }
  after(){
    const {sits}=this.body
    if(!sits?.lap||sits.take<.004)return
    const {X}=this.rig,o=this.hand[this.s],i=3*joints[this.s][3],p=sits.lap.node.position
    p.x+=X[i]-o.x;p.y+=X[i+1]-o.y;p.z+=X[i+2]-o.z
  }
}
const undoTurn=new Quaternion(),pull=new Vector3(),place=new Vector3()
function pinch(o,k){
  for(let i=0;i<20;i++)o[i]=mix(poses.open[i],poses.pinch[i],k)
  return o
}
