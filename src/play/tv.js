import * as T from 'three'
import {broadcast,trailers} from './broadcast.js'
import {createHands} from './hands.js'
import {createDrive} from './drive.js'
import {motor} from './motor.js'
import {screenSurface} from './display.js'
import {contact} from './seating.js'
import {Seat} from './seat.js'
import {createLap} from './lap.js'

const $=id=>document.getElementById(id)
const smooth=T.MathUtils.smoothstep
const empty=new Set()

// Only offer a controller from the common room, in front of the TV. Looking
// directly at a pad takes priority over aiming roughly at the screen.
export function controllerTarget(camera,center,pads){
  const p=camera.position
  if(!pads.length||p.y<1.35||p.y>1.76||p.z<2.32||p.z>5.42||p.x<2.65||p.x>center.x)return null
  const aim=camera.getWorldDirection(new T.Vector3()),to=new T.Vector3()
  let closest=null,best=.86
  for(const pad of pads){
    to.subVectors(pad.point,p)
    const dot=aim.dot(to.normalize())
    if(dot>best&&Math.hypot(pad.point.x-p.x,pad.point.z-p.z)<1.42){
      best=dot;closest=pad
    }
  }
  if(closest)return closest
  to.subVectors(center,p)
  return to.length()<2.95&&aim.dot(to.normalize())>.8
    ?pads.reduce((a,b)=>p.distanceToSquared(a.point)<p.distanceToSquared(b.point)?a:b):null
}

export function gamepadInput(pad,keys){
  const button=i=>pad.buttons[i]?.pressed
  const x=pad.axes[0]||0
  if(x<-.23||button(14))keys.add('KeyA')
  if(x>.23||button(15))keys.add('KeyD')
  if(button(7)||button(12))keys.add('KeyW')
  if(button(6)||button(13))keys.add('KeyS')
  if(button(0))keys.add('Space')
  if(button(2))keys.add('ShiftLeft')
  if(button(3))keys.add('KeyC')
  if(button(8))keys.add('KeyR')
}

export function suiteTV({world,renderer,cam,keys,reduced,onLeave,stand,walker=null,light=null,body=()=>null}){
  const panel=world.mirrors.find(m=>m.userData.mirror==='tv')
  const center=panel.getWorldPosition(new T.Vector3()),pads=[]
  world.scene.traverse(node=>{
    if(node.name==='Game controller')pads.push({node,point:node.getWorldPosition(new T.Vector3())})
  })
  const ui=$('tv'),inputs=ui.querySelectorAll('[data-input]')
  const display=screenSurface(panel),{show}=display
  const seat=new Seat({world,cam,walker,center,pads}),{stance}=seat
  const facing=new T.Quaternion(),angle=new T.Euler(0,-Math.PI/2,0,'YXZ')
  const held=new Set(),touch=new Set(),taps=new Set()
  let selected=null,elapsed=0,mode=null,drive,hands,lap,sound,card
  // Between the first reach and the seat, and on the way back up.
  let move=null,grasped=false,leaving=false
  let clip=0,paused=false,muted=false,blurred=false,suspended=false

  function notice(title,caption){
    if(!card){
      const canvas=document.createElement('canvas')
      canvas.width=960;canvas.height=540
      card=new T.CanvasTexture(canvas)
      card.colorSpace=T.SRGBColorSpace
    }
    const c=card.image.getContext('2d')
    const g=c.createLinearGradient(0,0,960,540)
    g.addColorStop(0,'#113443');g.addColorStop(1,'#130d23')
    c.fillStyle=g;c.fillRect(0,0,960,540)
    c.textAlign='center';c.fillStyle='#8ee0df';c.font='600 22px "Avenir Next",sans-serif'
    c.fillText('H206    /    '+(mode==='live'?'LIVE INPUT':'GTA TV'),480,194)
    c.fillStyle='#fff8e5';c.font='bold 48px "Avenir Next",sans-serif'
    c.fillText(title,480,279,890)
    c.fillStyle='#e8eef1';c.font='26px "Avenir Next",sans-serif'
    c.fillText(caption,480,338,875)
    card.needsUpdate=true
    show(card)
  }
  const feed=broadcast({show,notice,ended:()=>stepClip(1)})
  function audio(){
    sound?.enable(!muted&&!blurred&&!suspended&&mode==='drive')
    feed.mute(muted)
    feed.pause(paused||suspended)
    $('sound').setAttribute('aria-pressed',String(!muted))
    $('playback').textContent=paused?'Play':'Pause'
  }
  function silence(){muted=!muted;audio()}
  function toggle(){
    if(!feed.video){stepClip(0);return}
    paused=!paused;audio()
  }
  function stepClip(delta){
    clip=(clip+trailers.length+delta)%trailers.length
    $('clip-title').textContent=trailers[clip].title+'  ·  '+(clip+1)+' / '+trailers.length
    paused=false
    feed.tune(clip)
    audio()
  }
  function clear(){
    keys.clear();touch.clear();taps.clear();held.clear()
  }
  function select(input){
    clear()
    mode=ui.dataset.mode=input
    for(const button of inputs){
      const active=button.dataset.input===input
      button.setAttribute('aria-pressed',String(active))
      $(button.dataset.input+'-help').hidden=!active
    }
    paused=false
    if(input==='clips')stepClip(0)
    else{
      feed.stop()
      audio()
      if(input==='drive'){
        drive??=createDrive(renderer)
        show(drive.texture)
      }else feed.live()
    }
  }
  function listen(){sound??=motor()}
  function build(){
    if(body()){
      lap??=createLap({scene:world.scene,light})
      stance.lap=lap
    }else hands??=createHands()
    drive??=createDrive(renderer)
  }
  function pickup(target){
    if(!target||selected)return
    build()
    selected=seat.begin(target,body()?.perch)
    move=seat.move
    elapsed=reduced?9+seat.wait:0
    leaving=grasped=false
    if(lap){
      lap.inputs.settle()
      lap.lie(selected.node)
    }else{
      hands.settle()
      hands.reach(cam,selected.node)
    }
    blurred=suspended=false
    clear()
    if(reduced)grasp()
  }
  // The room's controller changes hands under the fingers, once they close.
  function grasp(){
    grasped=true
    selected.node.visible=false
    if(lap)lap.node.visible=true
    seat.settle()
    listen()
    ui.hidden=false
    if(mode===null)select('drive')
    else audio()
  }
  // The controller owns the seated view and input, never the TV signal.
  // Stand in one movement and leave it where it was. Menus and saved views
  // interrupt the movement and need the walking camera straight away.
  function putDown(now=true){
    if(!selected||leaving&&!now)return
    if(!leaving){
      clear()
      ui.hidden=true
    }
    if(!now&&!reduced){
      leaving=true;elapsed=0
      seat.leave(stand)
      hands?.reach(cam,selected.node)
      rise(0)
      return
    }
    selected.node.visible=true
    if(lap)lap.node.visible=false
    selected=move=null
    leaving=grasped=false
    cam.zoom=1
    stand()
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
  }
  function powerOff(){
    feed.stop()
    sound?.enable(false)
    show(null)
    mode=null
  }
  function switchOff(){
    powerOff()
    onLeave()
  }
  function key(code,repeat){
    if(repeat||leaving)return
    switch(code){
      case 'Escape':case 'KeyE':case 'KeyF':onLeave();break
      case 'Digit0':switchOff();break
      case 'Digit1':select('drive');break
      case 'Digit2':select('clips');break
      case 'Digit3':select('live');break
      case 'KeyM':silence();break
      case 'ArrowLeft':if(mode==='clips')stepClip(-1);break
      case 'ArrowRight':if(mode==='clips')stepClip(1);break
      case 'Space':if(mode==='clips')toggle();break
      // A press and release can both land between two animation frames.
      case 'KeyC':case 'KeyR':if(mode==='drive')taps.add(code);break
    }
  }
  for(const button of inputs)button.onclick=()=>select(button.dataset.input)
  $('stand').onclick=onLeave
  $('tv-power').onclick=switchOff
  $('prev').onclick=()=>stepClip(-1)
  $('next').onclick=()=>stepClip(1)
  $('sound').onclick=silence
  $('playback').onclick=toggle
  for(const button of ui.querySelectorAll('[data-key]')){
    button.onpointerdown=e=>{
      button.setPointerCapture(e.pointerId)
      touch.add(button.dataset.key)
    }
    button.onlostpointercapture=()=>touch.delete(button.dataset.key)
  }

  // Follow the walking view on the way up, so looking around still works.
  function rise(dt){
    move=seat.rise(elapsed,stand,grasped)
    cam.updateProjectionMatrix()
    if(move.done){putDown();return}
    cam.updateMatrixWorld()
    if(grasped&&move.placed){
      grasped=false;selected.node.visible=true
      if(lap)lap.node.visible=false
    }
    held.clear()
    lap?.update(dt,empty)
    if(mode==='drive'&&!suspended){
      drive.update(dt,empty)
      sound?.tick(drive.state,false)
    }
  }

  function update(dt){
    if(!selected){
      if(mode==='drive'||mode==='clips'){
        const gain=1-smooth(cam.position.distanceTo(center),1.8,5.2)
        if(mode==='clips')feed.volume(.38*gain)
        else{
          // Traffic keeps moving, but walking keys can't steer the car.
          drive.update(dt,empty)
          sound?.tick(drive.state,false,gain)
        }
      }
      return
    }
    elapsed+=dt
    if(leaving){rise(dt);return}
    // Somebody else may have taken the visitor's place, taller or smaller.
    const perch=body()?.perch
    if(perch)seat.at.y+=(perch-seat.at.y)*(1-Math.exp(-6*dt))
    if(!grasped&&elapsed-seat.wait>=contact)grasp()
    // Same wall panel and perspective lens as walking. Ease to seated eye
    // level and frame the screen above the controller at any aspect ratio.
    const headroom=T.MathUtils.clamp(54/innerHeight,.07,.2)
    const h=Math.min(.755-headroom,cam.aspect*.505)
    const span=panel.geometry.parameters.height/h
    const tan=span/(2*(center.x-seat.at.x))
    const offset=.088-(headroom-.07)/2
    angle.x=-Math.atan((seat.at.y-center.y+span*offset)/(center.x-seat.at.x))
    facing.setFromEuler(angle)
    move=seat.sit(elapsed,facing,Math.tan(cam.fov*Math.PI/360)/tan)
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
    held.clear()
    for(const source of [keys,touch,taps])for(const code of source)held.add(code)
    taps.clear()
    const pad=navigator.getGamepads?.().find(p=>p?.mapping==='standard')
    if(pad)gamepadInput(pad,held)
    ui.classList.toggle('pad',!!pad)
    lap?.update(dt,mode==='clips'?empty:held)
    if(mode==='drive'&&!blurred){
      drive.update(dt,held)
      sound?.tick(drive.state,held.has('KeyW')||held.has('ArrowUp'))
    }else if(mode==='clips')feed.volume(.38)
  }
  // The visitor's own hands and the pad, seen by the lens for the lap.
  function foreground(){
    if(!selected||!grasped||!lap||move.take<=0)return null
    const who=body()
    return who?lap.view(cam,move.take,who.figure.root):null
  }
  function overlay(dt){
    if(!selected)return
    if(lap)return
    if(move.take<1)hands.follow(cam,selected.node)
    hands.render(renderer,dt,mode==='clips'?empty:held,move.take,cam.aspect,move.close,!grasped)
  }
  // Link programs and upload meshes under the loading screen. Building the
  // hands and the game on the first pickup froze the view for half a second.
  function warm(draw){
    build()
    drive.update(0,empty)
    show(drive.texture)
    if(lap){lap.node.visible=true;lap.node.position.copy(center);lap.node.position.x-=.7}
    try{draw(center)}finally{show(null);if(lap)lap.node.visible=false}
    if(hands)for(const resting of [false,true])hands.render(renderer,0,empty,1,cam.aspect,1,resting)
  }
  return {update,overlay,foreground,stance,pickup,putDown,key,warm,listen,
    focus:()=>controllerTarget(cam,center,pads),
    get active(){return !!selected},
    get leaving(){return leaving},
    get move(){return move},
    get mode(){return mode},
    get car(){return drive?.state},
    get video(){return feed.video},
    reset(){putDown();powerOff();drive?.reset();clip=0},
    pause(value){suspended=value;audio()},
    blur(value){
      blurred=value
      if(value)clear()
      if(mode&&mode!=='live'){suspended=value;audio()}
    },
    dispose(){putDown();powerOff();drive?.dispose();hands?.dispose();lap?.dispose();card?.dispose();display.dispose();sound?.dispose()}
  }
}
