import test from 'node:test'
import assert from 'node:assert/strict'
import {driver,avenue,coast,curb,gates,blocks,halfBlock} from '../src/play/drivePhysics.js'
import {createDrive} from '../src/play/drive.js'

function hold(game,seconds,...codes){
  const keys=new Set(codes)
  for(let i=0;i<Math.round(seconds*60);i++)game.update(1/60,keys)
}

test('Driving, braking, reverse, camera and reset use the same input set',()=>{
  const game=driver(),s=game.state
  const start=s.z
  hold(game,1,'KeyC')
  assert.equal(s.camera,1)
  assert.equal(s.time,0)
  hold(game,5,'ArrowUp')
  assert.ok(s.speed>30&&s.z<start-85&&s.gates===1)
  hold(game,1,'KeyS','KeyC')
  assert.ok(s.braking&&s.speed<10)
  assert.equal(s.camera,0)
  hold(game,2,'ArrowDown')
  assert.ok(s.speed<-9)
  hold(game,.25,'KeyR')
  assert.equal(s.speed,0)
  assert.equal(s.z,start)
  assert.equal(s.gates,0)
})

test('Boost depletes and recharges, handbrake transfers speed into a slide',()=>{
  const normal=driver(),slide=driver(),boost=driver()
  hold(normal,2,'KeyW');hold(slide,2,'KeyW');hold(boost,2,'KeyW','ShiftLeft')
  const reserve=boost.state.boost
  assert.ok(boost.state.speed>normal.state.speed*1.6&&reserve<.5)
  hold(boost,1)
  assert.ok(boost.state.boost>reserve)
  hold(normal,.4,'ArrowRight');hold(slide,.4,'KeyD','Space')
  assert.ok(slide.state.angle>normal.state.angle)
  assert.ok(Math.abs(slide.state.slip)>Math.abs(normal.state.slip)*2)
  assert.ok(slide.state.speed<normal.state.speed)
  hold(slide,.6)
  assert.ok(Math.abs(slide.state.slip)<.2)
})

test('A real lap passes every arch in sequence at different frame rates',()=>{
  // Follow the centreline with keyboard inputs only, turning at junctions.
  for(const fps of [30,60,90]){
    const game=driver(),s=game.state,passed=new Set()
    const route=[[-3,-3],[1,-3],[1,1],[3,1],[3,3],[-3,3],[-3,1]]
    let goal=0
    for(let i=0;i<fps*130&&!s.lap;i++){
      const [x,z]=route[goal],dx=x*avenue-s.x,dz=z*avenue-s.z
      if(Math.hypot(dx,dz)<13){goal++;continue}
      const heading=Math.atan2(dx,-dz)-s.angle
      const error=Math.atan2(Math.sin(heading),Math.cos(heading))
      const keys=new Set()
      if(s.speed<16)keys.add('KeyW')
      if(error>.035)keys.add('KeyD')
      if(error<-.035)keys.add('KeyA')
      passed.add(s.gates)
      game.update(1/fps,keys)
    }
    assert.equal(s.lap,1)
    assert.equal(passed.size,gates.length)
    assert.equal(s.best,s.last)
    assert.ok(s.last>113&&s.last<119)
  }
})

test('Guard rails and building fronts stop the player, traffic stays on streets',()=>{
  const game=driver(),s=game.state
  hold(game,14,'KeyW','ShiftLeft')
  assert.ok(s.z>-coast-curb-2&&s.z<-coast)
  assert.ok(Math.abs(s.speed)<1)
  game.reset()
  hold(game,1,'KeyW','KeyD')
  hold(game,3,'KeyW')
  assert.ok(s.x<-coast+14)
  for(let i=0;i<900;i++){
    game.update(.1,new Set())
    for(const v of [s,...s.traffic]){
      assert.ok(Math.max(Math.abs(v.x),Math.abs(v.z))<coast+curb+2)
      assert.ok(!blocks.some(b=>Math.abs(v.x-b.x)<halfBlock&&Math.abs(v.z-b.z)<halfBlock))
    }
  }
})

test('Boost depends on movement, and the TV restores its render target even after a failure',t=>{
  const context=new Proxy({}, {get:()=>()=>{}})
  globalThis.document={createElement(){return {getContext(){return context}}}}
  t.after(()=>{delete globalThis.document})
  const tv={},current={target:tv}
  let flames=0,interrupt=false
  const game=createDrive({
    getRenderTarget:()=>current.target,getActiveCubeFace:()=>2,getActiveMipmapLevel:()=>1,
    setRenderTarget(target,face,mip){Object.assign(current,{target,face,mip})},
    render(scene,camera){
      assert.equal(current.target.texture,game.texture)
      assert.ok(scene.isScene&&camera.isPerspectiveCamera)
      flames=0
      scene.traverseVisible(o=>{if(o.geometry?.type==='ConeGeometry')flames++})
      if(interrupt)throw new Error('interrupted')
    }
  })
  game.update(.016,new Set())
  assert.equal(flames,0)
  game.update(.01,new Set(['KeyW','ShiftLeft']))
  assert.equal(flames,0)
  game.update(.1,new Set(['KeyW','ShiftLeft']))
  assert.equal(flames,2)
  game.update(.016,new Set(['KeyW']))
  assert.equal(flames,0)
  game.update(.016,new Set(['KeyR']))
  assert.equal(flames,0)
  interrupt=true
  assert.throws(()=>game.update(0,new Set()),/interrupted/)
  assert.deepEqual(current,{target:tv,face:2,mip:1})
  game.dispose()
})
