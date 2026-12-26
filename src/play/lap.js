// The controller in the visitor's own hands, and the view of it below the
// screen. The hands belong to the visitor's figure, so here is only a copy of
// the pad with sticks that move, and the lens that looks down at the lap.
import * as T from 'three'
import {group} from '../kit.js'
import {createInputs,heldPad} from './hands.js'

const {atan,atan2,exp,hypot,max,min,sin,cos,PI}=Math
const {lerp}=T.MathUtils
// Where it is held, from the eyes: ahead and below, for ordinary arms.
export const ahead=.33,below=.40
const down=-atan2(below,ahead),far=hypot(below,ahead)

export function createLap({scene,light}){
  const node=group(scene,'Controller in hand'),sticks=heldPad(node)
  node.children[0].name='Held controller'
  node.visible=false
  const strip=new T.MeshBasicMaterial({color:0x6ccfff,toneMapped:false})
  const led=new T.BoxGeometry(.00125,.0008,.027)
  for(const s of [-1,1]){
    const lamp=new T.Mesh(led,strip)
    lamp.position.set(s*.0314,.04625,-.027)
    lamp.rotation.set(.065,-.12*s,0)
    node.add(lamp)
  }
  light?.(node)
  const inputs=createInputs(),camera=new T.PerspectiveCamera(49,1,.024,8)
  const look=new T.Quaternion(),angle=new T.Euler(0,0,0,'YXZ'),scale=new T.Vector3(),draw={camera,objects:[]}
  // How far down from the eyes it is really held, and at what distance.
  // Somebody with short arms, or leaning back, has it nearer.
  let time=0,tilt=down,away=far,fresh=0
  return {node,inputs,
    // Where the pad lies in the room, for the hand to reach.
    rest:{position:new T.Vector3(),quaternion:new T.Quaternion()},
    lie(object){
      fresh=3
      object.updateWorldMatrix(true,false)
      object.matrixWorld.decompose(this.rest.position,this.rest.quaternion,scale)
      node.position.copy(this.rest.position);node.quaternion.copy(this.rest.quaternion)
    },
    update(dt,keys){
      time+=dt
      const i=inputs.update(dt,keys)
      for(const stick of sticks)stick[0]=i.steer
      if(this.eye){
        const p=node.position,e=this.eye.position,flat=hypot(p.x-e.x,p.z-e.z),k=fresh-->0?1:1-exp(-5*dt)
        tilt+=(max(-1.25,min(-.6,atan2(p.y-e.y,flat)))-tilt)*k;away+=(max(.3,min(.8,hypot(flat,p.y-e.y)))-away)*k
      }
      strip.color.setHex(i.boost>.45?0x9dffbb:i.slide>.45?0xffac63:0x6ccfff)
    },
    // Where the hands want it, seen from the eyes. `size` follows the arms.
    hold(eye,size,p,q){
      this.eye=eye
      const yaw=eye.rotation.y,s=sin(yaw),c=cos(yaw),i=inputs.now
      const x=.003*i.steer+.0011*sin(time*1.2),z=-ahead*size
      p.set(eye.position.x+c*x+s*z,eye.position.y-below*size+.0015*sin(time*1.9),eye.position.z-s*x+c*z)
      angle.set(-.144-tilt+down+.032*(i.gas-i.brake)+.012*sin(time*1.45),yaw-.07*i.steer,-.099*i.steer+.005*sin(time*1.38))
      q.setFromEuler(angle)
    },
    // The same view as the room's until the pad is taken. Then the lens turns
    // down to the lap and slides it to the bottom of the picture.
    view(eye,take,figure){
      const {aspect}=eye
      camera.position.copy(eye.position)
      angle.set(tilt,eye.rotation.y,0)
      camera.quaternion.slerpQuaternions(eye.quaternion,look.setFromEuler(angle),take)
      camera.near=eye.near
      camera.fov=2*atan(lerp(1/eye.projectionMatrix.elements[5],.456*far/away*max(1,.78/aspect),take))*180/PI
      camera.setViewOffset(aspect,1,0,-.429*take,aspect,1)
      camera.updateMatrixWorld()
      draw.objects[0]=figure;draw.objects[1]=node
      return draw
    },
    dispose(){
      node.removeFromParent()
      const resources=new Set()
      node.traverse(o=>{if(o.isMesh){resources.add(o.geometry);resources.add(o.material)}})
      for(const item of resources)item.dispose()
    }
  }
}
