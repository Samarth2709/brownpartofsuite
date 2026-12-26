import {clean,presets} from './spec.js'
import {decode,encode} from './code.js'
import {site} from '../site.js'

// Who the visitor chose, and the people they made. All of it stays in this
// browser: names, looks and small pictures in localStorage, imported 3D files
// in IndexedDB. Everything read back goes through clean() again, so damaged or
// hand-edited data can never stop the page from opening.
//
//   h206.people   {v:1, current:id, draft:spec|null, custom:[spec & {photo}]}
//
// `draft` is a changed but unsaved person who is still being worn.
export const key='h206.people',version=1,most=60
const memory=new Map()
const disk={
  get(k){try{return localStorage.getItem(k)}catch{return memory.get(k)??null}},
  // False when the browser has no room or keeps nothing, as in private windows.
  set(k,v){memory.set(k,v);try{localStorage.setItem(k,v);return true}catch{return false}}
}
const isPhoto=x=>typeof x==='string'&&x.length<60000&&/^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(x)
export const isPreset=id=>presets.some(p=>p.id===id)

export function parse(text){
  const blank={v:version,current:presets[0].id,draft:null,custom:[]}
  if(text==null)return {data:blank,sound:true}
  let raw
  try{raw=JSON.parse(text)}catch{return {data:blank,sound:false}}
  if(!raw||typeof raw!=='object'||!Array.isArray(raw.custom))return {data:blank,sound:false}
  const seen=new Set(),custom=[]
  for(const entry of raw.custom.slice(0,most)){
    if(!entry||typeof entry!=='object')continue
    const spec=clean(entry)
    if(isPreset(spec.id)||!spec.id.startsWith('me-')||seen.has(spec.id))spec.id=fresh(seen)
    seen.add(spec.id)
    custom.push({spec,photo:isPhoto(entry.photo)?entry.photo:null})
  }
  const known=id=>isPreset(id)||seen.has(id)
  const draft=raw.draft&&typeof raw.draft==='object'?clean(raw.draft):null
  return {sound:true,data:{v:version,current:known(raw.current)?raw.current:presets[0].id,draft,custom}}
}
function fresh(taken=new Set()){
  let id
  do id='me-'+Math.floor(Math.random()*36**8).toString(36).padStart(8,'0');while(taken.has(id))
  return id
}

let state=null
const listeners=new Set()
function read(){
  const text=disk.get(key),{data,sound}=parse(text)
  // Keep what could not be read, in case somebody wants to rescue it.
  if(!sound)disk.set(key+'.damaged',String(text).slice(0,200000))
  state=data
  return state
}
const now=()=>state??read()
function write(){
  const s=now()
  const ok=disk.set(key,JSON.stringify({v:version,current:s.current,draft:s.draft,custom:s.custom.map(({spec,photo})=>({...spec,photo}))}))
  for(const f of listeners)f()
  return ok
}
// Another window of the page saved something.
if(typeof addEventListener==='function')addEventListener('storage',e=>{if(e.key===key){state=null;for(const f of listeners)f()}})
export const onChange=f=>{listeners.add(f);return ()=>listeners.delete(f)}

export const customs=()=>now().custom
export const draft=()=>now().draft
export const current=()=>now().current
export const everyone=()=>[...presets.map(spec=>({spec,preset:true,photo:`${site}life/face-${spec.id}.webp`})),...now().custom.map(c=>({...c,preset:false}))]
export const find=id=>everyone().find(p=>p.spec.id===id)??null
// Somebody who looks exactly like this and has the same name, such as a preset
// that comes back through a shared link.
export function twin(spec){
  const code=encode(spec)
  return everyone().find(p=>!p.spec.model&&encode(p.spec)===code)??null
}
export const newId=()=>fresh(new Set(now().custom.map(c=>c.spec.id)))
export const full=()=>now().custom.length>=most

export function choose(id,draft=null){
  const s=now()
  if(find(id))s.current=id
  s.draft=draft?clean(draft):null
  return write()
}
export function save(raw,photo=null){
  const s=now(),spec=clean(raw),old=s.custom.find(c=>c.spec.id===spec.id)
  // 'me-new' is whoever has no place of their own yet.
  if(!spec.id.startsWith('me-')||spec.id==='me-new')spec.id=newId()
  if(old){old.spec=spec;if(isPhoto(photo))old.photo=photo}
  else{if(full())return {spec,ok:false};s.custom.push({spec,photo:isPhoto(photo)?photo:null})}
  s.current=spec.id;s.draft=null
  return {spec,ok:write()}
}
export function remove(id){
  const s=now(),i=s.custom.findIndex(c=>c.spec.id===id)
  if(i<0)return false
  const [{spec}]=s.custom.splice(i,1)
  if(s.current===id)s.current=presets[0].id
  s.draft=null
  if(spec.model&&!s.custom.some(c=>c.spec.model===spec.model))drop(spec.model)
  return write()
}

// Who to be when the page opens: a shared link first, then a named preset,
// then whoever it was last time.
export function recall(query){
  const code=query?.get('who')
  if(code){try{const spec=decode(code);return twin(spec)?.spec??{...spec,id:'shared'}}catch(e){console.warn('Ignored a damaged character link. '+e.message)}}
  const s=now(),wanted=query?.get('as')
  return find(wanted)?.spec??s.draft??find(s.current)?.spec??presets[0]
}

// --- imported files ----------------------------------------------------------

function base(){
  return new Promise((resolve,reject)=>{
    const open=indexedDB.open('h206-people',1)
    open.onupgradeneeded=()=>open.result.createObjectStore('models')
    open.onsuccess=()=>resolve(open.result)
    open.onerror=()=>reject(open.error)
    open.onblocked=()=>reject(new Error('This browser is not ready to store files.'))
  })
}
async function ask(mode,run){
  const db=await base()
  try{
    return await new Promise((resolve,reject)=>{
      const t=db.transaction('models',mode),q=run(t.objectStore('models'))
      t.oncomplete=()=>resolve(q?.result)
      t.onerror=t.onabort=()=>reject(t.error??new Error('The file could not be stored.'))
    })
  }finally{db.close()}
}
export async function keep(buffer){
  const id='m-'+Math.floor(Math.random()*36**8).toString(36).padStart(8,'0')
  await ask('readwrite',s=>s.put(buffer,id))
  return id
}
export const fetchModel=id=>ask('readonly',s=>s.get(id))
export const drop=id=>ask('readwrite',s=>s.delete(id)).catch(()=>{})
