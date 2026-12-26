import test from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera} from 'three'
import {buildWorld} from '../src/world.js'
import {Walker,human} from '../src/navigation.js'
import {flights,treadHeight} from '../src/gait.js'
import {createArrival,sensitivity} from '../scripts/arrive.mjs'

const world=buildWorld()
const camera=new PerspectiveCamera()
const below={x:7.865,y:-2.8,z:1.9,yaw:Math.PI},above={x:7.865,y:-1.4,z:4.98,yaw:0}
function play(start,input,seconds,fps=60,bob=1){
  const w=new Walker(world),rows=[]
  w.calm=!bob;w.place(start)
  for(let i=0;i<seconds*fps;i++){
    const t=i/fps,[f,s]=input(t,w)
    w.tick(1/fps,f,s);w.camera(camera,bob)
    assert.equal(camera.rotation.z,0,'level horizon')
    rows.push({t,z:w.z,x:w.x,y:w.y,eye:camera.position.y,side:camera.position.x-w.x,step:w.step,distance:w.distance})
  }
  return rows
}
const speeds=(rows,fps)=>rows.slice(1).map((r,i)=>(r.eye-rows[i].eye)*fps)

for(const fps of [27,60,120])test('Seven treads take a believable time at '+fps+' Hz',()=>{
  for(const [start,sign] of [[below,1],[above,-1]]){
    const rows=play(start,()=>[1,0],5,fps),on=rows.filter(r=>r.z>2.97&&r.z<4.47)
    const time=on.at(-1).t-on[0].t
    assert.ok(time>2.2&&time<3.2,time+' s')
    const v=speeds(rows,fps)
    // Rise and fall one way only, apart from the give of a level step.
    const stairs=v.filter((_,i)=>rows[i].z>2.97&&rows[i].z<4.47)
    assert.ok(stairs.every(q=>q*sign>0),'no bounce against the direction of travel')
    assert.ok(Math.max(...v.map(Math.abs))<1.1)
    const jolt=v.slice(1).map((q,i)=>Math.abs(q-v[i])*fps)
    assert.ok(Math.max(...jolt)<11,'no lurch at either landing')
    // Each tread shows as one push of the legs.
    let pushes=0
    for(let i=2;i<v.length-2;i++)if(v[i]*sign>.45&&v[i]*sign>=v[i-1]*sign&&v[i]*sign>v[i+1]*sign&&v[i-1]*sign>=v[i-2]*sign)pushes++
    assert.equal(pushes,7)
  }
})

test('The head follows the treads and meets both landings level',()=>{
  for(const f of flights)for(const climb of [-1,0,1]){
    for(let n=0;n<=f.risers;n++)
      assert.ok(Math.abs(treadHeight(f,n-.5,climb)-(f.y+n*f.rise))<1e-9,'standing on tread '+n)
    for(const s of [-.5,f.risers-.5]){
      const d=1e-4,slope=(treadHeight(f,s+d,climb)-treadHeight(f,s-d,climb))/(2*d)
      assert.ok(Math.abs(slope)<1e-3)
    }
  }
})

test('Stopping, stepping back and starting again settle cleanly on the stair',()=>{
  const rows=play(below,t=>[t<2.4?1:t<3.6?0:t<4.4?-1:0,0],6)
  const at=t=>rows[Math.round(t*60)]
  for(const [a,b] of [[3.0,3.55],[5.0,5.95]]){
    assert.ok(Math.abs(at(b).eye-at(a).eye)<.0015&&at(b).distance-at(a).distance<.0005,'still by '+a+' s')
    assert.ok(at(b).step<.02)
  }
  for(let i=1;i<rows.length;i++)assert.ok(Math.abs(rows[i].eye-rows[i-1].eye)<.018)
  assert.ok(at(5.9).y<at(3.5).y)
})

test('A wall stops the stride, and lets go without a lurch',()=>{
  const rows=play({x:7,y:-1.4,z:4.8,yaw:Math.PI},()=>[1,0],3),end=rows.at(-1),touch=rows.at(-60)
  assert.ok(end.step<.01&&end.distance-touch.distance<.001)
  assert.ok(Math.abs(end.eye-touch.eye)<1e-4&&Math.abs(end.side-touch.side)<1e-4)
  assert.ok(Math.abs(end.eye-(end.y+human.eye))<1e-3,'standing height')
  const w=new Walker(world)
  w.place({x:7,y:-1.4,z:5.2,yaw:Math.PI})
  for(let i=0;i<60;i++)w.tick(1/60,1,0)
  assert.ok(Math.hypot(w.vx,w.vz)<.05,'no speed stored against the wall')
})

test('Passing the open stairwell does not dip, and reduced motion removes the gait',()=>{
  const pass=play({x:6.5,y:-1.4,z:4.66,yaw:-Math.PI/2},()=>[1,0],1.6,60,0)
  assert.ok(pass.at(-1).x>7.9)
  assert.ok(pass.every(r=>Math.abs(r.eye-(r.y+human.eye))<.004),'level across the top step')
  const calm=play(below,()=>[1,0],5,60,0),v=speeds(calm,60).filter((_,i)=>calm[i].z>3.4&&calm[i].z<4)
  assert.ok(Math.max(...v)-Math.min(...v)<.02,'constant rise')
  assert.ok(calm.every(r=>r.side===0))
})

test('The homecoming route plays through at any frame rate',()=>{
  for(const fps of [30,60,120]){
    const w=new Walker(world),m=createArrival(w,{interact:false}),down=new Set()
    const door=id=>world.doors.find(d=>d.id===id).fraction
    while(!m.done){
      const a=m.control(1/fps,{door,seated:false})
      w.look(a.dx*sensitivity,a.dy*sensitivity)
      if(a.taps.includes('KeyE'))w.use()
      down.clear();for(const k of a.keys)down.add(k)
      const p=(x,y)=>Number(down.has(x))-Number(down.has(y))
      w.tick(1/fps,p('KeyW','KeyS'),p('KeyD','KeyA'))
    }
    assert.ok(w.distance>38&&m.elapsed<80,w.distance+' m, '+m.elapsed+' s')
    assert.ok(Math.abs(w.y+2.8)<.001)
  }
})
