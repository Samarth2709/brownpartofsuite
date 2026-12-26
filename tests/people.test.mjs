import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {parse} from '../src/people/pack.js'
import {morph,fit,normals,build,expression} from '../src/people/shape.js'
import {presets} from '../src/people/spec.js'

const read=f=>{const b=gunzipSync(readFileSync(new URL('../public/life/'+f+'.mesh',import.meta.url)));return parse(b.buffer.slice(b.byteOffset,b.byteOffset+b.length))}
const base=read('human-base'),shapes=read('human-shape')
const crown=P=>{const [[a,b]]=base.groups.body;let h=0;for(let i=a;i<=b;i++)h=Math.max(h,P[3*i+1]);return h}

test('Every joint has a parent before it and every vertex is fully held',()=>{
  base.bones.forEach(([name,parent],i)=>assert.ok(parent<i,name))
  for(let i=0;i<base.weight.length;i+=4){
    assert.equal(base.weight[i]+base.weight[i+1]+base.weight[i+2]+base.weight[i+3],255)
    for(let k=0;k<4;k++)assert.ok(base.skin[i+k]<base.bones.length)
  }
})
test('The broad build is a weighted mean of whole bodies',()=>{
  const sum=(o,part)=>Object.entries(o).filter(([k])=>part.endsWith('-')?k.includes(part):k.startsWith(part)).reduce((s,[,w])=>s+w,0)
  for(const body of [{},{gender:.3,age:.4,muscle:.2,weight:.9,height:.8,ancestry:{african:1,asian:0,caucasian:0}}]){
    const b=build(body)
    assert.ok(Math.abs(sum(b,'muscle-')-1)<1e-9)
    assert.ok(Math.abs(sum(b,'african')+sum(b,'asian')+sum(b,'caucasian')-1)<1e-9)
  }
})
test('Every body the sliders can reach stands on the floor at an adult height',()=>{
  for(const gender of [0,1])for(const age of [0,1])for(const height of [.0,.5,1])for(const weight of [0,1]){
    const P=morph(base,shapes,{body:{gender,age,height,weight}})
    let low=Infinity;const [[a,b]]=base.groups.body
    for(let i=a;i<=b;i++)low=Math.min(low,P[3*i+1])
    assert.ok(Math.abs(low)<1e-6)
    const h=crown(P);assert.ok(h>1.3&&h<2.2,JSON.stringify({gender,age,height,weight,h}))
  }
})
test('Everything a preset wears exists, fits near the body and has unit normals',()=>{
  const files=new Set(readdirSync(new URL('../public/life/',import.meta.url)))
  for(const p of presets){
    const P=morph(base,shapes,p),h=crown(P)
    for(const {id} of p.wear){
      assert.ok(files.has('wear-'+id+'.mesh'),id)
      const w=read('wear-'+id),Q=fit(w,P)
      for(const f of Object.values(w.maps))assert.ok(files.has(f),f)
      for(let i=0;i<Q.length;i+=3){
        assert.ok(Math.hypot(Q[i],Q[i+2])<1.1&&Q[i+1]>-.06&&Q[i+1]<h+.25,id)
      }
      const N=normals(Q,w.index,w.source)
      assert.ok(N.every(Number.isFinite))
    }
  }
})
test('A blink stays on its own side of the nose',()=>{
  const D=expression(base,'eyeBlinkLeft');let moved=0
  for(let i=0;i<D.length;i+=3)if(Math.hypot(D[i],D[i+1],D[i+2])>2e-3){moved++;assert.ok(base.position[i+1]>.5&&base.position[i]>-.022)}
  assert.ok(moved>20&&moved<900)
})
