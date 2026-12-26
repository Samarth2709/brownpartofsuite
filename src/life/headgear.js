import * as T from 'three'
import {group} from '../kit.js'
import {headwear} from './headwear.js'
import {headphones} from './headphones.js'

// Put the cap and the headphones on a particular head. Both were modelled
// round an average one, so they are sized from the skull of whoever wears
// them. The cap flattens the hair under its band and hides the rest.
const q=new T.Vector3(),smooth=T.MathUtils.smoothstep
const tilt=-.25,band=[.0935,.1185]

export function headgear(figure){
  const {bones,rest,parts,eye}=figure,skull=parts.head.geometry.attributes.position
  // Everything hangs from the head joint, in the axes of the rest pose.
  const root=group(bones.head,'Head gear')
  root.position.copy(rest.head).negate()
  const origin=new T.Vector3(0,eye.y+.036,eye.z-.075),spin=new T.Euler(tilt,0,0),back=new T.Quaternion().setFromEuler(spin).invert()
  const local=(a,i)=>q.fromBufferAttribute(a,i).sub(origin).applyQuaternion(back)
  let wide=0,front=-1,rear=1,top=0
  for(let i=0;i<skull.count;i++){
    local(skull,i);top=Math.max(top,q.y)
    if(Math.abs(q.y)>.013)continue
    wide=Math.max(wide,Math.abs(q.x));front=Math.max(front,q.z);rear=Math.min(rear,q.z)
  }
  const half=(front-rear)/2,middle=(front+rear)/2,room=.0045
  const size=[(wide+room)/band[0],(top+.011)/.1045,(half+room)/band[1]]
  const cap=headwear(root)
  cap.rotation.copy(spin);cap.scale.set(...size)
  cap.position.copy(q.set(0,0,middle+.005*size[2]).applyEuler(spin).add(origin))

  const hair=parts.hair
  if(hair){
    const a=hair.geometry.attributes.position,n=hair.geometry.index.array,under=new Uint8Array(a.count)
    for(let i=0;i<a.count;i++){
      local(a,i);under[i]=q.y>.012?1:0
      const x=q.x/(wide+room),z=(q.z-middle)/(half+room),r=Math.hypot(x,z)
      const limit=T.MathUtils.lerp(1.16,.985,smooth(q.y,-.034,-.006))
      if(q.y<-.034||r<=limit)continue
      q.x*=limit/r;q.z=middle+(q.z-middle)*limit/r
      q.applyEuler(spin).add(origin);a.setXYZ(i,q.x,q.y,q.z)
    }
    const left=[]
    for(let t=0;t<n.length;t+=3)if(!(under[n[t]]&&under[n[t+1]]&&under[n[t+2]]))left.push(n[t],n[t+1],n[t+2])
    hair.geometry.setIndex(left)
    // Pressed flat, the hair would lie in the scalp. Take the scalp in a little
    // behind the ears, where nobody can see it.
    for(let i=0;i<skull.count;i++){
      local(skull,i)
      const x=q.x/wide,z=(q.z-middle)/half,r=Math.hypot(x,z)
      const take=.006*smooth(-z,.05,.3)*smooth(q.y,-.075,-.045)*(1-smooth(r,1.02,1.08))
      if(take<=0)continue
      q.x*=1-take/wide;q.z=middle+(q.z-middle)*(1-take/half)
      q.applyEuler(spin).add(origin);skull.setXYZ(i,q.x,q.y,q.z)
    }
  }

  // Centre the cushions on the ears and slide the band out over the cap.
  let ear=0,ex=0,ey=0,ez=0,side=0
  for(let i=0;i<skull.count;i++){
    q.fromBufferAttribute(skull,i)
    if(Math.abs(q.y-eye.y)>.05||q.z>eye.z-.05)continue
    const w=smooth(Math.abs(q.x),.071,.082)
    ear+=w;ey+=w*q.y;ez+=w*q.z;ex=Math.max(ex,w*Math.abs(q.x))
  }
  if(ear){ey/=ear;ez/=ear}else{ey=eye.y-.012;ez=eye.z-.085}
  for(let i=0;i<skull.count;i++){
    q.fromBufferAttribute(skull,i)
    const r=Math.hypot(q.y-ey,q.z-ez)
    if(r>.036&&r<.05)side=Math.max(side,Math.abs(q.x))
  }
  const set=group(root,'Headphones',0,ey+.004,ez+.017)
  headphones(set)
  const out=side-.0755
  let crown=0
  cap.updateMatrix()
  cap.traverse(m=>{
    if(!m.isMesh)return
    const a=m.geometry.attributes.position
    for(let i=0;i<a.count;i++){
      q.fromBufferAttribute(a,i).applyMatrix4(m.matrix)
      if(m.parent===cap)q.applyMatrix4(cap.matrix)
      if(Math.abs(q.z-ez+.006)<.02)crown=Math.max(crown,q.y)
    }
  })
  const rise=Math.max(-.004,crown-set.position.y-.1335)
  set.traverse(m=>{
    if(!m.isMesh)return
    const a=m.geometry.attributes.position
    for(let i=0;i<a.count;i++){
      const x=a.getX(i),y=a.getY(i)
      a.setX(i,x+out*T.MathUtils.clamp(x/.08,-1,1))
      a.setY(i,y+rise*smooth(y,.0515,.064))
    }
    a.needsUpdate=true
    m.geometry.computeVertexNormals()
  })
  return {root,cap,set}
}
