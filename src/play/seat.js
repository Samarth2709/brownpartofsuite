// The way to the controller, on to the sofa and back. It moves the eyes and
// tells the visitor's body where to stand meanwhile. The walker stays put.
import * as T from 'three'
import {hit} from '../navigation.js'
import {contact,sitDown,standUp} from './seating.js'

const {lerp,clamp,smoothstep:smooth,smootherstep:glide}=T.MathUtils
const {hypot,atan2,abs,max,sin,cos,ceil}=Math
// Eyes above and before the controller when a hand closes on it, for somebody
// of ordinary height, and where they come to rest on the sofa.
const above=.68,before=.22,ordinary=1.555,seated=1.105
// In front of the seat, on the side of the floor cushion that the visitor
// comes from. `z` is counted from the middle of the seat.
const front=.45,sides=[-.47,.33]

export class Aisle{
  constructor(){this.a={x:0,z:0};this.b={x:0,z:0};this.c={x:0,z:0};this.side=1}
  // The way from `a` to the seat `b`, by way of that spot halfway along.
  plan(a,b){
    const side=this.side=a.z<b.z-.32?0:1,x=b.x+front,z=b.z+sides[side]
    this.a.x=a.x;this.a.z=a.z;this.b.x=b.x;this.b.z=b.z
    this.c.x=2*x-(a.x+b.x)/2;this.c.z=2*z-(a.z+b.z)/2
  }
  // Where the eyes are at `u`, from 0 at the start to 1 on the seat.
  eyes(u,o){
    const {a,b,c}=this,v=1-u
    o.x=v*v*a.x+2*u*v*c.x+u*u*b.x;o.z=v*v*a.z+2*u*v*c.z+u*u*b.z
    return o
  }
  // Feet come to a halt in front of the seat while the hips go on back.
  feet(u,o){return this.eyes(u<.35?u:u<.65?u-(u-.35)**2/.6:.5,o)}
  // The legs lie to that side of the cushion, turned from the way ahead.
  aside(u){return (this.side?-.30:.30)*smooth(u,.15,.55)}
}

const toward=new T.Vector3(),aim=new T.Quaternion(),glance=new T.Euler(0,0,0,'YXZ'),spot={x:0,z:0},base={x:0,z:0}
export class Seat{
  constructor({world,cam,walker,center,pads}){
    Object.assign(this,{world,cam,walker,pads})
    this.at=new T.Vector3(center.x-2.405,seated,center.z)
    this.aisle=new Aisle();this.near=new T.Vector3()
    // What the body has to know: where to stand, how far down the eyes went
    // for the controller, how far they sit, and what the hands do.
    this.stance={x:0,z:0,low:0,goal:{x:0,z:0},sit:0,aside:0,reach:0,close:0,take:0,lap:null}
    // The view at the start of a movement, and everything as it was when the
    // visitor decided to get up.
    this.start={position:new T.Vector3(),quaternion:new T.Quaternion()}
    this.from={position:new T.Vector3(),quaternion:new T.Quaternion(),zoom:1,u:1,take:0,close:0,low:0,x:0,z:0,sit:1,reach:1,aside:0,goal:{x:0,z:0}}
    this.wait=this.far=0;this.pad=null;this.move=null
  }
  // An arm is only so long. From further away the visitor first walks up to
  // the controller, to the nearest free place in front of it.
  approach(pad,o){
    const {walker,world,start}=this,{x,y,z}=start.position,p=pad.point,d=hypot(p.x-x,p.z-z)
    o.set(x,y,z)
    if(d<=.76||!walker)return 0
    const facing=atan2(x-p.x,z-p.z),floor=walker.y
    let best=99
    for(const r of [.70,.62,.76,.9,1])for(let k=0;k<13;k++){
      const a=facing+(k&1?-1:1)*ceil(k/2)*.26,u=p.x+r*sin(a),v=p.z+r*cos(a)
      if(hit(world,u,floor,v))continue
      // Furniture on the way counts as a longer way round.
      let blocked=0
      for(let i=1;i<10;i++)if(hit(world,x+(u-x)*i/10,floor,z+(v-z)*i/10,.12))blocked++
      const cost=hypot(u-x,v-z)+18*max(0,r-.76)+.35*blocked
      if(cost<best){best=cost;o.set(u,y,v)}
    }
    return best
  }
  begin(pad,perch=seated){
    const {cam,start,near,at}=this
    start.position.copy(cam.position);start.quaternion.copy(cam.quaternion)
    at.y=perch
    // Somebody looking at the screen from afar takes whichever is handiest.
    if(hypot(pad.point.x-cam.position.x,pad.point.z-cam.position.z)>1.42){
      let least=Infinity
      for(const p of this.pads){const cost=this.approach(p,near);if(cost<least){least=cost;pad=p}}
    }
    this.approach(pad,near)
    const walk=near.distanceTo(start.position)
    this.wait=walk>.01?.15+.9*walk:0
    this.aisle.plan(near,at)
    this.far=hypot(at.x-near.x,at.z-near.z)
    const {stance,walker}=this,here=walker??near
    stance.x=here.x;stance.z=here.z;stance.low=stance.sit=stance.aside=stance.reach=stance.close=stance.take=stance.goal.x=stance.goal.z=0
    this.pad=pad;this.move=sitDown(-this.wait,this.far,start.position.y-at.y)
    return pad
  }
  // Going down, `elapsed` seconds after the visitor asked for it. `facing` and
  // `zoom` are the view of the screen from the seat.
  sit(elapsed,facing,zoom){
    const {cam,start,near,at,aisle,stance,wait}=this,t=elapsed-wait
    const move=this.move=sitDown(t,this.far,start.position.y-at.y)
    if(t<0){
      cam.position.lerpVectors(start.position,near,glide(elapsed,0,wait))
      stance.x=cam.position.x;stance.z=cam.position.z
    }else{
      aisle.eyes(move.across,cam.position);aisle.feet(move.across,stance)
    }
    cam.position.y=lerp(start.position.y,at.y,move.drop)
    cam.position.x+=move.lean
    this.stoop(move.bend,t<contact?smooth(t,-.3,.1):move.bend)
    stance.sit=move.sit;stance.aside=aisle.aside(move.across)
    stance.take=move.take;stance.close=move.close;stance.reach=glide(move.close,.05,.97)
    cam.quaternion.slerpQuaternions(start.quaternion,facing,move.turn)
    this.regard(.85*(t<contact?glide(elapsed,0,wait+.8*contact):1-smooth(t,contact,contact+.6)))
    cam.zoom=lerp(1,zoom,move.zoom)
    return move
  }
  // This is where the visitor will be again after putting it back.
  settle(){
    const {walker,near}=this
    if(walker&&this.wait){walker.x=near.x;walker.z=near.z}
  }
  leave(stand){
    const {cam,from,stance,move}=this
    from.position.copy(cam.position);from.quaternion.copy(cam.quaternion)
    from.zoom=cam.zoom;from.take=move.take;from.close=move.close;from.u=move.across
    for(const k of ['low','x','z','sit','reach','aside'])from[k]=stance[k]
    from.goal.x=stance.goal.x;from.goal.z=stance.goal.z
    cam.zoom=1;stand();cam.updateProjectionMatrix()
    this.far=hypot(cam.position.x-from.position.x,cam.position.z-from.position.z)
  }
  // Getting up. `stand` puts the camera where the walker is and looks, so the
  // visitor can look around already. `holding` until the pad is back.
  rise(elapsed,stand,holding){
    const {cam,start,from,stance,aisle,walker}=this,{position:p}=cam
    const move=this.move=standUp(elapsed,this.far)
    cam.zoom=1;stand()
    if(move.done)return move
    start.position.copy(p);start.quaternion.copy(cam.quaternion)
    // Back the way they came. Whatever was still on the way fades out.
    const a=move.across,b=1-a,u=from.u*b,had=from.reach===1
    aisle.eyes(from.u,base);aisle.eyes(u,spot)
    p.set(spot.x+(from.position.x-base.x)*b+(start.position.x-aisle.a.x)*a+move.lean*from.sit,
      lerp(from.position.y,start.position.y,move.rise),
      spot.z+(from.position.z-base.z)*b+(start.position.z-aisle.a.z)*a)
    aisle.feet(from.u,base);aisle.feet(u,spot)
    stance.x=spot.x+(from.x-base.x)*b+((walker?.x??p.x)-aisle.a.x)*a
    stance.z=spot.z+(from.z-base.z)*b+((walker?.z??p.z)-aisle.a.z)*a
    const bend=holding||had?move.bend:0
    this.stoop(bend)
    if(from.low){
      stance.low+=from.low*(1-move.rise)
      stance.goal.x+=from.goal.x*b;stance.goal.z+=from.goal.z*b
    }
    stance.sit=from.sit*move.sit;stance.aside=from.aside*b
    cam.quaternion.slerpQuaternions(from.quaternion,start.quaternion,move.turn)
    this.regard(.8*bend)
    cam.zoom=lerp(from.zoom,1,move.zoom)
    move.take*=from.take;move.close=Math.min(move.close,from.close)
    stance.take=move.take;stance.close=move.close
    stance.reach=had?glide(move.close,.05,.95):from.reach*(1-glide(elapsed,0,.4))
    return move
  }
  // Go down to the controller with the knees and the back, as far as the arm
  // needs. `ready` brings the feet in before the head follows.
  stoop(amount,ready=amount){
    const {cam,walker,stance}=this,size=(walker?.eye??ordinary)/ordinary
    toward.subVectors(this.pad.point,cam.position)
    const down=clamp(-toward.y-above*size,0,.62*size)*amount
    toward.y=0
    const away=toward.length(),on=clamp(away-before*size,0,.52)/(away||1)
    cam.position.addScaledVector(toward,on*amount)
    cam.position.y-=down
    stance.low=down
    // One short step and the back do the rest.
    stance.goal.x=.6*on*ready*toward.x;stance.goal.z=.6*on*ready*toward.z
  }
  // Eyes on the controller while a hand goes for it or lays it back.
  regard(k){
    if(k<=0)return
    const {cam}=this
    toward.subVectors(this.pad.point,cam.position)
    glance.set(max(-1.12,atan2(toward.y,hypot(toward.x,toward.z))),atan2(-toward.x,-toward.z),0)
    cam.quaternion.slerp(aim.setFromEuler(glance),k)
  }
}
