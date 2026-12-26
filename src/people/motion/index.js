import {loaded,ready} from './clips.js'
import {Visitor} from './visitor.js'
import {collar} from './collar.js'
import {createSeated} from './seated.js'

export {createSeated,ready}

// The visitor's motion for one figure. `before` is the motion of the figure
// they were a moment ago, which carries on in this one. Nothing is drawn until
// the captured clips have arrived, which only matters if ready() wasn't
// awaited first.
export function createMotion(figure,room,before){
  let body=null
  const neck=collar(figure)
  const start=library=>{body=new Visitor(figure,room,library);if(before?.body)body.follow(before.body)}
  figure.root.visible=false
  // A door waits for the hand to get there.
  if(room.walker)room.walker.reach=.24
  if(loaded())start(loaded())
  else ready().then(start)
  return {
    get body(){return body},
    update(dt,state){
      const shown=!!body&&state.walking&&!state.free
      figure.root.visible=shown
      if(shown)body.update(dt,state)
      else if(body)body.fresh=true
    },
    // Mirrors show the head, the visitor's own eyes only the neck below it.
    seen(on){if(neck)neck.visible=!on},
    dispose(){neck?.geometry.dispose();neck?.removeFromParent()}
  }
}
