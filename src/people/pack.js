import {site} from '../site.js'

// Read a gzipped figure asset. See scripts/people/pack.py for the layout.
const kinds={f32:Float32Array,i16:Int16Array,u16:Uint16Array,u8:Uint8Array,i8:Int8Array,u32:Uint32Array}
const cache=new Map()

export function parse(buffer){
  const n=new Uint32Array(buffer,0,1)[0]
  const {arrays,...info}=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,4,n)))
  const data={}
  for(const [name,kind,at,count] of arrays)data[name]=new kinds[kind](buffer,4+n+at,count)
  return {...info,...data}
}
export async function inflate(stream){
  return new Response(stream.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
}
// Files are fetched once and shared by every figure. Treat them as read-only.
export function load(file){
  if(!cache.has(file)){
    const job=fetch(site+'life/'+file+'.mesh').then(async r=>{
      if(!r.ok)throw new Error('Missing figure asset '+file)
      return parse(await inflate(r.body))
    })
    job.catch(()=>cache.delete(file))
    cache.set(file,job)
  }
  return cache.get(file)
}
