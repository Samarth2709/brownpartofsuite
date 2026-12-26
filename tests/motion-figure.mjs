// A real figure, clothes and all, without a browser. Pictures are left out.
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import * as T from 'three'
import {parse} from '../src/people/pack.js'
import {offer} from '../src/people/motion/clips.js'

const read=file=>readFileSync(new URL('../public/life/'+file,import.meta.url))
T.TextureLoader.prototype.load=()=>new T.Texture()
globalThis.fetch=async url=>new Response(read(String(url).replace('/life/','')))
export const unpack=file=>{const b=gunzipSync(read(file+'.mesh'));return parse(b.buffer.slice(b.byteOffset,b.byteOffset+b.length))}
export const library=offer(unpack('motion'))
const {createFigure}=await import('../src/people/figure.js')
const {presets,clean}=await import('../src/people/spec.js')
const named=Object.fromEntries(presets.map(p=>[p.id,p])),{maya,theo}=named
const vary=(p,body)=>clean({...p,id:null,body:{...p.body,...body}})
// Everybody who can be chosen, and both ends of the sliders.
export const people={...named,
  tall:vary(theo,{height:1,weight:.95,muscle:.6}),small:vary(maya,{height:.05,weight:.12})}
export {createFigure}
