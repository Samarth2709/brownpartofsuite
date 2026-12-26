import {updateVolume} from './kit.js'
import {L} from './layout.js'
import {Stride,onFlight,smooth,stairPace,surge,treadHeight} from './gait.js'

// Plan speeds in metres per second. The phone took 2.4 and 3.2 seconds for the
// first two flights. Climbing and descending sit between those.
export const human={radius:.188,height:1.76,eye:1.555,pace:1.32,climb:.56,descend:.60}
export const spawn={x:L.doors.H206.x-.035,z:L.doors.H206.z-1.055,y:L.entry.y,yaw:Math.PI+.022,pitch:-.165}
const cap=(x,lo,hi)=>Math.min(hi,Math.max(lo,x))
const abs=Math.abs
const tol=.00002

function elevationAt(q,x,z) {
  const dx=x-q.x,dz=z-q.z
  if(abs(dx)>q.dx+tol||abs(dz)>q.dz+tol)return NaN
  const lx=dx*q.c-dz*q.s,lz=dx*q.s+dz*q.c
  if(abs(lx)>q.a+tol||abs(lz)>q.b+tol) return NaN
  return q.y+q.dy*(.5+.5*lz/q.b)
}
export function ground(floors,x,h,z,maxStep=.21) {
  let best=NaN,gap=maxStep
  for(const b of floors) {
    const y=elevationAt(b,x,z)
    if(abs(y-h)<gap){best=y;gap=abs(y-h)}
  }
  return best
}

// Broad phase in world space. Narrow phase in each wall or door's local frame.
// Capsule height prevents the stairway below the avatar from blocking the landing.
function overlaps(b,x,y,z,r,delta) {
  const dx=x-b.x,dz=z-b.z
  if(abs(dx)>r+b.dx||abs(dz)>r+b.dz || b.y-b.half>=y+human.height || b.y+b.half<=y+.085) return false
  const ax=dx*b.c-dz*b.s,az=dx*b.s+dz*b.c
  let u=ax-cap(ax,-b.a,b.a),v=az-cap(az,-b.b,b.b)
  const d2=u*u+v*v
  if(d2>=r*r)return false
  if(delta) {
    if(d2<1e-12) {
      if(b.a-abs(ax)<b.b-abs(az)){u=(ax<0?-1:1)*(b.a+r)-ax;v=0}
      else {v=(az<0?-1:1)*(b.b+r)-az;u=0}
    } else {
      const s=(r+.00001)/Math.sqrt(d2)-1
      u*=s;v*=s
    }
    delta[0]=u*b.c+v*b.s;delta[1]=v*b.c-u*b.s
  }
  return true
}
export function hit(world,x,y,z,r=human.radius,omit=null){
  return world.blocks.find(b=>(!omit||b.leaf!==omit)&&overlaps(b,x,y,z,r))
}

export function setDoor(d,fraction) {
  d.fraction=cap(fraction,0,1)
  d.node.rotation.y=d.closed+d.openAngle*d.fraction
  d.node.updateWorldMatrix(true,true)
  for(const b of d.blocks)updateVolume(b)
}
export function seekDoors(world,open=[],hinges={}) {
  for(const d of world.doors){
    d.target=open.includes('*')||open.includes(d.id)?1:open.includes('-'+d.id)?0:d.initial
    setDoor(d,hinges[d.id]??d.target)
    d.waiting=false
  }
}

const shift=[0,0]
// Exact step of a critically damped spring on velocity. The push builds and
// fades over a few hundredths of a second at any frame rate.
function ease(v,a,target,rate,t){
  const d=v-target,c=a+rate*d,e=Math.exp(-rate*t)
  return [target+(d+c*t)*e,(a-rate*c*t)*e]
}
export class Walker {
  // `eye` is how high the visitor's eyes are, and it follows `tall` when they
  // change into somebody else. `reach` how long a hand takes to
  // get to a door before it moves, and `used` counts the doors opened or shut.
  constructor(world) {this.world=world;this.calm=false;this.eye=this.tall=human.eye;this.reach=0;this.used=0;this.leaf=null;this.stride=new Stride();this.reset()}
  reset(){
    seekDoors(this.world);this.place(spawn)
  }
  place(q) {
    this.x=q.x;this.z=q.z;this.y=q.y;this.viewY=q.y
    this.yaw=q.yaw||0;this.pitch=q.pitch||0
    this.distance=0
    this.halt();this.stride.reset()
    this.climb=0;this.ride=0;this.lift=0
    this.touching=null
    this.eye=this.tall
  }
  // Drop all momentum, for a seat, a pause or a new starting point.
  halt(){this.vx=this.vz=this.ax=this.az=0;this.step=this.sway=this.bob=this.heave=0;this.aside=1}
  look(dx,dy){
    this.yaw-=dx;this.pitch=cap(this.pitch-dy,-Math.PI*.482,Math.PI*.482)
  }
  focus() {
    let choice=null,best=4
    const x=-Math.sin(this.yaw),z=-Math.cos(this.yaw)
    for(const leaf of this.world.doors){
      const d=L.doors[leaf.id]
      if(!d||abs(this.y-d.y)>.6)continue
      const points=[d,...leaf.blocks]
      for(const p of points) {
        const dx=p.x-this.x,dz=p.z-this.z
        const along=dx*x+dz*z,side=abs(dx*z-dz*x)
        const distance=Math.hypot(dx,dz)
        if(distance>1.56 || along<-.04|| side>.49+along*.16)continue
        if(along<.05&&distance>.39)continue
        // Reject a leaf around a blind corner. A single nearby handle is a target too.
        let hidden=false
        for(let s=.11;s<distance-.09;s+=.09) {
          if(hit(this.world,this.x+dx*s/distance,this.y,this.z+dz*s/distance,.012,leaf)){hidden=true;break}
        }
        const score=distance+1.3*side
        if(!hidden&&score<best){best=score;choice=leaf}
      }
    }
    return choice
  }
  use(leaf=this.focus()){
    if(!leaf)return false
    leaf.target=leaf.target?0:1
    leaf.waiting=false
    leaf.rest=this.reach
    this.leaf=leaf;this.used++
    return true
  }
  doors(dt){
    for(const d of this.world.doors) {
      const old=d.fraction
      if(old===d.target)continue
      if(d.rest>0){d.rest-=dt;continue}
      const speed=(d.target===1?1.65:1.42)*(.53+1.15*Math.sin(Math.PI*old))
      const next=old+cap(d.target-old,-speed*dt,speed*dt)
      setDoor(d,next)
      if(d.blocks.some(b=>overlaps(b,this.x,this.y,this.z,human.radius))){
        // Hold at contact until the walker steps clear of the swing.
        setDoor(d,old);d.waiting=true
      } else d.waiting=false
    }
  }
  advance(dx,dz) {
    const w=this.world,r=human.radius
    let x=this.x+dx,z=this.z+dz
    let y=ground(w.floors,x,this.y,z)
    if(!Number.isFinite(y))y=this.y
    for(let step=0;step<4;step++){
      let touching=false
      for(const b of w.blocks)if(overlaps(b,x,y,z,r,shift)){
        x+=shift[0];z+=shift[1]
        if(b.leaf)this.touching=b.leaf
        touching=true
      }
      if(!touching) break
    }
    y=ground(w.floors,x,this.y,z)
    if(!Number.isFinite(y)) return
    if(hit(w,x,y,z,r-.00015))return
    this.distance+=Math.hypot(this.x-x,this.z-z)
    this.x=x;this.y=y;this.z=z
  }
  move(dx,dz) {
    this.touching=null
    const count=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.042))
    for(let i=0;i<count;i++)this.advance(dx/count,dz/count)
  }
  // Height of the body above the collision ramp, from the treads themselves.
  // `ride` fades the stair in when heading up or down it, and out again for
  // somebody who only walks past the top or bottom step.
  tread(step,along,t){
    if(!step){this.ride=0;this.lift=0;this.heave=0;return}
    const {f,s,ramp}=step,on=s>=0&&s<=f.risers-1
    const heading=on?1:abs(along)>.01?smooth(abs(along),.35,.8):this.ride
    this.ride+=(heading-this.ride)*(1-Math.exp(-t*(on?40:16)))
    this.lift=this.ride*(treadHeight(f,s,0,0)-ramp)
    this.heave=this.ride*(treadHeight(f,s,this.climb,1)-ramp)-this.lift
  }
  tick(dt,forward=0,side=0,pace=human.pace) {
    const length=Math.max(1,Math.hypot(forward,side))
    // A sidestep and a step back are shorter than a step ahead.
    const reach=1/Math.max(1,Math.hypot(forward/(forward<0?.80:1),side/.84)/(Math.hypot(forward,side)||1))
    const c=Math.cos(this.yaw)*reach/length,s=Math.sin(this.yaw)*reach/length
    const ux=-s*forward+c*side,uz=-c*forward-s*side,want=Math.hypot(ux,uz)
    const n=Math.max(1,Math.ceil(dt*90)),t=dt/n
    for(let i=0;i<n;i++){
      this.doors(t)
      this.eye+=(this.tall-this.eye)*(1-Math.exp(-t*4))
      let step=onFlight(this.x,this.y,this.z),speed=pace,along=0,slow=0
      if(step&&want){
        along=step.f.dir*uz/want
        slow=stairPace(step.f,step.s,along)
        if(slow){
          const stairs=(along>0?human.climb:human.descend)*Math.sqrt(pace/human.pace)
          speed+=(Math.min(pace,stairs)-pace)*slow
        }
      }
      const rate=want?10.5:14
      ;[this.vx,this.ax]=ease(this.vx,this.ax,ux*speed,rate,t)
      ;[this.vz,this.az]=ease(this.vz,this.az,uz*speed,rate,t)
      const x=this.x,z=this.z,go=Math.hypot(this.vx,this.vz)
      let gone=0
      if(go>.002){
        along=step?step.f.dir*this.vz/go:0
        const beat=step&&!this.calm?1+slow*this.ride*(surge(step.s,this.climb)-1):1
        this.move(this.vx*t*beat,this.vz*t*beat)
        const dx=this.x-x,dz=this.z-z
        gone=Math.hypot(dx,dz)
        // A wall keeps the part of the push aimed into it. Only the slide
        // along it carries on, so nothing is stored up to lurch forward when
        // a door opens, and the stride stops with the body.
        if(gone<.985*go*t*beat){
          const v=gone>1e-6?Math.min(go,gone/(t*beat))/gone:0
          const push=gone>1e-6?(this.ax*dx+this.az*dz)/gone**2:0
          this.vx=dx*v;this.vz=dz*v
          this.ax=dx*push;this.az=dz*push
        }
        step=onFlight(this.x,this.y,this.z)
      }else{along=0;if(!want)this.vx=this.vz=0}
      if(abs(along)>.35)this.climb+=(Math.sign(along)-this.climb)*(1-Math.exp(-t*7))
      this.tread(step,along,t)
      const v=gone/t
      if(gone)this.stride.advance(gone,v,step,along)
      this.step+=(Math.min(1,v/human.pace)-this.step)*(1-Math.exp(-t*9))
      this.viewY+=(this.y+this.lift-this.viewY)*(1-Math.exp(-t*30))
      // Weight moves over each foot in turn and the knees give between steps.
      // The head is highest standing still, so a stop only ever rises to it.
      const facing=go>.002?abs(this.vx*Math.sin(this.yaw)+this.vz*Math.cos(this.yaw))/go:this.aside
      this.aside+=(facing-this.aside)*(1-Math.exp(-t*8))
      const a=Math.PI*this.stride.phase,stair=this.ride*(step?stairPace(step.f,step.s,1):0)
      const swing=this.step*(1+1.9*stair)
      this.sway=.0105*Math.min(1.15,swing)*this.aside*Math.cos(a)
      this.bob=-.0165*this.step*(1-stair)*Math.sin(a)**2+this.heave
    }
  }
  camera(cam,bob=1){
    const c=Math.cos(this.yaw),s=Math.sin(this.yaw),d=bob*this.sway
    cam.position.set(this.x+c*d,this.viewY+this.eye+bob*this.bob,this.z-s*d)
    // The neck holds the horizon. Only the visitor turns the view.
    cam.rotation.set(this.pitch,this.yaw,0,'YXZ')
    cam.updateMatrixWorld()
  }
}
