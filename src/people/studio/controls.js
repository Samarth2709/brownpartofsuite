import {site} from '../../site.js'

// The form parts of the editor. Native inputs do the work, so the keyboard,
// touch and screen readers behave as people expect. Text goes in as text only.
export function el(tag,props={},...children){
  const n=document.createElement(tag)
  for(const [k,v] of Object.entries(props)){
    if(v==null||v===false)continue
    if(k==='on')for(const [name,f] of Object.entries(v))n.addEventListener(name,f)
    else if(k==='text')n.textContent=v
    else n.setAttribute(k,v===true?'':v)
  }
  n.append(...children.filter(c=>c!=null))
  return n
}
const drawings={
  back:'M15 5l-7 7 7 7',undo:'M9 6 4 11l5 5M4 11h10a6 6 0 0 1 0 12h-3',redo:'m15 6 5 5-5 5M20 11H10a6 6 0 0 0 0 12h3',
  shuffle:'M3 7h3.5c5 0 6 10 11 10H21m-3-3 3 3-3 3M3 17h3.5c1.8 0 3-1.300 4-3M14 9.500C15 8 16 7 17.500 7H21m-3-3 3 3-3 3',
  reset:'M4 5v6h6M4.2 11a8.3 8.3 0 1 1 2.2 7.1',share:'M12 15V4m0 0L8 8m4-4 4 4M5 13v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5',
  bin:'M4 7h16M9 7V4h6v3M6.500 7l1 13h9l1-13M10 11v5M14 11v5',close:'m6 6 12 12M18 6 6 18',plus:'M12 5v14M5 12h14',copy:'M9 9h11v11H9zM15 9V4H4v11h5',
  file:'M6 3h8l5 5v13H6zM14 3v5h5M12.500 18v-6m-2.500 2.500 2.500-2.500 2.500 2.500',link:'M10 14a4 4 0 0 0 6 .5l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6-.5l-3 3a4 4 0 0 0 6 6l1-1',person:'M12 12a4.500 4.500 0 1 0 0-9 4.500 4.500 0 0 0 0 9ZM3.500 21c.7-4.500 4-6 8.500-6s7.800 1.500 8.500 6'
}
export function icon(name){
  const ns='http://www.w3.org/2000/svg',s=document.createElementNS(ns,'svg'),p=document.createElementNS(ns,'path')
  s.setAttribute('viewBox',name==='undo'||name==='redo'?'0 1 24 24':'0 0 24 24');s.setAttribute('aria-hidden','true')
  p.setAttribute('d',drawings[name]);s.append(p)
  return s
}
export const button=(text,{sign,...props}={})=>el('button',{type:'button',...props},sign?icon(sign):null,text?el('span',{text}):null)

let count=0
const keep=(list,on)=>{for(const b of list){const is=b===on;b.setAttribute('aria-checked',String(is));b.tabIndex=is?0:-1}if(!on&&list[0])list[0].tabIndex=0}
// One choice out of several, moved through with the arrow keys.
function radios(box,pick){
  box.addEventListener('click',e=>{const b=e.target.closest('[role=radio]');if(b)pick(b)})
  box.addEventListener('keydown',e=>{
    const all=[...box.querySelectorAll('[role=radio]')],at=all.indexOf(document.activeElement)
    const step={ArrowRight:1,ArrowDown:1,ArrowLeft:-1,ArrowUp:-1}[e.code]
    if(at<0||!step)return
    e.preventDefault()
    const next=all[(at+step+all.length)%all.length]
    next.focus();pick(next)
  })
}

// A value from 0 to 1, or from -1 to 1 around an ordinary middle.
export function slider({label,low,high,middle=false,get,set,done}){
  const id='slide-'+ ++count,input=el('input',{type:'range',id,min:middle?-100:0,max:100,step:1})
  const element=el('div',{class:'slide'+(middle?' middle':'')},el('span',{text:low,'aria-hidden':true}),el('label',{for:id,text:label}),el('span',{text:high,'aria-hidden':true}),input)
  function say(){
    const v=+input.value,part=middle?(v+100)/2:v
    input.setAttribute('aria-valuetext',!middle?v+'% '+high.toLowerCase():v?Math.abs(v)+'% '+(v<0?low:high).toLowerCase():'Average')
    input.style.setProperty('--a',(middle?Math.min(50,part):0)+'%');input.style.setProperty('--b',(middle?Math.max(50,part):part)+'%')
  }
  input.addEventListener('input',()=>{
    // The ordinary middle is easy to find again.
    if(middle&&Math.abs(input.value)<4&&Math.abs(input.value)>1)input.value=0
    set(input.value/100);say()
  })
  input.addEventListener('change',()=>done(id))
  if(middle)input.addEventListener('dblclick',()=>{input.value=0;set(0);say();done(id)})
  return {element,update(){input.value=Math.round(get()*100);say()}}
}

const hex=c=>'#'+c.toString(16).padStart(6,'0')
export function swatches({label,colours,get,set,done,any=true}){
  const id='tint-'+ ++count,name=el('b'),row=el('div',{class:'tints',role:'radiogroup','aria-labelledby':id})
  const dots=colours.map(([value,text])=>{
    const b=el('button',{type:'button',role:'radio',title:text,'aria-label':text,class:value==null?'none':null})
    if(value!=null)b.style.setProperty('--c',hex(value))
    b.value=value??'';return b
  })
  row.append(...dots)
  let other=null,input=null
  if(any){
    input=el('input',{type:'color','aria-label':'Mix another colour for '+label.toLowerCase(),title:'Mix another colour'})
    other=el('span',{class:'mix'},input);row.append(other)
    input.addEventListener('input',()=>{set(parseInt(input.value.slice(1),16));update()})
    input.addEventListener('change',()=>done(id))
  }
  radios(row,b=>{set(b.value===''?null:Number(b.value));update();done(id)})
  function update(){
    const now=get(),on=dots.find(b=>b.value===String(now??''))
    keep(dots,on)
    name.textContent=on?on.title:now==null?'':'Mixed'
    if(input){
      other.classList.toggle('on',!on&&now!=null)
      if(now!=null)input.value=hex(now)
      other.style.setProperty('--c',!on&&now!=null?hex(now):'transparent')
    }
  }
  return {element:el('div',{class:'field'},el('div',{class:'name',id},el('span',{text:label}),name),row),update}
}

// Named choices, with a picture where there is one.
export function choices({label,options,get,set,done,pictures=false}){
  const id='pick-'+ ++count,row=el('div',{class:pictures?'tiles':'chips',role:'radiogroup','aria-labelledby':id})
  const all=options.map(([value,text])=>{
    const b=el('button',{type:'button',role:'radio'})
    if(pictures){
      const pic=value?el('img',{alt:'',loading:'lazy',draggable:'false',src:`${site}life/wear-pic-${value}.webp`}):el('i')
      if(value)pic.addEventListener('error',()=>pic.replaceWith(el('i')))
      b.append(pic)
    }
    b.append(el('span',{text}));b.value=value??'';return b
  })
  row.append(...all)
  radios(row,b=>{set(b.value||null);update();done(id)})
  const update=()=>keep(all,all.find(b=>b.value===(get()??'')))
  return {element:el('div',{class:'field'},label?el('div',{class:'name',id},el('span',{text:label})):null,row),update}
}
