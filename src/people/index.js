import {createFigure} from './figure.js'
import {createMotion,ready} from './motion/index.js'
import {presets} from './spec.js'
import {recall} from './store.js'
import {loaded} from './look/index.js'

// A figure is shown only when its pictures are there, or it would flash.
const arrived=t=>t.image?.width||new Promise(done=>{t.addEventListener('ready',done);setTimeout(done,8000)})
// Somebody from the visitor's own disk needs the importer as well.
async function make(spec,options){
  if(!spec.model)return createFigure(spec,options)
  const {createGuest}=await import('./import.js')
  return createGuest(spec,options)
}

// The visitor: one figure, the motion that drives it, and who it looks like.
export async function people(room){
  const {world,lighting,query,walker}=room
  let figure=null,motion=null,spec=null,turn=0
  async function become(next){
    const ticket=++turn
    const [made]=await Promise.all([make(next,{light:root=>lighting.light(root,true)}),ready()])
    await Promise.all(loaded().map(arrived))
    if(ticket===turn)await room.warm?.(made)
    // Someone else was chosen while this one was loading.
    if(ticket!==turn){made.dispose();return figure}
    const before=motion
    figure?.dispose();before?.dispose()
    figure=made;spec=next
    figure.root.name='Visitor'
    world.scene.add(figure.root)
    figure.inside(true)
    motion=createMotion(figure,room,before)
    if(walker)walker.tall=Math.min(1.78,Math.max(1.42,figure.eye.y))
    return figure
  }
  try{await become(recall(query))}
  catch(e){
    // A saved person may need a file that is gone. Never leave nobody.
    console.warn(e);await become(presets[0])
  }
  return {
    become,
    get figure(){return figure},
    get motion(){return motion},
    get spec(){return spec},
    // Called once for each drawn frame, after the camera is placed.
    update(dt,state){motion.update(dt,state)},
    // The mirrors look at the visitor from outside.
    seen(on){figure.inside(!on);motion.seen(on)}
  }
}
