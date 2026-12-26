import {flights} from '../../gait.js'
import {ground,hit} from '../../navigation.js'
import {curve} from './clips.js'
import {bend} from './body.js'
import {clamp,fade,mix,qaxis,qmul,smooth,turnTo} from './maths.js'

// Where each foot is, and where it goes next. A foot that is down never moves:
// it only rocks over its heel, its ball and its toes. A foot in the air heads
// for the place the body will be when it next stands on it.
const {sin,cos,max,min,abs,hypot,PI,floor}=Math
const degree=PI/180
// When a foot meets the ground and when it leaves, in steps from midstance.
export const meet=.55,part=.63
const air=2-meet-part
const q=new Float64Array(8)

// The floor under a foot: real treads on a stair, and the rug.
export function floorUnder(world){
  let rug=null
  return (x,z,y)=>{
    for(const f of flights){
      if(x<f.x0-.02||x>f.x1+.02)continue
      const s=f.dir*(z-f.start)/f.going
      if(s<0||s>=f.risers-1)continue
      const h=f.y+f.rise*(floor(s)+1)
      if(abs(h-y)<.45)return h
    }
    const h=ground(world.floors,x,y,z,.3)
    if(!Number.isFinite(h))return y
    rug??=world.footing??null
    return h===0&&rug?h+rug(x,z):h
  }
}
// Slide a foot along the stair until it is properly on one tread: the toes
// clear of the next riser on the way up, the heel clear of it on the way down.
function onTread(o,sole,y){
  for(const f of flights){
    if(o.x<f.x0-.02||o.x>f.x1+.02)continue
    const c=cos(o.yaw)*f.dir,s=f.dir*(o.z-f.start)/f.going
    if(s<-1.6||s>f.risers+.4||abs(c)<.25)continue
    if(abs(f.y+f.rise*clamp(s+.5,0,f.risers)-y)>.5)continue
    // Reach of the shoe uphill and downhill of the ankle, in treads.
    const up=(c>0?sole.front:-sole.back)*abs(c)/f.going,down=(c>0?-sole.back:sole.front)*abs(c)/f.going
    const middle=s+(up-down)/2,n=floor(middle)
    let to=s
    if(n<f.risers-1)to=min(to,n+1-.05-up)
    if(n>=0&&n<f.risers)to=max(to,min(n+1-.05-up,n-.17+down))
    o.z=f.start+f.dir*to*f.going
    return
  }
}

export class Foot{
  constructor(side,sole){
    this.side=side;this.sole=sole
    // Placement of the flat foot, by the point under the ankle.
    this.x=this.y=this.z=this.yaw=this.roll=0
    this.from={x:0,y:0,z:0,yaw:0,roll:0};this.to={x:0,y:0,z:0,yaw:0,roll:0}
    this.down=true;this.p=0;this.aim=0;this.left=0;this.reach=0;this.since=9;this.raise=0
    this.ankle=new Float64Array(3);this.turn=new Float64Array(8)
  }
  // Ankle and turns for a placement rocked by `roll`: toes up is positive.
  rock(at,roll,toes=0){
    const s=this.sole,o=this.ankle
    let y,z,tip=roll-toes
    if(roll>=0){y=s.whole.height(roll);z=s.whole.along(roll)}
    else{
      const e=min(0,roll+bend),c=cos(-roll),k=sin(-roll),h=s.high-s.ballY
      const t=min(20.999,-roll/(3*degree)),i=floor(t)
      y=s.toe.height(e)+h*c+s.ball*k+s.crease[i]+(s.crease[i+1]-s.crease[i])*(t-i)
      z=s.ball+s.toe.along(e)+h*k-s.ball*c
      tip=e
    }
    const c=cos(at.yaw),k=sin(at.yaw)
    o[0]=at.x+k*z;o[1]=at.y+y;o[2]=at.z+c*z
    this.pose(at.yaw,roll,tip)
  }
  pose(yaw,roll,tip){
    const t=this.turn
    qaxis(q,0,0,1,0,yaw)
    qaxis(q,4,1,0,0,-roll);qmul(t,0,q,0,q,4)
    qaxis(q,4,1,0,0,-tip);qmul(t,4,q,0,q,4)
  }
  // Lowest point of a foot in the air, below its ankle.
  depth(roll,tip){
    const s=this.sole,h=s.high-s.ballY
    return max(s.heel.height(roll),s.toe.height(tip)+h*cos(roll)-s.ball*sin(roll))
  }
}

const a=new Float64Array(3)
export class Feet{
  constructor(soles,library,world){
    this.foot=[new Foot(0,soles[0]),new Foot(1,soles[1])]
    this.world=world;this.floor=world?floorUnder(world):()=>0
    // The captured path of a foot through the air, from 0 at toe-off to 1.
    const {pitch,forward,high}=library.foot,n=33,t=i=>(part+air*i/(n-1))/2
    const row=f=>Float64Array.from({length:n},(_,i)=>f(i))
    const go=i=>curve(forward,t(i))+2*t(i),g0=go(0),g1=go(n-1)
    this.go=row(i=>(go(i)-g0)/(g1-g0))
    const h=i=>curve(high,t(i)),h0=h(0),h1=h(n-1)
    this.high=row(i=>max(0,h(i)-mix(h0,h1,i/(n-1))))
    this.high[0]=this.high[n-1]=0
    this.pitch=row(i=>curve(pitch,t(i))*degree)
    this.landing=curve(pitch,1-meet/2)*degree
  }
  look(A,p){
    const x=clamp(p)*32,i=min(31,floor(x))
    return A[i]+(A[i+1]-A[i])*(x-i)
  }
  place(side,x,y,z,yaw){
    const f=this.foot[side]
    f.x=x;f.z=z;f.yaw=yaw;f.roll=0;f.down=true;f.p=0;f.since=9;f.raise=0
    f.y=y
    f.rock(f,0)
  }
  // Keep a new foothold out of walls and door leaves, and on one tread.
  settle(o,foot,bx,by,bz){
    const {world}=this
    if(world){
      onTread(o,foot.sole,by)
      const c=cos(o.yaw),s=sin(o.yaw),x=o.x,z=o.z
      for(let k=0;k<5;k++){
        const t=k/5
        o.x=mix(x,bx,t);o.z=mix(z,bz,t)
        if(!hit(world,o.x+s*.12,by,o.z+c*.12,.052)&&!hit(world,o.x-s*.02,by,o.z-c*.02,.052))break
      }
      o.y=this.floor(o.x+s*.05,o.z+c*.05,by)
    }else o.y=by
  }
  lift(f,aim,seconds){
    const o=f.from
    o.x=f.x;o.y=f.y;o.z=f.z;o.yaw=f.yaw;o.roll=f.roll
    const t=f.to
    t.x=f.x;t.y=f.y;t.z=f.z;t.yaw=f.yaw;t.roll=0
    f.down=false;f.p=0;f.aim=aim;f.left=seconds;f.raise=0
  }
  // Start again from wherever the foot is in the air.
  launch(f,seconds){
    const o=f.from,{ankle}=f,x=ankle[0],y=ankle[1],z=ankle[2]
    o.x=o.y=o.z=0;o.yaw=f.yaw;o.roll=f.roll
    f.rock(o,o.roll)
    o.x=x-ankle[0];o.y=y-ankle[1];o.z=z-ankle[2]
    ankle[0]=x;ankle[1]=y;ankle[2]=z
    f.p=0;f.left=seconds;f.raise=0
  }
  land(f){
    const t=f.to
    f.x=t.x;f.y=t.y;f.z=t.z;f.yaw=t.yaw;f.roll=t.roll;f.down=true;f.since=0;f.p=0;f.raise=0
  }
  // Move a foot that is in the air to its present share of the path.
  fly(f,quick){
    const {from:A,to:B}=f,p=f.p
    const span=hypot(B.x-A.x,B.z-A.z),size=clamp(span/1.15,.12,1)
    const climb=B.y-A.y
    // Up a step the foot rises first and then goes forward. Down, it goes
    // forward first and then drops.
    const steep=clamp(abs(climb)/.12)
    let go=this.look(this.go,p)
    const late=max(0,p-.1)/.9
    go=climb>0?mix(go,late*late*(3-2*late),steep):mix(go,1-(1-go)**1.35,steep)
    f.rock(A,A.roll);a.set(f.ankle)
    f.rock(B,B.roll)
    const o=f.ankle
    const x=mix(a[0],o[0],go),z=mix(a[2],o[2],go)
    const rise=climb>0?smooth(p,.0,.62):smooth(p,.40,.98)
    let y=mix(a[1]-A.y,o[1]-B.y,smooth(p))+A.y+climb*rise+this.look(this.high,p)*size*.86
    const table=this.look(this.pitch,p)*size*(1-.55*steep)
    const start=this.pitch[0]*size*(1-.55*steep),end=this.pitch[32]*size*(1-.55*steep)
    const roll=table+(A.roll-start)*(1-smooth(p,0,.34))+(B.roll-end)*smooth(p,.62,1)
    const toes=max(-bend,min(0,A.roll))*(1-smooth(p,0,.3))
    const yaw=A.yaw+turnTo(A.yaw,B.yaw)*smooth(p,.05,.92)
    // Clear whatever is under the shoe by a finger's width.
    const tip=roll<0?min(0,roll-toes):roll,s=sin(yaw),c=cos(yaw),air=sin(PI*p)*(.012+.012*quick)
    const early=1-smooth(p,.5,.8)
    const under=max(this.ledge(x+s*f.sole.front,z+c*f.sole.front,y,early),this.ledge(x+s*f.sole.back,z+c*f.sole.back,y,early))
    const lowest=y-f.depth(roll,tip),short=max(0,under+air-lowest)
    f.raise=short>f.raise?f.raise+(short-f.raise)*.4:max(short,f.raise*.8)
    y+=f.raise*min(1,8*(1-p))*smooth(p,0,.3)
    f.x=x;f.z=z;f.yaw=yaw
    f.pose(yaw,roll,tip)
    o[0]=x;o[1]=y;o[2]=z
    f.roll=roll
  }
  // Height to clear at a point. A foot on its way starts to rise a little
  // before each nosing.
  ledge(x,z,y,early){
    let h=-9
    for(const f of flights){
      if(x<f.x0-.02||x>f.x1+.02)continue
      const s=f.dir*(z-f.start)/f.going
      if(s<-.3||s>=f.risers)continue
      const n=clamp(floor(s)+1,0,f.risers),t=early*clamp((s-floor(s)-.72)/.28)
      const v=f.y+f.rise*min(f.risers,n+(n<f.risers?t:0))
      if(abs(v-y)<.5)h=max(h,v)
    }
    return h>-9?h:this.floor(x,z,y)
  }
}
