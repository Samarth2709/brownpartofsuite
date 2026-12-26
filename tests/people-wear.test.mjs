import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {parse} from '../src/people/pack.js'
import {morph,fit,layer,normals} from '../src/people/shape.js'
import {WEAR} from '../src/people/spec.js'

const read=f=>{const b=gunzipSync(readFileSync(new URL('../public/life/'+f+'.mesh',import.meta.url)));return parse(b.buffer.slice(b.byteOffset,b.byteOffset+b.length))}
const base=read('human-base'),shapes=read('human-shape'),of=slot=>WEAR.filter(([,s])=>s===slot).map(([id])=>read('wear-'+id))
const bodies=[{gender:.05,age:.05},{gender:.95,age:.1},{gender:.1,weight:.95,age:.5},{gender:.95,weight:1,muscle:.3,age:.7},{gender:.1,weight:.05,height:.9},{gender:.9,muscle:1,height:1}]
const rounder={'measure-hips-circ-incr':1,'measure-waist-circ-incr':1},slimmer={'measure-hips-circ-decr':1,'measure-waist-circ-decr':1}
const count=base.groups.body[0][1]+1,joint=i=>base.bones[base.skin[4*i]][0],B=base.position
// Skin that must never be seen: from below the collar down to the thighs. An
// armpit may show inside a short sleeve.
let low=Infinity;for(let i=0;i<count;i++)low=Math.min(low,B[3*i+1])
const trunk=[];for(let i=0;i<count;i++){
  const y=B[3*i+1]-low
  if(/^spine|^pelvis/.test(joint(i))&&y>.8&&y<1.2&&(y<1.08||Math.abs(B[3*i])<.12)||/^thigh/.test(joint(i))&&y>.74&&y<.95)trunk.push(i)
}

// Whether cloth lies over a point of the skin, looking straight out.
function covered(P,N,i,layers){
  const o=[P[3*i],P[3*i+1],P[3*i+2]],d=[N[3*i],N[3*i+1],N[3*i+2]]
  for(const {Q,index,source,boxes} of layers)for(let t=0;t<index.length;t+=3){
    const b=2*t
    if(boxes[b]>o[0]+.12||boxes[b+1]<o[0]-.12||boxes[b+2]>o[1]+.12||boxes[b+3]<o[1]-.12||boxes[b+4]>o[2]+.12||boxes[b+5]<o[2]-.12)continue
    const [A,E,F]=[0,1,2].map(k=>3*source[index[t+k]])
    const e=[Q[E]-Q[A],Q[E+1]-Q[A+1],Q[E+2]-Q[A+2]],f=[Q[F]-Q[A],Q[F+1]-Q[A+1],Q[F+2]-Q[A+2]]
    const p=[d[1]*f[2]-d[2]*f[1],d[2]*f[0]-d[0]*f[2],d[0]*f[1]-d[1]*f[0]],det=e[0]*p[0]+e[1]*p[1]+e[2]*p[2]
    if(Math.abs(det)<1e-12)continue
    const s=[o[0]-Q[A],o[1]-Q[A+1],o[2]-Q[A+2]],u=(s[0]*p[0]+s[1]*p[1]+s[2]*p[2])/det
    if(u<-1e-3||u>1.001)continue
    const q=[s[1]*e[2]-s[2]*e[1],s[2]*e[0]-s[0]*e[2],s[0]*e[1]-s[1]*e[0]],v=(d[0]*q[0]+d[1]*q[1]+d[2]*q[2])/det
    if(v<-1e-3||u+v>1.001)continue
    const far=(f[0]*q[0]+f[1]*q[1]+f[2]*q[2])/det
    if(far>-.0005&&far<.12)return true
  }
  return false
}
function hang(list,P){
  const hung=list.map(w=>fit(w,P))
  if(list.length===2)layer(list[0],hung[0],list[1],hung[1],.004)
  return list.map((w,k)=>{
    const Q=hung[k],boxes=new Float32Array(2*w.index.length)
    for(let t=0;t<w.index.length;t+=3)for(let c=0;c<3;c++){
      const v=[0,1,2].map(n=>Q[3*w.source[w.index[t+n]]+c]);boxes[2*t+2*c]=Math.min(...v);boxes[2*t+2*c+1]=Math.max(...v)
    }
    return {Q,index:w.index,source:w.source,boxes}
  })
}
const sets=[...of('top').flatMap((t,i)=>{const b=of('bottom');return [[t,b[i%b.length]],[t,b[(i+3)%b.length]]]}),...of('outfit').map(o=>[o])]

test('The trunk is under cloth in every set of clothes and at every size',()=>{
  assert.ok(trunk.length>600)
  for(const [k,body] of bodies.entries()){
    const P=morph(base,shapes,{body,shape:k%2?slimmer:rounder}),N=normals(P,base.index,base.source)
    for(const set of sets){
      const hidden=new Set(set.flatMap(w=>[...w.hide])),open=trunk.filter(i=>!hidden.has(i)),layers=hang(set,P)
      const bare=open.filter(i=>!covered(P,N,i,layers))
      assert.ok(bare.length===0,`${set.map(w=>w.id).join(' + ')} on body ${k}: ${bare.length} bare of ${open.length}, such as ${bare.slice(0,3).map(i=>[0,1,2].map(c=>P[3*i+c].toFixed(2)).join(' '))}`)
    }
  }
})
test('No sleeve hides the hand beyond it',()=>{
  for(const w of [...of('top'),...of('outfit')])for(const i of w.hide)assert.ok(!/^(index|middle|ring|pinky|thumb_0[23])/.test(joint(i)),w.id+' '+joint(i))
})
test('A top leaves the head alone, and the waist of the trousers below it',()=>{
  for(const w of of('top'))for(const i of w.hide)assert.ok(joint(i)!=='head'&&B[3*i+1]-low>.8,`${w.id} ${joint(i)} ${(B[3*i+1]-low).toFixed(2)}`)
  for(const w of [...of('outfit'),...of('bottom'),...of('shoes')])for(const i of w.hide)assert.ok(joint(i)!=='head',w.id)
})
test('Cloth is never sewn to more than four joints, nor to a limb far away',()=>{
  for(const slot of ['top','bottom','outfit','shoes'])for(const w of of(slot)){
    for(let i=0;i<w.weight.length;i+=4)assert.ok(Math.abs(w.weight[i]+w.weight[i+1]+w.weight[i+2]+w.weight[i+3]-255)<=1,w.id)
    if(slot==='shoes')for(let i=0;i<w.skin.length;i++)if(w.weight[i]>12)assert.match(base.bones[w.skin[i]][0],/^(calf|foot|ball)/,w.id)
  }
})
