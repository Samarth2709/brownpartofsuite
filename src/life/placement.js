import {Box3,Vector3} from 'three'
import {ground,hit} from '../navigation.js'

// These low props can be stepped over, so they aren't walker colliders.
// The fixed groups keep their origins even after lighting batches the meshes.
const props=new WeakMap()
function floorProps(world){
  if(props.has(world))return props.get(world)
  const items=[]
  for(const [name,radius] of [['Cat scratcher with ball race',.202],['Soft bag and webbing',.29]]){
    const node=world.scene?.getObjectByName(name)
    if(node)items.push({node,at:node.getWorldPosition(new Vector3()),radius})
  }
  const slides=world.scene?.getObjectByName('Pool slides by island')
  if(slides){
    const box=new Box3().setFromObject(slides,true)
    items.push({node:slides,at:box.getCenter(new Vector3()),radius:box.getSize(new Vector3()).length()/2})
  }
  props.set(world,items)
  return items
}

// Poppy faces the visitor. Sweep the space between them as well as her
// landing so a narrow door or the near edge of a table can't be skipped.
export function catLanding(world,walker){
  const {x,y,z,yaw}=walker,items=floorProps(world)
  for(const angle of [0,.28,-.28,.55,-.55,.8,-.8]){
    const turn=yaw+angle,s=Math.sin(turn),c=Math.cos(turn)
    for(const reach of [.55,.45,.68]){
      const px=x-s*reach,pz=z-c*reach
      const h=ground(world.floors,px,y,pz,.002)
      if(!Number.isFinite(h))continue
      // All four paws need the same deck. Stairs are sloped only for
      // navigation and the character can't stand on the invisible ramp.
      let clear=true
      for(const a of [-.16,.16])for(const b of [-.075,.075]){
        if(!Number.isFinite(ground(world.floors,px+a*s+b*c,h,pz+a*c-b*s,.002)))clear=false
      }
      if(!clear)continue
      for(let d=reach+.16;d>.08;d-=.09){
        const u=x-d*s,v=z-d*c
        // Lower the walker's usual toe clearance to catch floor-level objects.
        if(hit(world,u,h-.08,v,.11)||d>=reach-.2&&items.some(({node,at,radius})=>
          node.visible&&Math.abs(at.y-h)<.2&&Math.hypot(at.x-u,at.z-v)<radius+.105)){
          clear=false
          break
        }
      }
      if(clear)return {point:new Vector3(px,h,pz),turn}
    }
  }
  return null
}
