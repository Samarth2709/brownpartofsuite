import * as T from 'three'
import {sheet,tau} from '../common/forms.js'
import {group} from '../kit.js'
import {V,ease} from './rig.js'
import {sight} from './attention.js'

const {sin,cos}=Math

// The hands are in Poppy's frame, in millimetres. Local +X is her flank
// facing the visitor, +Z is toward her chin. Sweep each section around the
// spine of a finger or wrist, keeping the wide axis across the palm.
function support(parent,side,skin,knit){
  const hand=group(parent,side>0?'Under the chest':'Under the hips')
  const y=side>0?0:-17
  const z=side>0?57:-52
  hand.position.set(0,y,z)
  const wrist=side>0?76:-45
  function sweep(rows,cloth=false,thumb=false){
    const line=new T.CatmullRomCurve3(rows.map(([x,y,z])=>V(x,y,z)))
    const p=V(),t=V(),n=V(),w=V(),axis=V(0,0,1)
    const colors=[],weights=[]
    const tube=sheet(hand,cloth?knit:skin,cloth?56:24,4*(rows.length-1),(u,v)=>{
      line.getPoint(v,p);line.getTangent(v,t)
      n.crossVectors(t,axis).normalize()
      w.crossVectors(n,t)
      const a=tau*u,k=v*(rows.length-1),i=Math.min(rows.length-2,Math.floor(k))
      const radius=j=>T.MathUtils.lerp(rows[i][j],rows[i+1][j],k-i)
      const cuff=1-ease(2.8,3.6,k)
      const rib=cloth?cuff*cos(24*a):0
      const fold=cloth?(1-cuff)*sin(5*a+k*1.65):0
      const nail=thumb?1-ease(.84,1.07,Math.hypot((k-4.53)/1.01,cos(a)/.61,1-sin(a))):0
      const ripple=.6*rib+3.7*fold+.56*nail
      const shade=cloth?.81+.14*rib+.14*fold:.58+.42*ease(5,93,p.x)
      colors.push(shade+.24*nail,shade+.37*nail,shade+.65*nail)
      weights.push(ease(3,rows.length-1,k))
      p.addScaledVector(w,(radius(3)+ripple)*cos(a)).addScaledVector(n,(radius(4)+ripple)*sin(a))
      return p.toArray()
    },1,1,true)
    tube.geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    if(!cloth)return
    tube.geometry.morphTargetsRelative=true
    tube.geometry.morphAttributes.position=[0,1,2].map(i=>
      new T.Float32BufferAttribute(weights.flatMap(s=>[0,1,2].map(j=>i===j?s:0)),3))
    tube.updateMorphTargets()
    tube.frustumCulled=false
    return tube
  }
  // Support the ribcage and pelvis from below. Fingers curl up on the
  // far side, leaving the forelegs and back legs free to hang.
  sweep([[142,-90,wrist,26,20],[108,-76,.74*wrist,31,21],
    [76,-65,.39*wrist,36,23],[44,-60,.13*wrist,40,21],[15,-59,0,39,15],[-3,-60,0,30,5]])
  for(let i=0;i<4;i++){
    const d=side*(i-1.5)*17,r=i===0?8:9,h=i===0?13:0
    sweep([[38,-56,d*.8,11,13],[7,-58,d,10,11],[-28,-55,d,9,10],
      [-50+h*.4,-40,d,r,9],[-55,-18-h,d,r,8],[-53,-10-h,d,5,5],[-51,-7-h,d,.2,.2]])
  }
  sweep([[99,-70,.65*wrist,19,17],[80,-45,side*18,18,17],
    [67,-22,side*6,14,14],[62,-10,-side*3,12,12],
    [61,1,-side*11,11,11],[59,10,-side*16,10,10],
    [57,16,-side*18,7,7],[55,19,-side*19,.1,.1]],false,true)
  const end=V(327,-231,wrist*2)
  const sleeve=sweep([[110,-77,.76*wrist,29,21],[113,-79,.79*wrist,37,28],
    [143,-94,wrist,38,29],[149,-97,wrist,37,29],[160,-103,1.1*wrist,48,37],
    [186,-118,1.23*wrist,49,40],[244,-159,1.61*wrist,55,46],[...end,63,51]],true)
  return (elbow,open)=>{
    hand.position.x=52*open
    hand.position.y=y-48*open
    elbow.sub(hand.position).sub(end).toArray(sleeve.morphTargetInfluences)
  }
}

export function cradle(life,world){
  // Create before lighting setup so the sleeves and skin use the same
  // moving light probes as the residents, including in reflections.
  // Visibility culls each resident as a whole. Hide the hands independently
  // inside that group when the lift is over.
  const carrier=group(life.root,'Visitor')
  const arms=group(carrier,'Cradling Poppy')
  arms.scale.setScalar(.001)
  const skin=new T.MeshStandardMaterial({color:0xb87d5c,vertexColors:true,roughness:.64})
  const knit=new T.MeshStandardMaterial({color:0x344059,vertexColors:true,roughness:.96})
  const hands=[1,-1].map(s=>support(arms,s,skin,knit))
  const point=V(),elbow=V(),cat=life.cat
  const height=cat.root.getObjectByName('Poppy').position.y
  const room=sight(world.blocks,.16),behind=sight(world.blocks,.075)
  const chest=V(),test=V(),back=V()
  // Pull back from a wall or closed door before Poppy reaches it. Check
  // both ends of the sweep so the eye can't slip through a wall behind us.
  function clearance(from,to,clear){
    if(clear(from,to))return 1
    let lo=0,hi=1
    for(let i=0;i<6;i++){
      const t=(lo+hi)/2
      if(clear(from,test.lerpVectors(from,to,t)))lo=t
      else hi=t
    }
    return lo
  }
  function hold(cam,walker){
    if(!cat.held)return
    const bob=walker.step*sin(walker.distance*4.75)
    const depth=.52
    const low=Math.min(.28,.44*depth/cam.projectionMatrix.elements[5])
    point.set(-.034+.007*bob,-low+.005*bob,-depth).applyMatrix4(cam.matrixWorld)
    point.y=Math.max(walker.y+.26,Math.min(cam.position.y+.08,point.y))
    chest.copy(cam.position);chest.y=point.y
    const roomLeft=clearance(chest,point,room)
    if(roomLeft<1){
      back.subVectors(chest,point).multiplyScalar(1-roomLeft)
      point.add(back)
      back.add(cam.position)
      cam.position.lerp(back,clearance(cam.position,back,behind))
      cam.updateMatrixWorld()
    }
    cat.hold(point,walker.yaw-1.04)
  }
  function update(cam){
    const weight=cat.carryWeight
    arms.visible=weight>.02
    if(!arms.visible)return
    carrier.position.copy(cat.root.position)
    carrier.position.y+=height
    carrier.rotation.y=cat.root.rotation.y
    carrier.updateMatrixWorld()
    const open=1-ease(.03,.37,weight)
    for(let i=0;i<2;i++){
      elbow.set(i?.285:-.285,-.445,.015).applyMatrix4(cam.matrixWorld)
      hands[i](arms.worldToLocal(elbow),open)
    }
  }
  return {hold,update}
}
