import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {part,mapBones,inspect,limits} from '../src/people/bones.js'
import {standard,facing,stance,complete} from '../src/people/import.js'
import {parse} from '../src/people/pack.js'

const zipped=gunzipSync(readFileSync(new URL('../public/life/human-base.mesh',import.meta.url)))
const base=parse(zipped.buffer.slice(zipped.byteOffset,zipped.byteOffset+zipped.length)),model=standard(base)

test('The bones of common rigs are recognised by name',()=>{
  const same={
    pelvis:['mixamorig:Hips','Bip01 Pelvis','pelvis','J_Bip_C_Hips','CC_Base_Hip','hips'],
    head:['mixamorig:Head','Bip001 Head','head','J_Bip_C_Head'],
    upperarm_l:['mixamorig:LeftArm','Bip01 L UpperArm','upperarm_l','J_Bip_L_UpperArm','CC_Base_L_Upperarm','upper_arm.L'],
    lowerarm_r:['mixamorig:RightForeArm','Bip01 R Forearm','lowerarm_r','J_Bip_R_LowerArm','forearm.R'],
    clavicle_l:['mixamorig:LeftShoulder','Bip01 L Clavicle','clavicle_l','shoulder.L'],
    thigh_l:['mixamorig:LeftUpLeg','Bip01 L Thigh','thigh_l','J_Bip_L_UpperLeg','thigh.L'],
    calf_r:['mixamorig:RightLeg','Bip01 R Calf','calf_r','J_Bip_R_LowerLeg','shin.R'],
    index_02_l:['mixamorig:LeftHandIndex2','Bip01 L Finger11','index_02_l','J_Bip_L_Index2'],
    ball_r:['mixamorig:RightToeBase','Bip01 R Toe0','ball_r','J_Bip_R_ToeBase']
  }
  for(const [ours,names] of Object.entries(same))for(const n of names)assert.equal(part(n),ours,n)
  for(const n of ['upperarm_twist_01_l','ik_foot_l','mixamorig:HeadTop_End','Bip01 L ForeTwist','Tail','Armature','hair_01'])assert.equal(part(n),null,n)
})

// The smallest skeleton that passes, as a tree of names.
const tree=[['Hips',-1],['Spine',0],['Head',1],...['Left','Right'].flatMap((s,k)=>{const o=3+6*k;return [[s+'Arm',1],[s+'ForeArm',o],[s+'Hand',o+1],[s+'UpLeg',0],[s+'Leg',o+3],[s+'Foot',o+4]]})]
const nodes=tree.map(([name,parent])=>({name:'mixamorig:'+name,parent}))
function glb(json,{version=2,cut=0,magic=0x46546c67}={}){
  let text=new TextEncoder().encode(JSON.stringify(json));const long=text.length+3&~3,out=new Uint8Array(20+long).fill(32),v=new DataView(out.buffer)
  v.setUint32(0,magic,true);v.setUint32(4,version,true);v.setUint32(8,out.length,true);v.setUint32(12,long,true);v.setUint32(16,0x4e4f534a,true);out.set(text,20)
  return out.buffer.slice(0,out.length-cut)
}
const file=(more={})=>({asset:{version:'2.0'},nodes:tree.map(([name],i)=>({name:'mixamorig:'+name,children:tree.flatMap(([,p],j)=>p===i?[j]:[]),extras:{note:1}})),skins:[{joints:[0]}],
  accessors:[{count:300},{count:900}],meshes:[{primitives:[{attributes:{POSITION:0},indices:1}]}],animations:[{}],cameras:[{}],extras:{a:1},...more})

test('A skeleton is mapped whole, and what is missing is named',()=>{
  const {bones,missing}=mapBones(nodes)
  assert.deepEqual(missing,[]);assert.equal(bones.pelvis,0);assert.equal(bones.spine_02,1);assert.equal(bones.foot_r,14)
  assert.deepEqual(mapBones(nodes.filter((_,i)=>i!==2).map(n=>({...n,parent:-1}))).missing,['head'])
  const loop=[{name:'Hips',parent:1},{name:'Spine',parent:0}]
  assert.ok(mapBones(loop).missing.length>5,'a circle of parents ends')
})
test('A good file passes, stripped to the figure alone',()=>{
  // VRM brings its own table of bones, and its nodes may have any name.
  const own={hips:0,spine:1,head:2,...Object.fromEntries(['left','right'].flatMap((s,k)=>['UpperArm','LowerArm','Hand','UpperLeg','LowerLeg','Foot'].map((n,i)=>[s+n,3+6*k+i])))}
  const vrm=inspect(glb(file({nodes:file().nodes.map((n,i)=>({...n,name:'n'+i})),extensions:{VRMC_vrm:{meta:{name:'Vee'},humanoid:{humanBones:Object.fromEntries(Object.entries(own).map(([k,node])=>[k,{node}]))}}}})))
  assert.equal(vrm.name,'Vee');assert.equal(vrm.bones.calf_r,13)
  assert.equal(inspect(glb(file({extensions:{VRMC_vrm:{humanoid:{humanBones:{}}}}}))).bones.head,2,'an empty table falls back to names')
  const {glb:out,bones,name}=inspect(glb(file()))
  assert.equal(bones.head,2);assert.equal(name,'')
  const n=new DataView(out).getUint32(12,true),json=JSON.parse(new TextDecoder().decode(new Uint8Array(out,20,n)))
  for(const k of ['animations','cameras','extras','extensions'])assert.ok(!(k in json),k)
  assert.ok(json.nodes.every(x=>!x.extras))
})
test('Files that are wrong, too large or point elsewhere are refused',()=>{
  const refuse=(buffer,words)=>assert.throws(()=>inspect(buffer),e=>{assert.match(e.message,words);return true})
  refuse(new ArrayBuffer(4),/not a \.glb/);refuse(glb(file(),{magic:1}),/not a \.glb/);refuse(glb(file(),{version:1}),/old version/);refuse(glb(file(),{cut:40}),/incomplete/)
  refuse(glb(file({buffers:[{uri:'https://example.test/a.bin'}]})),/other files/);refuse(glb(file({images:[{uri:'data:image/png;base64,AAAA'}]})),/other files/)
  refuse(glb(file({extensionsRequired:['KHR_draco_mesh_compression']})),/Draco/);refuse(glb(file({skins:[]})),/no figure/)
  refuse(glb(file({accessors:[{count:limits.corners+1},{count:3}]})),/thousand/);refuse(glb(file({nodes:[{name:'Hips'}]})),/skeleton.*Missing/)
  refuse(glb('text'),/damaged|no figure/);refuse(glb(null),/damaged/)
  refuse({byteLength:limits.bytes+1},/MB/)
})

// Somebody else's rest pose: a T, turned round, on its back and ten times too large.
const joints=Object.fromEntries(Object.entries(model.rest).filter(([k])=>!/twist|Root/.test(k)).map(([k,p])=>[k,p.clone()]))
function teapose(){
  const at=Object.fromEntries(Object.entries(joints).map(([k,p])=>[k,p.clone()]))
  for(const s of ['l','r']){
    const from=joints['upperarm_'+s],lift=new T.Quaternion().setFromUnitVectors(joints['lowerarm_'+s].clone().sub(from).normalize(),new T.Vector3(s==='l'?1:-1,0,0))
    for(const k in at)if(new RegExp('^(lowerarm|hand|thumb|index|middle|ring|pinky).*_'+s+'$').test(k))at[k].sub(from).applyQuaternion(lift).add(from)
  }
  return at
}
test('Any rest pose is turned to face our way',()=>{
  const at=teapose()
  for(const turn of [new T.Euler(0,0,0),new T.Euler(0,Math.PI,0),new T.Euler(-Math.PI/2,0,0),new T.Euler(Math.PI/2,0,Math.PI)]){
    const m=new T.Matrix4().makeRotationFromEuler(turn),away=Object.fromEntries(Object.entries(at).map(([k,p])=>[k,p.clone().multiplyScalar(10).applyMatrix4(m)])),back=facing(away)
    for(const k of ['head','hand_l','foot_r'])assert.ok(away[k].applyMatrix4(back).distanceTo(at[k].clone().multiplyScalar(10))<.9,k)
  }
})
test('A T-pose comes down into our stance with its own limb lengths',()=>{
  const at=teapose(),{place,turn}=stance(at,model)
  for(const s of ['l','r'])for(const [a,b] of [['upperarm_','lowerarm_'],['lowerarm_','hand_'],['thigh_','calf_'],['calf_','foot_']]){
    const mine=place[b+s].clone().sub(place[a+s]),ours=model.rest[b+s].clone().sub(model.rest[a+s])
    assert.ok(mine.angleTo(ours)<.01,a+s);assert.ok(Math.abs(mine.length()-at[b+s].distanceTo(at[a+s]))<1e-6)
  }
  assert.ok(Object.values(turn).every(q=>Math.abs(q.length()-1)<1e-6))
})
test('Joints that a simple skeleton lacks are filled in at its own size',()=>{
  const few=Object.fromEntries(Object.entries(joints).filter(([k])=>!/^(thumb|index|middle|ring|pinky|eye|ball|clavicle|neck|spine_01|spine_03)/.test(k)))
  const {rest,tips}=complete(stance(few,model).place,base,model,1)
  for(const [name] of base.bones)for(const p of [rest[name],tips[name]])assert.ok([p.x,p.y,p.z].every(Number.isFinite),name)
  for(const k of ['index_01_l','ball_r','neck_01','spine_01'])assert.ok(rest[k].distanceTo(model.rest[k])<.06,k+' '+rest[k].distanceTo(model.rest[k]))
})
