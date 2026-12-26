import test from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera,Vector3} from 'three'
import {cat,loc,p,paws,world} from '../scripts/occupants/contactRig.mjs'

const away=new Vector3(9,1.55,1)
const screen=world.mirrors.find(m=>m.userData.mirror==='tv')
const head=p.skeleton.getBoneByName('head')
function start(eye=away){
  screen.userData.powered=false
  cat.reset()
  cat.tick(0,eye)
}

test('Poppy kneads with alternate forepaws and keeps three paws on the insert',()=>{
  start()
  const order=[]
  for(let i=0;i<78;i++){
    cat.tick(1/60,away)
    const raised=cat.gait.tracks.filter(pad=>pad.height>.008)
    assert.ok(raised.length<=1)
    if(raised.length&&order.at(-1)!==raised[0].name)order.push(raised[0].name)
  }
  assert.deepEqual(order,['foreL','foreR','foreL','foreR'])
})

test('Petting requires aim, proximity and a clear path, even with a rotated obstruction',()=>{
  start()
  const cam=new PerspectiveCamera()
  cam.position.set(5.19,1.555,2.5)
  assert.equal(cat.inReach(cam),false)
  cam.lookAt(loc)
  assert.equal(cat.inReach(cam),true)
  world.blocks.push({x:5.4,y:.9,z:2.75,dx:.3,dz:.3,a:.4,b:.018,half:.5,c:.8,s:.6})
  try{assert.equal(cat.inReach(cam),false)}
  finally{world.blocks.pop()}
  cam.position.z-=1
  cam.lookAt(loc)
  assert.equal(cat.inReach(cam),false)
})

test('Poppy greets a crouching visitor without staying on the scratcher indefinitely',()=>{
  const visitor=new Vector3(5.19,.46,2.5)
  start(visitor)
  const startAt=loc.clone()
  for(let i=0;i<120;i++)cat.tick(1/30,visitor)
  assert.ok(startAt.distanceTo(loc)<.001)
  for(let i=0;i<108;i++)cat.tick(1/30,visitor)
  assert.ok(startAt.distanceTo(loc)>.48)
})

test('A stroke produces a slow blink and head rub, with the medallion attached to the moving collar',()=>{
  const visitor=new Vector3(5.32,1.55,2.48)
  start(visitor)
  const ribbon=cat.root.getObjectByName('Poppy · double-edged ribbon')
  const tag=cat.root.getObjectByName('Poppy · paw medallion')
  const lids=cat.root.getObjectByName('Eyelids').geometry.attributes.position
  const opening=()=>lids.getY(21*8)-lids.getY(20*8)
  const rest=opening(),point=new Vector3(),hinge=new Vector3()
  cat.pet()
  for(let i=0;i<120;i++){
    cat.tick(1/60,visitor)
    cat.root.updateMatrixWorld(true);p.skeleton.update()
    ribbon.getVertexPosition(2,point).applyMatrix4(ribbon.matrixWorld)
    assert.ok(point.distanceTo(tag.getWorldPosition(hinge))<.0001)
    if(i===23){
      assert.ok(opening()<rest*.2)
      assert.ok(head.rotation.z>.2)
    }
  }
  assert.ok(opening()>rest*.98)
  start(visitor)
  assert.equal(opening(),rest)
})

test('A powered screen draws a brief look, followed by a return to the route',()=>{
  function pass(powered){
    start()
    // Reuse the same fixed-step seek as a saved walkthrough view.
    for(let i=0;i<32*30;i++)cat.tick(1/30,away,true)
    screen.userData.powered=powered
    const path=[]
    for(let i=0;i<6*30;i++){
      cat.tick(1/30,away)
      path.push({at:loc.clone(),pitch:head.rotation.x})
    }
    return path
  }
  const off=pass(false),on=pass(true)
  const paused=on.findIndex((q,i)=>q.pitch<-.15&&off[i].pitch>0)
  assert.ok(paused>=0&&paused<90)
  assert.ok(on[paused].at.distanceTo(on[paused+30].at)<.01)
  assert.ok(off[paused].at.distanceTo(off[paused+30].at)>.14)
  assert.ok(on.at(-1).at.distanceTo(on[paused].at)>.4)
  start()
})

test('A lift follows the hands and can be reversed or reset without a jump',()=>{
  start()
  const hand=new Vector3(5.38,1.21,2.61),startAt=loc.clone()
  assert.equal(cat.held,false)
  assert.equal(cat.pickup(),true)
  assert.equal(cat.pickup(),false)
  assert.equal(cat.held,true)
  assert.equal(cat.carryWeight,0)
  cat.hold(hand,-1.3)
  for(let i=0;i<19;i++)cat.tick(1/60,away)
  const partway=loc.clone(),weight=cat.carryWeight
  assert.ok(partway.y>startAt.y&&partway.y<hand.y&&weight>0&&weight<1)
  assert.ok(cat.place(new Vector3(5.704,0,2.695),-1.934))
  cat.tick(0,away)
  assert.equal(cat.held,false)
  assert.equal(cat.carryWeight,weight)
  assert.ok(partway.distanceTo(loc)<1e-6)
  assert.ok(cat.pickup())
  cat.hold(hand,-1.3)
  for(let i=0;i<60;i++)cat.tick(1/60,away)
  assert.equal(cat.carryWeight,1)
  assert.ok(cat.root.getObjectByName('Poppy').getWorldPosition(new Vector3()).distanceTo(hand)<.001)
  start()
  assert.equal(cat.carryWeight,0)
  assert.equal(cat.held,false)
  assert.ok(startAt.distanceTo(loc)<1e-6)
})

test('Poppy lands on her paws, waits for room and walks back from beside the scratcher',()=>{
  start()
  const visitor=new Vector3(5.19,1.555,2.5),spot=new Vector3(5.704,0,2.695)
  cat.pickup()
  cat.hold(new Vector3(5.38,1.21,2.61),-1.3)
  for(let i=0;i<60;i++)cat.tick(1/60,visitor)
  cat.place(spot,-1.934)
  const toe=new Vector3()
  for(let i=0;i<240;i++){
    cat.tick(1/60,visitor)
    if(i%4)continue
    cat.root.updateMatrixWorld(true);p.skeleton.update()
    let low=Infinity
    for(const j of paws)low=Math.min(low,p.getVertexPosition(j,toe).applyMatrix4(p.matrixWorld).y)
    assert.ok(low>-.002&&low>=loc.y-.017,'A leg reached through the floor or stretched in midair')
    if(i>45)assert.ok(low<.002)
  }
  assert.equal(cat.carryWeight,0)
  assert.ok(spot.distanceTo(loc)<.001)
  const last=loc.clone()
  for(let i=0;i<360;i++){
    cat.tick(1/60,away)
    assert.ok(last.distanceTo(loc)<.011,'Jump on return to the walking path')
    last.copy(loc)
  }
  assert.ok(spot.distanceTo(loc)>.8)
})

test('On another floor Poppy rests, looks around and remains available for pickup',()=>{
  start()
  const spot=new Vector3(6.55,2.8,2.24)
  cat.pickup()
  cat.hold(new Vector3(6.55,4,2.24),1.57)
  for(let i=0;i<60;i++)cat.tick(1/60,away)
  cat.place(spot,1.57)
  for(let i=0;i<60;i++)cat.tick(1/60,away)
  const initial=head.rotation.y
  for(let i=0;i<420;i++)cat.tick(1/30,away)
  assert.ok(Math.abs(initial-head.rotation.y)>.01)
  assert.ok(spot.distanceTo(loc)<.001)
  assert.ok(cat.gait.tracks.every(pad=>pad.contact===spot.y))
  assert.ok(cat.pickup())
  start()
})
