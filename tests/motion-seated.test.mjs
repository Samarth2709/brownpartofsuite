import test from 'node:test'
import assert from 'node:assert/strict'
import {Group,Quaternion,Vector3} from 'three'
import {createFigure,people} from './motion-figure.mjs'
import {createSeated} from '../src/people/motion/index.js'
import {Skin,patch} from '../src/people/motion/body.js'

const seat=.4575,desk=.76,edge=.197
const share=(b,...names)=>b.reduce((n,[k,w])=>names.some(s=>k.startsWith(s))?n+w:n,0)
const lowest=(skin,keep=()=>true)=>{const p=skin.update();let y=9;for(let i=0;i<p.length;i+=3)if(keep(p[i],p[i+1],p[i+2]))y=Math.min(y,p[i+1]);return y}

for(const who of ['maya','theo','tall','small'])test('The reader rests on the chair, floor and table: '+who,async()=>{
  const figure=await createFigure(people[who]),group=new Group(),book=new Group()
  // Any place and direction in the room will do.
  group.position.set(1.351,0,2.449);group.rotation.y=-.6;group.add(figure.root,book)
  const act=createSeated(figure,{book})
  const cloth=new Set(['body','outfit','top','bottom'])
  const seated=new Skin(figure,patch(figure,(b,x,y)=>y<figure.rest.pelvis.y+.08&&y>.6*figure.rest.calf_l.y+.4*figure.rest.thigh_l.y&&share(b,'pelvis','thigh')>.55,cloth))
  const arms=['_l','_r'].map(s=>new Skin(figure,patch(figure,b=>share(b,'lowerarm'+s,'lowerarm_twist_01'+s,'lowerarm_twist_02'+s)>.6,new Set(['body','outfit','top','hands']))))
  const shoes=new Skin(figure,patch(figure,(b,x,y)=>y<.05,new Set(['shoes','body'])))
  let rested=0,before=null
  for(let i=0;i<900;i++){
    act.update(i/30)
    if(i%23)continue
    const low=lowest(seated,(x,y,z)=>z<.19&&Math.abs(x)<.22)
    assert.ok(low<seat+.001&&low>seat-.012,'seat '+(low-seat)*1000+' mm')
    assert.ok(Math.abs(lowest(shoes))<.004,'feet '+lowest(shoes)*1000+' mm')
    arms.forEach((a,s)=>{
      if(act.body.busy[s])return
      const y=lowest(a,(x,y,z)=>z>edge+.008)
      assert.ok(y>desk-.003,'forearm through the table by '+(desk-y)*1000+' mm')
      if(y<desk+.003)rested++
    })
    // Both hands stay on the cover while the pages move.
    const p=new Vector3(),q=new Quaternion().copy(book.quaternion).invert()
    for(const s of ['l','r'])for(const f of ['index','middle','ring','pinky']){
      figure.bones[f+'_03_'+s].getWorldPosition(p);group.worldToLocal(p).sub(book.position).applyQuaternion(q)
      assert.ok(p.y<.002&&p.y>-.05&&Math.abs(p.x)<.17,'finger '+f+' '+p.toArray())
    }
    if(before)assert.ok(before.distanceTo(book.position)<.03)
    before=book.position.clone()
  }
  assert.ok(rested>50,'forearms rest on the table: '+rested+' of 80')
})
test('A saved moment always looks the same, and a visitor is noticed once',async()=>{
  const figure=await createFigure(people.maya),group=new Group();group.add(figure.root)
  const act=createSeated(figure),turn=()=>figure.bones.head.getWorldQuaternion(new Quaternion())
  act.update(40);const a=turn();act.update(90);act.reset();act.update(40);const b=turn()
  assert.ok(a.angleTo(b)<.02,'same moment '+a.angleTo(b))
  const eye=new Vector3(-1.1,1.55,1.2),facing=()=>new Vector3(0,0,1).applyQuaternion(turn())
  let looked=0,seen=0
  for(let i=1;i<60*20;i++){
    act.update(100+i/60,eye)
    const h=facing(),to=eye.clone().sub(figure.bones.head.getWorldPosition(new Vector3())).normalize()
    if(h.dot(to)>.93)seen++
    looked=Math.max(looked,h.dot(to))
  }
  assert.ok(looked>.95,'looked up '+looked)
  assert.ok(seen>60&&seen<60*6,'and back to the book '+seen/60)
})
