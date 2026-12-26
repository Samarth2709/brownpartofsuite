import {at} from './clips.js'
import {clamp,mix,qaxis,qcopy,qlerp,smooth} from './maths.js'

// Arms hang from the chest and swing with the captured walk, or reach for a
// point with the elbow kept where a relaxed arm would hold it.
const {cos,sin,hypot,max,sqrt}=Math
const q=new Float64Array(12),h=new Float64Array(3)
export const joints=[[at.clavicle_l,at.upperarm_l,at.lowerarm_l,at.hand_l],[at.clavicle_r,at.upperarm_r,at.lowerarm_r,at.hand_r]]

// What a hand is asked to do. `w` runs from 0, hanging, to 1, there.
export const newReach=()=>({w:0,x:0,y:0,z:0,turn:new Float64Array([0,0,0,1]),elbow:[0,-1,0],shrug:1})

export class Arms{
  constructor(rig,outline){this.rig=rig;this.outline=outline}
  // Follow the pose. Arms keep hanging when the chest nods, and stay clear of
  // the hips however broad they are.
  hang(side,pose,trunk,hips,floor){
    const {rig}=this,{G,X}=rig,[c,u,l,w]=joints[side],s=side?-1:1
    rig.fk(c,pose);rig.fk(u,pose)
    const chest=trunk.facing+trunk.turned
    qaxis(q,0,cos(chest),0,-sin(chest),-.85*trunk.nod);rig.pre(u,q)
    rig.fk(l,pose);rig.fk(w,pose)
    const lx=cos(hips),lz=-sin(hips),fx=sin(hips),fz=cos(hips)
    const dx=X[3*w]-X[0],dz=X[3*w+2]-X[2],out=s*(dx*lx+dz*lz),ahead=dx*fx+dz*fz
    const need=(this.outline(X[3*w+1]-floor)+.05)*sqrt(max(0,1-(ahead/.21)**2))
    const short=need-out,give=.5*(short+sqrt(short*short+.0004))
    if(short>-.05){
      qaxis(q,0,fx,0,fz,s*give/rig.arm);rig.pre(u,q)
      // Half of it comes back at the elbow, so the hand still hangs down.
      rig.place(l);rig.pre(l,q);rig.place(w)
      qaxis(q,0,fx,0,fz,-.35*s*give/rig.arm);rig.pre(w,q);rig.pre(w,q)
    }
  }
  // Take the hand from where it hangs to a point and a turn in the room.
  reach(side,r){
    if(r.w<=0)return
    const {rig}=this,{G,X}=rig,[c,u,l,w]=joints[side],k=clamp(r.w)
    let tx=mix(X[3*w],r.x,k),ty=mix(X[3*w+1],r.y,k),tz=mix(X[3*w+2],r.z,k)
    // The collarbone follows a long reach by a few centimetres.
    const sx=X[3*u],sy=X[3*u+1],sz=X[3*u+2],d=hypot(tx-sx,ty-sy,tz-sz)||1
    const m=.05*r.shrug*k*smooth(d,.62*rig.arm,1.02*rig.arm)/d
    if(m>1e-5){
      const ax=sx-X[3*c],ay=sy-X[3*c+1],az=sz-X[3*c+2],b=ax*ax+ay*ay+az*az
      const mx=(tx-sx)*m,my=(ty-sy)*m,mz=(tz-sz)*m
      const rx=ay*mz-az*my,ry=az*mx-ax*mz,rz=ax*my-ay*mx
      qaxis(q,0,rx,ry,rz,hypot(rx,ry,rz)/b);rig.pre(c,q);rig.place(u)
    }
    rig.hinge(h,0,l)
    let ux=tx-X[3*u],uy=ty-X[3*u+1],uz=tz-X[3*u+2]
    const e=r.elbow,n=1/(hypot(ux,uy,uz)||1);ux*=n;uy*=n;uz*=n
    let hx=e[1]*uz-e[2]*uy,hy=e[2]*ux-e[0]*uz,hz=e[0]*uy-e[1]*ux
    const f=1/(hypot(hx,hy,hz)||1)
    hx=mix(h[0],hx*f,k);hy=mix(h[1],hy*f,k);hz=mix(h[2],hz*f,k)
    qcopy(q,4,G,4*w)
    rig.limb(u,tx,ty,tz,hx,hy,hz)
    qlerp(G,4*w,q,4,r.turn,0,k)
  }
}
