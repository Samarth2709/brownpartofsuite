import assert from 'node:assert/strict'
import test from 'node:test'
import {PerspectiveCamera,Vector3} from 'three'
import {controllerTarget,gamepadInput} from '../src/play/tv.js'
import {broadcast} from '../src/play/broadcast.js'

test('Aim at a lounge controller or the TV to pick up a pad on this floor only',()=>{
  const camera=new PerspectiveCamera()
  const center=new Vector3(5.665,.978,3.928)
  const pads=[[3.709,.455,5.11],[3.64,.46,4.834],[5.209,.424,4.179]]
    .map(xyz=>({point:new Vector3(...xyz)}))
  const focus=()=>controllerTarget(camera,center,pads)
  camera.position.set(4.52,1.555,3.93)
  camera.lookAt(center)
  assert.equal(focus(),pads[2])
  camera.position.set(4.2,1.555,4.33)
  for(const pad of pads){
    camera.lookAt(pad.point)
    assert.equal(focus(),pad)
  }
  camera.lookAt(2,1,2)
  assert.equal(focus(),null)
  camera.position.y+=1.4
  camera.lookAt(center)
  assert.equal(focus(),null)
})

test('Gamepad directions, dead zone, pedals and buttons add to keyboard input',()=>{
  const keys=new Set(['KeyC']),buttons=Array.from({length:16},()=>({pressed:false}))
  const pad={buttons,axes:[-.09]}
  gamepadInput(pad,keys)
  assert.deepEqual([...keys],['KeyC'])
  pad.axes[0]=-.45
  for(const i of [0,2,7])buttons[i].pressed=true
  gamepadInput(pad,keys)
  assert.deepEqual(keys,new Set(['KeyC','KeyA','KeyW','Space','ShiftLeft']))
})

test('A late game window selection is immediately released after disconnect',async t=>{
  let resolve,stopped=0
  const request=new Promise(r=>{resolve=r})
  Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getDisplayMedia:()=>request}})
  globalThis.document={createElement:()=>({pause(){},removeAttribute(){},load(){}})}
  t.after(()=>{delete globalThis.document;delete navigator.mediaDevices})
  const feed=broadcast({notice(){},show(){assert.fail('Late frame published')}})
  const pending=feed.live()
  feed.stop()
  resolve({getTracks:()=>[{stop(){stopped++}}]})
  await pending
  assert.equal(stopped,1)
  assert.equal(feed.video,null)
})
