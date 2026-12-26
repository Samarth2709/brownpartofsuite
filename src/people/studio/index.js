import {createStage} from './stage.js'
import * as store from '../store.js'

// Choosing who you are, on the start menu. This file is the part everybody
// loads: the panel with the name and the faces, and the figure to turn around.
// The editor and the ways to get new people arrive when they are first used.
const $=id=>document.getElementById(id)
const upright=matchMedia('(max-width:760px) and (orientation:portrait)')

export function createStudio(room){
  const {crew,renderer}=room,stage=createStage(room),view=renderer.domElement
  const panel=$('cast'),people=$('people'),chip=$('who')
  // `guest` came with a link and is not kept yet. `busy` is a card that loads.
  let guest=null,busy=null,editor=null,hush=0,wait=0
  if(crew.spec.id==='shared')guest={spec:crew.spec,photo:null,shared:true}

  const cards=()=>[...guest?[guest]:[],...store.everyone().sort((a,b)=>a.preset-b.preset)]
  const entry=id=>cards().find(c=>c.spec.id===id)
  const chosen=()=>busy??crew.spec.id

  function note(text,time=3600){
    const n=$('note')
    n.textContent=text;n.classList.add('shown')
    clearTimeout(hush);hush=setTimeout(()=>n.classList.remove('shown'),time)
  }
  const gone=new Set()
  function face(card,{photo}){
    const old=card.querySelector('img,i')
    if(gone.has(photo))photo=null
    if(old&&(old.getAttribute?.('src')??null)===photo)return
    const pic=document.createElement(photo?'img':'i')
    if(photo){pic.alt='';pic.draggable=false;pic.src=photo;pic.onerror=()=>{gone.add(photo);pic.replaceWith(document.createElement('i'))}}
    old?old.replaceWith(pic):card.prepend(pic)
  }
  // Bring the panel up to date. Cards are reused so that focus stays put.
  function show(){
    const spec=(busy&&entry(busy)?.spec)??crew.spec,list=cards()
    $('you-name').textContent=spec.name
    const changed=!busy&&store.draft()&&crew.spec.id!=='shared'
    $('you-about').textContent=changed?'Changed, not saved yet':spec.about||(entry(spec.id)?.shared?'Shared with you':'One of your own')
    const have=new Map([...people.children].map(c=>[c.dataset.id,c]))
    list.forEach((e,i)=>{
      const {id,name,about}=e.spec
      let card=have.get(id)
      if(!card){
        card=document.createElement('button');card.type='button'
        card.setAttribute('role','radio');card.dataset.id=id
        card.append(document.createElement('span'))
      }
      have.delete(id)
      card.querySelector('span').textContent=name;card.title=about||name
      const on=id===chosen()
      card.setAttribute('aria-checked',String(on));card.tabIndex=on?0:-1
      if(id===busy)card.setAttribute('aria-busy','true');else card.removeAttribute('aria-busy')
      face(card,e)
      if(people.children[i]!==card)people.insertBefore(card,people.children[i]??null)
    })
    for(const old of have.values())old.remove()
    if(!list.some(e=>e.spec.id===chosen()))people.firstElementChild.tabIndex=0
    chip.querySelector('span').textContent=crew.spec.name
    const photo=entry(crew.spec.id)?.photo,img=chip.querySelector('img')
    if(photo){if(img.getAttribute('src')!==photo)img.src=photo}else img.removeAttribute('src')
    img.style.visibility=photo?'':'hidden'
  }
  function reveal(){people.querySelector('[aria-checked=true]')?.scrollIntoView({block:'nearest',inline:'nearest'})}

  // A link names one person. Once somebody else is chosen it no longer does.
  function plainAddress(){
    const url=new URL(location.href)
    if(!url.searchParams.has('who')&&!url.searchParams.has('as'))return
    url.searchParams.delete('who');url.searchParams.delete('as')
    history.replaceState(history.state,'',url)
  }
  // Be somebody else. The latest choice wins when several are made quickly.
  async function choose(id){
    const e=entry(id)
    if(!e||id===chosen()&&!store.draft())return
    busy=id;show();reveal()
    try{
      await crew.become(e.spec)
      if(busy!==id)return
      busy=null
      if(!e.shared){store.choose(id);plainAddress()}
      stage.arrive()
    }catch(error){
      if(busy!==id)return
      busy=null;console.warn(error)
      note(error.message||'That character could not be loaded.')
    }
    show();room.redraw()
  }
  // Wear a person who is not a card, or not yet: a draft, or a new arrival.
  async function wear(spec){busy=null;await crew.become(spec);show();room.redraw()}

  // A small portrait, drawn by the same camera in the same light. The page is
  // drawn again before the browser shows anything, so nothing flickers.
  function photo(w=160,h=200,quality=.82){
    const was=stage.on
    if(!was)return null
    const W=innerWidth,H=innerHeight,tall=Math.min(H,W*h/w),wide=tall*w/h
    const back=stage.portrait({x:(W-wide)/2,y:(H-tall)/2,w:wide,h:tall},[W,H])
    try{
      room.draw()
      const c=document.createElement('canvas'),k=view.width/W;c.width=w;c.height=h
      const g=c.getContext('2d');g.imageSmoothingQuality='high'
      // A card is small and stands on a dark panel, so print it a little lighter.
      g.filter='brightness(1.22) contrast(.97)'
      g.drawImage(view,(W-wide)/2*k,(H-tall)/2*k,wide*k,tall*k,0,0,w,h)
      const url=c.toDataURL('image/webp',quality)
      // Safari does not write WebP.
      return url.startsWith('data:image/webp')?url:c.toDataURL('image/jpeg',quality)
    }finally{back();room.draw()}
  }

  // Tell the stage which part of the page is free for the figure.
  function layout(){
    const W=innerWidth,H=innerHeight
    if(!stage.on)return
    const low=Math.min(H,...['.where','.start','.help','.tools'].map(s=>document.querySelector('#menu '+s)).filter(n=>n?.offsetParent!==null&&n.offsetHeight).map(n=>n.getBoundingClientRect().top))
    document.documentElement.style.setProperty('--menu',Math.round(H-low)+'px')
    if(document.body.classList.contains('clean'))return stage.free({x:0,y:0,w:W,h:H},[W,H])
    if(editor?.open){
      const r=editor.element.getBoundingClientRect()
      stage.free(upright.matches?{x:0,y:14,w:W,h:Math.max(80,r.top-22)}:{x:r.right,y:H*.025,w:W-r.right,h:H*.95},[W,H])
    }else if(upright.matches){
      const a=panel.querySelector('.you').getBoundingClientRect().bottom,b=people.getBoundingClientRect().top
      stage.free({x:0,y:a+4,w:W,h:Math.max(80,b-a-4)},[W,H])
    }else{
      const r=panel.getBoundingClientRect()
      stage.free({x:r.right,y:H*.03,w:W-r.right,h:low-H*.03-6},[W,H])
    }
  }
  const watch=new ResizeObserver(layout)
  for(const n of [panel,panel.querySelector('.you'),$('menu'),document.documentElement])watch.observe(n)
  upright.addEventListener('change',layout)

  function enter(){
    if(room.ready()===false&&document.documentElement.dataset.ready)return
    room.settle();stage.enter()
    panel.hidden=false;chip.hidden=true
    show();layout();stage.jump();reveal();room.redraw()
  }
  function leave(){
    editor?.close()
    stage.leave();panel.hidden=true
    chip.hidden=false;show()
  }

  // --- the panel ---------------------------------------------------------------
  people.addEventListener('click',e=>{const c=e.target.closest('button');if(c)choose(c.dataset.id)})
  people.addEventListener('keydown',e=>{
    const step={ArrowRight:1,ArrowDown:1,ArrowLeft:-1,ArrowUp:-1}[e.code],all=[...people.children]
    const at=all.indexOf(document.activeElement)
    if(at<0||!step&&e.code!=='Home'&&e.code!=='End')return
    e.preventDefault()
    const by=!upright.matches&&/Up|Down/.test(e.code)?step*4:step
    const next=all[e.code==='Home'?0:e.code==='End'?all.length-1:Math.min(all.length-1,Math.max(0,at+by))]
    for(const c of all)c.tabIndex=c===next?0:-1
    next.focus()
    // Loading waits until the arrow keys come to rest.
    clearTimeout(wait);wait=setTimeout(()=>choose(next.dataset.id),260)
  })
  async function using(button,job){
    if(button.getAttribute('aria-busy'))return
    button.setAttribute('aria-busy','true')
    try{return await job()}
    catch(e){console.warn(e);note('That part of the page did not load. Check the connection and try again.')}
    finally{button.removeAttribute('aria-busy')}
  }
  const studio={
    stage,room,crew,store,note,photo,show,wear,choose,layout,enter,leave,plainAddress,
    get on(){return stage.on},
    get still(){return room.reduced&&stage.still},
    get guest(){return guest},
    // The editor's newest description, which the figure may still be catching up with.
    get sharing(){return editor?.open?editor.spec:crew.spec},
    // Somebody was saved, removed or kept.
    settled(){if(guest&&crew.spec.id!=='shared'){guest=null;plainAddress()}show();reveal()},
    async edit(spec=crew.spec,options){
      editor??=(await import('./editor.js')).createEditor(studio)
      await editor.start(spec,options);layout()
    },
    // Resolves once the dialog is up. What happens in it has its own messages.
    async acquire(what){
      const ways=await import('./acquire.js')
      ways[what](studio).catch(e=>{console.warn(e);note('That did not work. Check the connection and try again.')})
    },
    update(dt){stage.update(dt)},
    drawn(){
      // The picture on a shared person's card, once the room is ready.
      if(!guest||guest.photo||!room.ready()||crew.spec.id!=='shared'||editor?.open)return
      guest.photo='';setTimeout(()=>{if(guest&&stage.on)guest.photo=photo();show()},300)
    }
  }
  $('edit').addEventListener('click',()=>using($('edit'),()=>studio.edit()))
  $('new').addEventListener('click',()=>using($('new'),()=>studio.acquire('fresh')))
  $('share').addEventListener('click',()=>using($('share'),()=>studio.acquire('share')))
  chip.addEventListener('click',()=>{enter();$('edit').focus({preventScroll:true})})

  // --- turning the figure --------------------------------------------------------
  let hold=null
  view.addEventListener('pointerdown',e=>{if(stage.on&&e.button===0&&!hold){hold={id:e.pointerId,x:e.clientX};view.setPointerCapture(e.pointerId)}})
  view.addEventListener('pointermove',e=>{if(hold?.id===e.pointerId){stage.turn((e.clientX-hold.x)*.0085);hold.x=e.clientX}})
  for(const end of ['pointerup','pointercancel','lostpointercapture'])view.addEventListener(end,e=>{if(hold?.id===e.pointerId)hold=null})
  view.addEventListener('dblclick',()=>{if(stage.on)stage.face(0)})
  view.addEventListener('keydown',e=>{
    if(!stage.on||e.metaKey||e.ctrlKey||e.altKey)return
    if(e.code==='ArrowLeft'||e.code==='ArrowRight'){stage.turn(e.code==='ArrowLeft'?-.35:.35);e.preventDefault()}
  })
  store.onChange(()=>{if(stage.on)show()})
  addEventListener('resize',()=>{if(stage.on){layout();stage.jump()}})
  chip.hidden=false;show()
  return studio
}
