// The visitor's body on two very different people, checked the way an animator
// would: feet that stand still, soles on the floor, knees that bend one way
// and no joint that snaps.
import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {library,createFigure,people,unpack} from './motion-figure.mjs'
import {buildWorld} from '../src/world.js'
import {Walker} from '../src/navigation.js'
import {Visitor} from '../src/people/motion/visitor.js'
import {Stoop} from '../src/people/motion/stoop.js'
import {Skin,patch} from '../src/people/motion/body.js'
import {at} from '../src/people/motion/clips.js'
import {padGrip} from '../src/people/motion/grip.js'
import {floorSampler} from '../src/life/footing.js'
import {Seat} from '../src/play/seat.js'
import {createLap} from '../src/play/lap.js'
import {contact} from '../src/play/seating.js'

const {PI,min,max,abs,hypot,acos}=Math,W=-PI/2,dt=1/60
const world=buildWorld();world.scene.updateMatrixWorld(true);world.footing=floorSampler(world.scene)
const figures={}
for(const who of ['small','maya','tall'])figures[who]=await createFigure(people[who])
const joints=['pelvis','spine_02','neck_01','upperarm_l','lowerarm_l','upperarm_r','lowerarm_r','thigh_l','calf_l','foot_l','thigh_r','calf_r','foot_r']

function visitor(who,place,extra={}){
  const figure=figures[who],cam=new T.PerspectiveCamera(62.5,16/9,.024,155),walker=new Walker(world)
  walker.tall=walker.eye=min(1.78,max(1.42,figure.eye.y))
  walker.place({y:0,pitch:0,...place});walker.camera(cam)
  const body=new Visitor(figure,{world,cam,walker,reduced:false,...extra},library)
  body.time=3
  return {figure,cam,walker,body}
}
// Largest change of turning speed of every joint, in radians per second squared.
function jolts(figure){
  const last={},speed={},most={},d=new T.Quaternion(),w=new T.Vector3()
  return {most,step(skip){
    for(const b of joints){
      const q=figure.bones[b].quaternion
      if(last[b]){
        d.copy(q).multiply(last[b].invert());if(d.w<0)d.set(-d.x,-d.y,-d.z,-d.w)
        w.set(d.x,d.y,d.z).multiplyScalar(2/dt)
        if(speed[b]&&!skip)most[b]=max(most[b]??0,w.distanceTo(speed[b])/dt)
        ;(speed[b]??=new T.Vector3()).copy(w)
      }
      (last[b]??=new T.Quaternion()).copy(q)
    }
  }}
}
const worst=most=>Object.entries(most).sort((a,b)=>b[1]-a[1])[0]
const seq=(t,...rows)=>{for(const [d,...v] of rows){if(t<d)return v;t-=d}return rows.at(-1).slice(1)}
// f(t) gives [forward, side, turning, pitch].
const moves={
  'a walk and a stop':[{x:2,z:2.5,yaw:W},4,t=>[t>.4&&t<3?1:0,0]],
  'a few short taps':[{x:2,z:2.5,yaw:W},3.4,t=>[t>.4&&t<.62||t>1.5&&t<1.8?1:0,0]],
  'backwards':[{x:6.5,z:2.5,yaw:W},3.4,t=>[t>.4&&t<2.6?-1:0,0]],
  'a sidestep':[{x:2,z:2.5,yaw:0},3.4,t=>[0,t>.4&&t<2.6?1:0]],
  'turning back halfway':[{x:3,z:2.5,yaw:W},4.2,t=>seq(t,[.4,0,0],[1.1,1,0],[1.1,-1,0],[.8,1,0],[1,0,0])],
  'turning on the spot':[{x:3.4,z:2.5,yaw:W},5,t=>seq(t,[.5,0,0,0],[1.2,0,0,1.3],[.8,0,0,0],[1,0,0,-3],[2,0,0,0])],
  'up the stairs':[{x:7.865,y:-2.8,z:1.9,yaw:PI},4.6,t=>[t>.2&&t<4?1:0,0,0,-.3]],
  'down the stairs':[{x:7.865,y:-1.4,z:4.98,yaw:0},4.6,t=>[t>.2&&t<4?1:0,0,0,-.5]],
  'looking down on the way':[{x:2,z:2.5,yaw:W},3.4,t=>[t>.4&&t<2.6?1:0,0,0,-1.45]]
}
for(const who of ['small','tall'])test('Feet stand still on the floor and nothing snaps: '+who,()=>{
  for(const [name,[place,seconds,input]] of Object.entries(moves)){
    const {figure,cam,walker,body}=visitor(who,place),{rig:{X}}=body
    const shoes=['_l','_r'].map(s=>new Skin(figure,patch(figure,(b,x,y)=>y<.05&&b.reduce((n,[k,w])=>n+(k==='foot'+s||k==='ball'+s?w:0),0)>.7,new Set(['shoes']))))
    const before=[null,null],jolt=jolts(figure),eye=new T.Vector3()
    let slip=0,sink=0,hover=0,straight=PI,bent=0,steps=0
    for(let i=0;i<seconds/dt;i++){
      const t=i*dt,[forward,side,turn=0,pitch]=input(t)
      walker.yaw+=turn*dt;if(pitch!==undefined)walker.pitch=pitch
      walker.tick(dt,forward,side);walker.camera(cam)
      eye.copy(cam.position);body.update(dt);jolt.step(i<4)
      for(const f of body.feet.foot){
        const p=shoes[f.side].update(),old=before[f.side];let low=9,slide=9
        for(let k=1;k<p.length;k+=3)low=min(low,p[k]-f.y)
        if(f.down){sink=max(sink,-low);hover=max(hover,low)}
        // The point of the sole that moved least while the foot was down.
        if(f.down&&old?.down){
          for(let k=0;k<p.length;k+=3)if(p[k+1]<f.y+low+.006&&old.p[k+1]<f.y+.012)slide=min(slide,hypot(p[k]-old.p[k],p[k+2]-old.p[k+2]))
          if(slide<9)slip=max(slip,slide)
        }
        if(old?.down&&!f.down)steps++
        before[f.side]={p:p.slice(),down:f.down}
        // The knee, from the three joints of the leg.
        const h=3*(f.side?at.thigh_r:at.thigh_l),a=[0,1,2].map(c=>X[h+c]-X[h+3+c]),b=[0,1,2].map(c=>X[h+6+c]-X[h+3+c])
        const knee=acos(a.reduce((n,v,c)=>n+v*b[c],0)/hypot(...a)/hypot(...b))
        straight=min(straight,PI-knee);bent=max(bent,PI-knee)
      }
      assert.ok(X.every(Number.isFinite),'Lost a joint in '+name)
      assert.ok(eye.equals(cam.position),'The body moved the camera')
    }
    const say=v=>who+', '+name+': '+v
    assert.ok(steps>1,say(steps+' steps'))
    assert.ok(slip<.005,say('a foot slips '+slip))
    assert.ok(sink<.005,say('a sole sinks in '+sink))
    assert.ok(hover<.005,say('a sole hovers '+hover))
    assert.ok(straight>.005&&bent<2.3,say('knees from '+straight+' to '+bent))
    const [joint,most]=worst(jolt.most)
    assert.ok(most<2600,say(joint+' jolts by '+most))
  }
})

for(const who of ['small','maya','tall'])test('Down to a controller, on to the sofa and up again: '+who,()=>{
  const center=world.mirrors.find(m=>m.userData.mirror==='tv').getWorldPosition(new T.Vector3()),pads=[]
  world.scene.traverse(node=>{if(node.name==='Game controller')pads.push({node,point:node.getWorldPosition(new T.Vector3())})})
  for(const [x,z,yaw] of [[4.52,3.93,W],[4.4,2.9,-2.3]]){
    const tv={active:false},{figure,cam,walker,body}=visitor(who,{x,z,yaw,pitch:-.58},{tv}),{rig:{X}}=body
    const seat=new Seat({world,cam,walker,center,pads}),lap=createLap({scene:new T.Group()}),keys=new Set()
    tv.stance=seat.stance;seat.stance.lap=lap
    for(let i=0;i<30;i++){walker.tick(dt);walker.camera(cam);body.update(dt)}
    const pad=seat.begin(pads.reduce((a,b)=>a.point.distanceTo(cam.position)<b.point.distanceTo(cam.position)?a:b),body.perch)
    lap.lie(pad.node);tv.active=true
    const jolt=jolts(figure),facing=new T.Quaternion().setFromEuler(new T.Euler(-.03,W,0,'YXZ'))
    let t=0,grasped=false,miss=0,sag=0
    const look=()=>{
      cam.updateMatrixWorld();lap.update(dt,keys);body.update(dt);jolt.step(t<.06);sag=max(sag,body.sag[0])
      for(const s of [0,1]){
        const o=body.pad.hand[s],i=3*(s?at.hand_r:at.hand_l)
        // The pad follows the first hand, and the other one has to keep up.
        if(o.w>.99&&seat.stance.take>.9)miss=max(miss,hypot(X[i]-o.x,X[i+1]-o.y,X[i+2]-o.z))
      }
    }
    for(;t<6;t+=dt){
      if(!grasped&&t-seat.wait>=contact){
        // The fingers are where the pad lies when they close.
        const i=3*(body.pad.s?at.hand_r:at.hand_l)
        assert.ok(hypot(X[i]-pad.point.x,X[i+1]-pad.point.y,X[i+2]-pad.point.z)<.2,'Out of reach of the pad')
        grasped=true;seat.settle()
      }
      seat.sit(t,facing,2.5);look()
    }
    const say=v=>who+' from '+x+', '+z+': '+v
    assert.ok(abs(X[1]-body.seat)<.02,say('hips '+X[1]+' instead of '+body.seat))
    assert.ok(X[0]>2.95&&X[0]<3.42,say('hips at '+X[0]))
    for(const f of body.feet.foot)assert.ok(f.down&&abs(f.y)<.02&&f.x>3.45,say('a foot in the sofa'))
    // Both hands stay on the pad while it steers.
    keys.add('KeyA').add('KeyW');for(let i=0;i<40;i++){t+=dt;seat.sit(t,facing,2.5);look()}
    assert.ok(miss<.02,say('a hand '+miss+' off the pad'))
    const stand=()=>walker.camera(cam)
    seat.leave(stand);keys.clear()
    for(t=0;;t+=dt){seat.rise(t,stand,!seat.move.placed);if(seat.move.done)break;look()}
    tv.active=false
    for(t=0;t<2.4;t+=dt){walker.tick(dt);walker.camera(cam);look()}
    assert.ok(sag<.26,say('hips drop by '+sag))
    const [joint,most]=worst(jolt.most)
    assert.ok(most<4200,say(joint+' jolts by '+most))
    assert.ok(abs(X[1]-body.stand0)<.03&&body.feet.foot.every(f=>f.down),say('not standing again, hips '+X[1]+' of '+body.stand0+' '+body.feet.foot.map(f=>f.down)))
    lap.dispose()
  }
})

for(const who of ['small','tall'])test('On both knees they rest on the floor: '+who,()=>{
  const {walker,body,cam}=visitor(who,{x:5.19,z:2.5,yaw:-.8,pitch:-.3}),{rig:{X}}=body,stoop=new Stoop(world,walker)
  stoop.kneel(walker.eye-.46)
  for(let i=0;i<60;i++){
    walker.tick(dt);walker.camera(cam);stoop.update(dt,null,0);cam.position.y-=stoop.down
    cam.updateMatrixWorld();body.update(dt,{stoop})
  }
  for(const k of [at.calf_l,at.calf_r])assert.ok(abs(X[3*k+1]-.055)<.03,'A knee at '+X[3*k+1])
  for(const h of [at.hand_l,at.hand_r])assert.ok(X[3*h+1]<.12&&X[3*h+1]>0,'A hand at '+X[3*h+1])
})

test('Somebody else takes over in the middle of a step',()=>{
  const {walker,body,cam}=visitor('small',{x:2,z:2.5,yaw:W})
  for(let i=0;i<70;i++){walker.tick(dt,1,0);walker.camera(cam);body.update(dt)}
  const next=new Visitor(figures.tall,{world,cam,walker,reduced:false},library)
  next.follow(body)
  const was=body.feet.foot.map(f=>[f.x,f.y,f.z,f.down])
  walker.tick(dt,1,0);walker.camera(cam);next.update(dt)
  next.feet.foot.forEach((f,s)=>{
    const [x,y,z,down]=was[s]
    if(down)assert.ok(f.down&&hypot(f.x-x,f.y-y,f.z-z)<1e-9,'A standing foot moved')
    else assert.ok(hypot(f.x-x,f.z-z)<.08,'A foot in the air jumped')
  })
})

test('Fingers fit the pad for small and large hands',()=>{
  let before=null
  for(let size=.155;size<.235;size+=.005){
    const now=padGrip(size)
    now.forEach((g,s)=>{
      const k=s?-1:1
      assert.ok(g.fingers.length===20&&g.fingers.every(v=>Number.isFinite(v)&&v>-1.2&&v<2.1),'Fingers at '+size)
      assert.ok(-k*g.wrist[0]>.04&&-k*g.wrist[0]<.14,'Wrist at '+g.wrist)
      if(before)assert.ok(hypot(...g.wrist.map((v,i)=>v-before[s].wrist[i]))<.012,'The grip jumps at '+size)
    })
    before=now
  }
})

test('The captured clips are small, whole and loop without a step',()=>{
  assert.ok(unpack('motion'))
  const {clips}=library
  for(const who of ['m','f'])for(const name of ['stand1','stand2','stand3','walk0','walk1'])assert.ok(clips[who+'-'+name]?.seconds>.5,who+' '+name)
})
