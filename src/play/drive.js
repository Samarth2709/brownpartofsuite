// Sunbreak Drive runs entirely in the existing WebGL context. The TV samples
// the linear result just like any other screen, without a canvas readback.
import * as T from 'three'
import {driver,avenue,coast,gates,halfBlock,curb} from './drivePhysics.js'
import {city} from './driveCity.js'
import {cars} from './driveCar.js'

const {PI,sin,cos,min,max,abs,floor,hypot}=Math
const width=960,height=540
const aqua='#4cffdf',gold='#ffd851',white='#fff8ec',ink='#101330'
const clock=t=>floor(t/60)+':'+(t%60).toFixed(1).padStart(4,'0')

function dashboard(scene,car,camera){
  const canvas=document.createElement('canvas')
  canvas.width=width;canvas.height=height
  const c=canvas.getContext('2d')
  const map=new T.CanvasTexture(canvas)
  map.colorSpace=T.SRGBColorSpace
  map.generateMipmaps=false;map.minFilter=T.LinearFilter
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    uniforms:{image:{value:map}},transparent:true,depthWrite:false,depthTest:false,
    vertexShader:`
      varying vec2 v;
      void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}
    `,
    fragmentShader:`
      varying vec2 v;
      uniform sampler2D image;
      void main(){gl_FragColor=texture2D(image,v);}
    `
  }))
  quad.frustumCulled=false;quad.renderOrder=100
  scene.add(quad)
  function label(text,x,y,size,color=white,align='left'){
    c.fillStyle=color;c.font='italic 900 '+size+'px Helvetica Neue, Arial, sans-serif'
    c.textAlign=align;c.fillText(text,x,y)
  }
  function path(color,w,...points){
    c.beginPath()
    for(const [x,y] of points)c.lineTo(x,y)
    if(w){c.strokeStyle=color;c.lineWidth=w;c.stroke()}
    else{c.fillStyle=color;c.fill()}
  }
  function circle(x,y,r,color){
    c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,PI*2);c.fill()
  }
  const marker=new T.Vector3()
  function draw(){
    const gate=gates[car.gates],gx=gate.x-car.x,gz=gate.z-car.z
    c.clearRect(0,0,width,height)
    path(ink+'da',0,[0,16],[243,16],[229,56],[0,56])
    path(gold,0,[0,16],[9,16],[9,56],[0,56])
    label('SUNBREAK',20,45,23)
    label('DRIVE',155,45,22,aqua)
    path(ink+'da',0,[721,16],[960,16],[960,56],[707,56])
    label('⚑',729,45,24,gold)
    label((car.gates+1)+' / '+gates.length,759,45,23)
    label(clock(car.time),936,45,24,aqua,'right')
    if(car.lap)label('BEST  '+clock(car.best),931,81,18,ink,'right')

    // Bird's-eye route, next gate and vehicle heading in a north-up chart.
    c.save();c.translate(95,445)
    circle(0,0,75,white+'b8');circle(0,0,72,'#161830dc')
    const s=50/coast
    for(let i=-3;i<=3;i++){
      const a=i*avenue*s
      path('#adb6d06b',3.6,[a,-52],[a,52]);path('#adb6d06b',3.6,[-52,a],[52,a])
    }
    const route=[]
    for(let i=0;i<=gates.length;i++){
      const g=gates[i%gates.length],prev=gates[(i+gates.length-1)%gates.length]
      if(g.eastWest!==prev.eastWest)route.push(g.eastWest?[prev.x*s,g.z*s]:[g.x*s,prev.z*s])
      route.push([g.x*s,g.z*s])
    }
    path(aqua+'b5',3,...route)
    circle(gate.x*s,gate.z*s,6,gold)
    c.translate(car.x*s,car.z*s);c.rotate(car.angle)
    path(ink,0,[0,-13],[9,10],[0,6],[-9,10])
    path(white,0,[0,-10],[7,8],[0,5],[-7,8])
    c.restore()

    const kph=Math.round(abs(car.speed)*3.6)
    path(ink+'d9',0,[758,429],[960,429],[960,519],[729,519])
    label(String(kph).padStart(3,'0'),871,486,62,white,'right')
    label('KM/H',880,484,20,gold)
    label(car.speed<-.1?'R':kph<1?'N':min(6,1+floor(kph/33)),905,460,24,aqua,'center')
    for(let i=0;i<17;i++){
      const x=759+i*10.3
      path(i/17<car.boost?aqua:'#484864',0,[x,497],[x+8,497],[x+5,507],[x-3,507])
    }

    const distance=hypot(gx,gz)
    marker.set(gate.x,9,gate.z).project(camera)
    const behind=marker.z>1
    const x=behind?(marker.x<0?895:65):max(65,min(895,(marker.x+1)*width/2))
    const y=behind?206:max(108,min(250,(1-marker.y)*height/2-28))
    c.save();c.translate(x,y)
    c.shadowColor=ink;c.shadowBlur=4
    const direction=behind||abs(marker.x)>.87?(x>480?'▶':'◀'):'▼'
    label(direction,0,12,24,gold,'center')
    label(Math.round(distance)+' m',0,-14,21,white,'center')
    c.restore()
    if(car.flash>.1){
      const lap=car.gates===0
      c.globalAlpha=min(1,car.flash*2.4)
      path(ink+'e8',0,[355,30],[618,30],[603,67],[340,67])
      label(lap?'LAP '+car.lap+'    '+clock(car.last):'CHECKPOINT   '+car.gates,480,57,22,aqua,'center')
      c.globalAlpha=1
    }
    map.needsUpdate=true
  }
  return {draw,dispose(){map.dispose()}}
}

function checkpoint(scene){
  const frame=new T.Group()
  scene.add(frame)
  const yellow=new T.MeshBasicMaterial({color:gold}),teal=new T.MeshBasicMaterial({color:aqua})
  const base=new T.MeshBasicMaterial({color:ink})
  function bar(mat,x,y,w,h,d){
    const mesh=new T.Mesh(new T.BoxGeometry(w,h,d),mat)
    mesh.position.set(x,y,0);frame.add(mesh)
    return mesh
  }
  for(const side of [-1,1]){
    bar(yellow,side*curb,3.5,.45,7,.6)
    bar(base,side*curb,1,.62,2,.72)
    bar(teal,side*(curb-1),7.8,.52,3,.6).rotation.z=side*.85
  }
  bar(teal,0,8.78,16,.37,.56)
  bar(yellow,0,.028,curb*2,.022,.5)
  return function place(index){
    const g=gates[index]
    frame.position.set(g.x,0,g.z);frame.rotation.y=g.eastWest?PI/2:0
  }
}

function follow(camera,car,dt){
  const a=car.angle+T.MathUtils.clamp(car.slip*.018,-.27,.27)
  const x=sin(a),z=-cos(a)
  // Shorten the boom before it crosses a building, particularly in reverse.
  let distance=7.15
  for(let i=1;i<distance;i+=.45){
    const bx=car.x-x*i,bz=car.z-z*i
    if(abs(bx)>coast||abs(bz)>coast)continue
    if(abs(bx-Math.round(bx/avenue)*avenue)>avenue/2-halfBlock-.5&&
       abs(bz-Math.round(bz/avenue)*avenue)>avenue/2-halfBlock-.5){
      distance=i-.5
      break
    }
  }
  if(car.camera||distance<3.6){
    camera.position.set(car.x+sin(car.angle)*.73,1.31,car.z-cos(car.angle)*.73)
    camera.rotation.set(-.117,-car.angle,0,'YXZ')
  }else{
    camera.position.set(car.x-x*distance,3.05,car.z-z*distance)
    camera.rotation.set(-Math.atan(1.51/distance),-a,car.steer*.021,'YXZ')
  }
  const fov=51+min(10,abs(car.speed)*.18)+(car.boosting?5:0)
  camera.fov+=(fov-camera.fov)*(dt?1-Math.exp(-6*dt):1)
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld()
}

export function createDrive(renderer){
  const target=new T.WebGLRenderTarget(width,height,{samples:2})
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(51,width/height,.075,2200)
  const game=driver(),{state}=game
  const town=city(scene),vehicles=cars(scene,state),gate=checkpoint(scene)
  const hud=dashboard(scene,state,camera)
  let pending=0
  function update(dt,keys){
    game.update(dt,keys)
    town.update(dt);vehicles();gate(state.gates);follow(camera,state,dt)
    pending-=dt
    if(pending<=0||!dt||keys.has('KeyR')){
      hud.draw();pending=1/30
    }
    const previous=renderer.getRenderTarget(),face=renderer.getActiveCubeFace(),mip=renderer.getActiveMipmapLevel()
    try{
      renderer.setRenderTarget(target)
      renderer.render(scene,camera)
    }finally{
      renderer.setRenderTarget(previous,face,mip)
    }
  }
  function dispose(){
    const resources=new Set()
    scene.traverse(mesh=>{
      if(mesh.isInstancedMesh)mesh.dispose()
      if(mesh.isMesh){resources.add(mesh.geometry);resources.add(mesh.material)}
    })
    for(const resource of resources)resource.dispose()
    town.dispose();hud.dispose();target.dispose()
  }
  return {texture:target.texture,state,update,reset:game.reset,dispose}
}
