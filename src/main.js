import {prepareWalk,drainQueue,warmFigure} from './preload.js'
import {sensors} from './sensors.js'
import * as T from 'three'
import {cameraPass} from './camera.js'
import {createPace,gpuClock} from './pace.js'
import {visibility,wallCuts} from './visibility.js'
import {populate} from './life/index.js'
import {cradle} from './life/cradle.js'
import {catLanding} from './life/placement.js'
import {setSlides} from './common/index.js'
import {buildWorld} from './world.js'
import {Walker,ground,human,hit,seekDoors} from './navigation.js'
import {setupLighting} from './lighting/index.js'
import {installReflections} from './mirrors.js'
import {suiteTV} from './play/tv.js'
import {people} from './people/index.js'
import {Stoop,tempo} from './people/motion/stoop.js'
import {createStudio} from './people/studio/index.js'
import {site} from './site.js'
import poses from './poses.json'
import posesB from './posesB.json'

const $=id=>document.getElementById(id), view=$('view'), query=new URLSearchParams(location.search)
const coarse=matchMedia('(pointer:coarse)').matches, reduced=matchMedia('(prefers-reduced-motion:reduce)').matches
const rad=Math.PI/180
const shell=query.has('shell'),preview=query.has('preview')||shell,inspect=query.has('inspect')
const state={walking:false,clean:inspect||query.has('clean'),ready:false,drag:false,locked:false,frame:0,selected:null}
const sources=new Set()
const elapsed=sec=>Math.floor(sec/60)+':'+String(Math.floor(sec)%60).padStart(2,0)+((sec%1)?String(sec%1).slice(1):'')
if(state.clean)document.body.classList.add('clean')
for(const [name,options,prefix] of [['H206',poses,''],['Bedroom B',posesB,'B']]){
  const section=document.createElement('optgroup')
  section.label=name
  for(const p of options)section.append(new Option(elapsed(p.t)+'   '+p.title,prefix+p.t))
  $('shots').append(section)
}
function fail(e){
  console.error(e)
  $('fault').textContent=e.message||String(e)
  $('fault').hidden=false
  $('loading').hidden=true
}
window.addEventListener('unhandledrejection',e=>fail(e.reason))
view.addEventListener('webglcontextlost',e=>{e.preventDefault();fail(new Error('Graphics context interrupted. Reload this window to return to H206.'))})
async function start(){
  // The scene is multisampled in the linear HDR target. The final draw to
  // the canvas is a full-screen quad that already contains the resolved edges.
  const renderer=new T.WebGLRenderer({canvas:view,antialias:query.has('raw'),powerPreference:'high-performance',alpha:false,stencil:false})
  const cam=new T.PerspectiveCamera(62.553,16/9,.024,155)
  let portrait=false
  function lens(isB){
    if(portrait===isB)return
    portrait=isB
    document.body.classList.toggle('portrait',portrait)
    resize()
  }
  function resize(){
    const w=portrait?Math.round(Math.min(innerWidth,innerHeight*9/16)):innerWidth
    const h=portrait?Math.round(Math.min(innerHeight,innerWidth*16/9)):innerHeight
    const dpr=Math.min(devicePixelRatio,Math.sqrt((coarse?1700000:3932160)/(w*h)))
    renderer.setPixelRatio(inspect?1:dpr)
    renderer.setSize(w,h,false)
    // The 43 second portrait leans to within a few centimetres of a book.
    // The normal walking lens keeps its longer near distance for depth precision.
    cam.near=portrait?.007:.024
    cam.aspect=portrait?9/16:w/h
    cam.fov=portrait?95.07834:cam.aspect>=1.00?62.553:2*Math.atan(Math.tan(62.553*rad/2)*1/cam.aspect)/rad
    cam.updateProjectionMatrix()
    dirty=3
  }
  let dirty=3
  resize()
  addEventListener('resize',resize)
  const errors=[]
  const mapsReady=new Promise(resolve=>{T.DefaultLoadingManager.onLoad=resolve;T.DefaultLoadingManager.onError=url=>errors.push(url)})
  const filmMap=new T.TextureLoader().loadAsync(site+'surfaces/glazing.webp')
  const world=buildWorld({shell}),scene=world.scene
  const cuts=wallCuts(scene)
  const life=shell?null:await populate(world)
  const arms=life&&cradle(life,world)
  const walker=new Walker(world)
  walker.calm=reduced
  walker.camera(cam)
  if(!scene.background)scene.background=new T.Color(0xb0c8de)
  const zone=inspect&&query.has('bin')?T.MathUtils.clamp(Number(query.get('bin'))||4,1,20):undefined
  const lighting=await setupLighting(renderer,scene,cam,world.lights,{preview,zone,liveCurves:query.has('livecurves'),occupantLight:!query.has('noactorshadow'),...(query.has('exposure')?{exposure:Number(query.get('exposure'))}:{})})
  const sensorsInUse=sensors(lighting,world.doors)
  let slides=true
  function slidesAt(value){if(slides!==value){slides=value;setSlides(scene,slides)}}
  slidesAt(false)
  const windows=[]
  scene.traverse(m=>{if(m.name==='Sealed glazing'){m.userData.mirror='window';windows.push(m)}})
  world.mirrors.push(...windows)
  const drawing=visibility(world,lighting,cuts,!query.has('noportals'))
  const reflect=installReflections(world.mirrors,query.has('fullreflections'),await filmMap)
  const disableCull=query.has('nocull'),disableReflect=query.has('noreflect')
  const film=cameraPass(renderer,query,sensorsInUse)
  const drawInfo={calls:0,triangles:0,reflectPasses:0}
  // Saved views and still pictures are always drawn in full.
  const pace=query.get('pace')==='0'||inspect&&!query.has('pace')?null:createPace()
  const timed=pace?gpuClock(renderer.getContext(),pace.measured):draw=>draw()

  await mapsReady
  if(errors.length)throw new Error('Missing local textures — '+errors.join(', '))
  if(life){life.visible=query.get('life')!=='0';life.update(0,cam.position)}
  const keys=new Set()
  const touch={s:0,f:0},fingers=new Map()
  let subject=null,free=false,landing=0,guide=null,blockedUntil=0
  // Going down to Poppy, and up again with her.
  const stoop=new Stoop(world,walker)
  const tv=shell?null:suiteTV({world,renderer,cam,keys,reduced,onLeave:leaveTV,stand:()=>walker.camera(cam),
    walker,light:lighting.light,body:()=>crew?.motion?.body})
  // The visitor's own body. ?visitor=0 leaves only the camera.
  const crew=shell||query.get('visitor')==='0'?null:await people({world,lighting,cam,walker,life,tv,reduced,query,warm:figure=>warmFigure({renderer,scene,cam,figure})})
  // The start menu shows that person in the suite, and lets them be changed.
  const studio=crew&&createStudio({world,cam,renderer,lighting,crew,reduced,query,resize,redraw(){dirty=3},
    ready:()=>state.ready&&!state.walking,draw:()=>render(0),
    // Leave a saved view, whose lens and door positions belong to it.
    settle(){lens(false);free=false;state.selected=null;$('shots').value='';$('picklabel').textContent='Views'}})
  addEventListener('pagehide',e=>{if(e.persisted)tv?.reset();else tv?.dispose()})
  // What the visitor stands or sits on, for the shade they cast.
  function support(){
    const eye=cam.position.y
    if(free||!state.walking&&!tv?.active){
      const h=ground(world.floors,cam.position.x,eye-human.eye,cam.position.z,.78)
      return Number.isFinite(h)?h:eye-human.eye
    }
    const lowered=walker.eye-eye+walker.viewY
    return tv?.active?T.MathUtils.lerp(walker.viewY,Math.max(walker.viewY,eye-.72),T.MathUtils.smoothstep(lowered,.1,.4)):walker.viewY
  }
  function render(dt){
    cam.updateMatrixWorld()
    arms?.update()
    life?.adapt(film.uniforms.exposure.value)
    if(!state.walking&&state.ready){
      $('lounge').disabled=!tv||life.cat.held
      $('residents').disabled=!life||life.cat.held
      $('who').disabled=!!life?.cat.held
    }
    world.daylight?.update(cam.position.x,dt)
    if(studio?.on)studio.update(dt??0)
    else{
      crew?.update(dt??0,{walking:state.walking,free,stoop,floor:support()})
      lighting.visitor(cam.position,cam.rotation.y,support())
    }
    const live=state.walking||tv?.active||studio?.on,share=live&&pace?.scale||1
    lighting.update()
    drawing.update(cam,disableCull)
    if(!disableReflect)drawInfo.reflectPasses=reflect(renderer,scene,cam,drawing,disableCull,studio?.on?null:crew?.seen,dt===undefined?0:share)
    film.render(scene,cam,drawInfo,dt,tv?.foreground(),share)
    tv?.overlay(dt??0)
    studio?.drawn()
    state.frame++
  }
  function pose(which,draw=true){
    studio?.leave()
    tv?.putDown();stoop.clear();guide=null
    if(which==='poppy'&&life){
      lens(false)
      cam.position.set(5.19,.46,2.5)
      life.reset()
      setResidents(true)
      cam.lookAt(life.cat.root.position.clone().add(new T.Vector3(0,.2,0)))
      cam.rotation.reorder('YXZ')
      state.selected='poppy'
      $('shots').value='poppy';$('picklabel').textContent='Poppy'
      free=true;dirty=3
      if(draw)render()
      return
    }
    const key=String(which)
    const q=typeof which==='object'?which:key.startsWith('B')
      ? posesB.find(p=>p.t===Number(key.slice(1))) : poses.find(p=>p.t===Number(which))
    if(!q)return
    const b=q.clip==='B'
    lens(b)
    seekDoors(world,q.open,q.hinges)
    sensorsInUse.reset(q)
    slidesAt(!b&&q.t>=65)
    cam.position.fromArray(q.position)
    const [y,x,z]=q.angles
    cam.rotation.set(x*rad,y*rad,z*rad,'YXZ')
    cam.updateMatrixWorld()
    life?.reset(b?0:q.t);life?.update(0,cam.position)
    state.selected=b?'B'+q.t:q.t
    $('shots').value=state.selected;$('picklabel').textContent=(b?'B · ':'')+elapsed(q.t)
    free=true;dirty=3
    if(draw)render()
  }
  function reset(){
    tv?.reset();stoop.clear();guide=null
    lens(false)
    walker.reset();walker.camera(cam);keys.clear();slidesAt(false)
    life?.reset();life?.update(0,cam.position)
    $('hint').hidden=$('carry').hidden=true;subject=null
    sensorsInUse.reset()
    state.selected=null;free=false;$('shots').value='';$('picklabel').textContent='Views'
    if(!state.walking&&!state.clean)studio?.enter()
    // Back at the landing in one jump, so the exposure jumps with it.
    if(state.walking)render()
    dirty=3
  }
  function settle(){
    lens(false)
    if(!free)return
    if(state.selected==='poppy'){
      walker.place({x:cam.position.x,y:0,z:cam.position.z,yaw:cam.rotation.y,pitch:cam.rotation.x})
      stoop.kneel(walker.eye-cam.position.y)
      free=false
      return
    }
    const [x,y,z]=cam.position.toArray()
    // The phone sometimes leans over a table or bed. Start walking from the
    // nearest unobstructed spot on the same floor, before returning to the walking camera.
    // Some views were filmed crouching, with the floor much closer to the lens.
    let found=false
    for(const eye of [human.eye,.7])for(let k=0;k<=32&&!found;k++)for(let i=0;i<(k?28:1);i++){
      const a=x+.035*k*Math.cos(i*Math.PI/14),b=z+.035*k*Math.sin(i*Math.PI/14)
      const h=ground(world.floors,a,y-eye,b,.78)
      if(!Number.isFinite(h)||hit(world,a,h,b))continue
      walker.place({x:a,y:h,z:b,yaw:cam.rotation.y,pitch:cam.rotation.x})
      found=true;break
    }
    if(!found)reset()
    free=false
  }
  function captureMouse(){
    if(!coarse&&!(inspect&&state.pilot)){
      try{view.requestPointerLock()?.catch(()=>{state.drag=true})}catch{state.drag=true}
    }
  }
  function enter(capture=true){
    if(!state.ready||state.walking)return
    if(studio?.on){
      studio.leave();walker.eye=walker.tall;walker.camera(cam)
      // A cut from the suite to the landing, so the exposure is right at once.
      render()
    }
    settle();state.clean=false
    document.body.classList.remove('clean')
    document.body.classList.add('walking')
    $('menu').inert=true
    view.focus({preventScroll:true})
    state.walking=true
    tv?.listen()
    tv?.pause(false)
    if(capture)captureMouse()
  }
  function useTV(target){
    if(!target||life?.cat.held)return
    fingers.clear();touch.s=touch.f=0
    $('hint').hidden=$('carry').hidden=true;subject=null;guide=null
    walker.halt()
    tv.pickup(target)
    if(document.pointerLockElement===view)document.exitPointerLock()
  }
  // The view belongs to the visitor again as soon as they start to stand.
  function seated(){return !!tv?.active&&!tv.leaving}
  function leaveTV(){
    tv.putDown(false)
    view.focus({preventScroll:true})
    captureMouse()
  }
  function focus(){
    if(life?.cat.held)return walker.focus()??life.cat
    if(life?.visible&&life.cat.inReach(cam))return life.cat
    return tv?.focus()??walker.focus()
  }
  function carry(){
    if(!state.walking||tv?.active||!life?.visible)return
    const cat=life.cat
    if(cat.held){
      const spot=catLanding(world,walker)
      if(!spot){blockedUntil=performance.now()+1600;return}
      cat.place(spot.point,spot.turn,reduced?1:tempo.lower)
      landing=spot.point.y
      stoop.aim(spot.point)
      const dx=spot.point.x-walker.x,dz=spot.point.z-walker.z
      guide={yaw:spot.turn,pitch:-Math.atan2(walker.eye-.2,Math.hypot(dx,dz)),at:spot.point}
    }else{
      if(!cat.inReach(cam))return
      cat.pickup(reduced?1:tempo.lift)
      stoop.aim(cat.root.position)
      guide={yaw:walker.yaw,pitch:-.12,at:cat.root.position}
    }
    guide.startPitch=walker.pitch;guide.startYaw=walker.yaw;guide.age=0
    blockedUntil=0
    subject=null
    interaction()
  }
  function pet(){
    const {cat}=life
    cat.pet()
    if(reduced||cat.held)return
    if(!stoop.down)guide={pet:true,at:cat.root.position,startPitch:walker.pitch,startYaw:walker.yaw}
    stoop.pet(cat.root.position,1.24)
  }
  function look(dx,dy){
    if(dx||dy)guide=null
    walker.look(dx,dy)
  }
  function use(){
    if(!state.walking||tv?.active)return
    const item=focus()
    if(!item)return
    if(item===life?.cat)pet()
    else if(item.point)useTV(item)
    else walker.use(item)
  }
  function pause(){
    if(!state.walking)return
    tv?.putDown()
    tv?.pause(true)
    state.walking=false;keys.clear();fingers.clear();touch.s=touch.f=0
    $('hint').hidden=$('carry').hidden=true;subject=null
    if(document.pointerLockElement===view)document.exitPointerLock()
    document.body.classList.remove('walking')
    $('menu').inert=false;$('label').textContent='Resume'
    $('shots').value='';$('picklabel').textContent='Views'
    dirty=2
  }
  document.addEventListener('pointerlockchange',()=>{
    const had=state.locked
    state.locked=document.pointerLockElement===view
    if(!state.locked&&had&&!seated())pause()
  })
  $('enter').addEventListener('click',()=>enter())
  $('lounge').addEventListener('click',()=>{
    if(life?.cat.held)return
    studio?.leave()
    lens(false);free=false;stoop.clear()
    walker.place({x:4.52,y:0,z:3.93,yaw:-Math.PI/2,pitch:-.58})
    walker.camera(cam)
    enter(false)
    useTV(tv.focus())
  })
  $('home').addEventListener('click',reset)
  function setResidents(enabled){
    if(!life)return
    life.visible=enabled
    if(enabled)life.update(0,cam.position)
    $('residents').setAttribute('aria-pressed',String(enabled))
    dirty=2
  }
  function setBounce(enabled){
    lighting.setIndirect(enabled)
    $('bounce').setAttribute('aria-pressed',String(enabled))
    dirty=2
  }
  $('residents').disabled=!life
  $('bounce').disabled=!lighting.stats.baked
  $('residents').addEventListener('click',()=>setResidents(!life.visible))
  $('bounce').addEventListener('click',()=>setBounce(!lighting.stats.indirect))
  $('shots').addEventListener('change',e=>{
    if(e.target.value)pose(e.target.value)
    else reset()
    // Keyboard selection can leave focus on the last menu toggle. Return
    // it to the view so Enter always starts walking from the new shot.
    view.focus({preventScroll:true})
  })
  $('pause').addEventListener('click',pause)
  $('hint').addEventListener('click',use)
  $('carry').addEventListener('click',carry)
  view.addEventListener('mousedown',e=>{
    if(e.button!==0||studio?.on)return
    if(!state.walking)enter()
    else if(state.locked)use()
  })
  document.addEventListener('mousemove',e=>{
    if(!state.walking||seated()||(!state.locked&&!(e.buttons&1)))return
    if(Math.abs(e.movementX)>600||Math.abs(e.movementY)>600)return
    look(e.movementX*.0021,e.movementY*.0021)
  })
  view.addEventListener('pointerdown',e=>{
    if(e.pointerType==='mouse'||!state.walking||seated())return
    view.setPointerCapture(e.pointerId)
    fingers.set(e.pointerId,{x:e.clientX,y:e.clientY,left:e.clientX<innerWidth*.43})
  })
  view.addEventListener('pointermove',e=>{
    const b=fingers.get(e.pointerId);if(!b)return
    if(b.left){
      touch.s=T.MathUtils.clamp((e.clientX-b.x)/52,-1,1);touch.f=T.MathUtils.clamp((b.y-e.clientY)/52,-1,1)
    } else {
      look((e.clientX-b.x)*.004,(e.clientY-b.y)*.004)
      b.x=e.clientX;b.y=e.clientY
    }
  })
  for(const evt of ['pointerup','pointercancel'])view.addEventListener(evt,e=>{
    if(fingers.get(e.pointerId)?.left)touch.s=touch.f=0
    fingers.delete(e.pointerId)
  })
  addEventListener('keydown',e=>{
    if(e.metaKey||e.ctrlKey||e.altKey||e.target===$('shots'))return
    if(tv?.active){
      if(e.code==='Tab'||e.code==='Enter')return
      e.preventDefault()
      keys.add(e.code)
      tv.key(e.code,e.repeat)
      return
    }
    if(e.code==='KeyL'&&life&&!life.cat.held&&!e.repeat){setResidents(!life.visible);return}
    if(e.code==='KeyB'&&lighting.stats.baked&&!e.repeat){setBounce(!lighting.stats.indirect);return}
    if(e.code==='Escape'){pause();return}
    if(e.code==='KeyR'&&!e.repeat)reset()
    if(!state.walking){
      if(e.code==='Enter'&&e.target.tagName!=='BUTTON')enter()
      return
    }
    if(e.code==='KeyE'){if(!e.repeat)use();return}
    if(e.code==='KeyF'){if(!e.repeat)carry();return}
    keys.add(e.code)
    if(e.code.startsWith('Arrow')||e.code==='Space')e.preventDefault()
  })
  addEventListener('keyup',e=>keys.delete(e.code))
  addEventListener('blur',()=>{keys.clear();if(tv?.active)tv.blur(true);else if(!inspect)pause()})
  addEventListener('focus',()=>{if(tv?.active)tv.blur(false)})
  function interaction(){
    const d=focus(),waiting=d?.waiting
    const held=life?.cat.held,blocked=held&&performance.now()<blockedUntil
    if(subject===d && d?.target===state.action && waiting===state.waiting&&held===state.held&&blocked===state.blocked)return
    state.held=held;state.blocked=blocked
    $('actions').classList.toggle('holding',!!held)
    $('carry').hidden=!held&&(!life||d!==life.cat)
    $('carry').querySelector('span').textContent=blocked?'Move to clear floor':held?'Set Poppy down':'Pick up Poppy'
    $('hint').hidden=!d
    if(d)$('hint').querySelector('span').textContent=d===life?.cat?'Pet Poppy':
      d.point?'Pick up controller':waiting?'Step clear':d.target?'Close door':'Open door'
    subject=d;state.action=d?.target;state.waiting=waiting
  }
  function position(){return {x:walker.x,y:walker.y,z:walker.z,yaw:walker.yaw,pitch:walker.pitch,distance:walker.distance,focus:walker.focus()?.id,doors:Object.fromEntries(world.doors.map(d=>[d.id,d.fraction]))}}
  if(inspect){
    window.h206={pace,crew,studio,sensors:sensorsInUse,film,drawing,drawInfo,life,tv,renderer,world,cam,walker,pose,render,position,state,poses,posesB,lighting,reset,enter,pause,settle,
      ground:(x,y,z)=>ground(world.floors,x,y,z,.76),canStand:(x,y,z)=>!hit(world,x,y,z),
      setIndirect(v){setBounce(v);render()},
      doors(ids){seekDoors(world,ids);render()},
      camera(p,a){cam.position.fromArray(p);cam.rotation.set(a[1]*rad,a[0]*rad,(a[2]||0)*rad,'YXZ');free=true;render()},
      draw(){walker.camera(cam);render()}}
  }
  const warm=!preview&&!query.has('cold')
  if(warm)await prepareWalk({renderer,cam,scene,lighting,drawing,reflect: disableReflect?()=>0:reflect,film,tv,crew})
  if(query.has('view'))pose(query.get('view'),false)
  else if(!state.clean&&!preview)studio?.enter()
  if(life)$('residents').setAttribute('aria-pressed',String(life.visible))
  if(query.get('bounce')==='0')setBounce(false)
  render()
  await new Promise(requestAnimationFrame)
  render()
  if(warm)await drainQueue(renderer)
  state.ready=true
  $('lounge').disabled=!tv
  $('shots').querySelector('[value=poppy]').disabled=!life
  $('loading').hidden=true;$('label').textContent='Explore';$('enter').disabled=false
  document.documentElement.dataset.ready='true'
  let previous=performance.now()
  const pressed=k=>keys.has(k)?1:0
  let moving=false
  const paint=dt=>{timed(()=>render(dt));moving=true}
  function frame(t){
    if(moving)pace?.frame(t-previous)
    moving=false
    const dt=Math.min(.075,Math.max(.0001,(t-previous)*.001));previous=t
    if(tv?.active){
      walker.doors(dt)
      tv.update(dt)
      sensorsInUse.update(cam.position,dt)
      life.update(dt,cam.position)
      paint(dt)
    }else if(state.walking){
      look((pressed('ArrowRight')-pressed('ArrowLeft'))*dt*1.7,(pressed('ArrowDown')-pressed('ArrowUp'))*dt*1.32)
      // A local QA run supplies only movement inputs. Walking, collision,
      // focus, door motion, residents and rendering follow the same path.
      const controls=inspect&&state.pilot?state.pilot(dt,t):null
      walker.tick(dt,controls?.[0]??(touch.f+pressed('KeyW')-pressed('KeyS')),
        controls?.[1]??(touch.s+pressed('KeyD')-pressed('KeyA')),keys.has('ShiftLeft')?.74:human.pace)
      const before=stoop.down
      if(!reduced)stoop.update(dt,life?.cat,landing)
      // Rising from the floor tips the gaze to stay on what was in front.
      if(stoop.knelt&&!guide&&stoop.down<before)walker.pitch=Math.max(-1.51,walker.pitch-.61*(before-stoop.down))
      // Follow the lift or landing unless the visitor is already looking around.
      if(guide?.pet){
        // Eyes on her while a hand goes out, and back up with the head.
        const {deep}=stoop,k=deep?Math.min(1,stoop.down/deep):0,at=guide.at
        const ahead=Math.hypot(at.x-walker.x-stoop.x,at.z-walker.z-stoop.z)
        walker.pitch=T.MathUtils.lerp(guide.startPitch,-Math.atan2(walker.viewY+walker.eye-stoop.down-at.y-.24,ahead),k)
        if(!stoop.petting)guide=null
      }else if(guide){
        const held=life.cat.held,age=guide.age+=dt*(reduced?1:held?tempo.lift:tempo.lower)
        const k=reduced?1:held?T.MathUtils.smoothstep(age,.42,1.04):T.MathUtils.smoothstep(age,0,.55)
        // Keep her in view from the lowered eye until she's in both hands.
        let from=guide.startPitch,to=guide.pitch
        if(!reduced){
          const down=walker.viewY+walker.eye-stoop.down-guide.at.y-.2
          const toward=-Math.atan2(down,Math.hypot(guide.at.x-walker.x-stoop.x,guide.at.z-walker.z-stoop.z))+.09
          if(held)from=T.MathUtils.lerp(from,toward,T.MathUtils.smoothstep(age,0,.4))
          else to=toward
        }
        walker.pitch=T.MathUtils.lerp(from,to,k)
        walker.yaw=T.MathUtils.lerp(guide.startYaw,guide.yaw,k)
        if(age>(held&&!reduced?1.05:.74)&&(held||reduced||stoop.down<.02))guide=null
      }
      walker.camera(cam,reduced?0:1)
      if(stoop.down>0){
        if(reduced&&(walker.distance>0||walker.y!==0||life?.cat.held||guide)){
          if(!life?.cat.held&&!guide)walker.pitch=Math.max(-1.51,walker.pitch-.61*stoop.down)
          stoop.clear()
        }
        cam.position.x+=stoop.x;cam.position.y-=stoop.down;cam.position.z+=stoop.z
        cam.updateMatrixWorld()
      }
      tv?.update(dt)
      if(walker.y===0&&walker.x<4.4&&walker.z>3.1)slidesAt(true)
      sensorsInUse.update(cam.position,dt)
      arms?.hold(cam,walker,dt,crew?.motion?.body?.rig.arm,stoop.down)
      life?.update(dt,cam.position);interaction();paint(dt)
    }else if(studio?.on&&(!studio.still||dirty>0)){
      sensorsInUse.update(cam.position,dt)
      life?.update(reduced?0:dt,cam.position)
      paint(dt);dirty=Math.max(0,dirty-1)
    }else if(dirty>0){render();dirty--}
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
}
start().catch(fail)
