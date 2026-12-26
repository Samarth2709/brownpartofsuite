import * as T from 'three'
import {group} from '../kit.js'
import {V} from './rig.js'
import {sight} from './attention.js'

// Where Poppy is held: in front of the chest, clear of walls, and giving a
// little under her weight. The visitor's own arms go round her there; see
// Cradle in people/motion/tasks.js.
export function cradle(life,world){
  // Marks the lift for anything that wants to know, from the first touch to
  // the last. Nothing in it is drawn.
  const carrier=group(life.root,'Visitor')
  const arms=group(carrier,'Cradling Poppy')
  arms.visible=false
  const point=V(),cat=life.cat
  const room=sight(world.blocks,.16),behind=sight(world.blocks,.075)
  const chest=V(),test=V(),back=V()
  // Pull back from a wall or closed door before Poppy reaches it, measured
  // from where the visitor stands: a bent head may be ahead of that. Check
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
  // Forearms give under her weight. She sinks a little as a step or a stair
  // lifts the visitor, then catches up, and swings after a shift of weight.
  const give={y:0,vy:0,side:0,vs:0,held:false}
  function carry(cam,walker,dt){
    const y=cam.position.y,side=walker.sway
    if(!give.held||walker.calm){
      Object.assign(give,{y,side,vy:0,vs:0,held:true})
      return
    }
    const n=Math.max(1,Math.ceil(dt*180)),t=dt/n
    for(let i=0;i<n;i++){
      give.vy+=((y-give.y)*260-give.vy*20)*t
      give.vs+=((side-give.side)*170-give.vs*15)*t
      give.y+=give.vy*t;give.side+=give.vs*t
    }
    give.y=T.MathUtils.clamp(give.y,y-.065,y+.065)
  }
  // Short arms hold her closer, and so does a visitor still bent over: their
  // shoulders are behind their eyes. `arm` is shoulder to wrist.
  function hold(cam,walker,dt=0,arm=.53,bent=0){
    if(!cat.held){give.held=false;return}
    carry(cam,walker,dt)
    const depth=T.MathUtils.clamp(.46-.95*(.53-arm),.38,.46)-.13*T.MathUtils.smoothstep(bent,.05,.4)
    const low=Math.min(.30,.90*depth/cam.projectionMatrix.elements[5])
    point.set(-.034+give.side-walker.sway,-low,-depth).applyMatrix4(cam.matrixWorld)
    point.y+=give.y-cam.position.y
    point.y=Math.max(walker.y+.26,Math.min(cam.position.y+.08,point.y))
    chest.set(walker.x,point.y,walker.z)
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
  function update(){
    arms.visible=cat.carryWeight>.02
    if(arms.visible)carrier.position.copy(cat.root.position)
  }
  return {hold,update}
}
