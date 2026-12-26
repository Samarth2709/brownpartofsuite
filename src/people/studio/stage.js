import * as T from 'three'
import {createMotion} from '../motion/index.js'

// The character, standing in the suite while the menu is open. It is the
// visitor's own figure in the room's own light, seen by the one camera there
// is. A slow dolly and a longer lens frame whichever part is being edited, so
// the background stays a real place and faces keep their proportions.
// Poppy's walk passes just in front of the toes.
export const place={x:3.96,y:0,z:2.44,look:-2.8,facing:.30,gaze:.05,far:2.6}

// Middle and height of each framing in metres, width it needs, how far the
// lens looks down. `h` is the crown, `e` the eyes.
const frames={
  whole:(h,e)=>[h*.51,h*1.13,.84,.05],
  body:(h,e)=>[h*.51,h*1.13,.84,.05],
  torso:(h,e)=>[h*.70,h*.62,.80,.04],
  legs:(h,e)=>[h*.27,h*.62,.70,.13],
  feet:(h,e)=>[.13,.50,.56,.42],
  head:(h,e)=>[e-.015,.50,.44,.02],
  photo:(h,e)=>[e-.055,.50,.40,.0],
  face:(h,e)=>[e-.035,.33,.27,.01]
}
const ease=(rate,dt)=>1-Math.exp(-rate*dt)

export function createStage({world,cam,crew,lighting,reduced,resize}){
  const pivot=new T.Group();pivot.name='Stage';pivot.userData.noBake=true
  const eye=new T.PerspectiveCamera();eye.rotation.order='YXZ'
  const stand={x:place.x,y:place.y,z:place.z,viewY:place.y,yaw:0,pitch:0,vx:0,vz:0,ax:0,az:0,ride:0,climb:0,eye:1.55,stride:{phase:0}}
  let on=false,motion=null,figure=null,frame='whole',turn=0,goal=0,snap=true
  let region={x:0,y:0,w:innerWidth,h:innerHeight},size=[innerWidth,innerHeight]
  const now={y:.9,d:place.far,pitch:.05,tall:2,x:0,up:0},want={...now}

  // Take the visitor's figure over from the walk, or a new one from the old.
  function adopt(){
    const next=crew.figure
    if(!on||next===figure)return
    const before=motion;figure=next
    pivot.add(figure.root)
    stand.eye=figure.eye.y;stand.x=place.x;stand.z=place.z
    eye.position.set(place.x,place.y+figure.eye.y,place.z)
    // The visitor looks along -Z at yaw 0.
    stand.yaw=place.look+place.facing;eye.rotation.set(0,stand.yaw,0)
    motion=createMotion(figure,{world,cam:eye,walker:stand,reduced},before??undefined)
    before?.dispose()
    figure.inside(false);motion.seen(true)
    // The body stays turned a little aside and the head comes round to the
    // person choosing.
    motion.update(0,{walking:true,crouch:0})
    stand.yaw=place.look+place.gaze
    smile()
    aim()
  }
  function smile(much=.2){for(const side of ['Left','Right'])figure.face.set('mouthSmile'+side,much)}
  // Where the camera should be for this framing and this free part of the page.
  function aim(){
    if(!figure)return
    const [y,tall,wide,pitch]=frames[frame](figure.height,figure.eye.y),[W,H]=size
    const scale=Math.min(region.h/tall,region.w/wide)
    want.y=place.y+y;want.pitch=pitch
    want.d=Math.min(place.far,Math.max(.95,tall*1.7+.25))
    want.tall=H/scale
    want.x=W/2-(region.x+region.w/2);want.up=H/2-(region.y+region.h/2)
  }
  function enter(){
    if(on||!crew?.figure)return
    on=true;snap=true;turn=goal=0;figure=null;motion=null
    world.scene.add(pivot);adopt()
    document.body.classList.add('staged')
  }
  function leave(){
    if(!on)return
    on=false
    document.body.classList.remove('staged')
    motion?.dispose();motion=null
    if(figure){world.scene.add(figure.root);figure.inside(true);crew.motion.seen(false);figure.root.visible=false}
    figure=null;pivot.removeFromParent()
    cam.clearViewOffset();resize()
  }
  function update(dt){
    adopt()
    const k=snap||reduced?1:ease(6.6,dt)
    for(const n in now)now[n]+=(want[n]-now[n])*k
    // The dolly settles by itself. A drag is followed almost at once.
    turn+=(goal-turn)*(snap||reduced?1:ease(14,dt));snap=false
    const s=Math.sin(turn),c=Math.cos(turn),{x,z}=place
    pivot.rotation.y=turn;pivot.position.set(x-(c*x+s*z),0,z-(-s*x+c*z))
    motion?.update(dt,{walking:true,crouch:0})
    const a=place.look+Math.PI,out=Math.cos(now.pitch)*now.d
    cam.position.set(x+Math.sin(a)*out,now.y+Math.sin(now.pitch)*now.d,z+Math.cos(a)*out)
    cam.rotation.set(-now.pitch,place.look+Math.PI,0,'YXZ')
    cam.fov=2*Math.atan(now.tall/2/now.d)*180/Math.PI
    const [W,H]=size;cam.aspect=W/H
    cam.setViewOffset(W,H,now.x,now.up,W,H)
    cam.updateMatrixWorld()
    lighting.visitor(eye.position,stand.yaw+turn,place.y)
  }
  return {enter,leave,update,
    get on(){return on},
    get frame(){return frame},place,
    get still(){return Object.keys(now).every(k=>Math.abs(now[k]-want[k])<1e-3)&&Math.abs(goal-turn)<1e-3},
    focus(name){frame=frames[name]?name:'whole';aim()},
    turn(by){goal+=by},
    face(angle=0){goal=angle+2*Math.PI*Math.round((goal-angle)/2/Math.PI)},
    // The part of the page the panels leave free, in page pixels.
    free(rect,page){region=rect;size=page;aim()},
    jump(){snap=true},
    // Somebody new turns to meet the visitor.
    arrive(){if(!reduced){turn=goal-.55}},
    // One picture with its own framing. Returns the way back.
    portrait(rect,page){
      const was={frame,region,size,turn,goal,snap,now:{...now}}
      frame='photo';region=rect;size=page;turn=goal=-.3;aim();Object.assign(now,want);smile(.5)
      return ()=>{smile();({frame,region,size,turn,goal,snap}=was);aim();Object.assign(now,was.now)}
    },
    refresh(){aim()}}
}
