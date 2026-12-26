import test from 'node:test'
import assert from 'node:assert/strict'
import {Stoop} from '../src/people/motion/stoop.js'

// A wall across the room at x=2, 20 cm thick, and nothing else.
const wall={x:2.1,y:1.2,z:0,a:.1,b:3,dx:.1,dz:3,half:1.2,c:1,s:0}
const world={blocks:[wall]}
const visitor=x=>({x,y:0,z:0,viewY:0,eye:1.555,distance:0})
const cat=(x,held)=>({held,carryWeight:held?1:0,root:{position:{x,y:.1,z:0}}})

test('A head bent over the cat stays on this side of the wall',()=>{
  const w=visitor(1),stoop=new Stoop(world,w),poppy=cat(1.6,true)
  stoop.aim(poppy.root.position)
  for(let i=0;i<60;i++)stoop.update(1/60,poppy,0)
  assert(stoop.down>.5&&stoop.x>.25,'bent down over her')
  // Straight on towards the wall without waiting to be upright.
  let last=w.x+stoop.x
  for(let i=0;i<50;i++){
    w.x=Math.min(1.81,w.x+1.32/60);w.distance+=1.32/60
    stoop.update(1/60,poppy,0)
    const head=w.x+stoop.x
    assert(head<=1.911,'head at '+head)
    assert(Math.abs(head-last)<.05,'no jump');last=head
  }
  // And upright again once she is up.
  poppy.root.position.y=1.1
  for(let i=0;i<120;i++)stoop.update(1/60,poppy,0)
  assert(stoop.down<.01&&stoop.x<.01)
})

test('Nobody leans further than there is room',()=>{
  const w=visitor(1.7),stoop=new Stoop(world,w)
  stoop.aim({x:2.6,y:0,z:0})
  assert(stoop.far<=.21)
})
