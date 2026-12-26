// Hands drawn on their own, for when the visitor has no body to lend theirs.
// Everything in this pass is in the pad's coordinate system. The local +Z
// axis runs toward the player, +Y out of the face buttons. Hand dimensions
// below are millimetres, converted at the common grip.
import * as T from 'three'
import {group} from '../kit.js'
import {sheet,tau} from '../common/forms.js'
import {pad} from '../detail/gamepad.js'

const {sin,cos,abs,exp}=Math
const ease=(x,a,b)=>T.MathUtils.smoothstep(x,a,b)
const bell=x=>exp(-x*x)

// Interpolate palm width and section orientation independently of the
// centreline so the broad thumb web can fold into the space below the stick.
function profile(rows,t){
  const j=Math.min(rows.length-2,Math.floor(t)),f=t-j
  const a=rows[Math.max(0,j-1)],b=rows[j],c=rows[j+1],d=rows[Math.min(rows.length-1,j+2)]
  return b.map((v,k)=>v+(c[k]-v)*f*f*(3-2*f)+.5*f*(1-f)*((c[k]-a[k])*(1-f)-(d[k]-v)*f))
}

// Cross-sections from the cuff to the web, then up the metacarpal to the
// two thumb joints. The right thumb covers the buttons, the left the stick.
//     x   y   z   height width  yaw   rise
const palm=[
  [156,  5,107, 26, 33, .95,.19],
  [127, 10, 78, 22, 31, .89,.26],
  [111, 13, 59, 23, 34, .84,.33],
  [101, 16, 44, 24, 38, .75,.48],
  [ 94, 24, 34, 21, 35, .58,.65],
  [ 86, 34, 28, 17, 26, .49,.71],
  [ 76, 43, 24, 14, 19, .43,.67]
]
const stick=[
  [ 65, 51, 21,12.5,14.5, .43,.57],
  [ 54, 57, 17,12,12, .42,.44],
  [ 45, 61, 13,10,10.7, .44,.3],
  [ 39, 64, 10,10.5,11.3, .46,.2],
  [ 34, 65,  8,9.8,10.8, .46,.09],
  [ 27, 65,  5,9.5,10.6, .47,-.05],
  [ 21, 64,  2,8.6,9.4, .47,-.17],
  [ 17, 63,  0,6,7, .47,-.17],
  [ 15, 63, -1,.2,.2, .47,-.17]
]
const buttons=[
  [ 69, 50, 17,12.5,14.5, .81,.55],
  [ 64, 55, 11,12,12, 1.04,.4],
  [ 60, 58, 4,10,10.7, 1.12,.18],
  [ 57, 59,-2,10.5,11.3, 1.19,.02],
  [ 55, 59,-6,9.8,10.8, 1.2,-.19],
  [ 53, 58,-12,9.8,10.6, 1.21,-.27],
  [ 51, 56,-18,8.6,9.4, 1.22,-.29],
  [ 50, 55,-22,6,7, 1.22,-.29],
  [ 49, 54,-24,.2,.2, 1.22,-.29]
]
const trigger=[
  [100,21,22,14,13,1.75,.51],
  [ 97,30, 3,12,12,1.48,.28],
  [ 93,34,-14,10,11,1.32,.03],
  [ 87,34,-32,10,10,1.04,-.18],
  [ 81,32,-43,10,10,.68,-.27],
  [ 70,27,-50,9,9,.4,-.37],
  [ 59,22,-54,9,9,.22,-.43],
  [ 50,19,-55,8,8,.06,-.31],
  [ 44,18,-55,.2,.2,.06,-.13]
]

function hand(parent,side,skin,knit){
  const g=group(parent,'Grip')
  g.scale.x=side
  // The cuticle follows the distal segment through each movement. Surface
  // colour and relief share the same curved boundary at its free edge.
  function digit(rows,thumb=false){
    const color=[],weights=[],last=rows.length-1
    const body=sheet(g,skin,thumb?40:20,last*(thumb?5:3),(u,v)=>{
      const t=v*last,angle=tau*u
      const [x,y,z,h,w,yaw,rise]=profile(rows,t)
      const nailAngle=angle+(side<0?.42:.16)
      const ds=t-12.24
      const edge=thumb?Math.hypot(ds/1.34,sin(nailAngle)/.69,1-cos(nailAngle)):10
      const plate=1-ease(edge,.92,1.09),tip=plate*ease(ds,.92,1.17)
      const fold=thumb?bell((t-10+.21*cos(3*angle))/.14)+.46*bell((t-9.7)/.12):0
      const ridge=bell((edge-1.1)/.1)
      const top=h*cos(angle)+.52*plate-.34*fold-.25*ridge
      const across=w*sin(angle)
      const a=top*sin(rise)
      const X=x+a*cos(yaw)+across*sin(yaw),Y=y+top*cos(rise),Z=z+a*sin(yaw)-across*cos(yaw)
      const warmth=thumb?bell((t-10)/.94)+.63*bell((t-5)/1.25):bell((t-4)/1.21)
      const shade=(.56+.44*ease(Y,1,45))*(1-.16*fold-.24*ridge)
        *(1-.42*bell((X-76)/12)*bell((Y-27)/14))*(1-.36*bell((X+Z-180)/10))
        *(1+.019*sin(X*.54+Y*.72)*sin(Z*.37-X*.4))
      color.push((.46+.046*warmth+.145*plate+.09*tip)*shade,
        (.211-.021*warmth+.096*plate+.15*tip)*shade,
        (.111-.005*warmth+.114*plate+.14*tip)*shade)
      weights.push(thumb?ease(t,5,12):ease(t,2,7))
      return [X,Y,Z]
    },1,1,true)
    const geo=body.geometry
    geo.setAttribute('color',new T.Float32BufferAttribute(color,3))
    if(!thumb&&rows!==trigger)return
    // Apply weighted displacements on the GPU. The palm stays planted
    // while the fingertip tracks the rubber cap or compresses the trigger.
    geo.morphTargetsRelative=true
    geo.morphAttributes.position=(thumb?[[side*6,0,0],[0,0,6],[0,-2,0]]:[[0,1.2,3]])
      .map(axis=>new T.Float32BufferAttribute(weights.flatMap(w=>axis.map(value=>value*w)),3))
    body.updateMorphTargets()
    return body.morphTargetInfluences
  }
  const thumb=digit(palm.concat(side<0?stick:buttons),true)
  const index=digit(trigger)
  // The remaining fingers hook under the grip. The little finger rests
  // lower at the end of the shell.
  for(let i=0;i<3;i++){
    const z=6+18*i
    digit([
      [103,15,28+8*i,13,12,1,-.84],
      [ 93, 7,z,11,11,.84,-.82],
      [ 81,-4,z-7,10,10,.32,-.59],
      [ 68,-7,z-8,10,9,.02,.08],
      [ 56,-3,z-6,9,8,-.2,.57],
      [ 51, 2,z-5,7,7,-.28,.7],
      [ 49, 6,z-5,.2,.2,-.28,.7]
    ])
  }

  // Ribbed cuff with a rolled edge, flaring into a gathered sleeve.
  const hem=[[0,23,30],[1,28,35],[4,29,37],[8,28,36],[25,29,37],
    [34,30,38],[37,29,37],[39,28,36],[44,35,44],[53,41,52],[70,37,51],
    [96,42,54],[140,46,58],[205,51,63]]
  const colors=[],extend=[[],[],[]]
  const sleeve=sheet(g,knit,96,24,(u,v)=>{
    const [d,h,w]=profile(hem,v*(hem.length-1)),a=-tau*u
    const rib=(1-ease(d,36,40))*(.5+.5*cos(24*a))
    const fold=ease(d,39,58)*sin(6*a+d*.084)
    const r=.6*rib+3.7*fold
    const k=(.58+.42*rib+.19*fold)*(1-.41*bell((d-39)/2.9))
    colors.push(k,k,k)
    const along=d+3*sin(a-.6)
    const drop=.47*Math.max(0,d-70)
    // From the fixed cuff to the elbow. The arm follows the visitor's
    // body while the wrist turns with the controller during pickup.
    const weight=Math.pow(Math.max(0,(d-39)/166),1.25)
    for(let i=0;i<3;i++)extend[i].push(i===0?weight:0,i===1?weight:0,i===2?weight:0)
    return [116+.72*along+.74*(w+r)*sin(a),13-.13*d-drop+(h+r)*cos(a),64+.69*along-.67*(w+r)*sin(a)]
  },1,1,true)
  sleeve.geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  sleeve.geometry.morphTargetsRelative=true
  sleeve.geometry.morphAttributes.position=extend.map(values=>new T.Float32BufferAttribute(values,3))
  sleeve.updateMorphTargets()
  sleeve.frustumCulled=false
  const elbow=new T.Vector3(),end=new T.Vector3(264,-77,205)
  return {thumb,index,
    // Come up from below the view, then close onto the shell from outside.
    reach(t,close,grip,inverse){
      const far=1-ease(close,0,.86),open=1-ease(close,.5,1)
      g.position.set(side*.05,-.36,.2).multiplyScalar(1000*far).applyQuaternion(inverse)
      g.position.x+=46*side*open
      g.position.y+=9*open
      g.position.z+=27*open
      if(t===1&&close===1){sleeve.morphTargetInfluences.fill(0);return}
      elbow.set(side*.29,-.35,.27).sub(grip.position).applyQuaternion(inverse)
      elbow.multiplyScalar(1000).sub(g.position)
      elbow.x*=side
      elbow.sub(end).multiplyScalar(1-ease(t,.55,1)).toArray(sleeve.morphTargetInfluences)
    }}
}

// The original meshes also furnish the lounge. Work on independent copies
// so moving the left stick cannot move the controllers still on the sofa.
export function heldPad(parent){
  const controller=pad(parent,0,0,0,0)
  const sticks=[]
  for(const part of controller.children){
    const geo=part.geometry=part.geometry.clone()
    const material=part.material=part.material.clone()
    const p=geo.attributes.position,colors=[],movement=[]
    let moving=false
    for(let i=0;i<p.count;i++){
      const x=p.getX(i)*1000,y=p.getY(i)*1000,z=p.getZ(i)*1000
      const stick=Math.hypot(abs(x)-23.6,z-4)
      const weight=x<0&&stick<10.5?ease(y,42,54):0
      if(weight)moving=true
      movement.push(weight*.006,0,0)
      // Soft contact around the thumb pads, grip and rubber sockets.
      const thumb=x<0?bell((z-15-.42*(abs(x)-50))/16)*ease(-x,14,29)
        :bell((x-56-.57*(z+9))/16)*ease(z,-32,-12)
      const shadow=(1-.67*thumb)*(1-.5*ease(abs(x),58,79))*
        (1-.55*bell((stick-11)/5)*(1-ease(y,42,51)))
      colors.push(shadow,shadow,shadow)
    }
    geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    material.vertexColors=true
    if(moving){
      geo.morphTargetsRelative=true
      geo.morphAttributes.position=[new T.Float32BufferAttribute(movement,3)]
      part.updateMorphTargets()
      sticks.push(part.morphTargetInfluences)
    }
  }
  return sticks
}

// Keys and buttons as thumbs and fingers feel them, eased from 0 to 1.
export function createInputs(){
  const now={steer:0,gas:0,brake:0,slide:0,boost:0}
  return {now,
    settle(){for(const k in now)now[k]=0},
    update(dt,keys){
      const down=(a,b)=>Number(keys.has(a)||keys.has(b))
      const damp=(k,target,rate=17)=>{now[k]=T.MathUtils.damp(now[k],target,rate,dt)}
      damp('steer',down('KeyD','ArrowRight')-down('KeyA','ArrowLeft'))
      damp('gas',down('KeyW','ArrowUp'))
      damp('brake',down('KeyS','ArrowDown'))
      damp('slide',Number(keys.has('Space')),26)
      damp('boost',down('ShiftLeft','ShiftRight'),23)
      return now
    }}
}

export function createHands(){
  const scene=new T.Scene()
  const camera=new T.PerspectiveCamera(49,1,.025,6)
  camera.position.z=.55
  const grip=group(scene,'Controller in hand')
  const sticks=heldPad(grip)
  const shell=grip.children[0].children
  const model=group(grip,'Hands and sleeves')
  model.scale.setScalar(.001)
  const skin=new T.MeshStandardMaterial({vertexColors:true,roughness:.63})
  const knit=new T.MeshStandardMaterial({color:0x344059,vertexColors:true,roughness:.96})
  const left=hand(model,-1,skin,knit),right=hand(model,1,skin,knit)
  const strip=new T.MeshBasicMaterial({color:0x6ccfff,toneMapped:false})
  const led=new T.BoxGeometry(1.25,.8,27)
  for(const s of [-1,1]){
    const light=new T.Mesh(led,strip)
    light.position.set(s*31.4,46.25,-27)
    light.rotation.set(.065,-.12*s,0)
    model.add(light)
  }

  const lamp=new T.DirectionalLight(0xffe5cd,1.9)
  lamp.position.set(-.69,1,.26)
  const screen=new T.DirectionalLight(0xbadfff,1.45)
  screen.position.set(.3,.75,-1)
  scene.add(lamp,screen,new T.HemisphereLight(0xf1f5ff,0xecd1c2,1.03))

  // Match the pad's pose in the walking camera for the first frame. Both
  // cameras then move independently as the visitor settles into the sofa.
  const start=new T.Vector3(),rotation=new T.Quaternion(),target=new T.Quaternion(),inverse=new T.Quaternion()
  const pose=new T.Matrix4(),scale=new T.Vector3()
  const inputs=createInputs()
  let lens=0,near=false,progress=0,view=0,aspect=0,time=0
  // Hold the pad's place in the room while the eye moves over it.
  function follow(eye,object){
    object.updateWorldMatrix(true,false)
    eye.updateMatrixWorld()
    pose.multiplyMatrices(eye.matrixWorldInverse,object.matrixWorld)
    pose.decompose(start,rotation,scale)
    lens=1/eye.projectionMatrix.elements[5]
    start.z+=camera.position.z
  }
  return {
    follow,
    get near(){return near},
    // Decide whether the hand can be seen meeting the pad from this eye.
    reach(eye,object){
      follow(eye,object)
      const z=start.z-camera.position.z
      const projected=start.clone().setZ(z).applyMatrix4(eye.projectionMatrix)
      near=z<-.35&&abs(projected.x)<1.1&&abs(projected.y)<1.17
    },
    settle(){inputs.settle()},
    // `close` brings the fingers to the shell. `resting` leaves the real pad
    // in view and only uses this copy to hide the fingers behind it.
    render(renderer,dt=0,keys,amount,ratio,close=1,resting=false){
      if(near?close<=0:amount<=0)return
      const take=near?amount:1
      for(const part of shell){
        part.material.colorWrite=!resting
        part.renderOrder=resting?-1:0
      }
      if(ratio!==aspect||progress!==take||view!==lens){
        aspect=ratio
        progress=take
        view=lens
        // Offset the lens instead of rotating the arms away from the
        // camera. Widen it on narrow displays to keep both hands in shot.
        camera.fov=2*Math.atan(T.MathUtils.lerp(lens,.456*Math.max(1,.78/aspect),take))*180/Math.PI
        camera.setViewOffset(aspect,1,0,-.429*take,aspect,1)
      }
      time+=dt
      const {steer,gas,brake,slide,boost}=inputs.update(dt,keys)
      left.thumb[0]=steer
      for(const stick of sticks)stick[0]=steer
      left.thumb[1]=.24*(brake-gas)
      left.index[0]=brake
      right.index[0]=gas
      right.thumb[0]=boost-.17*slide
      right.thumb[1]=.8*slide-.85*boost
      right.thumb[2]=slide+.48*boost
      const lift=near?0:1-amount
      grip.position.set(.018*lift+.003*steer+.0011*sin(time*1.2),-.153*lift+.0015*sin(time*1.9),-.06*lift)
      grip.rotation.set(.737-.37*lift+.032*(gas-brake)+.012*sin(time*1.45),
        -.24*lift-.07*steer,.17*lift-.099*steer+.005*sin(time*1.38),'ZXY')
      if(take<1){
        grip.position.lerp(start,1-take)
        target.copy(grip.quaternion)
        grip.quaternion.slerpQuaternions(rotation,target,take)
      }
      inverse.copy(grip.quaternion).invert()
      left.reach(take,near?close:1,grip,inverse)
      right.reach(take,near?close:1,grip,inverse)
      strip.color.setHex(boost>.45?0x9dffbb:slide>.45?0xffac63:0x6ccfff)
      const clear=renderer.autoClear
      renderer.autoClear=false
      try{
        renderer.clearDepth()
        renderer.render(scene,camera)
      }finally{
        renderer.autoClear=clear
      }
    },
    dispose(){
      // Maps still belong to the lounge. Dispose only the private copies.
      const resources=new Set()
      grip.traverse(o=>{if(o.isMesh){resources.add(o.geometry);resources.add(o.material)}})
      for(const item of resources)item.dispose()
    }
  }
}
