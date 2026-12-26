// Pose the real reader on the CPU, clothes, cap and book included, and hold
// every part against the actual chair, table, laptop, bag and floor.
import * as T from 'three'
import {readFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {student,reader,seat,desk} from '../../src/life/people.js'
import {buildDining} from '../../src/common/dining.js'
import {commonFit} from '../../src/common/index.js'
import {meshTree,crossings} from '../intersections.mjs'

const dining=new T.Group(),root=new T.Group(),v=new T.Vector3()
buildDining(dining,commonFit)
dining.updateMatrixWorld(true)
const source=global.fetch,load=T.TextureLoader.prototype.load
T.TextureLoader.prototype.load=()=>new T.Texture()
global.fetch=async url=>new Response(await readFile('public'+url))
const act=await student(root)
global.fetch=source
T.TextureLoader.prototype.load=load
const {figure}=act,{parts,bones,rest}=figure

// An adult, dressed, with the things that belong to this reader.
assert.ok(figure.height>1.5,'Not grown up')
const worn=reader.wear.map(w=>w.id)
assert.ok(worn.includes('hoodie')&&worn.includes('jeans')&&parts.shoes,'Not dressed')
const [cap,phones,notebook]=['Six-panel cap','Headphones','Pocket notebook'].map(n=>root.getObjectByName(n))
assert.ok(cap&&phones&&notebook)
assert.ok(root.getObjectByName('Reader at the north chair')===act.root)

// Where each vertex is in the room.
const mesh=name=>Object.entries(parts).filter(([k])=>k===name||k.startsWith(name+'-')).map(([,m])=>m)
function posed(m){
  const n=m.geometry.attributes.position.count,out=new Float32Array(3*n)
  for(let i=0;i<n;i++)m.getVertexPosition(i,v).applyMatrix4(m.matrixWorld).toArray(out,3*i)
  return out
}
function tree(m,at,keep=()=>true){
  const g=new T.BufferGeometry(),index=[],from=m.geometry.index.array
  for(let t=0;t<from.length;t+=3)if([0,1,2].some(k=>keep(at,3*from[t+k])))index.push(from[t],from[t+1],from[t+2])
  if(!index.length)return null
  g.setAttribute('position',new T.BufferAttribute(at,3));g.setIndex(index)
  const o=new T.Mesh(g,m.material);o.name=m.name
  return meshTree(o)
}
const named=n=>dining.getObjectByName(n)
const [laptop,satchel]=['Laptop','Soft bag and webbing'].map(n=>meshTree(named(n)))
const table=commonFit.table.h,floor=0
assert.ok(Math.abs(table-desk.y)<.0005,'The table has moved')
const chair=new T.Raycaster()
// Height of the real seat under a point, and of the table's near edge.
function below(objects,x,y,z){
  chair.set(new T.Vector3(x,y,z),new T.Vector3(0,-1,0))
  return chair.intersectObjects(objects,true)[0]?.point.y??-1
}

// The front of the chair's back, in the reader's own axes.
const lean=[]
act(0);root.updateMatrixWorld(true)
const toReader=act.root.matrixWorld.clone().invert()
for(let y=.62;y<.79;y+=.01)for(let x=-.2;x<=.2;x+=.02){
  chair.set(v.set(x,y,.05).applyMatrix4(act.root.matrixWorld),new T.Vector3(0,0,-1).transformDirection(act.root.matrixWorld))
  const hit=chair.intersectObjects(dining.children,true)[0]
  if(hit)lean.push([x,y,hit.point.clone().applyMatrix4(toReader).z])
}
assert.ok(lean.length>100,'No chair behind the reader')
const behind=(x,y)=>lean.reduce((b,p)=>Math.hypot(p[0]-x,p[1]-y)<Math.hypot(b[0]-x,b[1]-y)?p:b)

// The cap and the cushions close round the head without going into it.
act(0)
root.updateMatrixWorld(true)
const head=parts.head,skull=posed(head),toHead=new T.Matrix4().copy(cap.matrixWorld).invert()
let through=0,brow=0
for(let i=0;i<skull.length;i+=3){
  v.fromArray(skull,i).applyMatrix4(toHead)
  // Millimetres of the unscaled crown, whose band is an ellipse.
  if(v.y>.012&&v.y<.075&&Math.hypot(v.x/.0965,(v.z+.006)/.122)>1.03)through++
}
assert.equal(through,0,'The head shows through the cap')
v.copy(rest.eye_l).sub(rest.head).applyMatrix4(bones.head.matrixWorld).applyMatrix4(toHead)
brow=-v.y
assert.ok(brow>.025&&brow<.075,'The cap covers the eyes '+brow)
const ear=[0,0];let pads=0
phones.traverse(o=>{
  if(!o.isMesh)return
  const a=o.geometry.attributes.position
  for(let i=0;i<a.count;i++)if(Math.abs(a.getX(i))>.06)ear[+(a.getX(i)>0)]++
  pads++
})
assert.ok(pads===3&&Math.abs(ear[0]-ear[1])<.05*ear[0],'Both ears are covered')

const hands=mesh('hands')[0],top=mesh('top')[0],legs=mesh('bottom')[0],shoes=mesh('shoes')[0]
const edge=act.root.position.z+desk.edge
const report={seat:[9,-9],sleeve:[9,-9],shoes:[9,-9],hand:-9,book:9,back:-9}
const range=(r,x)=>{r[0]=Math.min(r[0],x);r[1]=Math.max(r[1],x)}
const count=Number(process.argv[2])||64
const toBook=new T.Matrix4(),none={tolerance:.00004}
let rested=0,held=0,leaning=0
for(let i=0;i<count;i++){
  const t=i*1.49
  act(t)
  root.updateMatrixWorld(true)
  for(const m of Object.values(parts))m.skeleton.update()
  const H=posed(hands),C=posed(top),L=posed(legs),S=posed(shoes)
  assert.ok([H,C,L,S].every(a=>a.every(Number.isFinite)),'Lost a vertex')
  // Weight on the seat, both soles on the floor.
  let low=9,sole=9,sleeve=9
  for(let k=0;k<L.length;k+=3){
    const z=L[k+2]-act.root.position.z,x=L[k]-act.root.position.x
    if(z<seat.front-.02&&z>-.2&&Math.abs(x)<.2)low=Math.min(low,L[k+1])
  }
  if(process.env.SHOW&&i===0)for(const [n,A] of [['top',C],['legs',L]]){
    const rows={}
    for(let k=0;k<A.length;k+=3){
      const z=A[k+2]-act.root.position.z,x=A[k]-act.root.position.x
      if(Math.abs(x)>.24||z>.3||z<-.3)continue
      const key=(Math.round(z*20)/20).toFixed(2);rows[key]=Math.min(rows[key]??9,+(A[k+1]-seat.y).toFixed(3))
    }
    console.log(n,JSON.stringify(rows))
  }
  for(let k=1;k<S.length;k+=3)sole=Math.min(sole,S[k])
  range(report.seat,low);range(report.shoes,sole)
  assert.ok(low<seat.y+.012&&low>seat.y-.016,'Off the chair by '+(low-seat.y))
  assert.ok(Math.abs(sole-floor)<.006,'Feet off the floor by '+sole)
  // Loose cloth is pressed flat by the back of the chair, never through it,
  // though a shoulder brushes the rail for a moment in the widest stretch.
  const moving=act.seated.body.busy.some(Boolean)
  let pressed=-9
  for(let k=0;k<C.length;k+=3){
    v.fromArray(C,k).applyMatrix4(toReader)
    if(v.z>-.14||Math.abs(v.x)>.2||v.y<.62||v.y>.785)continue
    pressed=Math.max(pressed,behind(v.x,v.y)[2]-v.z)
  }
  report.back=Math.max(report.back,pressed);if(pressed>.010)leaning++
  assert.ok(pressed<.018,'At '+t+'s the hoodie is '+pressed+' m into the back of the chair')
  // Sleeves bear on the table and nothing sinks into it.
  const slab=(a,name,deep)=>{
    let y=9
    for(let k=0;k<a.length;k+=3)if(a[k+2]>edge+.012&&a[k+1]>table-.045)y=Math.min(y,a[k+1])
    assert.ok(y>table-deep,'At '+t+'s the '+name+' is '+(table-y)+' m into the table')
    return y
  }
  // An arm on its way to the chin brushes the edge of the table.
  sleeve=slab(C,'sleeve',moving?.012:.006);slab(H,'hand',moving?.008:.004)
  if(!moving){range(report.sleeve,sleeve);if(sleeve<table+.006)rested++}
  // The fingers close on the cover. Skin gives by a few millimetres there.
  toBook.copy(notebook.matrixWorld).invert()
  let deepest=0,near=9
  for(let k=0;k<H.length;k+=3){
    v.fromArray(H,k).applyMatrix4(toBook)
    const x=.142-Math.abs(v.x),z=.1125-Math.abs(v.z)
    // The boards are flat but the leaves bow up towards the fold.
    const depth=Math.min(x,z,v.y+.003,.012-v.y)
    deepest=Math.max(deepest,depth)
    if(x>0&&z>0&&v.y<0)near=Math.min(near,-.003-v.y)
  }
  report.hand=Math.max(report.hand,deepest);report.book=Math.min(report.book,near)
  if(near<.004)held++
  assert.ok(deepest<.0095,'At '+t+'s a finger is '+deepest+' m inside the book')
  const book=meshTree(notebook)
  const wanted=(a,k)=>a[k+2]>edge-.02&&a[k+1]>table-.05
  for(const part of [book,tree(hands,H,wanted),tree(top,C,wanted),tree(shoes,S),tree(legs,L,(a,k)=>a[k+1]<.4)]){
    if(!part)continue
    for(const other of [laptop,satchel]){
      const hits=crossings(part,other,none)
      if(hits.length){
        const {f,g,point}=hits[0]
        assert.fail('At '+t+'s '+f.obj.name+' crosses '+g.obj.name+' at '+point.toArray().join(', '))
      }
    }
  }
  assert.ok(new T.Box3().setFromObject(notebook,true).min.y>table-.0005,'The book is in the table')
}
assert.ok(leaning<=.03*count,'Leans into the chair in '+leaning+' of '+count)
assert.ok(rested>.75*count,'Sleeves rest on the table in '+rested+' of '+count)
assert.ok(held>.9*count,'The book is held in '+held+' of '+count)
// Looks up when greeted, jumps once when bumped, and forgets on reset.
const gaze=()=>new T.Vector3(0,0,1).applyQuaternion(bones.head.getWorldQuaternion(new T.Quaternion())).y
const eye=new T.Vector3(1.36,1.55,4.1)
act.reset();act(10,eye);const reading=gaze();act.greet()
for(let k=1;k<45;k++)act(10+k/30,eye)
root.updateMatrixWorld(true)
assert.ok(gaze()>reading+.15,'Did not look up')
assert.equal(act.react({x:0,y:1,z:3}),true);assert.equal(act.react({x:0,y:1,z:3}),false)
act.reset();act(10,eye);root.updateMatrixWorld(true)
assert.ok(Math.abs(gaze()-reading)<.05,'Still looking up after a reset')
const mm=r=>[].concat(r).map(x=>+(1000*x).toFixed(1))
console.log({count,seat:mm(report.seat),sleeve:mm(report.sleeve),soles:mm(report.shoes),fingerInBook:mm(report.hand),clothInChair:mm(report.back),rested,held})
