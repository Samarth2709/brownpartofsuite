// Small pictures of everything that can be worn, for the character editor.
// Opened by pictures.py on the dev server. Never part of the page itself.
import * as T from 'three'
import {createFigure,ease} from '/src/people/figure.js'
import {clean,slotOf} from '/src/people/spec.js'
import {starting,wardrobe} from '/src/people/catalog.js'
import {loaded} from '/src/people/look/index.js'
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js'

const size=144,big=4*size,renderer=new T.WebGLRenderer({canvas:document.getElementById('c'),antialias:true,preserveDrawingBuffer:true})
renderer.setSize(big,big);renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.12
renderer.shadowMap.enabled=true
const scene=new T.Scene();scene.background=new T.Color(0x555752)
scene.environment=new T.PMREMGenerator(renderer).fromScene(new RoomEnvironment(),.04).texture;scene.environmentIntensity=.62
const sun=new T.DirectionalLight(0xfff2e2,2.3);sun.position.set(1.4,3,2.4);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);sun.shadow.normalBias=.004
Object.assign(sun.shadow.camera,{left:-1.2,right:1.2,top:2.1,bottom:-1.2});scene.add(sun)
const rim=new T.DirectionalLight(0xdfe8ff,1.5);rim.position.set(-2,2.2,-2);scene.add(rim)

// What is in the picture: middle and size in metres, the turn, and the parts.
const views={
  top:f=>[f.height*.695,.80,.32,['top']],bottom:(f,id)=>id==='shorts'?[f.height*.44,.62,.32,['bottom']]:[f.height*.305,1.12,.32,['bottom']],shoes:()=>[.055,.40,.95,['shoes']],outfit:f=>[f.height*.44,1.52,.3,['outfit']],
  hair:f=>[f.eye.y-.012,.40,.55],hat:f=>[f.eye.y+.02,.35,.5],headphones:f=>[f.eye.y+.012,.34,.6],glasses:f=>[f.eye.y,.21,.35],
  beard:f=>[f.eye.y-.082,.20,.45],brows:f=>[f.eye.y+.012,.115,.18]
}
const slim=/-fit|-slim|leggings|bob|long-0|ponytail|bun|braid|afro/
window.shoot=async id=>{
  const slot=slotOf(id),woman=slim.test(id),face=!['top','bottom','shoes','outfit'].includes(slot)
  const wear=[{id:'lashes-01'},{id:'brows-01'},{id:woman?'tee-fit':'tee',tint:0x8b8d8a},{id:'jeans',tint:0x55585c},{id:'sneakers'}]
  if(!face||slot==='hat')wear.push({id:'hair-buzz'})
  if(slot==='glasses'||slot==='headphones'||slot==='brows'||slot==='beard')wear.push({id:'hair-short-04'})
  const tint=slot==='hair'||slot==='beard'||slot==='brows'?null:{tee:0xe9e4d8,'tee-fit':0xe9e4d8,longsleeve:0xd8cfbd,polo:0xd8cfbd,sneakers:0xefece4,leggings:0x4a4d52,joggers:0x5b6066}[id]??starting[id]
  const spec=clean({id:'pic',name:'x',body:{gender:woman?.1:.85,age:.08,height:.55,ancestry:{african:.3,asian:.3,caucasian:.4}},shape:{'head-oval':.4,'eyebrows-angle-up':.3},
    skin:{tone:0xb98a6a},eyes:{colour:0x4a2c18},hair:{colour:0x4a3020},wear:[...wear.filter(w=>slotOf(w.id)!==slot),{id,tint}]})
  // Nothing is under anything else here, so keep the parts usually hidden.
  for(const w of spec.wear)w.whole=true
  const f=await createFigure(spec);scene.add(f.root)
  for(const m of Object.values(f.parts))m.castShadow=m.receiveShadow=true
  const pause=()=>new Promise(r=>setTimeout(r,30));while(!loaded().every(t=>!t.name.endsWith('webp')||t.image?.width))await pause()
  for(const k in ease)f.bones[k].rotation.set(...ease[k]);f.twist();f.root.updateMatrixWorld(true)
  const [y,tall,yaw,only]=views[slot](f,id)
  if(only)for(const [k,m] of Object.entries(f.parts))m.visible=only.includes(k)
  const cam=new T.PerspectiveCamera(18,1,.05,30),d=tall/2/Math.tan(9*Math.PI/180),pitch=slot==='shoes'?.38:.06
  const z=face?.05:0
  cam.position.set(d*Math.sin(yaw)*Math.cos(pitch),y+d*Math.sin(pitch),z+d*Math.cos(yaw)*Math.cos(pitch));cam.lookAt(0,y,z)
  renderer.render(scene,cam)
  const c=document.createElement('canvas');c.width=c.height=size
  const g=c.getContext('2d');g.imageSmoothingQuality='high';g.drawImage(renderer.domElement,0,0,size,size)
  f.dispose()
  return c.toDataURL('image/webp',.84)
}
window.ids=Object.entries(wardrobe).filter(([k])=>k!=='lashes').flatMap(([,l])=>l.map(([id])=>id)).filter(Boolean)
document.documentElement.dataset.ready='true'
