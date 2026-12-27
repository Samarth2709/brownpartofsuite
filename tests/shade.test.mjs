import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {reachable,block} from '../src/lighting/reach.js'
import {crossesBox,restingDoors} from '../src/lighting/occluders.js'

// Numbers in 0–1 that are the same on every run.
function dice(seed){
  return ()=>{seed=seed*1664525+1013904223>>>0;return seed/2**32}
}

// Where a ray from p first enters any box, as a share of the way to q.
function firstHit(boxes,p,q){
  let best=Infinity
  for(const [lo,hi] of boxes){
    let near=0,far=1e9
    for(let j=0;j<3;j++){
      const d=q[j]-p[j]
      if(Math.abs(d)<1e-12){if(p[j]<lo[j]||p[j]>hi[j])far=-1;continue}
      const a=(lo[j]-p[j])/d,b=(hi[j]-p[j])/d
      near=Math.max(near,Math.min(a,b));far=Math.min(far,Math.max(a,b))
    }
    if(near<=far)best=Math.min(best,near)
  }
  return best
}

// The depth map of one lamp at p, laid out as src/lighting/shadow.js draws it.
function depthMap(boxes,p,{tile=256,cols=6,half=1.02}={}){
  const n=tile/block,px=2*half/tile,cells=new Map()
  const ray=(f,u,v)=>{const s=f%2?-1:1;return f<2?[s,v,u*s]:f<4?[-u,s,-v*s]:[-u*s,v,s]}
  for(let f=0;f<6;f++)for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    let far=0,close=Infinity
    for(let j=0;j<block;j++)for(let i=0;i<block;i++){
      const d=ray(f,(x*block+i+.5)*px-half,(y*block+j+.5)*px-half)
      const z=firstHit(boxes,p,p.map((v,k)=>v+d[k]))
      far=Math.max(far,z===Infinity?1e4:z);close=Math.min(close,z)
    }
    cells.set(f*n+x+y*1e4,[far,close===Infinity?1e4:close])
  }
  return reachable({texels:(x,y)=>cells.get(x+y*1e4),cols,tile,half})
}

test('a lamp is kept wherever any part of it is seen, and dropped behind walls',()=>{
  // A room with a doorway in one wall, a passage beyond it and a beam.
  const boxes=[
    [[2,-1.4,-6],[2.12,1.3,-.45]],[[2,-1.4,.45],[2.12,1.3,6]],[[2,.7,-.45],[2.12,1.3,.45]],
    [[-6,1.3,-6],[6,1.4,6]],[[-6,-1.5,-6],[6,-1.4,6]],
    [[-6,-1.4,-6],[-5.9,1.3,6]],[[5.9,-1.4,-6],[6,1.3,6]],[[-6,-1.4,-6],[6,1.3,-5.9]],[[-6,-1.4,5.9],[6,1.3,6]],
    [[-1.6,.9,-.1],[-1.5,1.1,2]]]
  const lamp=[-.3,1.12,.2],size=[.16,0,.16],sees=depthMap(boxes,lamp),random=dice(7)
  let kept=0,hidden=0,lit=0
  for(let x=-5.5;x<6;x+=.5)for(let y=-1.25;y<1.3;y+=.5)for(let z=-5.5;z<6;z+=.5){
    const c=[x,y,z],keep=sees(0,lamp,size,c,.25)
    let open=false
    for(let k=0;k<160&&!open;k++){
      const a=random()*2*Math.PI,r=Math.sqrt(random())*.16
      const from=[lamp[0]+r*Math.cos(a),lamp[1],lamp[2]+r*Math.sin(a)]
      const to=c.map(v=>v+(random()-.5)*.5)
      if(boxes.some(([lo,hi])=>to.every((w,i)=>w>=lo[i]&&w<=hi[i])))continue
      open=firstHit(boxes,from,to)>=1
    }
    if(open){lit++;assert.ok(keep,`lit cell ${c} lost its lamp`)}
    else if(keep)kept++
    else hidden++
  }
  assert.ok(lit>800,`${lit} lit`)
  assert.ok(hidden>2*kept,`${hidden} dropped, ${kept} kept without need`)
})

test('a beam is as wide as the lamp at one end and the cell at the other',()=>{
  const box=[[1,.3,-1],[1.1,1,1]]
  assert.equal(crossesBox(box,[0,0,0],[2,0,0],.25,.05),false)
  assert.equal(crossesBox(box,[0,0,0],[2,0,0],.25),false)
  assert.equal(crossesBox(box,[0,0,0],[2,0,0],.6,.05),true)
  assert.equal(crossesBox(box,[0,0,0],[2,.4,0],.1,0),false)
  assert.equal(crossesBox(box,[0,0,0],[2,.7,0],.1,0),true)
  assert.equal(crossesBox(box,[0,.6,0],[.9,.6,0],.05,.05),false,'ends before the box')
})

test('a resting door marks the beams through its panel, a moving one its whole swing',()=>{
  const parent=new T.Group(),hinge=new T.Group();parent.add(hinge);hinge.position.set(2,0,0)
  parent.updateMatrixWorld(true)
  const panel=[[0,-1,-.02],[.9,1,.02]],box=[[1.05,-1,-.95],[2.95,1,.95]]
  const on=new Map(),doors=restingDoors([{box,hinge,panel}],(entry,v)=>on.set(entry,v))
  // Through the closed panel, through the place it opens into, and past both.
  assert.equal(doors.add(0,[2.5,0,-2],[2.5,0,2],.1,.05),true)
  assert.equal(doors.add(1,[1.2,0,-.5],[2.9,0,-.5],.1,.05),true)
  assert.equal(doors.add(2,[5,0,-2],[5,0,2],.1,.05),false)
  const rest=()=>{for(let i=0;i<12;i++)doors.update()}
  rest()
  assert.equal(on.get(0)??true,true)
  assert.equal(on.get(1),false)
  hinge.rotation.y=.02
  assert.equal(doors.update(),true)
  assert.equal(on.get(1),true,'live as soon as it stirs')
  hinge.rotation.y=Math.PI/2
  rest()
  assert.equal(on.get(0),false)
  assert.equal(on.get(1),true,'the open panel stands in this beam')
  assert.equal(doors.update(),false,'nothing left to send once at rest')
})
