import './studio.css'
import {el,button} from './controls.js'
import {ask} from './dialog.js'
import {clean} from '../spec.js'
import {encode,decode,BadCode} from '../code.js'

// Ways to get somebody new, and to give somebody away. Nothing here talks to a
// server: a character travels as a short text that its owner copies.
const way=(sign,title,text,click)=>{
  const b=button('',{sign,on:{click}});b.append(el('strong',{text:title}),el('small',{text}));return b
}
const scratch={id:'me-new',name:'New person',body:{gender:.5,age:.06,muscle:.5,weight:.48,height:.55,proportions:.5,ancestry:{african:.33,asian:.33,caucasian:.34}},
  skin:{tone:0xc28a63,flush:.3},eyes:{colour:0x4a2c18},hair:{colour:0x2a1c14},
  wear:[{id:'lashes-01'},{id:'brows-01'},{id:'hair-short-03'},{id:'tee',tint:0xd8cfbd},{id:'jeans',tint:0x3d4d66},{id:'sneakers',tint:0xf1eee6}]}

export async function fresh(studio){
  const {crew,note}=studio,now=crew.spec
  const answer=await ask({title:'Someone new',wide:true,body(end){
    const wrong=el('p',{class:'wrong',role:'alert',hidden:true})
    const code=el('input',{type:'text',placeholder:'Paste a character code or link',maxlength:4000,spellcheck:'false',autocomplete:'off',autocapitalize:'off','aria-label':'Character code or link'})
    const add=()=>{
      try{end({code:decode(code.value)})}
      catch(e){wrong.textContent=e instanceof BadCode?e.message:'That is not a character code.';wrong.hidden=false;code.focus()}
    }
    // Without this the same key press would go on to the button that gets the focus back.
    code.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();add()}})
    const file=el('input',{type:'file',accept:'.glb,.vrm,model/gltf-binary',hidden:true,'aria-label':'3D character file',on:{change(){if(file.files[0])end({file:file.files[0]})}}})
    return [el('div',{class:'ways'},
      way('shuffle','Surprise me','A random person to change as you like',()=>end('random')),
      way('person','Start from scratch','An average figure in plain clothes',()=>end('scratch')),
      ...now.model?[]:[way('copy','Copy '+now.name,'The same person, to take in another direction',()=>end('copy'))],
      way('file','Import a 3D figure','A rigged .glb or .vrm file. It stays on this device',()=>file.click())),
      el('label',{class:'over',text:'Somebody sent you a code?'}),el('div',{class:'line'},code,button('Add',{class:'pill',on:{click:add}})),wrong,file]
  }})
  if(!answer)return
  if(answer==='random'){const {randomise}=await import('./random.js');return studio.edit(randomise(),{fresh:'auto'})}
  if(answer==='scratch')return studio.edit(clean(scratch),{fresh:true})
  if(answer==='copy')return studio.edit({...structuredClone(now),about:''},{fresh:true})
  if(answer.code)return arrive(studio,answer.code)
  if(answer.file)return bring(studio,answer.file)
}
// Somebody from a code is saved at once, under their own name.
async function arrive(studio,spec){
  const {store,note}=studio,known=store.twin(spec)
  if(known){await studio.choose(known.spec.id);return note(spec.name+' is already one of your characters.')}
  if(store.full())return note('There is no room for more characters. Delete one first.')
  await studio.wear({...spec,id:'me-new'})
  await still()
  const {spec:kept,ok}=store.save({...spec,id:'me-new'},studio.photo())
  studio.crew.spec.id=kept.id
  studio.settled();studio.stage.arrive()
  note(ok?kept.name+' has joined your characters.':'This browser would not store '+kept.name+', but you can walk as them now.',ok?3200:6000)
}
const still=()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))

async function bring(studio,file){
  const {store,note}=studio
  if(store.full())return note('There is no room for more characters. Delete one first.')
  note('Reading '+file.name.slice(0,40)+'…',60000)
  const {examine,most}=await import('../import.js')
  let key=null
  try{
    if(file.size>most)throw new Error(`That file is ${Math.round(file.size/1e6)} MB. The most this page takes is ${Math.round(most/1e6)} MB.`)
    const buffer=await file.arrayBuffer(),{name,keep}=await examine(buffer)
    try{key=await store.keep(buffer)}catch{throw new Error('This browser has no room to store that file.')}
    keep(key)
    const spec=clean({id:'me-new',name:name||file.name.replace(/\.[^.]+$/,'').replace(/[_-]+/g,' ').replace(/^./,c=>c.toUpperCase()).slice(0,24),about:'From your own file',body:{height:.6},model:key})
    await studio.wear(spec);await still()
    const {spec:kept}=store.save(spec,studio.photo())
    studio.crew.spec.id=kept.id
    studio.settled();studio.stage.arrive()
    note(kept.name+' has joined your characters. The file stays on this device.',4200)
  }catch(e){
    if(key){
      store.drop(key)
      if(studio.crew.spec.model===key)await studio.wear(store.find(store.current()).spec)
    }
    note(e.message||'That file could not be read.',7000)
  }
}

export async function share(studio){
  const {crew,note}=studio,spec=studio.sharing??crew.spec
  if(spec.model)return ask({title:'Only on this device',text:`${spec.name} comes from your own file, which is too large for a code. Share the file itself, if its licence allows, and others can import it here.`,actions:[[null,'Close','primary']]})
  const code=encode(spec),url=new URL(location.pathname,location.origin);url.searchParams.set('who',code)
  await ask({title:'Share '+spec.name,wide:true,text:'Anyone who opens this link walks in as '+spec.name+'. The whole character is in the link, and nothing is uploaded.',body(){
    const text=el('textarea',{readonly:true,rows:4,'aria-label':'Character code',on:{focus:()=>text.select()}});text.value=code
    const copied=(b,what)=>async()=>{
      try{await navigator.clipboard.writeText(what)}
      catch{text.value=what;text.focus();text.select();if(!document.execCommand('copy'))return note('Select the text and copy it.')}
      const s=b.querySelector('span'),was=s.textContent;s.textContent='Copied';setTimeout(()=>{s.textContent=was},1800)
    }
    const link=button('Copy link',{sign:'link',class:'primary'}),plain=button('Copy code',{class:'pill'})
    link.addEventListener('click',copied(link,url.href));plain.addEventListener('click',copied(plain,code))
    return [el('label',{class:'over',text:'Character code'}),text,el('p',{class:'small',text:'To use a code, choose New and paste it.'}),el('footer',{},plain,link)]
  }})
}
