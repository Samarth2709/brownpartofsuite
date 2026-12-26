import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {contact,sitDown,standUp} from '../src/play/seating.js'
import {createHands} from '../src/play/hands.js'
import {pad} from '../src/detail/gamepad.js'

const height=.45,hz=240
function path(move,far){
  const rows=[]
  for(let i=0;;i++){
    const m=move(i/hz,far,height)
    rows.push(m)
    if(m.done)return rows
    assert.ok(i<4*hz)
  }
}
const rate=(rows,key)=>rows.slice(1).map((r,i)=>(r[key]-rows[i][key])*hz)

for(const far of [.4,1.26,2.4])test('Sit and stand carry weight without a jump, '+far+' m from the seat',()=>{
  const down=path(sitDown,far),up=path(standUp,far)
  for(const [rows,keys] of [[down,['across','drop','lean','bend','turn','zoom','take']],
      [up,['across','rise','lean','bend','turn','zoom','take']]])for(const key of keys){
    const v=rate(rows,key)
    assert.ok(Math.max(...v.map(Math.abs))<4.2,key+' speed')
    assert.ok(Math.max(...v.slice(1).map((q,i)=>Math.abs(q-v[i])*hz))<40,key+' jolt')
  }
  // The cushion gives by one to three centimetres and brings the eye back.
  const give=(Math.max(...down.map(r=>r.drop))-1)*height
  assert.ok(give>.008&&give<.03,give+' m')
  const end=down.at(-1)
  assert.ok(Math.abs(end.drop-1)*height<.002)
  for(const [key,value] of Object.entries({across:1,lean:0,bend:0,turn:1,zoom:1,take:1,close:1}))
    assert.ok(Math.abs(end[key]-value)<1e-9,key)
  const last=up.at(-1)
  for(const [key,value] of Object.entries({across:1,rise:1,lean:0,bend:0,turn:1,zoom:1,take:0,close:0}))
    assert.ok(Math.abs(last[key]-value)<1e-9,key)
  assert.ok(down.length/hz<3.1&&up.length/hz<1.7)
})

test('Fingers close before the controller moves and let go after it rests',()=>{
  for(const r of path(sitDown,1.26))if(r.close<1)assert.equal(r.take,0)
  for(const r of path(standUp,1.26)){
    if(r.close<1)assert.equal(r.take,0)
    if(r.placed)assert.equal(r.take,0)
  }
  assert.equal(sitDown(contact,1.26,height).close,1)
})

test('Hands meet a controller where it lies and the room hides the fingers behind it',()=>{
  const eye=new T.PerspectiveCamera(62.553,16/9,.024,155)
  eye.position.set(3.95,1.35,4.2)
  const lounge=new T.Group(),real=pad(lounge,3.64,.46,4.834,.7)
  eye.lookAt(3.7,.62,4.8);eye.rotation.reorder('YXZ')
  lounge.updateMatrixWorld(true);eye.updateMatrixWorld()
  const hands=createHands(),seen=[]
  const renderer={autoClear:true,clearDepth(){},render(scene,camera){
    scene.updateMatrixWorld();camera.updateMatrixWorld()
    const held=scene.getObjectByName('Game controller')
    const project=(node,cam)=>node.getWorldPosition(new T.Vector3()).project(cam)
    const grips=[]
    scene.traverse(o=>{if(o.name==='Grip')grips.push(o.position.length())})
    seen.push({gap:project(held,camera).distanceTo(project(real,eye).setZ(0)),
      at:project(held,camera),room:project(real,eye),grips,
      paint:held.children[0].material.colorWrite,order:held.children[0].renderOrder})
  }}
  hands.reach(eye,real)
  assert.equal(hands.near,true)
  hands.render(renderer,.01,new Set(),0,eye.aspect,0,true)
  assert.equal(seen.length,0,'nothing to draw before the reach')
  for(const [close,move] of [[.4,0],[1,.05]]){
    eye.position.x+=move;eye.updateMatrixWorld();hands.follow(eye,real)
    hands.render(renderer,.01,new Set(),0,eye.aspect,close,true)
    const s=seen.at(-1)
    assert.ok(Math.hypot(s.at.x-s.room.x,s.at.y-s.room.y)<1e-6,'still on the sofa')
    assert.equal(s.paint,false)
    assert.ok(s.order<0)
  }
  assert.ok(seen[0].grips.every(d=>d>60))
  assert.ok(seen[1].grips.every(d=>d<1e-6))
  hands.render(renderer,.01,new Set(),1,eye.aspect,1,false)
  assert.equal(seen.at(-1).paint,true)
  hands.dispose()
})
