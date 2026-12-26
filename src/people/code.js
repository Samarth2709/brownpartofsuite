import {VERSION,COMPLEXIONS,PATTERNS,SHAPES,WEAR,SLOTS,clean} from './spec.js'

// A person as a short piece of text, to paste into a message or a link.
//
// One byte for the version, then the numbers in a fixed order: sliders in
// steps of 1/200, colours as three bytes, shapes and clothes by their place in
// the lists of spec.js. Two bytes at the end catch a code that was cut short.
// Whatever comes out has still been through clean(): a code is somebody else's
// data, and is only ever read as numbers and plain text.
const steps=200
const races=['african','asian','caucasian'],sliders=['gender','age','muscle','weight','height','proportions'],marks=['freckles','flush','detail','shine','stubble']
const shapeAt=new Map(SHAPES.map((s,i)=>[s,i])),wearAt=new Map(WEAR.map(([id],i)=>[id,i]))
export const longest=1600

function sum(bytes,n){
  let a=1,b=0
  for(let i=0;i<n;i++){a=(a+bytes[i])%251;b=(b+a)%251}
  return [a,b]
}
export function encode(spec){
  const s=clean(spec),out=[VERSION]
  const count=n=>{while(n>127){out.push(n&127|128);n>>=7}out.push(n)}
  const unit=x=>out.push(Math.round(x*steps)),colour=c=>out.push(c>>16,c>>8&255,c&255)
  const maybe=c=>{if(c==null)out.push(0);else{out.push(1);colour(c)}}
  const text=t=>{const b=new TextEncoder().encode(t);count(b.length);out.push(...b)}
  text(s.name);text(s.about)
  for(const k of sliders)unit(s.body[k])
  for(const k of races)unit(s.body.ancestry[k])
  const shape=Object.entries(s.shape).filter(([,v])=>Math.round(v*steps)>0)
  count(shape.length)
  for(const [name,v] of shape){count(shapeAt.get(name));unit(v)}
  colour(s.skin.tone);out.push(COMPLEXIONS.indexOf(s.skin.complexion))
  for(const k of marks)unit(s.skin[k])
  maybe(s.skin.lips);colour(s.eyes.colour);colour(s.hair.colour);unit(s.hair.grey);maybe(s.brows.colour)
  const worn=s.wear.filter(w=>w.id!=='eyes'&&w.id!=='teeth')
  count(worn.length)
  for(const w of worn){count(wearAt.get(w.id));maybe(w.tint);maybe(w.trim);out.push(PATTERNS.indexOf(w.pattern))}
  out.push(...sum(out,out.length))
  return btoa(String.fromCharCode(...out)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')
}

export class BadCode extends Error{}
// Takes a code or a whole link that carries one.
export function decode(input){
  if(typeof input!=='string')throw new BadCode('That is not a character code.')
  let text=input.trim()
  const link=text.match(/[?&#]who=([^&#\s]+)/)
  if(link)text=link[1]
  text=text.replace(/\s+/g,'')
  if(!text)throw new BadCode('Paste a character code or link first.')
  if(text.length>longest||!/^[A-Za-z0-9_-]+$/.test(text))throw new BadCode('That is not a character code.')
  let bytes
  try{bytes=Uint8Array.from(atob(text.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0))}
  catch{throw new BadCode('That code is incomplete. Copy the whole of it and try again.')}
  if(bytes.length>40&&bytes[0]>VERSION)throw new BadCode('That character was made with a newer version of this page.')
  const end=bytes.length-2,[a,b]=end>0?sum(bytes,end):[]
  if(bytes[end]!==a||bytes[end+1]!==b||bytes[0]!==VERSION)throw new BadCode('That code is incomplete. Copy the whole of it and try again.')
  let at=1
  const next=()=>{if(at>=end)throw new BadCode('That code is damaged.');return bytes[at++]}
  const count=()=>{let n=0,k=0,c;do{c=next();n|=(c&127)<<k;k+=7}while(c&128&&k<21);return n}
  const unit=()=>next()/steps,colour=()=>next()<<16|next()<<8|next(),maybe=()=>next()?colour():null
  const words=()=>{const n=count();if(at+n>end)throw new BadCode('That code is damaged.');at+=n;return new TextDecoder().decode(bytes.subarray(at-n,at))}
  const s={v:VERSION,id:'shared',name:words(),about:words(),body:{ancestry:{}},shape:{},skin:{},wear:[{id:'eyes'},{id:'teeth'}]}
  for(const k of sliders)s.body[k]=unit()
  for(const k of races)s.body.ancestry[k]=unit()
  for(let n=Math.min(count(),SHAPES.length);n--;){const name=SHAPES[count()],v=unit();if(name)s.shape[name]=v}
  s.skin.tone=colour();s.skin.complexion=COMPLEXIONS[next()]
  for(const k of marks)s.skin[k]=unit()
  s.skin.lips=maybe();s.eyes={colour:colour()};s.hair={colour:colour(),grey:unit()};s.brows={colour:maybe()}
  for(let n=Math.min(count(),SLOTS.length);n--;){const id=WEAR[count()]?.[0],tint=maybe(),trim=maybe(),pattern=PATTERNS[next()];s.wear.push({id,tint,trim,pattern})}
  return clean(s)
}
