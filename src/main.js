import {prepareWalk,drainQueue} from './preload.js'
import {sensors} from './sensors.js'
import * as T from 'three'
import {cameraPass} from './camera.js'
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
  const filmMap=new T.TextureLoader().loadAsync('/surfaces/glazing.webp')
  const world=buildWorld({shell}),scene=world.scene
  const cuts=wallCuts(scene)
  const life=shell?null:await populate(world)
  const arms=life&&cradle(life,world)
  const walker=new Walker(world)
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

  await mapsReady
  if(errors.length)throw new Error('Missing local textures — '+errors.join(', '))
  if(life){life.visible=query.get('life')!=='0';life.update(0,cam.position)}
  const keys=new Set()
  const touch={s:0,f:0},fingers=new Map()
  let subject=null,free=false,crouch=0,guide=null,blockedUntil=0
  const tv=shell?null:suiteTV({world,renderer,cam,keys,reduced,onLeave:leaveTV})
  addEventListener('pagehide',e=>{if(e.persisted)tv?.reset();else tv?.dispose()})
  function render(dt){
    cam.updateMatrixWorld()
    arms?.update(cam)
    if(!state.walking&&state.ready){
      $('lounge').disabled=!tv||life.cat.held
      $('residents').disabled=!life||life.cat.held
    }
    world.daylight?.update(cam.position.x,dt)
    lighting.update()
    drawing.update(cam,disableCull)
    if(!disableReflect)drawInfo.reflectPasses=reflect(renderer,scene,cam,drawing,disableCull)
    film.render(scene,cam,drawInfo,dt)
    tv?.overlay(dt??0)
    state.frame++
  }
  function pose(which,draw=true){
    tv?.putDown();crouch=0;guide=null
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
    tv?.reset();crouch=0;guide=null
    lens(false)
    walker.reset();walker.camera(cam);keys.clear();slidesAt(false)
    life?.reset();life?.update(0,cam.position)
    $('hint').hidden=$('carry').hidden=true;subject=null
    sensorsInUse.reset()
    state.selected=null;free=false;$('shots').value='';$('picklabel').textContent='Views'
    dirty=3
  }
  function settle(){
    lens(false)
    if(!free)return
    if(state.selected==='poppy'){
      walker.place({x:cam.position.x,y:0,z:cam.position.z,yaw:cam.rotation.y,pitch:cam.rotation.x})
      crouch=human.eye-cam.position.y
      free=false
      return
    }
    const [x,y,z]=cam.position.toArray()
    // The phone sometimes leans over a table or bed. Start walking from the
    // nearest unobstructed spot on the same floor, before returning to the walking camera.
    let found=false
    for(let k=0;k<=32&&!found;k++)for(let i=0;i<(k?28:1);i++){
      const a=x+.035*k*Math.cos(i*Math.PI/14),b=z+.035*k*Math.sin(i*Math.PI/14)
      const h=ground(world.floors,a,y-human.eye,b,.78)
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
    settle();state.clean=false
    document.body.classList.remove('clean')
    document.body.classList.add('walking')
    $('menu').inert=true
    view.focus({preventScroll:true})
    state.walking=true
    tv?.pause(false)
    if(capture)captureMouse()
  }
  function useTV(target){
    if(!target||life?.cat.held)return
    fingers.clear();touch.s=touch.f=0
    $('hint').hidden=$('carry').hidden=true;subject=null;guide=null
    walker.vx=walker.vz=walker.step=0
    tv.pickup(target)
    if(document.pointerLockElement===view)document.exitPointerLock()
  }
  function leaveTV(){
    tv.putDown()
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
      const landing=catLanding(world,walker)
      if(!landing){blockedUntil=performance.now()+1600;return}
      cat.place(landing.point,landing.turn)
      const dx=landing.point.x-walker.x,dz=landing.point.z-walker.z
      guide={yaw:landing.turn,pitch:-Math.atan2(human.eye-.2,Math.hypot(dx,dz))}
    }else{
      if(!cat.inReach(cam))return
      cat.pickup()
      guide={yaw:walker.yaw,pitch:-.12}
    }
    guide.startPitch=walker.pitch;guide.startYaw=walker.yaw;guide.age=0
    blockedUntil=0
    subject=null
    interaction()
  }
  function look(dx,dy){
    if(dx||dy)guide=null
    walker.look(dx,dy)
  }
  function use(){
    if(!state.walking||tv?.active)return
    const item=focus()
    if(!item)return
    if(item===life?.cat)item.pet()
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
    if(!state.locked&&had&&!tv?.active)pause()
  })
  $('enter').addEventListener('click',()=>enter())
  $('lounge').addEventListener('click',()=>{
    if(life?.cat.held)return
    lens(false);free=false;crouch=0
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
    if(e.button!==0)return
    if(!state.walking)enter()
    else if(state.locked)use()
  })
  document.addEventListener('mousemove',e=>{
    if(!state.walking||tv?.active||(!state.locked&&!(e.buttons&1)))return
    if(Math.abs(e.movementX)>600||Math.abs(e.movementY)>600)return
    look(e.movementX*.0021,e.movementY*.0021)
  })
  view.addEventListener('pointerdown',e=>{
    if(e.pointerType==='mouse'||!state.walking||tv?.active)return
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
    window.h206={sensors:sensorsInUse,film,drawing,drawInfo,life,tv,renderer,world,cam,walker,pose,render,position,state,poses,posesB,lighting,reset,enter,pause,settle,
      ground:(x,y,z)=>ground(world.floors,x,y,z,.76),canStand:(x,y,z)=>!hit(world,x,y,z),
      setIndirect(v){setBounce(v);render()},
      doors(ids){seekDoors(world,ids);render()},
      camera(p,a){cam.position.fromArray(p);cam.rotation.set(a[1]*rad,a[0]*rad,(a[2]||0)*rad,'YXZ');free=true;render()},
      draw(){walker.camera(cam);render()}}
  }
  const warm=!preview&&!query.has('cold')
  if(warm)await prepareWalk({renderer,cam,scene,lighting,drawing,reflect: disableReflect?()=>0:reflect,film})
  if(query.has('view'))pose(query.get('view'),false)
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
  function frame(t){
    const dt=Math.min(.075,Math.max(.0001,(t-previous)*.001));previous=t
    if(tv?.active){
      walker.doors(dt)
      tv.update(dt)
      sensorsInUse.update(cam.position,dt)
      life.update(dt,cam.position)
      render(dt)
    }else if(state.walking){
      look((pressed('ArrowRight')-pressed('ArrowLeft'))*dt*1.7,(pressed('ArrowDown')-pressed('ArrowUp'))*dt*1.32)
      // A local QA run supplies only movement inputs. Walking, collision,
      // focus, door motion, residents and rendering follow the same path.
      const controls=inspect&&state.pilot?state.pilot(dt,t):null
      walker.tick(dt,controls?.[0]??(touch.f+pressed('KeyW')-pressed('KeyS')),
        controls?.[1]??(touch.s+pressed('KeyD')-pressed('KeyA')),keys.has('ShiftLeft')?.74:human.pace)
      // Follow the lift or landing unless the visitor is already looking around.
      if(guide){
        guide.age+=dt
        const k=reduced?1:life.cat.held?T.MathUtils.smoothstep(guide.age,.19,.68):T.MathUtils.smoothstep(guide.age,0,.55)
        walker.pitch=T.MathUtils.lerp(guide.startPitch,guide.pitch,k)
        walker.yaw=T.MathUtils.lerp(guide.startYaw,guide.yaw,k)
        if(guide.age>.74)guide=null
      }
      walker.camera(cam,reduced?0:1)
      if(crouch>0){
        if(walker.distance>0||walker.y!==0||life?.cat.held||guide){
          const rise=Math.min(crouch,reduced?crouch:dt*1.9)
          crouch-=rise
          if(!life?.cat.held&&!guide)walker.pitch=Math.max(-1.51,walker.pitch-.61*rise)
        }
        cam.position.y-=crouch
        cam.updateMatrixWorld()
      }
      tv?.update(dt)
      if(walker.y===0&&walker.x<4.4&&walker.z>3.1)slidesAt(true)
      sensorsInUse.update(cam.position,dt)
      arms?.hold(cam,walker)
      life?.update(dt,cam.position);interaction();render(dt)
    }else if(dirty>0){render();dirty--}
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
}
start().catch(fail)
