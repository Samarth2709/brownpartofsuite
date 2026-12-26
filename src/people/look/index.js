import {skin} from './skin.js'
import {eyes,teeth,adornEyes,adornTeeth} from './eyes.js'
import {hair,adornHair} from './hair.js'
import {cloth} from './cloth.js'
import {adornFolds} from './folds.js'
import {adornSkin} from './adorn.js'
import {texture,loaded} from './textures.js'
export {texture,loaded}

// Materials for a figure. `part` is head, hands, body or a kind of clothing.
// Everything returns a MeshStandardMaterial so that the room's lighting can
// adopt it like any other surface.
export function material(part,spec,wear,look={}){
  if(!wear)return skin(part,spec)
  if(part==='eyes')return eyes(spec)
  if(part==='teeth')return teeth(spec,texture(wear.maps.albedo,true))
  if(['hair','brows','lashes','beard'].includes(part)&&wear.maps?.albedo)return hair(part,spec,wear)
  return cloth(part,spec,wear,look)
}

// Extra data the materials read at each corner. `from` lists the vertex of the
// shared body, or of the garment, behind every corner of the drawn mesh.
export function adorn(mesh,part,from,{wear,...body}){
  if(!wear)return adornSkin(mesh.geometry,part,from,body)
  if(part==='eyes')return adornEyes(mesh,body)
  if(part==='teeth')return adornTeeth(mesh,body.parts.head)
  if(['hair','brows','lashes','beard'].includes(part)&&wear.maps?.albedo){
    adornHair(mesh,wear,from,body.P)
    mesh.material.userData.hub?.copy(body.rest.head)
    if(part==='hair')mesh.userData.cutout=texture(wear.maps.albedo,true)
  }else adornFolds(mesh,body)
}
