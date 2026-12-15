import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {pad} from '../src/detail/gamepad.js'
import {createHands} from '../src/play/hands.js'

test('The pad and moving thumbs stay below the TV and leave the suite controller intact',()=>{
  const idle=pad(new T.Group(),0,0,0,0)
  const hands=createHands()
  let clears=0,frame
  const renderer={
    autoClear:true,
    clearDepth(){clears++},
    render(scene,camera){
      assert.equal(this.autoClear,false)
      scene.updateMatrixWorld()
      camera.updateMatrixWorld()
      const p=new T.Vector3(),bounds=new T.Box3()
      scene.traverse(o=>{
        if(!o.isMesh)return
        for(let i=0;i<o.geometry.attributes.position.count;i++){
          o.getVertexPosition(i,p).applyMatrix4(o.matrixWorld).project(camera)
          bounds.expandByPoint(p)
        }
      })
      frame={bounds,pad:scene.getObjectByName('Game controller'),hand:scene.getObjectByName('Grip')}
    }
  }
  hands.render(renderer,0,new Set(),0,16/9)
  assert.equal(clears,0)
  for(const [turn,code] of [[0,null],[1,'ArrowRight'],[-1,'KeyA']]){
    for(const aspect of [16/9,9/16]){
      hands.render(renderer,.45,new Set([code,'KeyW','ShiftLeft']),1,aspect)
      assert.equal(renderer.autoClear,true)
      const {bounds,pad,hand}=frame
      assert.ok(bounds.max.y<=-.55&&bounds.max.y>-.78)
      assert.ok(bounds.min.y< -1)
      assert.ok(Math.abs(hand.children[0].morphTargetInfluences[0]-turn)<.01)
      const stick=pad.children.find(piece=>piece.morphTargetInfluences)
      assert.ok(Math.abs(stick.morphTargetInfluences[0]-turn)<.01)
    }
  }
  assert.equal(clears,6)
  for(const [i,piece] of idle.children.entries()){
    assert.notEqual(piece.geometry,frame.pad.children[i].geometry)
    assert.notEqual(piece.material,frame.pad.children[i].material)
    assert.equal(piece.morphTargetInfluences,undefined)
  }
  hands.dispose()
})

test('A failed overlay draw restores the suite renderer',()=>{
  const hands=createHands()
  const renderer={autoClear:true,clearDepth(){},render(){throw Error('draw failed')}}
  assert.throws(()=>hands.render(renderer,.01,new Set(),1,16/9),/draw failed/)
  assert.equal(renderer.autoClear,true)
  hands.dispose()
})
