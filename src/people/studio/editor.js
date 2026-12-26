import './studio.css'
import {clean,plain,slotOf} from '../spec.js'
import * as c from '../catalog.js'
import {el,button,slider,swatches,choices} from './controls.js'
import {ask} from './dialog.js'

// Changing a person: body, face, skin, hair and clothes. The figure in the
// room is the preview. Every change is a new plain description, so undo is a
// list of descriptions and the figure is rebuilt from the newest one.
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
const copy=x=>structuredClone(x)
const longest=80

export function createEditor(studio){
  const {crew,store,stage}=studio
  let open=false,spec=null,base=null,was=null,steps=[],at=0,auto=false,saving=0
  let tab=null,part={},shown=[],timer=0,late=0
  // How each garment was last worn, so that trying another loses nothing.
  const wardrobe=new Map(),last={}

  // --- the figure ----------------------------------------------------------------
  let next=null,working=false
  async function show(){
    next=spec
    if(working)return
    working=true
    clearTimeout(late);late=setTimeout(()=>element.setAttribute('aria-busy','true'),260)
    while(next&&open){
      const now=next;next=null
      try{await crew.become(clean(now))}
      catch(e){console.warn(e);studio.note('That piece did not load. Check the connection and try again.')}
      studio.room.redraw()
      await new Promise(requestAnimationFrame)
    }
    working=false;clearTimeout(late);element.removeAttribute('aria-busy')
  }
  const worn=slot=>spec.wear.find(w=>slotOf(w.id)===slot)??null
  function put(slot,id){
    const others=s=>spec.wear.filter(w=>slotOf(w.id)!==s)
    const from=id=>wardrobe.get(id)??{id,tint:c.starting[id]??null,trim:null,pattern:'plain'}
    if(slot==='outfit'){
      spec.wear=others('outfit')
      if(id)spec.wear=spec.wear.filter(w=>!['top','bottom'].includes(slotOf(w.id)))
      else for(const s of ['top','bottom'])if(last[s])spec.wear.push(from(last[s]))
    }else{
      if((slot==='top'||slot==='bottom')&&worn('outfit')){
        spec.wear=others('outfit')
        const s=slot==='top'?'bottom':'top'
        if(last[s])spec.wear.push(from(last[s]))
      }
      spec.wear=others(slot)
    }
    if(id)spec.wear.push(copy(from(id)))
  }
  function remember(){for(const w of spec.wear){wardrobe.set(w.id,copy(w));last[slotOf(w.id)]=w.id}}

  // --- history -------------------------------------------------------------------
  // A live change moves the figure. A finished one is also a step to undo.
  function live(change){change();spec=clean(spec);remember();show()}
  let key=null,when=0
  function done(id){
    if(same(spec,steps[at]))return
    // A slider moved with the arrow keys is one step, not twenty.
    const now=performance.now(),merge=id&&id===key&&now-when<900&&at===steps.length-1&&at>0
    key=id;when=now
    if(merge)steps[at]=copy(spec)
    else{
      steps=steps.slice(0,at+1);steps.push(copy(spec))
      if(steps.length>longest)steps.shift()
      at=steps.length-1
    }
    settle()
  }
  function go(to){
    if(to<0||to>=steps.length)return
    at=to;key=null;spec=copy(steps[at]);remember();show();settle();panes()
  }
  // Keep the unfinished person across a reload, and the buttons up to date.
  function settle(){
    clearTimeout(timer);timer=setTimeout(keepDraft,350)
    for(const u of shown)u.update()
    name.value=spec.name
    const changed=!same(spec,base),mine=owned()
    undo.disabled=at===0;redo.disabled=at===steps.length-1;reset.disabled=!changed
    save.disabled=mine&&!changed;save.querySelector('span').textContent=mine?changed?'Save':'Saved':'Save as mine'
    another.hidden=!mine;remove.hidden=!mine
  }
  function keepDraft(){clearTimeout(timer);if(open)store.choose(spec.id,same(spec,base)&&store.find(spec.id)?null:spec)}
  const owned=()=>!!store.find(spec.id)&&!store.isPreset(spec.id)
  const dirty=()=>!same(spec,base)||!store.find(spec.id)

  // --- keeping people ------------------------------------------------------------
  function unused(name){
    const taken=new Set(store.everyone().map(p=>p.spec.name))
    if(!taken.has(name))return name
    const stem=name.replace(/ \d+$/,'').slice(0,20)
    let n=2;while(taken.has(stem+' '+n))n++
    return stem+' '+n
  }
  async function keep(fresh){
    if(store.full()&&(fresh||!owned())){studio.note('There is no room for more characters. Delete one first.');return false}
    if(saving)return false
    saving=1
    try{
      // The picture must show what is saved, not a step before it.
      while(working)await new Promise(requestAnimationFrame)
      const who=copy(spec)
      // The line about a preset is theirs, not that of whoever is made from them.
      const from=store.find(spec.id)
      if(from?.preset&&who.about===from.spec.about)who.about='Started from '+from.spec.name
      if(fresh||!owned()){who.id='me-new';who.name=unused(who.name)}
      const photo=studio.photo(),{spec:kept,ok}=store.save(who,photo)
      // Earlier steps can still be undone, as changes to the person now saved.
      steps=steps.map(s=>({...s,id:kept.id}));steps[at]=copy(kept);spec=copy(kept);base=copy(kept);auto=false
      crew.spec.id=kept.id;crew.spec.name=kept.name
      studio.settled();settle()
      studio.note(ok?kept.name+' is saved on this device.':'This browser would not store '+kept.name+'. Copy the share code to keep them.',ok?2600:6000)
      return true
    }finally{saving=0}
  }
  async function drop(){
    const answer=await ask({title:`Delete ${spec.name}?`,text:'They are only kept on this device, so this cannot be undone.',actions:[[null,'Cancel'],['yes','Delete','pill danger']]})
    if(answer!=='yes')return
    store.remove(spec.id);close();studio.settled()
    const first=store.everyone().find(p=>p.preset).spec
    store.choose(first.id);await studio.wear(first);studio.settled();stage.arrive()
  }
  async function finish(){
    if(dirty()){
      const mine=owned()
      const answer=await ask({title:mine?'Save your changes?':'Keep '+spec.name+'?',text:mine?'You changed '+spec.name+' since the last save.':'Saved characters stay on this device, and only here.',
        actions:[['drop',mine?'Discard':'Don’t keep'],['save','Save','primary']]})
      if(answer===null)return
      if(answer==='save'){if(!await keep())return}
      else{
        // Back to the person as saved, or to whoever it was before.
        const back=store.find(spec.id)?.spec??was
        close();store.choose(back.id);await studio.wear(copy(back));studio.settled()
        document.getElementById('edit').focus({preventScroll:true})
        return
      }
    }
    keepDraft();close();studio.settled()
    document.getElementById('edit').focus({preventScroll:true})
  }

  // --- what each part offers -------------------------------------------------------
  const at2=(path)=>path.split('.')
  const field=s=>s.path
    ?slider({...s,get:()=>{const [a,b]=at2(s.path);return spec[a][b]},set:v=>live(()=>{const [a,b]=at2(s.path);spec[a][b]=v}),done})
    :slider({...s,middle:true,get:()=>(spec.shape[s.above]??0)-(spec.shape[s.below]??0),
      set:v=>live(()=>{delete spec.shape[s.above];delete spec.shape[s.below];if(v)spec.shape[v>0?s.above:s.below]=Math.abs(v)}),done})
  const origin=([race,label])=>slider({label,low:'None',high:'All',done,get:()=>spec.body.ancestry[race],set:v=>live(()=>{
    // The three always make one whole person.
    const a=spec.body.ancestry,rest=c.origins.map(o=>o[0]).filter(k=>k!==race),sum=rest[0]?a[rest[0]]+a[rest[1]]:0
    for(const k of rest)a[k]=sum>1e-4?a[k]/sum*(1-v):(1-v)/2
    a[race]=v
  })})
  const forms=c.faceShapes.map(f=>f[0]).filter(Boolean)
  const main=()=>forms.reduce((a,k)=>(spec.shape[k]??0)>(spec.shape[a]??.05)?k:a,null)
  const garment=(slot,label)=>choices({label,options:c.wardrobe[slot],pictures:true,done,get:()=>worn(slot)?.id??null,set:id=>{live(()=>put(slot,id));panes()}})
  const hue=(slot,label,colours,which='tint')=>swatches({label,colours,done,get:()=>worn(slot)?.[which]??null,set:v=>live(()=>{const w=worn(slot);if(w)w[which]=v})})
  function cloth(slot,label){
    const w=worn(slot),out=[garment(slot,label)]
    if(!w)return out
    out.push(hue(slot,'Colour',c.paletteOf(w.id)))
    const more=c.second[w.id]
    if(c.patterned.has(w.id))out.push(choices({label:'Pattern',options:c.patterns,done,get:()=>w.pattern&&worn(slot)?.pattern,set:v=>{live(()=>{const g=worn(slot);g.pattern=v;if(v!=='plain')g.trim??=0xefe9dd});panes()}}))
    if(more||w.pattern!=='plain')out.push(hue(slot,w.pattern!=='plain'?'Second colour':more,[[null,'As made'],...c.cloths],'trim'))
    return out
  }
  const colour=(label,colours,get,set)=>swatches({label,colours,done,get,set:v=>live(()=>set(v))})
  const hint=text=>({element:el('p',{class:'hint',text}),update(){}})
  // [name, how to frame it, its controls]
  const tabs={
    body:['Body',[['Build','whole',()=>c.bodySliders.map(field)],['Figure','whole',()=>c.figureSliders.map(field)]]],
    face:['Face',[
      ...c.faceGroups.map(([label,list],i)=>[label,label==='Ears'?'head':'face',()=>[
        ...i?[]:[choices({label:'Face shape',options:c.faceShapes,done,get:main,set:v=>live(()=>{for(const k of forms)delete spec.shape[k];if(v)spec.shape[v]=.45})})],
        ...list.map(field)]]),
      ['Heritage','head',()=>[hint('Features from different parts of the world, mixed as you like.'),...c.origins.map(origin)]]]],
    skin:['Skin & hair',[
      ['Hair','head',()=>[garment('hair','Style'),colour('Colour',c.hairColours,()=>spec.hair.colour,v=>{spec.hair.colour=v}),field({label:'Grey',low:'None',high:'All',path:'hair.grey'})]],
      ['Skin','face',()=>[colour('Tone',c.tones,()=>spec.skin.tone,v=>{spec.skin.tone=v}),
        choices({label:'Complexion',options:c.complexions,done,get:()=>spec.skin.complexion,set:v=>live(()=>{spec.skin.complexion=v})}),
        ...c.skinSliders.map(field),colour('Lips',c.lipColours,()=>spec.skin.lips,v=>{spec.skin.lips=v})]],
      ['Eyes','face',()=>[colour('Eye colour',c.eyeColours,()=>spec.eyes.colour,v=>{spec.eyes.colour=v}),choices({label:'Lashes',options:c.wardrobe.lashes,done,get:()=>worn('lashes')?.id,set:id=>live(()=>put('lashes',id))})]],
      ['Brows','face',()=>[garment('brows','Shape'),colour('Colour',[[null,'Same as hair'],...c.hairColours],()=>spec.brows.colour,v=>{spec.brows.colour=v})]],
      ['Beard','face',()=>[garment('beard','Style'),field({label:'Stubble',low:'None',high:'Heavy',path:'skin.stubble'})]]]],
    wear:['Clothes',[
      ['Top','torso',()=>worn('outfit')?[hint(c.nameOf(worn('outfit').id)+' covers this. Choose a top to wear separates.'),garment('top','Top')]:cloth('top','Top')],
      ['Bottom','legs',()=>worn('outfit')?[hint(c.nameOf(worn('outfit').id)+' covers this. Choose trousers to wear separates.'),garment('bottom','Bottom')]:cloth('bottom','Bottom')],
      ['Shoes','feet',()=>cloth('shoes','Shoes')],
      ['One-piece','whole',()=>cloth('outfit','One-piece and suits')],
      ['Extras','head',()=>[...cloth('hat','Hat'),...cloth('glasses','Glasses'),...cloth('headphones','Headphones')]]]]
  }

  // --- the panel -------------------------------------------------------------------
  const name=el('input',{class:'called',maxlength:24,spellcheck:'false',autocomplete:'off','aria-label':'Name',on:{
    keydown:e=>{if(e.key==='Enter')name.blur()},
    change(){live(()=>{spec.name=plain(name.value,24,spec.name)});auto=false;done()},focus:()=>name.select()}})
  const tool=(sign,label,click)=>button('',{sign,class:'tool','aria-label':label,title:label,on:{click}})
  const undo=tool('undo','Undo',()=>go(at-1)),redo=tool('redo','Redo',()=>go(at+1))
  const reset=tool('reset','Reset to the last save',()=>{spec=copy(base);remember();show();done();panes()})
  const mix=tool('shuffle','Randomise',async()=>{
    const {randomise}=await import('./random.js'),r=randomise()
    r.id=spec.id;if(!auto){r.name=spec.name;r.about=spec.about}
    spec=r;remember();show();done();panes()
  })
  const save=button('Save',{class:'primary',on:{click:()=>keep()}})
  const another=button('Save as new',{class:'pill',on:{click:()=>keep(true)}})
  const give=tool('share','Share',()=>studio.acquire('share')),remove=tool('bin','Delete this character',drop)
  const heads=el('div',{class:'tabs',role:'tablist','aria-label':'What to change'})
  const parts=el('div',{class:'chips parts',role:'group','aria-label':'Part'}),pane=el('div',{class:'pane',role:'tabpanel',id:'edit-pane',tabindex:-1})
  const plan=el('div',{class:'plan'},heads,parts,pane)
  const element=el('section',{id:'editor','aria-label':'Change character',hidden:true},
    el('header',{},button('Done',{sign:'back',class:'pill done',on:{click:finish}}),name,el('div',{class:'group',role:'toolbar','aria-label':'Changes'},undo,redo,mix,reset)),
    plan,el('footer',{},save,another,el('span',{class:'gap'}),give,remove))
  for(const [id,[label]] of Object.entries(tabs))heads.append(el('button',{type:'button',role:'tab',id:'tab-'+id,'aria-controls':'edit-pane',text:label}))
  heads.addEventListener('click',e=>{const b=e.target.closest('[role=tab]');if(b)turn(b.id.slice(4))})
  heads.addEventListener('keydown',e=>{
    const all=Object.keys(tabs),step={ArrowRight:1,ArrowLeft:-1}[e.code]
    if(!step)return
    e.preventDefault();turn(all[(all.indexOf(tab)+step+all.length)%all.length]);heads.querySelector('[aria-selected=true]').focus()
  })
  parts.addEventListener('click',e=>{const b=e.target.closest('button');if(b){part[tab]=Number(b.value);panes(true)}})

  function turn(to){tab=to;panes(true)}
  // Draw the controls of the chosen part. Focus stays on the same control when
  // a choice adds or removes the ones below it.
  function panes(moved=false){
    const list=tabs[tab][1],now=Math.min(part[tab]??0,list.length-1),[label,frame,make]=list[now]
    const inside=pane.contains(document.activeElement),order=[...pane.querySelectorAll('button,input')].indexOf(document.activeElement),scroll=pane.scrollTop
    for(const h of heads.children){const on=h.id==='tab-'+tab;h.setAttribute('aria-selected',String(on));h.tabIndex=on?0:-1}
    if(moved||parts.dataset.of!==tab){
      parts.dataset.of=tab
      parts.replaceChildren(...list.map(([text],i)=>el('button',{type:'button',value:i,text,'aria-pressed':String(i===now)})))
      parts.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest',inline:'nearest'})
    }
    pane.setAttribute('aria-labelledby','tab-'+tab)
    shown=make();pane.replaceChildren(...shown.map(u=>u.element))
    for(const u of shown)u.update()
    pane.scrollTop=moved?0:scroll
    if(inside&&!moved)pane.querySelectorAll('button,input')[order]?.focus({preventScroll:true})
    if(moved)stage.face(frame==='feet'?.45:frame==='head'?-.35:0)
    stage.focus(frame)
  }

  // --- opening and closing ------------------------------------------------------------
  // `fresh` is a new person, who has not been saved anywhere yet.
  async function start(from,{fresh=false,where}={}){
    const before=copy(crew.spec)
    if(!element.isConnected)document.getElementById('room').append(element)
    open=true;was=before.id==='shared'?before:store.find(before.id)?.spec??store.find(store.current())?.spec??before
    spec=clean(from);if(fresh||spec.id==='shared')spec.id='me-new'
    // Reset leads back to the saved person, even after a reload with changes.
    base=copy(store.find(spec.id)?.spec??spec);steps=[copy(base)];at=0
    if(!same(spec,base)){steps.push(copy(spec));at=1}
    auto=fresh==='auto';key=null;part={};tab=where??tab??'body'
    wardrobe.clear();for(const k in last)delete last[k]
    remember()
    document.body.classList.add('editing');element.hidden=false
    element.classList.toggle('guest',!!spec.model)
    if(spec.model)await visitor()
    else panes(true)
    settle()
    if(!same(spec,before))show()
    heads.querySelector('[aria-selected=true]')?.focus({preventScroll:true})
  }
  // Somebody from a file keeps their own look. Only their size can change.
  function visitor(){
    shown=[hint('This character comes from your own file. Their look belongs to that file, but you can rename them and set their height.'),field(c.bodySliders[1])]
    pane.replaceChildren(...shown.map(u=>u.element));for(const u of shown)u.update()
    stage.face(0);stage.focus('whole')
  }
  function close(){
    if(!open)return
    keepDraft();open=false;next=null;element.hidden=true
    document.body.classList.remove('editing')
    stage.focus('whole');stage.face(0);studio.layout()
  }
  // Single keys belong to the panel while it has them.
  element.addEventListener('keydown',e=>e.stopPropagation())
  addEventListener('keydown',e=>{
    if(!open||document.querySelector('dialog[open]'))return
    const z=e.code==='KeyZ'&&(e.metaKey||e.ctrlKey),y=e.code==='KeyY'&&e.ctrlKey
    if((z||y)&&e.target!==name){go(y||e.shiftKey?at+1:at-1);e.preventDefault()}
    else if(e.code==='Escape'){finish();e.stopImmediatePropagation()}
    // Enter would start the walk, and R would reset the room.
    else if(!element.contains(e.target)&&/^(Enter|KeyR)$/.test(e.code))e.stopImmediatePropagation()
  },true)
  addEventListener('pagehide',()=>{if(open)keepDraft()})
  new ResizeObserver(()=>{if(open)studio.layout()}).observe(element)
  return {element,start,close,get open(){return open},get spec(){return spec}}
}
