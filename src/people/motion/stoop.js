import {hit} from '../../navigation.js'
import {clamp,smooth,spring} from './maths.js'

// Going down to something low: how far the eyes sink and how far they come
// forward over it. An arm reaches half a metre from the shoulder, so both
// hands only get under a cat from close by. The walker stays where it is.
const {hypot,max,min}=Math
// Eyes above and before the thing in hand, for somebody of ordinary height.
const above=.74,before=.20,ordinary=1.555
// Lifting an animal takes its time, and setting one down a little more.
export const tempo={lift:.68,lower:.56}

export class Stoop{
  constructor(world,walker){
    this.world=world;this.walker=walker
    this.sink=[0,0];this.over=[0,0]
    // Where the lean will end up, for the feet to get there first.
    this.goal={down:0,x:0,z:0}
    this.clear()
  }
  clear(){
    this.sink.fill(0);this.over.fill(0)
    this.dx=this.dz=this.far=0;this.stroke=0;this.deep=0;this.petting=this.kneeling=this.knelt=false
    this.goal.down=this.goal.x=this.goal.z=0
  }
  get down(){return this.sink[0]}
  get x(){return this.dx*this.over[0]}
  get z(){return this.dz*this.over[0]}
  // Start low, as one of the saved views does. A kneeling visitor stays down
  // until they step away or lift her.
  kneel(down){this.clear();this.sink[0]=down;this.kneeling=this.knelt=true}
  // Turn to a point in the room, as far forward as the room allows.
  aim(at){
    const {walker:w}=this,x=at.x-w.x,z=at.z-w.z,d=hypot(x,z)||1,size=w.eye/ordinary
    const old=this.over[0],ox=this.dx*old,oz=this.dz*old
    this.dx=x/d;this.dz=z/d
    let far=clamp(d-before*size,0,this.kneeling?.24:.56)
    for(let i=0;i<8&&far>.02&&!this.room(far);i++)far*=.78
    this.far=far
    this.over[0]=clamp(ox*this.dx+oz*this.dz,0,far)
  }
  pet(at,seconds){
    this.aim(at);this.stroke=seconds;this.petting=true
    this.deep=clamp(this.walker.eye+this.walker.viewY-at.y-(above+.17)*this.walker.eye/ordinary,.02,.5*this.walker.eye)
  }
  room(far){
    const {walker:w,world}=this
    return !hit(world,w.x+this.dx*far,w.y,w.z+this.dz*far,.09)
  }
  stopShort(){
    const {over}=this
    if(this.room(over[0]))return
    let lo=0,hi=over[0]
    for(let i=0;i<7;i++){const t=(lo+hi)/2;if(this.room(t))lo=t;else hi=t}
    over[0]=this.far=lo;over[1]=min(0,over[1])
  }
  // `cat` is being lifted, or set down on a floor at height `landing`.
  update(dt,cat,landing){
    const {walker:w,sink,over,goal}=this,size=w.eye/ordinary
    const busy=!!cat&&(cat.held||cat.carryWeight>.45)
    if(w.distance>0||cat?.carryWeight>.8)this.kneeling=false
    let down=this.kneeling?sink[0]:0,far=0
    if(busy){
      this.petting=this.knelt=false
      const up=(cat.held?cat.root.position.y:landing)-w.viewY
      down=max(down,clamp(w.eye-up-above*size,0,.54*w.eye))
      far=this.far*(1-smooth(up,.14,.62))
      if(!cat.held){
        // The head never goes down faster than she does, or past her.
        const p=cat.root.position
        down=min(down,max(0,w.eye+w.viewY-p.y-.40*size))
        far=min(far,max(0,hypot(p.x-w.x,p.z-w.z)-.25*size))
      }
      // Both hands are under her before anybody gets up.
      if(cat.held&&cat.carryWeight<.8){down=max(down,sink[0]);far=max(far,over[0])}
    }else if(this.stroke>0){
      this.stroke-=dt
      if(this.stroke>.2){down=max(down,this.deep);far=this.far}
    }
    goal.down=down;goal.x=this.dx*far;goal.z=this.dz*far
    const rate=busy&&!cat.held?9:busy||this.stroke>0?6.9:6
    if(down||sink[0]){
      if(!this.kneeling||down>sink[0])spring(sink,down,rate,dt)
      if(!down&&sink[0]<.0005){sink.fill(0);this.petting=this.knelt=false}
    }
    if(far||over[0]){
      spring(over,far,rate,dt)
      if(!far&&over[0]<.0005)over.fill(0)
      // Walking off before being upright again: the head stops at a wall.
      else if(w.x!==this.px||w.z!==this.pz)this.stopShort()
    }
    this.px=w.x;this.pz=w.z
  }
}
