import {stepLength} from '../../gait.js'
import {fade} from './maths.js'

// Stands in for the walker while the visitor goes to the sofa, plays and gets
// up again. The walker itself stays where it was. This one is moved along the
// floor by the seat's own path, and counts steps the same way.
const {hypot}=Math
export class Sitter{
  constructor(walker){
    this.walker=walker;this.stride={phase:0}
    this.x=this.y=this.z=this.viewY=this.yaw=0;this.eye=walker.eye
    this.vx=this.vz=this.ax=this.az=0;this.ride=this.climb=0
    // Feeling for a seat behind them, people take short steps.
    this.short=.64
  }
  get used(){return this.walker.used}
  get leaf(){return this.walker.leaf}
  begin(){
    const {walker:w}=this
    this.x=w.x;this.z=w.z;this.stride.phase=w.stride.phase
    this.vx=w.vx;this.vz=w.vz;this.ax=this.az=0
  }
  update(dt,cam,at){
    const {walker:w}=this
    this.y=w.y;this.viewY=w.viewY;this.eye=w.eye;this.yaw=cam.rotation.y
    if(!dt){this.x=at.x;this.z=at.z;return}
    const dx=at.x-this.x,dz=at.z-this.z,k=fade(40,dt)
    // Coming back from a pause there is no step to take.
    const jump=hypot(dx,dz)>.5,vx=jump?0:dx/dt,vz=jump?0:dz/dt,ox=this.vx,oz=this.vz
    this.vx+=(vx-this.vx)*k;this.vz+=(vz-this.vz)*k
    this.ax=(this.vx-ox)/dt;this.az=(this.vz-oz)/dt
    this.x=at.x;this.z=at.z
    if(!jump)this.stride.phase+=hypot(dx,dz)/(this.short*stepLength(hypot(this.vx,this.vz)))
  }
}
