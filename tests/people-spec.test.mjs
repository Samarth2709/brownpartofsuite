import test from 'node:test'
import assert from 'node:assert/strict'
import {readdirSync,readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {clean,plain,presets,slotOf,SHAPES,WEAR,PATTERNS} from '../src/people/spec.js'
import {encode,decode,longest,BadCode} from '../src/people/code.js'
import {parse} from '../src/people/pack.js'
import * as catalog from '../src/people/catalog.js'
import {randomise} from '../src/people/studio/random.js'

// The same numbers every run.
const dice=seed=>()=>{seed=seed+0x6d2b79f5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/2**32}
const slots=s=>s.wear.map(w=>slotOf(w.id))
const dressed=s=>slots(s).includes('outfit')||slots(s).includes('top')&&slots(s).includes('bottom')

test('Whatever comes in, a whole and covered person comes out',()=>{
  const odd=[undefined,null,7,'x',[],{},{body:null,wear:'tee',shape:[],skin:7},{wear:[null,{},{id:'__proto__'},{id:'jeans'}]},{wear:[{id:'top'},{id:'hair-buzz',tint:-1}]},
    {body:{gender:NaN,age:-3,height:Infinity,weight:'1'},skin:{tone:1e9},shape:{'head-round':9,'made-up':1,constructor:1}}]
  for(const raw of odd){
    const s=clean(raw)
    assert.ok(dressed(s),JSON.stringify(raw))
    assert.ok(slots(s).includes('eyes')&&slots(s).includes('teeth'))
    for(const v of [...Object.values(s.shape),s.body.gender,s.body.age,s.body.height,s.body.weight])assert.ok(v>=0&&v<=1)
    assert.ok(Object.keys(s.shape).every(k=>SHAPES.includes(k)))
    assert.deepEqual(clean(s),s,'cleaning twice changes nothing')
  }
})
test('Unknown fields and duplicate clothes are dropped, and an outfit replaces both halves',()=>{
  const s=clean({evil:1,wear:[{id:'tee',extra:2},{id:'sweater'},{id:'jeans'},{id:'cap'},{id:'beanie'}]})
  assert.ok(!('evil' in s)&&s.wear.every(w=>Object.keys(w).sort().join()==='id,pattern,tint,trim'))
  assert.equal(new Set(slots(s)).size,s.wear.length)
  assert.ok(s.wear.some(w=>w.id==='sweater')&&s.wear.some(w=>w.id==='beanie'))
  const o=clean({wear:[{id:'tee'},{id:'jeans'},{id:'suit'}]})
  assert.ok(!slots(o).includes('top')&&!slots(o).includes('bottom')&&dressed(o))
})
test('Names keep their letters and lose what could mislead',()=>{
  assert.equal(plain('  Zoë‮ \n Ng\u0000 ',24),'Zoë Ng')
  assert.equal([...clean({name:'😀'.repeat(60)}).name].length,24)
  assert.equal(clean({name:' ​ '}).name,'Someone')
  assert.equal(clean({id:'../../x'}).id,'me-new')
})
test('Every preset is distinct, dressed, unchanged by cleaning, and has a card',()=>{
  const files=new Set(readdirSync(new URL('../public/life/',import.meta.url)))
  assert.ok(presets.length>=6&&presets.length<=8)
  for(const k of ['id','name','about'])assert.equal(new Set(presets.map(p=>p[k])).size,presets.length)
  for(const p of presets){
    assert.deepEqual(clean(p),p);assert.ok(dressed(p)&&slots(p).includes('shoes'),p.id)
    assert.ok(Object.keys(p.shape).length>=6,p.id+' has a face of their own')
    assert.ok(files.has(`face-${p.id}.webp`))
  }
  const mean=k=>presets.reduce((s,p)=>s+p.body[k],0)/presets.length
  assert.ok(Math.abs(mean('gender')-.5)<.2)
})
test('A code brings back the same person',()=>{
  const rng=dice(4)
  for(const p of [...presets,...Array.from({length:300},()=>randomise(rng))]){
    const code=encode(p),back=decode(code)
    assert.match(code,/^[A-Za-z0-9_-]+$/);assert.ok(code.length<400)
    assert.equal(encode(back),code)
    assert.equal(back.name,p.name);assert.deepEqual(back.wear,p.wear)
    for(const k of ['gender','age','height','weight'])assert.ok(Math.abs(back.body[k]-p.body[k])<=.0026)
    assert.equal(decode('https://example.test/h206/?a=1&who='+code+'&b=2').name,p.name)
    assert.equal(decode(' '+code.slice(0,30)+'\n'+code.slice(30)).name,p.name)
  }
})
test('Damaged, foreign and hostile codes are refused in plain words',()=>{
  const code=encode(presets[0])
  for(const bad of [undefined,7,'','   ','hello','<script>alert(1)</script>',code.slice(0,40),code.slice(0,-1),code+'AAAA','A'.repeat(longest+5),'javascript:alert(1)'])
    assert.throws(()=>decode(bad),BadCode,String(bad).slice(0,30))
  const rng=dice(9)
  let through=0
  for(let i=0;i<4000;i++){
    const c=[...code];for(let n=1+Math.floor(3*rng());n--;)c[Math.floor(rng()*c.length)]='ABCDEFGHabcdefgh0123456789-_'[Math.floor(rng()*28)]
    try{const s=decode(c.join(''));through++;assert.deepEqual(clean(s),s);assert.ok(dressed(s))}catch(e){assert.ok(e instanceof BadCode,e.stack)}
  }
  assert.ok(through<80,'most damage is noticed: '+through)
})
test('A random person is an adult in ordinary proportions, dressed from head to toe',()=>{
  const rng=dice(1),seen=new Set()
  for(let i=0;i<3000;i++){
    const s=randomise(rng)
    assert.deepEqual(clean(s),s);assert.ok(dressed(s)&&slots(s).includes('shoes'))
    assert.ok(s.body.height>.05&&s.body.height<.95&&s.body.weight>.05&&s.body.weight<.95)
    if(slots(s).includes('beard'))assert.ok(s.body.gender>.6)
    seen.add(s.wear.map(w=>w.id).join())
  }
  assert.ok(seen.size>1200,'variety: '+seen.size)
})
test('The catalogue and the files agree',()=>{
  const files=new Set(readdirSync(new URL('../public/life/',import.meta.url))),offered=Object.values(catalog.wardrobe).flat().map(([id])=>id).filter(Boolean)
  assert.equal(new Set(offered).size,offered.length)
  for(const [id] of WEAR){
    assert.ok(files.has(`wear-${id}.mesh`),id)
    const slot=slotOf(id)
    if(!/^(eyes|teeth|lashes)$/.test(slot)){assert.ok(offered.includes(id),id);assert.ok(files.has(`wear-pic-${id}.webp`),'picture of '+id)}
    const zipped=gunzipSync(readFileSync(new URL(`../public/life/wear-${id}.mesh`,import.meta.url))),pack=parse(zipped.buffer.slice(zipped.byteOffset,zipped.byteOffset+zipped.length))
    assert.equal(pack.id,id);assert.equal(pack.kind,slot,id)
    for(const f of Object.values(pack.maps))assert.ok(files.has(f),f)
  }
  assert.ok(offered.every(id=>slotOf(id)))
  const hair=WEAR.filter(([,s])=>s==='hair').length;assert.ok(hair>=8)
  for(const [,list] of [...catalog.faceGroups,['body',catalog.figureSliders]])for(const s of list)assert.ok(SHAPES.includes(s.below)&&SHAPES.includes(s.above),s.label)
  const face=catalog.faceGroups.flatMap(([,l])=>l);assert.ok(face.length>=15&&face.length<=25)
  assert.ok(catalog.patterns.every(([k])=>PATTERNS.includes(k)))
})
