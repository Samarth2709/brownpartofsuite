import * as T from 'three'
import {site} from '../../site.js'

// Pictures shared by every figure. They stay loaded when a person is replaced.
const loader=new T.TextureLoader(),maps=new Map()
export function texture(file,srgb=false,repeat=false){
  const key=file+srgb
  if(!maps.has(key)){
    const t=loader.load(site+'life/'+file,()=>t.dispatchEvent({type:'ready'}))
    t.name=file;t.anisotropy=8
    if(srgb)t.colorSpace=T.SRGBColorSpace
    if(repeat)t.wrapS=t.wrapT=T.RepeatWrapping
    maps.set(key,t)
  }
  return maps.get(key)
}
// Every picture loaded so far, for the warm-up before the first frame.
export const loaded=()=>[...maps.values()]
// Stands in where a garment has no map of its own, so that one shader
// program covers them all.
const flats={}
export function flat(name,...bytes){
  if(!flats[name]){
    const t=flats[name]=new T.DataTexture(new Uint8Array(bytes),1,1)
    t.name=name;t.needsUpdate=true
  }
  return flats[name]
}
