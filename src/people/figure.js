import * as T from 'three'
import {load} from './pack.js'
import {morph,fit,layer,expression,follow,normals} from './shape.js'
import {material,adorn} from './look/index.js'

// A person built from a plain description. The contract for everything else:
//
//   root    group on the ground between the feet. The figure faces local +Z,
//           its left is +X. Place and turn this group.
//   bones   {name: Bone}. At rest every bone has an identity rotation, so its
//           axes are the figure's axes and a rotation reads as a world turn
//           from the A-shaped rest stance.
//   rest    {name: Vector3} joints at rest, in root space. `tips` holds the
//           far end of each bone.
//   parts   {name: SkinnedMesh} head, hands, body, then whatever is worn.
//   face    expression weights by name, from 0 to 1.
//   eye     midpoint between the eyes at rest. `height` is crown to floor and
//           `sole` the thickness of the shoe under the foot.
//   twist() spreads a turned wrist, shoulder or hip over the skin. Call it
//           after posing.
//   inside(true) leaves out what the wearer's own eyes can't see.

export const expressions=['eyeBlinkLeft','eyeBlinkRight','eyeLookDownLeft','eyeLookDownRight',
  'mouthSmileLeft','mouthSmileRight','jawOpen','browInnerUp']
const onHead=new Set(['eyes','teeth','lashes','brows','hair','hat','glasses','beard','headphones'])

// Turns that bring the A-shaped rest stance to somebody standing at ease.
// Lowering the collarbones with the arms keeps the shoulders from squaring up.
// scripts/people/wear.py drapes every garment in this same stance.
export const ease={clavicle_l:[0,0,-.16],clavicle_r:[0,0,.16],upperarm_l:[0,0,-.5],upperarm_r:[0,0,.5],
  lowerarm_l:[-.2,0,0],lowerarm_r:[-.2,0,0],thigh_l:[0,0,-.07],thigh_r:[0,0,.07]}

const ink=new T.Color(),cloth=new T.Color()
const V=(P,i)=>new T.Vector3(P[3*i],P[3*i+1],P[3*i+2])

function skeleton(base,P){
  const bones={},rest={},tips={},list=[]
  const mean=(at,count)=>{
    const p=new T.Vector3()
    for(let i=at;i<at+count;i++)p.add(V(P,base.joints[i]))
    return p.divideScalar(count)
  }
  const span={}
  for(const [name,parent,a,n,b,m,between] of base.bones){
    if(between!==null){
      const p=base.bones[parent][0],[from,to]=span[p]
      rest[name]=from.clone().lerp(to,between);tips[name]=to.clone()
    }else{
      rest[name]=mean(a,n);tips[name]=mean(base.tails+b,m)
      span[name]=[rest[name],tips[name]]
    }
    const bone=new T.Bone();bone.name=name
    bone.position.copy(rest[name])
    if(parent>=0){
      const up=base.bones[parent][0]
      bone.position.sub(rest[up]);bones[up].add(bone)
    }
    bone.userData.rest=bone.position.clone()
    bones[name]=bone;list.push(bone)
  }
  return {bones,rest,tips,list}
}

// Which part of the bare body each base vertex belongs to.
function regions(base){
  const name=base.bones.map(b=>b[0]),n=base.position.length/3,out=new Uint8Array(n)
  const headBones=name.map(k=>k==='head'||k==='neck_01'||k.startsWith('eye_'))
  const handBones=name.map(k=>/^(hand|thumb|index|middle|ring|pinky)_/.test(k))
  for(let i=0;i<n;i++){
    let head=0,hand=0
    for(let k=0;k<4;k++){
      const b=base.skin[4*i+k],w=base.weight[4*i+k]
      if(headBones[b])head+=w
      if(handBones[b])hand+=w
    }
    out[i]=head>127?1:hand>127?2:0
  }
  return out
}

// Everyone has a plain fitted layer on under their clothes, whatever they
// wear. It is a factor on the skin colour, over the trunk and upper legs.
const under=new T.Color(0x8d8f91)
function lining(base,tone){
  const name=base.bones.map(b=>b[0]),n=base.position.length/3,out=new Float32Array(3*n).fill(1)
  const trunk=name.map(k=>/^(pelvis|spine_|thigh)/.test(k))
  ink.set(tone??0xc68e6e)
  const f=['r','g','b'].map(k=>under[k]/Math.max(ink[k],.01))
  for(let i=0;i<n;i++){
    const y=base.position[3*i+1]
    if(trunk[base.skin[4*i]]&&y<.36&&y>-.17)out.set(f,3*i)
  }
  return out
}

// Compact geometry for a set of triangles, given as positions of the welded
// mesh plus the seam table.
function geometry({P,N,source,uv,skin,weight,triangles,faces=[],shade=null}){
  const map=new Map(),pick=[],index=new Uint16Array(triangles.length)
  for(let i=0;i<triangles.length;i++){
    const v=triangles[i]
    if(!map.has(v)){map.set(v,pick.length);pick.push(v)}
    index[i]=map.get(v)
  }
  const n=pick.length,gather=(A,size,Kind=Float32Array)=>{
    const out=new Kind(size*n)
    for(let i=0;i<n;i++)for(let k=0;k<size;k++)out[size*i+k]=A[size*source[pick[i]]+k]
    return out
  }
  const g=new T.BufferGeometry(),tex=new Float32Array(2*n)
  for(let i=0;i<n;i++){tex[2*i]=uv[2*pick[i]];tex[2*i+1]=uv[2*pick[i]+1]}
  g.setAttribute('position',new T.BufferAttribute(gather(P,3),3))
  g.setAttribute('normal',new T.BufferAttribute(gather(N,3),3))
  g.setAttribute('uv',new T.BufferAttribute(tex,2))
  g.setAttribute('skinIndex',new T.BufferAttribute(gather(skin,4,Uint8Array),4))
  g.setAttribute('skinWeight',new T.BufferAttribute(gather(weight,4,Uint8Array),4,true))
  g.setIndex(new T.BufferAttribute(index,1))
  g.userData.from=pick.map(i=>source[i])
  if(shade)g.setAttribute('color',new T.BufferAttribute(gather(shade,3),3))
  if(faces.length){
    g.morphTargetsRelative=true
    g.morphAttributes.position=faces.map(D=>new T.BufferAttribute(gather(D,3),3))
  }
  return g
}

const pick=(index,keep)=>{
  const out=[]
  for(let t=0;t<index.length;t+=3)if(keep(index[t],index[t+1],index[t+2]))out.push(index[t],index[t+1],index[t+2])
  return out
}

const beneathOf={bottom:['top'],shoes:['bottom','outfit']}
function beneath(wear,over,count){
  const covered=new Uint8Array(count),n=wear.ref.length/3,out=new Uint8Array(n)
  for(const o of over)for(const i of o.hide)covered[i]=1
  for(let i=0;i<n;i++)out[i]=[0,1,2].every(k=>!wear.share[3*i+k]||covered[wear.ref[3*i+k]])?1:0
  return out
}

// Short hair lying on the skin is lit as one soft surface, like the skin below.
function borrow({ref,share},N){
  const out=new Float32Array(ref.length)
  for(let i=0;i<ref.length;i+=3){
    for(let c=0;c<3;c++)for(let k=0;k<3;k++)out[i+k]+=share[i+c]*N[3*ref[i+c]+k]
    const l=Math.hypot(out[i],out[i+1],out[i+2])||1
    for(let k=0;k<3;k++)out[i+k]/=l
  }
  return out
}

// Press the hair down under a hat or the band of a pair of headphones. Hair
// that falls below the rim swells out again within a few centimetres.
function tuck(hair,hat,crown,spread,under=.003){
  const c=[0,0,0],n=crown*3
  for(let i=0;i<n;i+=3)c[2]+=hat[i+2]*3/n
  c[1]=Infinity;for(let i=0;i<n;i+=3)c[1]=Math.min(c[1],hat[i+1])
  const D=new Float32Array(n),R=new Float32Array(crown)
  for(let i=0;i<crown;i++){
    const [x,y,z]=[0,1,2].map(k=>hat[3*i+k]-c[k]),l=R[i]=Math.hypot(x,y,z)
    D[3*i]=x/l;D[3*i+1]=y/l;D[3*i+2]=z/l
  }
  for(let i=0;i<hair.length;i+=3){
    const x=hair[i]-c[0],y=hair[i+1]-c[1],z=hair[i+2]-c[2],l=Math.hypot(x,y,z)
    let best=-1,at=0
    for(let j=0;j<n;j+=3){const d=D[j]*x+D[j+1]*y+D[j+2]*z;if(d>best){best=d;at=j/3}}
    const angle=Math.acos(Math.min(1,best/l)),most=R[at]-under+Math.max(0,angle-.09)*spread
    if(l>most)for(const [k,v] of [[0,x],[1,y],[2,z]])hair[i+k]=c[k]+v*most/l
  }
}

// Some clothes have a second colour, such as the shirt under a jacket. It is
// kept as a factor on the first, so any material that tints still works.
function second(wear,look={}){
  if(!wear.trim)return null
  ink.set(look.trim??wear.second??0xe8e5de);cloth.set(look.tint??0xffffff)
  const n=wear.trim.length,out=new Float32Array(3*n).fill(1),part=['r','g','b'].map(k=>ink[k]/Math.max(cloth[k],.004)-1)
  for(let i=0;i<n;i++)if(wear.trim[i])for(let k=0;k<3;k++)out[3*i+k]+=wear.trim[i]/255*part[k]
  return out
}

// spec: {body,shape,skin,wear:[{id,...look}],...}. `light` lets the room's
// lighting adopt each new material.
export async function createFigure(spec,{light}={}){
  const [base,shapes,form,...worn]=await Promise.all([load('human-base'),load('human-shape'),load('skin-form'),...spec.wear.map(w=>load('wear-'+w.id))])
  const P=morph(base,shapes,spec),N=normals(P,base.index,base.source)
  // Stand on the soles of the shoes, not on the bare feet inside them.
  let sole=0
  for(const w of worn)if(w.kind==='shoes'){
    const Q=fit(w,P)
    for(let i=1;i<Q.length;i+=3)sole=Math.max(sole,-Q[i])
  }
  for(let i=1;i<P.length;i+=3)P[i]+=sole
  const root=new T.Group();root.name='Person'
  root.userData.noBake=true
  const {bones,rest,tips,list}=skeleton(base,P)
  root.add(list[0]);root.updateMatrixWorld(true)
  const rig=new T.Skeleton(list),identity=new T.Matrix4()
  const parts={},shown=[],made=[]
  function add(name,geo,mat,head){
    const mesh=new T.SkinnedMesh(geo,mat)
    mesh.name=name
    // Limbs leave the sphere measured at rest. One box around the whole
    // figure is tested by the owner instead.
    mesh.frustumCulled=false
    mesh.userData.noBake=true
    mesh.bind(rig,identity)
    root.add(mesh);parts[name]=mesh
    shown.push({mesh,head})
    made.push(geo,mat)
    return mesh
  }
  const moves=expressions.map(name=>expression(base,name))
  const covered=new Uint8Array(P.length/3)
  for(const w of worn)for(const i of w.hide)covered[i]=1
  const region=regions(base),{source}=base
  const skin={P,N,source,uv:base.uv,skin:base.skin,weight:base.weight}
  ;['body','head','hands'].forEach((name,id)=>{
    const triangles=pick(base.index,(a,b,c)=>{
      const s=[source[a],source[b],source[c]]
      if(s.every(i=>covered[i]))return false
      const votes=s.map(i=>region[i])
      return (votes[0]===votes[1]||votes[0]===votes[2]?votes[0]:votes[1])===id
    })
    if(!triangles.length)return
    const geo=geometry({...skin,triangles,faces:name==='head'?moves:[]})
    const mesh=add(name,geo,material(name,spec),name==='head')
    adorn(mesh,name,geo.userData.from,{base,form,worn,P,rest,parts})
  })
  const hung=worn.map(w=>fit(w,P)),at=kind=>worn.findIndex(w=>w.kind===kind)
  for(const [over,below,room] of [['bottom','shoes',.002],['outfit','shoes',.002],['top','bottom',.004]]){
    const a=at(over),b=at(below)
    if(a>=0&&b>=0)layer(worn[a],hung[a],worn[b],hung[b],room)
  }
  if(at('hair')>=0)for(const [kind,spread,under] of [['hat',.12,.003],['headphones',.22,.012]]){
    const a=at(kind)
    if(a>=0&&worn[a].crown)tuck(hung[at('hair')],hung[a],worn[a].crown,spread,under)
  }
  worn.forEach((w,i)=>{
    const Q=hung[i],head=onHead.has(w.kind)
    // Leave out trousers inside a shirt and socks inside trousers. The skin
    // under both says where that is, so any two garments can be combined.
    // `whole` keeps all of it, for someone whose shirt has ridden up.
    const over=spec.wear[i].whole?[]:worn.filter(o=>beneathOf[w.kind]?.includes(o.kind))
    const lost=over.length?beneath(w,over,P.length/3):null
    const seen=lost?pick(w.index,(a,b,c)=>!(lost[w.source[a]]&&lost[w.source[b]]&&lost[w.source[c]])):w.index
    const faces=w.kind==='lashes'||w.kind==='brows'||w.kind==='beard'?moves.map(D=>follow(w,D)):[]
    const geo=geometry({P:Q,N:w.lie?borrow(w,N):normals(Q,w.index,w.source),source:w.source,uv:w.uv,skin:w.skin,weight:w.weight,triangles:seen,faces,shade:second(w,spec.wear[i])})
    const name=parts[w.kind]?w.kind+'-'+i:w.kind
    const mat=material(w.kind,spec,w,spec.wear[i])
    if(geo.attributes.color)mat.vertexColors=true
    const mesh=add(name,geo,mat,head)
    mesh.userData.wear=w.id
    adorn(mesh,w.kind,geo.userData.from,{wear:w,P,rest,parts})
  })
  root.userData.figure={bones,rest,tips,parts}
  light?.(root)

  const face=Object.fromEntries(expressions.map((name,i)=>[name,{i,value:0}]))
  const deforming=Object.values(parts).filter(m=>m.geometry.morphAttributes.position)
  for(const m of deforming)m.updateMorphTargets()
  const eye=rest.eye_l.clone().add(rest.eye_r).multiplyScalar(.5)
  let height=0
  const [[first,last]]=base.groups.body
  for(let i=first;i<=last;i++)height=Math.max(height,P[3*i+1])

  const q=new T.Quaternion(),axis=new T.Vector3()
  // Turn of `rotation` about the bone's own length.
  function roll(rotation,dir,share,out){
    const d=axis.set(rotation.x,rotation.y,rotation.z).dot(dir)
    q.set(dir.x*d,dir.y*d,dir.z*d,rotation.w)
    if(q.lengthSq()<1e-8)return out.identity()
    q.normalize()
    if(q.w<0)q.set(-q.x,-q.y,-q.z,-q.w)
    return out.identity().slerp(q,share)
  }
  const lengths={}
  for(const s of ['l','r'])for(const k of ['upperarm','lowerarm','thigh'])
    lengths[k+'_'+s]=tips[k+'_'+s].clone().sub(rest[k+'_'+s]).normalize()
  function twist(){
    for(const s of ['l','r']){
      const hand=bones['hand_'+s].quaternion,along=lengths['lowerarm_'+s]
      roll(hand,along,.45,bones['lowerarm_twist_01_'+s].quaternion)
      roll(hand,along,.9,bones['lowerarm_twist_02_'+s].quaternion)
      for(const k of ['upperarm','thigh']){
        const b=bones[k+'_twist_01_'+s]
        roll(bones[k+'_'+s].quaternion,lengths[k+'_'+s],.8,b.quaternion).invert()
      }
    }
  }
  const api={root,spec,bones,rest,tips,parts,eye,height,sole,rig,twist,
    face:{
      set(name,value){
        const f=face[name];if(!f||f.value===value)return
        f.value=value
        for(const m of deforming)m.morphTargetInfluences[f.i]=value
      },
      get:name=>face[name]?.value??0
    },
    inside(own){for(const {mesh,head} of shown)mesh.visible=!(own&&head)},
    dispose(){
      root.removeFromParent();rig.dispose()
      // Textures belong to the shared cache in look/, not to one figure.
      for(const m of made)m.dispose()
      for(const {mesh} of shown)if(mesh.material.dispose)mesh.material.dispose()
    }
  }
  return api
}
