import {Box3,Ray} from 'three'
import {V,ease,mix} from './rig.js'

const {sin,cos,hypot,abs,max,min,atan2}=Math
const clamp=(x,a,b)=>max(a,min(b,x))

// Use the actual rotated furniture and door volumes. A visitor on the far
// side of the island shouldn't be able to pet Poppy through the countertop.
export function sight(blocks,margin=0){
  const ray=new Ray(),box=new Box3(),hit=V()
  return (from,to,target=null)=>{
    const dx=to.x-from.x,dy=to.y-from.y,dz=to.z-from.z
    const span=hypot(dx,dy,dz)
    if(span<.001)return true
    for(const b of blocks){
      if(b.node===target)continue
      const x=from.x-b.x,y=from.y-b.y,z=from.z-b.z
      if(abs(x+dx*.5)>b.dx+abs(dx*.5)+margin*1.42||abs(z+dz*.5)>b.dz+abs(dz*.5)+margin*1.42||
        abs(y+dy*.5)>b.half+abs(dy*.5)+margin)continue
      ray.origin.set(x*b.c-z*b.s,y,x*b.s+z*b.c)
      ray.direction.set(dx*b.c-dz*b.s,dy,dx*b.s+dz*b.c).normalize()
      box.max.set(b.a+margin,b.half+margin,b.b+margin)
      box.min.copy(box.max).negate()
      if(box.containsPoint(ray.origin)||ray.intersectBox(box,hit)&&
        hit.distanceTo(ray.origin)<span-.015)return false
    }
    return true
  }
}

export function catAttention(world,root){
  const visible=sight(world.blocks)
  const panel=world.mirrors.find(m=>m.userData.mirror==='tv')
  const screen=panel?.getWorldPosition(V())
  const head=V(),direction=V(),aim=V()
  const pose={yaw:0,pitch:0,alert:0,watch:0,stroke:0}
  let watching=0,visited=false,petUntil=0,greetUntil=0,greeted=false
  function focus(){
    return head.set(.098*sin(root.rotation.y),.201,.098*cos(root.rotation.y)).add(root.position)
  }
  function inReach(cam){
    const p=cam.position,d=root.position
    if(!root.parent.visible||p.y<d.y+.12||p.y>d.y+1.98||hypot(p.x-d.x,p.z-d.z)>1.04)return false
    cam.getWorldDirection(direction)
    focus()
    // Accept the chest or the muzzle. The walking camera sways a little.
    return (aim.subVectors(head,p).normalize().dot(direction)>.977||
      aim.set(d.x,d.y+.15,d.z).sub(p).normalize().dot(direction)>.977)&&visible(p,head)
  }
  function update(dt,time,eye,handling){
    focus()
    const dx=eye.x-head.x,dz=eye.z-head.z,d=hypot(dx,dz)
    const near=eye.y>head.y&&eye.y<head.y+2&&d<(handling?1.65:1.25)&&visible(head,eye)
    const pet=time<petUntil
    // Give a crouching visitor a chance to reach out. Resume after one
    // greeting even when the visitor stays at eye level.
    if(!near||handling||eye.y>head.y+.64){
      greeted=false
      greetUntil=0
    }else if(!greeted&&d<.83){
      greeted=true
      greetUntil=time+4.2
    }
    const u=sin(root.rotation.y),v=cos(root.rotation.y)
    const damp=(x,t,k)=>mix(x,t,dt?1-Math.exp(-dt*k):1)
    pose.stroke=damp(pose.stroke,pet?1:0,pet?9:4.7)
    pose.alert=damp(pose.alert,near?ease(1.25,.68,d):0,near?9:3)
    // Take one look on each pass, then lose interest until the next lap.
    // The panel is fixed. Its image can change independently of the cat.
    let look=false
    if(panel?.userData.powered&&!handling){
      const x=screen.x-head.x,z=screen.z-head.z,r=hypot(x,z)
      if(r>2.85)visited=false
      else if(r<2.42&&x*u+z*v>.35*r&&visible(head,screen,panel.parent)){
        if(!visited&&!near){watching=time+2.65;visited=true}
        look=time<watching&&!near
      }
    }else visited=false
    if(!look)watching=0
    pose.watch=damp(pose.watch,look?1:0,look?6:3)
    const x=look?screen.x-head.x:dx,z=look?screen.z-head.z:dz
    const y=(look?screen.y:eye.y)-head.y
    // If something passes behind, listen with one ear instead of snapping
    // from one extreme of neck rotation to the other.
    const behind=ease(-.86,-.19,(x*u+z*v)/max(.001,hypot(x,z)))
    if(near||look){
      const scan=look?.095*Math.tanh(3*sin(time*3.74)):0
      pose.yaw=clamp(atan2(x*v-z*u,x*u+z*v)+scan,-.82,.82)*behind
      pose.pitch=-clamp(.68*atan2(y,hypot(x,z)),0,.53)*behind
    }
    return pose
  }
  return {inReach,update,waiting:time=>time<petUntil||time<watching||time<greetUntil,
    pet(time){petUntil=time+1.16},
    reset(){
      watching=petUntil=greetUntil=pose.yaw=pose.pitch=pose.alert=pose.watch=pose.stroke=0
      visited=greeted=false
    }}
}
