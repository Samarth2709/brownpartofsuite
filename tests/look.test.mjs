// How people are lit: the shadow each one throws, what counts as touching the
// floor, and the shading data carried by skin and cloth.
import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {createFigure,unpack} from './motion-figure.mjs'
import {figureShadows} from '../src/lighting/figures.js'
import {presets} from '../src/people/spec.js'
import {limbSet,bodyLimbs,allLimbs} from '../src/lighting/limbs.js'

const [ada,sam]=presets
const lamp=(x,y,z,g=1,circuit=0)=>({p:new T.Vector3(x,y,z),range:6,r:.12,rgb:new T.Color(g,g,g),axis:new T.Vector3(0,-1,0),circuit})
function stage(){
  const scene=new T.Scene(),room=new T.Scene(),circuits={value:new T.Vector3(1,1,1)}
  const lamps=[lamp(1.2,2.35,.4),lamp(-1.6,2.35,1.1,.8),lamp(.2,2.35,-2.2,.7),lamp(4,2.35,3,.5),lamp(.4,2.3,.9,1.4,2)]
  return {scene,room,circuits,lamps,shade:figureShadows(scene,lamps,[],circuits)}
}
const eye=new T.PerspectiveCamera();eye.position.set(0,1.55,3)
const active=u=>u.hFigureLamps.value.filter(l=>l.x>=0&&l.y>0)

test('Each lamp sees the whole person, clothes and all',async()=>{
  const {room,shade}=stage(),f=await createFigure(sam)
  room.add(f.root);f.root.position.set(.3,.12,-.2);f.root.rotation.y=.8
  f.bones.upperarm_l.rotation.x=-1.3;f.bones.thigh_r.rotation.x=-.5;f.twist()
  room.updateMatrixWorld(true)
  shade.adopt(f.root,true);shade.update(eye)
  const u=shade.uniforms,on=active(u);assert.equal(on.length,3)
  const v=new T.Vector3(),q=new T.Vector4()
  u.hFigureLamps.value.forEach((l,k)=>{
    if(l.x<0)return
    for(const m of Object.values(f.parts))for(let i=0;i<m.geometry.attributes.position.count;i+=7){
      m.getVertexPosition(i,v).applyMatrix4(m.matrixWorld)
      q.set(v.x,v.y,v.z,1).applyMatrix4(u.hFigureViews.value[k])
      assert.ok(Math.abs(q.x/q.z)<.5&&Math.abs(q.y/q.z)<.5,m.name+' leaves the square of lamp '+l.x)
      assert.ok(q.z>l.z&&q.z<l.w,m.name+' at '+q.z.toFixed(3)+' m is outside the depths of lamp '+l.x+', '+l.z.toFixed(3)+' to '+l.w.toFixed(3))
    }
  })
  // One sphere decides what a camera or a mirror may leave out.
  const ball=f.parts.head.boundingSphere,world=ball.clone().applyMatrix4(f.root.matrixWorld)
  for(const m of Object.values(f.parts)){
    assert.equal(m.boundingSphere,ball);assert.ok(m.frustumCulled)
    for(let i=0;i<m.geometry.attributes.position.count;i+=11)assert.ok(world.containsPoint(m.getVertexPosition(i,v).applyMatrix4(m.matrixWorld)))
  }
})
test('A shadow follows the person in the room, and a dark lamp throws none',async()=>{
  const {room,shade,circuits,scene}=stage(),[a,b]=await Promise.all([createFigure(sam),createFigure(ada)])
  room.add(a.root);shade.adopt(a.root,true);shade.update(eye)
  assert.ok(active(shade.uniforms).some(l=>l.x===4))
  const drawn=()=>{let n=0;scene.traverseVisible(o=>{n+=+!!o.isSkinnedMesh});return n}
  assert.ok(drawn()>0)
  circuits.value.y=0
  for(let i=0;i<400&&active(shade.uniforms).some(l=>l.x===4);i++){shade.update(eye);await new Promise(r=>setTimeout(r,4))}
  assert.ok(!active(shade.uniforms).some(l=>l.x===4))
  // Someone else is chosen. The old figure has left the room.
  a.dispose();room.add(b.root);shade.adopt(b.root,true);shade.update(eye)
  const skeletons=new Set();scene.traverse(o=>{if(o.isSkinnedMesh)skeletons.add(o.skeleton)})
  assert.deepEqual([...skeletons],[b.rig])
  // A saved view hides the visitor, and with them everything they cast.
  b.root.visible=false;shade.update(eye)
  assert.equal(active(shade.uniforms).length,0);assert.equal(shade.uniforms.hStanding.value[0].w,0);assert.equal(drawn(),0)
})
test('Contact shade starts at the soles, and again at the seat',async()=>{
  const {room,shade}=stage(),f=await createFigure(ada)
  room.add(f.root);f.root.position.y=.36;shade.adopt(f.root,true);shade.update(eye)
  const {hStanding,hSeat}=shade.uniforms
  assert.ok(Math.abs(hStanding.value[0].y-.36)<.03,'soles at '+hStanding.value[0].y);assert.equal(hSeat.value.x,0)
  for(const s of ['l','r']){f.bones['thigh_'+s].rotation.x=-1.5;f.bones['calf_'+s].rotation.x=1.5}
  f.root.position.y=.36+.5-f.rest.pelvis.y;shade.update(eye)
  assert.ok(hSeat.value.x>.3&&hSeat.value.x<.5,'seat '+hSeat.value.x)
})
test('Limbs that shade the skin lie inside it',async()=>{
  const f=await createFigure(sam),set=limbSet(f);set.update()
  assert.equal(set.list.length,allLimbs);assert.ok(bodyLimbs<allLimbs)
  for(const l of set.list){
    assert.ok(l.r>.004&&l.r<.2,l.name+' '+l.r)
    assert.ok(l.a.distanceTo(l.b)>.008,l.name+' has no length')
  }
  assert.ok(set.uniform.value.every(Number.isFinite))
})
test('Skin knows where it is thin, and hair only grows on the scalp',async()=>{
  const form=unpack('skin-form'),f=await createFigure(sam)
  const {flesh,zone,position}=f.parts.head.geometry.attributes,at=new T.Vector3()
  let lids=0,ears=0
  for(let i=0;i<position.count;i++){
    at.fromBufferAttribute(position,i)
    const near=Math.min(at.distanceTo(f.rest.eye_l),at.distanceTo(f.rest.eye_r))
    if(near<.019){lids++;assert.ok(flesh.getY(i)>.95,'light would shine through an eyelid')}
    if(Math.abs(at.x)>.078&&Math.abs(at.y-f.eye.y)<.03&&flesh.getY(i)<.3)ears++
  }
  assert.ok(lids>50&&ears>10,'lids '+lids+' ears '+ears)
  assert.equal(zone.count,position.count);assert.ok(form.beard&&form.hand.mirror)
})
test('Folds deepen with the bend of the joint',async()=>{
  const f=await createFigure(sam),cloth=Object.values(f.parts).find(m=>m.material.folds?.foldDeep.value>0)
  assert.ok(cloth,'nobody wears cloth')
  f.bones.lowerarm_l.rotation.x=-1.4;f.bones.calf_r.rotation.x=1.1;f.bones.thigh_r.rotation.x=-1.2
  cloth.onBeforeRender()
  const {foldBend,foldLift}=cloth.material.folds
  assert.ok(foldBend.value.x>1.1&&foldBend.value.y<.05,'elbows '+foldBend.value.toArray())
  assert.ok(foldBend.value.w>.9&&foldBend.value.z<.05&&foldLift.value.w>1&&foldLift.value.z<.4,'legs')
})
