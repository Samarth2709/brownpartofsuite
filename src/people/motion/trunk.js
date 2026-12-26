import {PARENT} from './clips.js'
import {clamp,qaxis,qmul,qrot,turnTo} from './maths.js'

// Spine, neck and head. The captured pose gives the carriage of the back. What
// is left between it and the wanted gaze is shared out from the head down.
const {cos,sin,atan2,asin}=Math
const q=new Float64Array(12),v=new Float64Array(3)
//          pelvis, spine_01, spine_02, spine_03, neck, head
const across=[0,.08,.22,.42,.76,1],down=[0,.03,.10,.24,.66,1],back=[0,.02,.07,.17,.62,1]
// A chest turned aside while the head keeps looking ahead.
const aside=[0,.2,.6,1,.4,0]
// Weight on one leg: the hips drop towards the other, and the back bends the
// opposite way above them until the shoulders slope a little against the hips.
const settled=[1,-.1,-.5,-.85]

export class Trunk{
  constructor(rig){
    this.rig=rig;this.base=new Float64Array(24)
    // Eyes from the pelvis joint: as posed, and with the same turn but a
    // level gaze.
    this.eye=new Float64Array(3);this.level=new Float64Array(3)
    // How far the chest has turned and nodded from the captured pose.
    this.turned=0;this.nod=0;this.facing=0;this.wring=0
    // How far the back is folded over the hips.
    this.fold=0
  }
  // Spine from a pose with the hips facing `yaw`, leaning from the hips by
  // `lean` and rounded forward by `bow`. `tip` drops one side of the hips.
  pose(pose,yaw,lean=0,bow=0,roll=0,tip=0){
    const {base}=this,lx=cos(yaw),lz=-sin(yaw)
    qaxis(q,0,0,1,0,yaw)
    qaxis(q,4,lx,0,lz,lean);qmul(q,0,q,4,q,0)
    if(roll||tip){qaxis(q,4,sin(yaw),0,cos(yaw),roll+tip);qmul(q,0,q,4,q,0)}
    qmul(base,0,q,0,pose,0)
    qaxis(q,4,lx,0,lz,bow/3)
    for(let i=1;i<6;i++){
      qmul(base,4*i,base,4*PARENT[i],pose,4*i)
      if(bow&&i<4)for(let k=0;k<i;k++)qmul(base,4*i,q,4,base,4*i)
      if(tip&&i<4){qaxis(q,8,sin(yaw),0,cos(yaw),settled[i]*tip);qmul(base,4*i,q,8,base,4*i)}
    }
    for(let k=0;k<4;k++)this.rig.G[k]=base[k]
  }
  // Point the head along `yaw` and `pitch`, both in the room. `keep` is how
  // much of the captured tilt of the head stays.
  look(yaw,pitch,keep=.5){
    const {base}=this
    // Which way the head faces, from the line between the ears. That holds
    // even when the back is bent so far that the face points at the floor.
    qrot(v,0,base,20,1,0,0)
    const facing=atan2(-v[2],v[0]),dy=turnTo(facing,yaw),tilt=asin(clamp(v[1],-1,1))*(1-keep)
    qrot(v,0,base,20,0,0,1)
    const up=atan2(v[1],v[0]*sin(facing)+v[2]*cos(facing)),dp=pitch-up
    this.bend(facing,dy,-up,tilt);this.measure(this.level)
    this.bend(facing,dy,dp,tilt);this.measure(this.eye)
    this.facing=facing;this.turned=across[3]*dy+this.wring;this.nod=-(dp<0?down:back)[3]*dp+1.05*this.fold
  }
  bend(facing,dy,dp,tilt){
    const {G}=this.rig,{base}=this,share=dp<0?down:back,lx=cos(facing),lz=-sin(facing)
    for(let i=1;i<6;i++){
      qaxis(q,0,0,1,0,across[i]*dy+aside[i]*this.wring)
      qaxis(q,4,lx,0,lz,-share[i]*dp);qmul(q,0,q,0,q,4)
      if(i>3){qaxis(q,4,-lz,0,lx,-tilt*(i-3)/2);qmul(q,0,q,0,q,4)}
      qmul(G,4*i,q,0,base,4*i)
    }
  }
  measure(o){
    const {X,G,eye}=this.rig
    X[0]=X[1]=X[2]=0
    for(let i=1;i<6;i++)this.rig.place(i)
    qrot(v,0,G,20,eye[0],eye[1],eye[2])
    for(let k=0;k<3;k++)o[k]=X[15+k]+v[k]
  }
}
