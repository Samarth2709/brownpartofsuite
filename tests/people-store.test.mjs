import test from 'node:test'
import assert from 'node:assert/strict'

// A browser's storage, as far as the store needs one.
const box=new Map()
let room=true
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>box.get(k)??null,setItem(k,v){if(!room)throw new Error('full');box.set(k,v)}}})
const store=await import('../src/people/store.js')
const {presets,clean}=await import('../src/people/spec.js')
const {encode}=await import('../src/people/code.js')
const saved=()=>JSON.parse(box.get(store.key))
const photo='data:image/webp;base64,UklGRg=='

test('A new visitor is the first preset',()=>{
  assert.equal(store.recall().id,presets[0].id)
  assert.equal(store.everyone().length,presets.length)
})
test('Each new person gets a place of their own and stays chosen',()=>{
  const a=store.save({...presets[1],id:'me-new',name:'Ann'},photo),b=store.save({...presets[1],id:'me-new',name:'Ben'},'javascript:alert(1)')
  assert.ok(a.ok&&b.ok&&a.spec.id!==b.spec.id&&a.spec.id.startsWith('me-')&&a.spec.id!=='me-new')
  assert.equal(store.recall().name,'Ben')
  assert.equal(saved().custom[0].photo,photo);assert.equal(saved().custom[1].photo,null)
  store.save({...a.spec,name:'Anna'})
  assert.deepEqual(store.customs().map(c=>c.spec.name),['Anna','Ben'])
  assert.equal(store.customs()[0].photo,photo,'the old picture stays')
})
test('Changing a preset never changes the preset',()=>{
  const n=store.customs().length,{spec}=store.save({...presets[0],name:'Mine'})
  assert.notEqual(spec.id,presets[0].id);assert.equal(store.customs().length,n+1)
  assert.equal(store.find(presets[0].id).spec.name,presets[0].name)
})
test('A draft survives a reload until somebody else is chosen',()=>{
  store.choose(presets[2].id,{...presets[2],name:'Halfway'})
  assert.equal(store.recall().name,'Halfway')
  store.choose(presets[3].id)
  assert.equal(store.recall().id,presets[3].id);assert.equal(store.draft(),null)
})
test('Deleting the person being worn goes back to the first preset',()=>{
  const id=store.customs()[0].spec.id
  store.choose(id);assert.ok(store.remove(id))
  assert.equal(store.current(),presets[0].id);assert.equal(store.remove('nobody'),false);assert.equal(store.remove(presets[0].id),false)
})
test('A link comes first, unless it is damaged, and known people are recognised',()=>{
  const code=encode({...presets[1],name:'Visitor'}),quiet=console.warn;console.warn=()=>{}
  assert.equal(store.recall(new URLSearchParams({who:code})).id,'shared')
  assert.equal(store.recall(new URLSearchParams({who:encode(presets[4])})).id,presets[4].id)
  assert.equal(store.recall(new URLSearchParams({who:code.slice(0,50)})).id,presets[0].id)
  assert.equal(store.recall(new URLSearchParams({as:presets[5].id})).id,presets[5].id)
  assert.equal(store.recall(new URLSearchParams({as:'../x'})).id,presets[0].id)
  console.warn=quiet
})
test('Damaged data never stops the page',()=>{
  for(const text of ['','{','null','7','"x"','{}','{"custom":7}','[]']){const {data,sound}=store.parse(text);assert.equal(sound,false,text);assert.equal(data.current,presets[0].id)}
  const {sound,data}=store.parse(JSON.stringify({v:9,current:'gone',draft:'x',custom:[null,7,{id:presets[0].id,name:'Clash'},{id:'me-1'},{id:'me-1'},{id:'me-2',photo:'data:text/html;base64,AAAA',model:'a/b'},...Array(100).fill({})]}))
  assert.ok(sound&&data.custom.length<=store.most&&data.current===presets[0].id&&data.draft===null)
  assert.equal(new Set(data.custom.map(c=>c.spec.id)).size,data.custom.length)
  assert.ok(data.custom.every(c=>!store.isPreset(c.spec.id)&&c.photo===null&&!c.spec.model))
  assert.ok(data.custom.every(c=>assert.deepEqual(clean(c.spec),c.spec)===undefined))
})
test('A browser that stores nothing says so, and the visit goes on',()=>{
  room=false
  const {spec,ok}=store.save({...presets[1],id:'me-new',name:'Ghost'})
  assert.equal(ok,false);assert.equal(store.recall().id,spec.id)
  room=true
})
