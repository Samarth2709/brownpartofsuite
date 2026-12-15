import * as T from 'three'
import {broadcast,trailers} from './broadcast.js'
import {createHands} from './hands.js'
import {createDrive} from './drive.js'
import {motor} from './motor.js'
import {screenSurface} from './display.js'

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

export function suiteTV({world,renderer,cam,keys,reduced,onLeave}){
  const panel=world.mirrors.find(m=>m.userData.mirror==='tv')
  const center=panel.getWorldPosition(new T.Vector3()),pads=[]
  world.scene.traverse(node=>{
    if(node.name==='Game controller')pads.push({node,point:node.getWorldPosition(new T.Vector3())})
  })
  const ui=$('tv'),inputs=ui.querySelectorAll('[data-input]')
  const display=screenSurface(panel),{show}=display
  const start=cam.clone(),seat=new T.Vector3(center.x-2.405,1.105,center.z)
  const facing=new T.Quaternion(),angle=new T.Euler(0,-Math.PI/2,0,'YXZ')
  const held=new Set(),touch=new Set(),taps=new Set()
  let selected=null,elapsed=0,mode=null,drive,hands,sound,card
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
  function pickup(target){
    if(!target||selected)return
    selected=target
    selected.node.visible=false
    start.position.copy(cam.position)
    start.quaternion.copy(cam.quaternion)
    elapsed=reduced?1:0
    hands??=createHands()
    hands.reach(cam,selected.node)
    if(!sound)sound=motor()
    blurred=suspended=false
    ui.hidden=false
    if(mode===null)select('drive')
    else{clear();audio()}
  }
  // The controller owns the seated view and input, never the TV signal.
  function putDown(){
    if(!selected)return
    clear()
    selected.node.visible=true
    selected=null
    cam.zoom=1
    cam.position.copy(start.position)
    cam.quaternion.copy(start.quaternion)
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
    ui.hidden=true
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
    if(repeat)return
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
    const t=smooth(elapsed,0,.69)
    // Same wall panel and perspective lens as walking. Ease to seated eye
    // level and frame the screen above the controller at any aspect ratio.
    const headroom=T.MathUtils.clamp(54/innerHeight,.07,.2)
    const h=Math.min(.755-headroom,cam.aspect*.505)
    const span=panel.geometry.parameters.height/h
    const tan=span/(2*(center.x-seat.x))
    const offset=.088-(headroom-.07)/2
    angle.x=-Math.atan((seat.y-center.y+span*offset)/(center.x-seat.x))
    facing.setFromEuler(angle)
    cam.position.lerpVectors(start.position,seat,t)
    cam.quaternion.slerpQuaternions(start.quaternion,facing,t)
    cam.zoom=T.MathUtils.lerp(1,Math.tan(cam.fov*Math.PI/360)/tan,t)
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
    held.clear()
    for(const source of [keys,touch,taps])for(const code of source)held.add(code)
    taps.clear()
    const pad=navigator.getGamepads?.().find(p=>p?.mapping==='standard')
    if(pad)gamepadInput(pad,held)
    ui.classList.toggle('pad',!!pad)
    if(mode==='drive'&&!blurred){
      drive.update(dt,held)
      sound?.tick(drive.state,held.has('KeyW')||held.has('ArrowUp'))
    }else if(mode==='clips')feed.volume(.38)
  }
  function overlay(dt){
    if(selected)hands.render(renderer,dt,mode==='clips'?empty:held,smooth(elapsed,0,.75),cam.aspect)
  }
  return {update,overlay,pickup,putDown,key,
    focus:()=>controllerTarget(cam,center,pads),
    get active(){return !!selected},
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
    dispose(){putDown();powerOff();drive?.dispose();hands?.dispose();card?.dispose();display.dispose();sound?.dispose()}
  }
}
