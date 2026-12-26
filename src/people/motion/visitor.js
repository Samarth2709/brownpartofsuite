import {onFlight,stepLength} from '../../gait.js'
import {at,blend,newPose,sample} from './clips.js'
import {Rig} from './rig.js'
import {Trunk} from './trunk.js'
import {Arms,joints,newReach} from './arms.js'
import {Space} from './space.js'
import {Feet,meet,part} from './feet.js'
import {outline,soles} from './body.js'
import {poses} from './poses.js'
import {Cradle,Doorway,Kneel,Pad,Petting} from './tasks.js'
import {Sitter} from './sitter.js'
import {clamp,fade,mix,smooth,spring,turnTo} from './maths.js'

// The visitor's body. It follows the walker and the camera and never pushes
// back: the eyes sit at the camera, the feet stand on the floor, and the rest
// of the body is whatever joins the two like a person would.
const {sin,cos,max,min,abs,hypot,PI,round,sqrt,atan2,sign,random}=Math
const rad=PI/180
// Standing at ease: the right leg carries the weight. The left foot rests
// further out, turned away, with its knee loose. `out` is how far toes turn.
const stance=[{wide:.10,ahead:.075,out:19*rad},{wide:.076,ahead:-.014,out:8*rad}]

function copy(t,o){t.x=o.x;t.y=o.y;t.z=o.z;t.yaw+=turnTo(t.yaw,o.yaw);t.roll=.06}

export class Visitor{
  constructor(figure,{world,cam,walker,reduced,life,tv},library){
    this.figure=figure;this.world=world;this.cam=cam;this.walker=walker;this.reduced=reduced
    this.library=library;this.life=life;this.cat=life?.cat
    this.who=(figure.spec?.body?.gender??.5)>.5?'m':'f'
    this.rig=new Rig(figure,library)
    this.trunk=new Trunk(this.rig)
    this.soles=soles(figure)
    this.feet=new Feet(this.soles,library,world)
    this.arms=new Arms(this.rig,outline(figure))
    // Distances for the hands are written for somebody of ordinary size.
    this.size=.5+.5*this.rig.arm/.462
    // How far the ankles stand behind the eyes.
    this.back=.12
    this.pose=newPose();this.step=newPose();this.quiet=newPose();this.next=newPose()
    this.hips=[0,0];this.sag=[0,0];this.walk=[0,0]
    // How far the weight has gone over to the standing leg.
    this.ease=[1,0]
    // Making room: how far each arm is tucked in, the chest turned and the
    // body moved over.
    this.space=new Space(world);this.clear=[.8,.8];this.width=[.2,.2]
    this.tuck=[[0,0],[0,0]];this.wring=[0,0];this.over=[0,0];this.near=[newReach(),newReach()]
    this.fingers=[poses.relaxed.slice(),poses.relaxed.slice()]
    this.time=20*random();this.fresh=true
    this.idle={clip:0,t:0,mix:1,from:0,ft:0}
    this.phase=0;this.lag=0;this.last=0;this.sense=1;this.moving=false;this.still=9;this.offset=0
    this.blink=2;this.meet=meet;this.part=part
    this.dx=0;this.dz=0;this.count=0;this.off=false
    // Going down: how far the eyes have sunk, how far the back is folded over
    // the hips for it, and how much of that is a squat or a kneel.
    this.low=0;this.bent=0;this.squat=0;this.kneel=0;this.heels=null;this.ox=0;this.oz=0;this.reachOut=0;this.ahead=0;this.stroked=0
    this.kneeling=new Kneel(this);this.door=new Doorway(this);this.petting=new Petting(this);this.cradle=new Cradle(this)
    this.pad=new Pad(this)
    this.tasks=[this.kneeling,this.door,this.petting,this.cradle,this.pad]
    this.stand0=figure.rest.pelvis.y-.012
    // Playing on the sofa. `sits` is what the seat says, `sat` how far down
    // the hips are, and `curl` how round the back gets to fit under the eyes.
    this.tv=tv;this.sitter=new Sitter(walker);this.real=walker
    this.sits=null;this.sat=0;this.curl=0;this.aside=0;this.on=0;this.plain=.1;this.tie=[1,1]
    // Pelvis above the floor on the cushion, which gives by a few centimetres.
    this.seat=.43+.088*this.size+figure.rest.pelvis.y-figure.rest.thigh_l.y
    this.tall=figure.eye.y-figure.rest.pelvis.y
    this.length=this.tall;this.spans=this.measure()
  }
  // Distance from the hips to the eyes for every roundness of the back, and
  // how it then leans to keep the eyes just ahead of the hips.
  measure(){
    const {trunk,library}=this,{level}=trunk,spans=[],nods=this.nods=[]
    sample(library.clips[this.who+'-stand1'],0,this.pose)
    let a=0,long=0
    for(let i=0;i<19;i++){
      for(let n=0;n<6;n++){
        trunk.pose(this.pose,0,a,.1*i);trunk.look(0,0,.4)
        long=hypot(level[1],level[2]);if(n<5)a+=.2-atan2(level[2],level[1])
      }
      spans.push(i?min(long,spans[i-1]-1e-4):long);nods.push(a)
    }
    return spans
  }
  // Carry on where the person before left off: same steps, same feet on the
  // floor, only a different body. Whatever the hands were at goes on as well.
  follow(o){
    for(const k of ['hips','sag','walk','wring','over','ease'])this[k].splice(0,2,...o[k])
    for(const k of ['time','phase','lag','last','sense','moving','still','offset','meet','part','dx','dz','count','off','back','x','z','face','glance','fresh','low','bent','squat','kneel','ox','oz','reachOut','ahead','stroked','heels','sits','sat','curl','aside','on','plain'])this[k]=o[k]
    this.tie.splice(0,2,...o.tie)
    Object.assign(this.idle,o.idle)
    for(let s=0;s<2;s++){
      const f=this.feet.foot[s],e=o.feet.foot[s]
      for(const k of ['x','y','z','yaw','roll','down','p','aim','left','since','raise','perched'])f[k]=e[k]
      Object.assign(f.from,e.from);Object.assign(f.to,e.to)
      this.tuck[s].splice(0,2,...o.tuck[s])
    }
    this.sitter=o.sitter;this.walker=o.walker
    this.tasks.forEach((task,i)=>task.follow(o.tasks[i]))
  }
  // Appear standing at the camera, with nothing left over from before.
  start(stoop){
    const {walker,feet}=this,yaw=walker.yaw+PI
    this.bent=this.curl=0;this.lower(stoop)
    this.hips[0]=yaw;this.hips[1]=0
    this.sag.fill(0);this.walk.fill(0);this.wring.fill(0);this.over.fill(0)
    this.ease[0]=this.low>.05||this.sits?0:1;this.ease[1]=0
    for(const t of this.tuck)t.fill(0)
    this.last=walker.stride.phase;this.lag=0;this.moving=false;this.still=9;this.offset=0;this.sense=1
    this.x=walker.x;this.z=walker.z
    this.carriage(0,0)
    for(let i=0;i<3;i++)this.hold(0,yaw,this.cam.rotation.x)
    this.balance(1);this.heels=null
    for(let s=0;s<2;s++){
      const o=this.home(s,yaw,walker.y)
      feet.place(s,o.x,o.y,o.z,o.yaw)
    }
    if(this.kneel>.5)this.down(yaw)
    this.fresh=false
  }
  // On both knees: feet as far back as it takes for the knees to rest on the
  // floor, the toes tucked in.
  down(yaw){
    const {feet,rig,walker}=this,{X,length}=rig,kx=sin(yaw),kz=cos(yaw),flat=.055
    for(let n=0;n<6;n++){
      this.settle(.3)
      for(const f of feet.foot){
        const i=f.side?at.thigh_r:at.thigh_l,o=f.ankle
        rig.place(i)
        const up=X[3*i+1]-walker.y-flat,low=o[1]-walker.y-flat
        const back=sqrt(max(0,length[i+1]**2-low*low))-sqrt(max(0,length[i]**2-up*up))
        const off=(X[3*i]-o[0])*kx+(X[3*i+2]-o[2])*kz-back
        feet.place(f.side,f.x+off*kx,f.y,f.z+off*kz,f.yaw)
      }
    }
    this.sag.fill(0)
    this.heels=feet.foot.map(f=>(f.x-walker.x)*kx+(f.z-walker.z)*kz)
  }
  // Where a foot belongs when standing still.
  spot={x:0,y:0,z:0,yaw:0,roll:0}
  home(side,yaw,y,wide=stance[side].wide,ahead=stance[side].ahead){
    const {walker,back}=this,o=this.spot,s=side?-1:1,c=cos(yaw),k=sin(yaw)
    // One foot steps in with the body and the other stays back, its heel up.
    // On both knees the feet are behind the hips.
    const {squat:q,kneel:n}=this,share=side?.25:.96
    // In front of a seat, and going down, the feet are side by side.
    if(!side){const near=this.sits?1:q;ahead-=.055*near;wide-=.012*near}
    ahead+=q*(1-n)*(side?-.15:.06);wide+=.022*q*(1-n)+.03*abs(this.aside)
    const bx=walker.x-k*back+share*this.ox,bz=walker.z-c*back+share*this.oz
    o.yaw=yaw+s*stance[side].out*(1-n)+s*.12*q*(1-n);o.roll=0
    // On a stair, prefer the tread under the eyes to the one behind.
    if(walker.ride>.3&&onFlight(walker.x,walker.y,walker.z))ahead+=(side?.07:.02)*abs(c)
    o.x=bx+c*s*wide+k*ahead;o.z=bz-k*s*wide+c*ahead
    if(n>0&&this.heels){const at=this.heels[side];o.x=mix(o.x,walker.x+c*s*wide+k*at,n);o.z=mix(o.z,walker.z-k*s*wide+c*at,n)}
    this.feet.settle(o,this.feet.foot[side],bx,y,bz)
    return o
  }
  update(dt,{stoop=null}={}){
    const sits=this.tv?.active?this.tv.stance:null
    if(!!sits!==!!this.sits)this.change(sits)
    if(sits)this.sitter.update(dt,this.cam,sits)
    const {walker,cam,rig}=this
    if(this.fresh||hypot(walker.x-this.x,walker.z-this.z)>.7)this.start(stoop)
    this.x=walker.x;this.z=walker.z
    this.time+=dt
    this.lower(stoop)
    if(stoop?.stroke>0&&this.stroked<=0)this.petting.start(stoop.stroke)
    this.stroked=stoop?.stroke??0
    const view=walker.yaw+PI,floor=walker.viewY
    const vx=walker.vx,vz=walker.vz,v=hypot(vx,vz)
    this.stride(dt,view+this.aside,v,vx,vz)
    this.carriage(dt,v)
    const pitch=cam.rotation.x
    this.free(dt)
    this.reachOut+=((this.door.reachOut??0)-this.reachOut)*fade(12,dt)
    this.ahead+=((this.door.ahead??0)-this.ahead)*fade(12,dt)
    this.trunk.wring=this.wring[0]+this.reachOut
    // Both feet on the floor and nothing else to do.
    const calm=!this.moving&&this.feet.foot[0].down&&this.feet.foot[1].down
    spring(this.ease,(calm?1:0)*(1-smooth(this.low,0,.12))*(1-this.sat),calm?3.2:9,dt)
    this.hold(dt,view,pitch)
    this.balance(fade(6,dt))
    this.settle(dt)
    this.limbs(dt,floor)
    this.gaze(dt,view,pitch)
    const {root}=this.figure
    rig.write(walker.x,floor,walker.z,this.hips[0])
    this.figure.twist()
    root.updateMatrixWorld(true)
  }
  // Height of the camera once they sit at ease, a little sunk into the back.
  get perch(){return this.seat+.857*this.tall-this.figure.eye.y+this.real.eye}
  // The seat's own path takes over from the walker, or hands back to it.
  change(sits){
    this.sits=sits
    if(sits){this.sitter.begin();this.walker=this.sitter}
    else{
      this.walker=this.real
      this.last=this.real.stride.phase
      this.sat=this.aside=0
    }
  }
  lower(stoop){
    const {sits}=this
    if(sits){
      const {walker}=this
      this.low=max(0,walker.eye+walker.viewY-this.cam.position.y)
      this.ox=sits.goal.x;this.oz=sits.goal.z;this.sat=clamp(sits.sit);this.aside=sits.aside
      this.squat=smooth(sits.low/this.size,.08,.42)*(1-this.sat);this.kneel=0
      return
    }
    const c=this.low=stoop?stoop.down:0,size=this.walker.eye/1.555
    this.ox=stoop?stoop.goal.x:0;this.oz=stoop?stoop.goal.z:0
    this.squat=smooth(c/size,.08,.42);this.kneel=smooth(c/size,.80,1.0)
  }
  hold(dt,view,pitch){
    const {walker,trunk}=this,w=this.walk[0]
    // Lean into a climb, and a little into the start of a walk.
    const slope=walker.ride*walker.climb*w
    const lean=(slope>0?.06*slope:.05*slope)+.02*w*this.sense
    const bow=.05*max(0,slope)+this.breath*.006,gaze=pitch-clamp(pitch*.36,-.42,.30),h=this.hips[0]
    // The eyes do part of the looking up and down, the neck and back the rest.
    trunk.fold=0
    if(this.low<.002&&this.bent<.002&&!this.sat){trunk.pose(this.pose,h,lean,bow,0,-.085*this.ease[0]);trunk.look(view,gaze,.4);this.bent=this.curl=0;this.plain=trunk.level[0]*sin(h)+trunk.level[2]*cos(h);return}
    // Legs do most of the going down. Where they would fold further than legs
    // do, or it takes too long, the back bends over the hips.
    const {rig}=this,{level}=trunk
    const {sat}=this,c=this.low,H=this.stand0,most=.42*rig.leg,easy=H-c*(1-.27*smooth(c,0,.34))
    const legs=.5*(easy+most+sqrt((easy-most)**2+.004))
    const top=this.cam.position.y+this.figure.eye.y-walker.eye-walker.viewY
    if(sat>0){this.lounge(dt,view,gaze,h,lean,bow,legs,top);return}
    for(let i=0;i<2;i++){
      trunk.fold=this.bent
      trunk.pose(this.pose,h,lean+.70*this.bent,bow+.36*this.bent,0,-.085*this.ease[0]);trunk.look(view,gaze,.4)
      const on=level[0]*sin(h)+level[2]*cos(h),up=level[1],far=this.length=hypot(on,up)
      if(this.bent<.002)this.plain=on
      const turn=Math.acos(clamp((top-legs)/far,-1,1))-atan2(on,up)
      this.bent=clamp(this.bent+turn*.9*smooth(this.low,0,.05),0,1.75)
    }
    this.curl=0
  }
  // Going down on to the seat and up again. First where the hips are, then
  // how the back joins them to the eyes: rounder when the two are close.
  lounge(dt,view,gaze,h,lean,bow,legs,top){
    const {trunk,sat,size}=this,{level}=trunk,k=dt?fade(9,dt):1
    for(let s=0;s<2;s++){
      const f=this.feet.foot[s]
      this.tie[s]+=((f.down?1:smooth(f.p,.4,1))-this.tie[s])*k
    }
    const high=mix(legs,this.seat,sat),up=top-high
    // Hips a little behind the eyes, or further out on the edge as short legs
    // need it. On the way there, as far back as planted feet let them.
    const fold=max(this.plain,sqrt(max(0,this.length**2-up*up))),goal=mix(fold,.14*size,smooth(sat,0,.85))
    let near=mix(.02,-.12,smooth(sat,.3,1)),far=goal
    if(this.tether(goal)<high){
      if(near>far)near=far
      for(let i=0;i<9;i++){const m=(near+far)/2;if(this.tether(m)<high)far=m;else near=m}
      far=near
    }
    const tied=smooth(sat,0,.3),on=this.on=mix(goal,far,tied),want=top-high+max(0,high-this.tether(on))*tied,long=hypot(on,want),lie=atan2(on,want)
    let b=.36*this.bent+this.curl,a=.70*this.bent-.25*this.curl
    for(let i=0;i<3;i++){
      trunk.fold=this.bent+.7*this.curl
      trunk.pose(this.pose,h,lean+a,bow+b,0,-.085*this.ease[0]);trunk.look(view,gaze,.4)
      const x=level[0]*sin(h)+level[2]*cos(h),y=level[1]
      const was=this.span(this.nods,b)
      const round=this.rounded(this.span(this.spans,b)+long-hypot(x,y)),plain=.36*(a+.25*b)/.79
      b=mix(max(0,plain),round,smooth(sat,0,.35))
      // A rounder back also carries the head forward, so it leans less.
      a+=lie-atan2(x,y)+this.span(this.nods,b)-was
      this.bent=(a+.25*b)/.79;this.curl=b-.36*this.bent
    }
  }
  // Length from the hips to the eyes with the back bowed by `b`, and the way
  // back from the one to the other.
  span(spans,b){
    const i=clamp(b/.1,0,spans.length-1.001),n=Math.floor(i)
    return spans[n]+(spans[n+1]-spans[n])*(i-n)
  }
  rounded(long){
    const {spans}=this,n=spans.length
    if(long>=spans[0])return 0
    for(let i=1;i<n;i++)if(spans[i]<=long)return .1*(i-(long-spans[i])/(spans[i-1]-spans[i]))
    return .1*(n-1)
  }
  // How high the pelvis can be with the eyes `on` ahead of it.
  tether(on){
    const {cam,rig,feet,hips,walker,tie}=this,k=sin(hips[0]),c=cos(hips[0]),over=.34*this.sat*this.aside
    const x=cam.position.x-on*k+over*c,z=cam.position.z-on*c-over*k,long=(.985*rig.leg)**2
    let most=9
    for(const f of feet.foot){
      const o=f.ankle,s=f.side?-.09:.09,far=hypot(o[0]-x-s*c,o[2]-z+s*k)
      // Out of reach it keeps going down, so there is always a way back.
      const top=o[1]+(far*far<long-.01?sqrt(long-far*far):.1-2*(far-sqrt(long-.01)))
      most=min(most,top+.9*(1-tie[f.side]))
    }
    return most-walker.viewY-.01
  }
  // Keep the feet under the hips, wherever this back and neck put them.
  balance(k){
    if(this.sits){
      // Only while reaching. In front of the seat they stay where they are.
      const reach=smooth(this.sits.low/this.size,0,.1)
      this.back+=(.12-this.back)*(1-reach)*k;k*=reach
    }
    const {level}=this.trunk,yaw=this.hips[0]
    const on=level[0]*sin(yaw)+level[2]*cos(yaw)
    // Bent over, the weight is between the hips and the head. On the knees the
    // toes are tucked in behind the hips.
    this.back+=(on*(1-.42*this.squat*(1-this.kneel))+.022+.17*this.rig.leg/.784*this.kneel-this.back)*k
  }
  // Decide which way the hips face and move the feet.
  stride(dt,view,v,vx,vz){
    const {walker,feet}=this,[L,R]=feet.foot
    const total=walker.stride.phase
    let gone=total-this.last;this.last=total
    if(!(gone>=0&&gone<1.2)){
      // On a stair the walker counts treads instead. Same feet, new numbers.
      const jump=2*round(gone/2)
      for(const f of feet.foot)f.aim+=jump
      gone=clamp(gone-jump,0,.5)
    }
    const was=this.moving
    this.moving=v>(was?.05:.09)
    this.still=this.moving?0:this.still+dt
    const goal=this.moving?smooth(v,.02,.62):0
    spring(this.walk,goal,this.moving?11:9,dt)
    const travel=this.moving?atan2(vx,vz):view
    const step=onFlight(walker.x,walker.y,walker.z),stair=walker.ride>.3&&step&&abs(step.f.dir*vz)>.5*v?step:null
    const turned=this.moving&&was&&vx*this.dx+vz*this.dz<-.3*v
    const air=L.down?R.down?null:R:L
    if(this.moving&&(!was||turned)){
      this.off=true
      if(air){
        // Finish the step that is under way first.
        const n=air.side?0:1,u=n+part+air.p*(2-meet-part)
        this.lag=turnTo(0,(u-total)*PI)/PI
        air.aim=-99
      }
    }
    if(this.moving&&this.off&&!air){
      // Set off with a push from one foot. The body's own count may run up to
      // half a step beside the walker's at first, and then falls in with it.
      let least=9,first=null
      for(const f of feet.foot){
        // The first step may be cut short, which gets the body going. The
        // foot further behind goes first, if the count allows.
        const u=(total-(f.side?0:1)+100)%2,d=u<part?part+.01-u:u<1.12?0:1.12-u
        const behind=-((f.x-walker.x)*vx+(f.z-walker.z)*vz)/v,cost=(d>0?1.6*d:-d)-1.6*behind
        if(cost<least){least=cost;this.lag=d;first=f}
      }
      const now=total+this.lag,u=(now-(first.side?0:1)+100)%2
      feet.lift(first,round(now-u)+2,0)
      this.off=false
    }else if(!this.moving)this.off=false
    if(this.moving){const k=turned||!was?1:fade(12,dt);this.dx+=(vx/v-this.dx)*k;this.dz+=(vz/v-this.dz)*k}
    // A foot meets a lower tread late and toes first, and a higher one a
    // little later than the floor.
    const steps=stair?1:0,falling=walker.climb<0
    this.meet+=((steps?falling?.26:.46:meet)-this.meet)*fade(9,dt)
    this.part+=((steps?falling?.74:.60:part)-this.part)*fade(9,dt)
    const near=stair?.45:1.3
    const before=total-gone+this.lag
    this.lag*=Math.exp(-gone/near)
    const phase=total+this.lag,stepped=max(0,phase-before)
    this.phase=phase
    // Arms and back never jump to a new count, they ease over to it.
    this.count=(this.count+stepped)%2;this.count+=turnTo(this.count*PI,phase*PI)/PI*(was?fade(9,dt):1)
    // Hips turn towards the way the body travels, up to a point. Beyond that
    // it walks backwards.
    let goalYaw
    if(this.moving){
      const off=turnTo(view,travel)
      if(abs(off)>(this.sense>0?1.92:1.40))this.sense=-1;else this.sense=1
      const along=this.sense>0?off:turnTo(PI,off)
      this.offset+=(clamp(along,-1.15,1.15)*.84-this.offset)*fade(7,dt)
      goalYaw=view+this.offset+.35*this.wring[0]
    }else{
      this.offset*=Math.exp(-6*dt)
      const mean=L.yaw-stance[0].out+turnTo(L.yaw-stance[0].out,R.yaw+stance[1].out)/2
      goalYaw=mean+.42*clamp(turnTo(mean,view),-1.2,1.2)
    }
    // The spine turns only so far from the hips.
    const h=this.hips
    spring(h,h[0]+turnTo(h[0],goalYaw),this.moving?9:7,dt)
    const twist=turnTo(h[0],view)
    if(abs(twist)>1.3)h[0]+=twist-sign(twist)*1.3
    for(const f of feet.foot)f.since+=dt
    if(this.moving)this.paces(dt,phase,stepped,v,vx/v,vz/v,stair)
    else this.shuffle(dt,view)
  }
  paces(dt,phase,stepped,v,dx,dz,stair){
    const {walker,feet,back}=this,yaw=this.hips[0],size=stair?stair.f.going:stepLength(v)*(walker.short??1)
    // Straddle the line of travel, however the hips are turned to it.
    const g=this.sense,fx=g*dx,fz=g*dz
    const residual=turnTo(yaw,atan2(fx,fz))
    // Somebody about to stop puts the foot down where they will stand.
    const falling=walker.climb<0
    const push=walker.ax*dx+walker.az*dz,slowing=smooth(-push,1,5),coast=max(0,2*v/14+push/196)
    for(const f of feet.foot){
      const parity=f.side?0:1,s=f.side?-1:1
      const n=parity+2*round((phase-parity)/2),u=phase-n
      if(f.down){
        const behind=((walker.x-f.x)*dx+(walker.z-f.z)*dz)
        const other=feet.foot[1-f.side]
        const late=u<-this.meet-.16&&behind>.12
        if(u>=this.part||late||behind>.62*size+.2&&other.down){
          let aim=u>=0?n+2:n
          if(aim-this.meet-phase<.2)aim+=2
          feet.lift(f,aim,0)
        }
      }
      if(f.down)continue
      if(!(abs(f.aim-phase)<3))f.aim=u>0?n+2:n
      const rest=f.aim-this.meet-phase
      f.p=rest>1e-3?min(1,f.p+(1-f.p)*min(1,stepped/(rest+stepped))):min(1,f.p+dt*7)
      const k=1-smooth(f.p,.7,.97)
      if(k>0){
        const o=this.spot,far=mix(max(0,f.aim-phase)*size,min(max(0,f.aim-phase)*size,coast),slowing),wide=.052+.02*(1-min(1,v))+(stair?.028:0)
        const bx=walker.x-sin(yaw)*back,bz=walker.z-cos(yaw)*back
        o.x=bx+dx*far+fz*s*wide;o.z=bz+dz*far-fx*s*wide
        o.yaw=yaw+.55*residual+s*6*rad
        if(stair)this.tread(o,f,stair,phase,dz,back,s,wide)
        const y=stair?this.heightAt(stair.f,o.z,walker.y):walker.y
        feet.settle(o,f,walker.x,y,walker.z)
        const t=f.to,m=f.p<.4?1:k*fade(30,dt)+0
        t.x+=(o.x-t.x)*m;t.z+=(o.z-t.z)*m;t.y=o.y;t.yaw+=turnTo(t.yaw,o.yaw)*m
        t.roll=stair&&falling?-.42:g<0?-.26*min(1,v):stair?.03:feet.landing*min(1,size/.6)*min(1,v)
      }
      if(f.p>=1)feet.land(f)
    }
  }
  heightAt(f,z,y){
    const s=f.dir*(z-f.start)/f.going
    return f.y+f.rise*clamp(Math.floor(s)+1,0,f.risers)
  }
  // Each foot has its own tread. Beyond the ends of a flight it steps freely.
  tread(o,f,{f:q,s},phase,dz,back,side,wide){
    const {walker}=this,up=sign(q.dir*dz)||1
    // Treads still to go, from where the body is and the steps left.
    let to=s+up*(f.aim-phase)
    if(to>-.8&&to<q.risers+.2)to=round(to+.5)-.5
    else return
    const lead=cos(this.hips[0])*q.dir
    // Stand a little further back than on the flat, so the ball of the foot
    // carries the weight near the middle of the tread.
    o.z=q.start+q.dir*(to-.36*lead)*q.going
    o.x=walker.x-sin(this.hips[0])*back+cos(this.hips[0])*side*wide
  }
  // One foot resting a tread above or behind is a fine way to stand.
  perched(f,o){
    const up=f.y-o.y
    return up>.05&&up<.2&&hypot(f.x-o.x,f.z-o.z)<.42
  }
  // Standing: bring stray feet home one at a time, and step round to face
  // where the visitor looks.
  shuffle(dt,view){
    const {feet,walker}=this,[L,R]=feet.foot
    const air=L.down?R.down?null:R:L
    for(const f of feet.foot){
      if(f.down)continue
      const t=f.to
      if(f.aim!==-99){
        // The body has just come to rest with this foot in the air.
        const o=this.home(f.side,this.face??view,walker.y)
        f.aim=-99;f.left=.12+.34*(1-f.p);f.perched=this.perched(t,o)
        if(!f.perched&&(abs(t.y-o.y)>.04||hypot(t.x-o.x,t.z-o.z)>.16)){feet.launch(f,.42);copy(t,o)}
      }
      f.left=max(f.left,.01)
      f.p=min(1,f.p+(1-f.p)*min(1,dt/f.left));f.left-=dt
      const k=f.perched?0:1-smooth(f.p,.5,.9)
      if(k>0){
        const o=this.home(f.side,this.face??view,walker.y),m=k*fade(16,dt)
        if(abs(o.y-t.y)<.04){
          t.x+=(o.x-t.x)*m;t.z+=(o.z-t.z)*m;t.y=o.y;t.yaw+=turnTo(t.yaw,o.yaw)*m;t.roll=.06
        }
      }
      if(f.p>=.999||f.left<=0)feet.land(f)
    }
    if(air)return
    let worst=null,most=1
    const mean=L.yaw-stance[0].out+turnTo(L.yaw-stance[0].out,R.yaw+stance[1].out)/2,off=turnTo(mean,view)
    // A held look to the side ends in a step round, a glance does not.
    this.glance=abs(off)>.30?(this.glance??0)+dt:0
    const turning=abs(off)>.72||this.glance>.9
    if(turning)this.face=view
    this.face??=view
    for(const f of feet.foot){
      if(f.since<.05)continue
      const o=this.home(f.side,this.face,walker.y)
      const d=hypot(f.x-o.x,f.z-o.z),a=turnTo(f.yaw,o.yaw)
      if(!turning&&this.perched(f,o))continue
      const loose=mix(.15,.075,smooth(this.still,.25,1.2))
      let score=max(d/loose,abs(a)/.42)
      // Open the turn with the foot on that side.
      if(turning&&(a>0)===(f.side===0))score*=1.6
      if(score>most){most=score;worst=f}
    }
    if(worst){
      const urgent=clamp(abs(off)/1.6)
      feet.lift(worst,-99,mix(.46,.27,urgent));worst.perched=false
      copy(worst.to,this.home(worst.side,this.face,walker.y))
    }
  }
  // Mix the captured poses: standing at ease, and a walk at this speed.
  carriage(dt,v){
    const {library:{clips},who,idle,rig}=this,calm=this.reduced
    const list=['stand1','stand2','stand3']
    if(!calm)idle.t+=dt
    let now=clips[who+'-'+list[idle.clip]]
    if(idle.t>now.seconds-1.6&&idle.mix>=1){
      idle.from=idle.clip;idle.ft=idle.t;idle.clip=(idle.clip+1)%3;idle.t=0;idle.mix=0
      now=clips[who+'-'+list[idle.clip]]
    }
    sample(now,idle.t,this.quiet)
    if(idle.mix<1){
      idle.mix=min(1,idle.mix+dt/1.5);idle.ft+=dt
      sample(clips[who+'-'+list[idle.from]],idle.ft,this.next)
      blend(this.quiet,this.next,this.quiet,smooth(idle.mix))
    }
    this.breath=calm?0:sin(this.time*1.45)
    const w=clamp(this.walk[0])
    if(w>.001){
      const t=((this.sense>0?this.count:-this.count)/2)%1,speed=v/rig.leg
      const slow=clips[who+'-walk0'],easy=clips[who+'-walk1']
      sample(slow,t,this.step)
      const k=clamp((speed-slow.speed)/(easy.speed-slow.speed))
      if(k>0){sample(easy,t,this.next);blend(this.step,this.step,this.next,k)}
      blend(this.pose,this.quiet,this.step,w)
    }else this.pose.set(this.quiet)
  }
  // Put the hips where the eyes and the legs both allow.
  settle(dt){
    const {rig,trunk,cam,figure,feet,walker}=this,{X}=rig,{eye,level}=trunk
    // Bending the neck carries the eyes forward, and the hips go back to make
    // up for it, as anybody's do. The feet stay where they are.
    // Hips slide a little towards the side the legs are on.
    const over=this.over[0]+.34*this.sat*this.aside,h=this.hips[0]
    const view=walker.yaw+PI,go=this.ahead
    const x=cam.position.x-eye[0]+over*cos(h)+go*sin(view),z=cam.position.z-eye[2]-over*sin(h)+go*cos(view)
    let y=cam.position.y+figure.eye.y-walker.eye-level[1]
    X[0]=0;X[1]=0;X[2]=0
    rig.place(at.thigh_l);rig.place(at.thigh_r)
    // Heels come up before the hips have to go down.
    const w=clamp(this.walk[0])
    // Knees stay soft in a walk, which evens out the ride.
    let drop=.014*w
    for(const f of feet.foot){
      const i=f.side?at.thigh_r:at.thigh_l,hx=x+X[3*i],hy=y+X[3*i+1],hz=z+X[3*i+2]
      if(f.down)this.stand(f,dt,hx,hy,hz,w)
      else feet.fly(f,clamp(this.walk[0]))
      const o=f.ankle,far=hypot(o[0]-hx,o[2]-hz),long=.9965*rig.leg
      const reach=sqrt(max(.01,long*long-far*far))
      drop=max(drop,(hy-o[1]-reach)*(f.down?1:smooth(f.p,.72,1)))
    }
    // Follow at once going down, or the feet would leave the floor.
    const s=this.sag
    spring(s,drop,14,dt)
    if(s[0]<drop){s[0]=drop;s[1]=max(0,s[1])}
    y-=s[0]
    X[0]=x;X[1]=y;X[2]=z
    for(let i=1;i<6;i++)rig.place(i)
  }
  // Rock a planted foot as the body passes over it.
  stand(f,dt,hx,hy,hz,w){
    const {rig,feet}=this,s=sin(f.yaw),c=cos(f.yaw),sole=f.sole
    const past=((hx-f.x)*s+(hz-f.z)*c)/rig.leg
    let roll=0
    if(this.sense>0){
      // Heel up as the hips move ahead of it, as in the captured walk.
      const t=max(0,past-.27)
      roll=-w*min(1.0,2.2*t*t*4.6+.35*t)
    }else roll=w*min(.24,1.5*max(0,-past-.22))
    if(f.to.roll>0||f.to.roll<0){
      // Just landed on the heel, or on the toes when walking backwards.
      const u=this.moving?clamp((this.phase-(f.side?0:1)-2*round((this.phase-(f.side?0:1))/2)+this.meet)/.26):clamp(f.since/.16)
      const left=f.to.roll*(1-smooth(u))
      if(u>=1||f.since>.5)f.to.roll=0
      if(abs(left)>abs(roll))roll=left
    }
    // Squatting lifts the heel of the foot behind, kneeling lifts both.
    roll-=(1-w)*this.squat*mix(f.side?.62:.06,1.0,this.kneel)
    f.roll+=(roll-f.roll)*(f.since<.02?1:fade(26,dt))
    f.rock(f,f.roll)
    const most=-.95*smooth(past,-.26,.12)
    for(let n=0;n<12;n++){
      const o=f.ankle,d=hypot(o[0]-hx,o[1]-hy,o[2]-hz)
      if(d<=.996*rig.leg||f.roll<=most||f.to.roll>0)break
      f.roll=max(most,f.roll-min(.12,max(.006,(d-.996*rig.leg)*3)))
      f.rock(f,f.roll)
    }
  }
  // Beside a wall the body moves over a little and turns its chest away.
  free(dt){
    const {walker,space,rig,clear}=this,{X}=rig,yaw=this.hips[0],lx=cos(yaw),lz=-sin(yaw),{back}=this
    space.gather(walker.x,walker.z,walker.y+.68,walker.y+1.4)
    let want=0,turn=0
    for(let s=0;s<2;s++){
      const k=s?-1:1
      let room=.8
      for(let i=0;i<3;i++){
        const d=back-.10-.12*i
        room=min(room,space.reach(walker.x-sin(yaw)*d,walker.z-cos(yaw)*d,k*lx,k*lz))
      }
      clear[s]=room
      // Shoulder joints stand about as wide apart as they are at rest.
      const short=rig.off[3*at.upperarm_l]+rig.off[3*at.clavicle_l]+.075-room
      if(short>0){want-=k*min(.045,short);turn-=k*min(1,short/.05)}
    }
    spring(this.over,clamp(want,-.045,.045),7,dt)
    spring(this.wring,.40*clamp(turn,-1,1),6,dt)
  }
  // Bring an arm in front of the body where it would brush a wall.
  tight(s,dt){
    const {rig,tuck,near,trunk}=this,{X}=rig,r=near[s],k=s?-1:1,w=joints[s][3],e=joints[s][2]
    const yaw=this.hips[0],lx=cos(yaw),lz=-sin(yaw),x=X[0]-this.over[0]*lx,z=X[2]-this.over[0]*lz
    const out=i=>k*((X[3*i]-x)*lx+(X[3*i+2]-z)*lz)
    const short=max(out(w)+.075,out(e)+.05)-this.clear[s]
    r.w=spring(tuck[s],smooth(short,-.03,.05),8,dt)
    if(r.w<.002){r.w=0;return}
    const c=yaw+trunk.turned*.6,ax=sin(c),az=cos(c),sx=k*cos(c),sz=-k*sin(c)
    r.x=X[0]+.145*sx+.20*ax;r.z=X[2]+.145*sz+.20*az;r.y=X[1]+.02
    rig.grip(r.turn,0,s,-.35*sx+.25*ax,-.9,-.35*sz+.25*az,.75*sx+.6*ax,.1,.75*sz+.6*az)
    r.elbow[0]=.25*sx-.6*ax;r.elbow[1]=-.7;r.elbow[2]=.25*sz-.6*az
    this.arms.reach(s,r)
  }
  limbs(dt,floor){
    const {rig,feet,trunk,pose,arms}=this,{X,G}=rig,w=clamp(this.walk[0])
    for(const f of feet.foot){
      const i=f.side?at.thigh_r:at.thigh_l,o=f.ankle
      rig.place(i)
      const knee=this.hips[0]+.5*turnTo(this.hips[0],f.yaw)+(f.side?-1:1)*(.03+.16*this.squat*(1-this.kneel)+.10*this.sat)
      rig.limb(i,o[0],o[1],o[2],cos(knee),0,-sin(knee))
      G.set(f.turn,4*(i+2))
      rig.place(i+3)
    }
    for(let s=0;s<2;s++){
      arms.hang(s,pose,trunk,this.hips[0],floor)
      this.tight(s,dt)
      this.fidget(s,dt)
    }
    for(const task of this.tasks){
      task.update(dt)
      for(let s=0;s<2;s++)this.give(s,task.hand[s])
      task.after?.()
    }
    for(let s=0;s<2;s++)rig.hands[s].set(this.fingers[s])
  }
  // Hand an arm over to a task, as far as it has got.
  give(s,o){
    const k=clamp(o.w)
    if(k<=0)return
    this.arms.reach(s,o)
    const F=this.fingers[s],to=o.fingers,e=smooth(k,.2,1)
    for(let i=0;i<20;i++)F[i]+=(to[i]-F[i])*e
  }
  fidget(s,dt){
    const F=this.fingers[s],base=poses.relaxed,t=this.time+7*s
    for(let i=0;i<20;i++){
      const life=this.reduced?0:.05*sin(t*.61+i*.9)*sin(t*.23+i*.37)
      F[i]=base[i]+(i%4?life:0)
    }
  }
  gaze(dt,view,pitch){
    const {figure:{face,bones},rig,trunk}=this
    const eyes=clamp(pitch*.36,-.42,.30)
    for(const b of rig.eyes)b?.rotation.set(-eyes,0,0)
    this.blink-=dt
    if(this.blink<-.24)this.blink=1.6+4.6*random()*random()+1.2*random()
    const b=this.blink,shut=b>0?0:b>-.07?smooth(-b,0,.07):1-smooth(-b,.10,.24)
    const lid=clamp(-eyes*1.1)
    face.set('eyeBlinkLeft',shut);face.set('eyeBlinkRight',shut)
    face.set('eyeLookDownLeft',lid);face.set('eyeLookDownRight',lid)
  }
}
