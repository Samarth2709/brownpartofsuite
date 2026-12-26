import * as T from 'three'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import {load} from './pack.js'
import {fetchModel} from './store.js'
import {expressions} from './figure.js'
import {inspect,limits} from './bones.js'

// People from the visitor's own disk. A rigged .glb or .vrm is read once,
// turned to face the way ours do, brought into our A-shaped rest stance and
// hung on our own skeleton, so that everything which moves the visitor drives
// it unchanged. The file is data: nothing in it runs, and nothing it names is
// fetched.
export const most=limits.bytes
const sides=['l','r'],digits=['thumb','index','middle','ring','pinky']
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z)

// Joints of the ordinary body, to copy the stance from and to fill in what a
// simpler skeleton leaves out.
export function standard(base){
  const P=base.position,rest={},tips={},span={}
  const mean=(at,count)=>{
    const p=V()
    for(let i=at;i<at+count;i++){const j=3*base.joints[i];p.x+=P[j];p.y+=P[j+1];p.z+=P[j+2]}
    return p.divideScalar(count)
  }
  let low=Infinity,high=-Infinity
  const [[first,last]]=base.groups.body
  for(let i=first;i<=last;i++){low=Math.min(low,P[3*i+1]);high=Math.max(high,P[3*i+1])}
  for(const [name,parent,a,n,b,m,between] of base.bones){
    if(between===null){rest[name]=mean(a,n);tips[name]=mean(base.tails+b,m);span[name]=[rest[name],tips[name]]}
    else{const [from,to]=span[base.bones[parent][0]];rest[name]=from.clone().lerp(to,between);tips[name]=to.clone()}
  }
  for(const p of [...Object.values(rest),...Object.values(tips)])p.y-=low
  return {rest,tips,height:high-low}
}

const turnBetween=(a,b)=>new T.Quaternion().setFromUnitVectors(a.clone().normalize(),b.clone().normalize())
function frame(along,side){
  const y=along.clone().normalize(),x=side.clone().addScaledVector(y,-side.dot(y)).normalize()
  return new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(x,y,x.clone().cross(y)))
}

// The turn that makes somebody face +Z with their left at +X.
export function facing(at){
  const up=at.head.clone().sub(at.pelvis).normalize(),side=at.thigh_l.clone().sub(at.thigh_r)
  const snap=(v,most)=>{
    const k=['x','y','z'].reduce((a,b)=>Math.abs(v[b])>Math.abs(v[a])?b:a),s=V();s[k]=Math.sign(v[k])
    return v.angleTo(s)<most?s:v
  }
  const U=snap(up,.5),L=snap(side.addScaledVector(U,-side.dot(U)).normalize(),.14)
  L.addScaledVector(U,-L.dot(U)).normalize()
  return new T.Matrix4().makeBasis(L,U,L.clone().cross(U)).transpose()
}

// Joints `at` in our stance. Every joint gets a turn from where it was, and a
// new place. Arms, legs and hands take the direction ours have. The back, the
// head and the feet stay as they were made.
export function stance(at,model){
  const turn={},place={},still=new T.Quaternion()
  const chain=[['pelvis',null],['spine_01','pelvis'],['spine_02','spine_01'],['spine_03','spine_02'],['neck_01','spine_03'],['head','neck_01'],
    ...sides.flatMap(s=>[['clavicle_'+s,'spine_03'],['upperarm_'+s,'clavicle_'+s],['lowerarm_'+s,'upperarm_'+s],['hand_'+s,'lowerarm_'+s],
      ...digits.flatMap(d=>[1,2,3].map(k=>[d+'_0'+k+'_'+s,k>1?d+'_0'+(k-1)+'_'+s:'hand_'+s])),
      ['thigh_'+s,'pelvis'],['calf_'+s,'thigh_'+s],['foot_'+s,'calf_'+s],['ball_'+s,'foot_'+s]]),
    ...sides.map(s=>['eye_'+s,'head'])]
  const parent=Object.fromEntries(chain)
  // The nearest joint above that this skeleton has.
  const above=n=>{let p=parent[n];while(p&&!at[p])p=parent[p];return p}
  for(const [name] of chain){
    if(!at[name])continue
    const up=above(name),carried=up?turn[up]:still,s=name.slice(-1),kind=name.slice(0,-2)
    place[name]=up?place[up].clone().add(at[name].clone().sub(at[up]).applyQuaternion(carried)):at[name].clone()
    const next={upperarm:'lowerarm',lowerarm:'hand',thigh:'calf',calf:'foot'}[kind]
    if(next){
      const was=at[next+'_'+s].clone().sub(at[name]).applyQuaternion(carried),want=model.rest[next+'_'+s].clone().sub(model.rest[name])
      turn[name]=turnBetween(was,want).multiply(carried)
    }else if(kind==='hand'){
      const [m,i,p]=['middle','index','pinky'].map(d=>at[d+'_01_'+s]),r=model.rest
      if(m&&i&&p){
        const was=frame(m.clone().sub(at[name]),i.clone().sub(p)),want=frame(r['middle_01_'+s].clone().sub(r[name]),r['index_01_'+s].clone().sub(r['pinky_01_'+s]))
        turn[name]=want.multiply(was.invert())
      }else turn[name]=carried.clone()
    }else turn[name]=kind==='foot'||kind==='ball'?still.clone():carried.clone()
  }
  return {turn,place}
}

// All of our joints for this body. What the file lacks is filled in from the
// ordinary body, at the size of the limb it belongs to.
export function complete(place,base,model,size){
  const rest={},tips={}
  const far=(p,a,b)=>p[a]&&p[b]?p[a].distanceTo(p[b]):0
  const scale={}
  for(const s of sides){
    scale['hand_'+s]=(far(place,'lowerarm_'+s,'hand_'+s)||.24*size)/far(model.rest,'lowerarm_'+s,'hand_'+s)
    scale['foot_'+s]=(far(place,'calf_'+s,'foot_'+s)||.4*size)/far(model.rest,'calf_'+s,'foot_'+s)
  }
  const k=name=>scale[/^(hand|thumb|index|middle|ring|pinky)/.test(name)?'hand_'+name.slice(-1):/^(foot|ball)/.test(name)?'foot_'+name.slice(-1):'']??size
  for(const [name,parent,,,,,between] of base.bones){
    const up=parent<0?null:base.bones[parent][0]
    if(between!==null)continue
    rest[name]=place[name]?.clone()??(up&&up!=='Root'?rest[up].clone().add(model.rest[name].clone().sub(model.rest[up]).multiplyScalar(k(name))):model.rest[name].clone().multiplyScalar(size))
    if(name==='Root')rest[name].set(0,0,0)
    // Missing joints of the back sit between the ones that are there.
    if(!place[name]&&/^(spine|neck|clavicle)/.test(name)){
      const [a,b]=name==='neck_01'?['spine_03','head']:name.startsWith('clavicle')?['spine_03','upperarm_'+name.slice(-1)]:['pelvis',place.neck_01?'neck_01':'head']
      const A=place[a]??rest[a],B=place[b]
      if(A&&B){
        const m=model.rest,whole=m[b].distanceTo(m[a]),t=T.MathUtils.clamp(m[name].distanceTo(m[a])/whole,.05,.95)
        rest[name]=A.clone().lerp(B,t)
      }
    }
  }
  const next={pelvis:'spine_01',spine_01:'spine_02',spine_02:'spine_03',spine_03:'neck_01',neck_01:'head'}
  for(const s of sides)Object.assign(next,{['clavicle_'+s]:'upperarm_'+s,['upperarm_'+s]:'lowerarm_'+s,['lowerarm_'+s]:'hand_'+s,['hand_'+s]:'middle_01_'+s,['thigh_'+s]:'calf_'+s,['calf_'+s]:'foot_'+s,['foot_'+s]:'ball_'+s,
    ...Object.fromEntries(digits.flatMap(d=>[1,2].map(i=>[d+'_0'+i+'_'+s,d+'_0'+(i+1)+'_'+s])))})
  for(const [name,,,,,,between] of base.bones){
    if(between!==null)continue
    tips[name]=next[name]?rest[next[name]].clone():/_03_/.test(name)
      ?rest[name].clone().add(rest[name].clone().sub(rest[name.replace('_03_','_02_')]).multiplyScalar(.9))
      :rest[name].clone().add(model.tips[name].clone().sub(model.rest[name]).multiplyScalar(k(name)))
  }
  for(const [name,parent,,,,,between] of base.bones)if(between!==null){
    const up=base.bones[parent][0]
    rest[name]=rest[up].clone().lerp(tips[up],between);tips[name]=tips[up].clone()
  }
  return {rest,tips}
}

// Names other programs give to the expressions we use.
const faces={eyeBlinkLeft:/^(eyeblinkleft|blinkl|blinkleft|fcleyeclosel|eyeblinkl)$/,eyeBlinkRight:/^(eyeblinkright|blinkr|blinkright|fcleyecloser|eyeblinkr)$/,
  mouthSmileLeft:/^mouthsmile(left|l)$/,mouthSmileRight:/^mouthsmile(right|r)$/,jawOpen:/^jawopen$/,browInnerUp:/^browinnerup$/}
const bare=name=>name.toLowerCase().replace(/^.*\./,'').replace(/[^a-z]/g,'')

async function read(glb){
  const manager=new T.LoadingManager()
  // The pictures inside arrive as blob: addresses. Nothing else is opened.
  manager.setURLModifier(url=>{if(!/^(blob|data):/.test(url))throw new Error('Blocked '+url.slice(0,60));return url})
  const loader=new GLTFLoader(manager)
  loader.register(parser=>{parser.textureLoader=new T.TextureLoader(manager);return {name:'H206_pictures'}})
  return loader.parseAsync(glb,'')
}
function smaller(map){
  const im=map?.image,side=2048
  if(!im?.width||Math.max(im.width,im.height)<=side)return
  const c=document.createElement('canvas'),k=side/Math.max(im.width,im.height)
  c.width=Math.max(1,Math.round(im.width*k));c.height=Math.max(1,Math.round(im.height*k))
  c.getContext('2d').drawImage(im,0,0,c.width,c.height);map.image=c;map.needsUpdate=true
}

// Everything about the figure except its size: meshes in our stance with our
// joints, in a body one unit tall.
async function prepare(buffer){
  const {glb,bones,parent,name}=inspect(buffer),[base,gltf]=await Promise.all([load('human-base'),read(glb)])
  const model=standard(base),{scene,parser}=gltf,node=[]
  scene.updateMatrixWorld(true)
  scene.traverse(o=>{const n=parser.associations.get(o)?.nodes;if(n!==undefined)node[n]??=o})
  const raw={}
  for(const [ours,i] of Object.entries(bones)){
    if(!node[i])throw new Error('The skeleton in that file is not part of its scene.')
    raw[ours]=V().setFromMatrixPosition(node[i].matrixWorld)
  }
  const turn=facing(raw),at=Object.fromEntries(Object.entries(raw).map(([k,p])=>[k,p.applyMatrix4(turn)]))
  const {turn:Q,place}=stance(at,model)
  // Which of our joints carries a node of the file: the nearest one above it.
  const own=new Map(Object.entries(bones).map(([k,i])=>[i,k]))
  const carrier=i=>{for(let p=i,n=0;p>=0&&n<200;p=parent[p],n++)if(own.has(p))return own.get(p);return null}
  const order=base.bones.map(b=>b[0]),number=Object.fromEntries(order.map((n,i)=>[n,i]))
  const moved=k=>new T.Matrix4().compose(place[k],Q[k],V(1,1,1)).multiply(new T.Matrix4().makeTranslation(-at[k].x,-at[k].y,-at[k].z)).multiply(turn)

  const pieces=[]
  scene.traverse(mesh=>{
    if(!mesh.isMesh||!mesh.visible)return
    const g=mesh.geometry,position=g.attributes.position
    if(!position||(g.index?.count??position.count)<3)return
    // Matrix and joint for every bone this mesh follows.
    const rows=[]
    if(mesh.isSkinnedMesh&&g.attributes.skinIndex)mesh.skeleton.bones.forEach((b,j)=>{
      const k=carrier(parser.associations.get(b)?.nodes??-1)??'pelvis'
      rows.push([number[k],moved(k).multiply(b.matrixWorld).multiply(mesh.skeleton.boneInverses[j]).multiply(mesh.bindMatrix)])
    })
    else{
      let k=null
      for(let o=mesh;o&&!k;o=o.parent){const n=parser.associations.get(o)?.nodes;if(n!==undefined)k=carrier(n)}
      if(!k)return
      rows.push([number[k],moved(k).multiply(mesh.matrixWorld)])
    }
    const n=position.count,P=new Float32Array(3*n),N=new Float32Array(3*n),skin=new Uint8Array(4*n),weight=new Uint8Array(4*n)
    const {skinIndex,skinWeight}=g.attributes,p=V(),q=V(),d=V()
    const slopes=rows.map(([,m])=>new T.Matrix3().setFromMatrix4(m)),turns=slopes.map(m=>m.clone().invert().transpose())
    if(!g.attributes.normal)g.computeVertexNormals()
    const normal=g.attributes.normal
    const shapes=[]
    for(const e of expressions){
      const i=Object.entries(mesh.morphTargetDictionary??{}).find(([k])=>faces[e]?.test(bare(k)))?.[1],A=i===undefined?null:g.morphAttributes.position?.[i]
      shapes.push(A?{from:A,to:new Float32Array(3*n)}:null)
    }
    for(let i=0;i<n;i++){
      const share=new Map(),list=[]
      let sum=0
      if(rows.length===1&&!skinIndex)list.push([0,1]),sum=1
      else for(let c=0;c<4;c++){const w=skinWeight.getComponent(i,c),j=skinIndex.getComponent(i,c);if(w>0&&rows[j]){list.push([j,w]);sum+=w}}
      if(!sum){list.push([0,1]);sum=1}
      const x=V(),y=V()
      for(const [j,w] of list){
        const [k,m]=rows[j],s=w/sum
        x.addScaledVector(p.fromBufferAttribute(position,i).applyMatrix4(m),s)
        y.addScaledVector(q.fromBufferAttribute(normal,i).applyMatrix3(turns[j]).normalize(),s)
        share.set(k,(share.get(k)??0)+s)
        for(const f of shapes)if(f){d.fromBufferAttribute(f.from,i);if(d.lengthSq()>0){d.applyMatrix3(slopes[j]);f.to[3*i]+=s*d.x;f.to[3*i+1]+=s*d.y;f.to[3*i+2]+=s*d.z}}
      }
      x.toArray(P,3*i);y.normalize().toArray(N,3*i)
      ;[...share].sort((a,b)=>b[1]-a[1]).slice(0,4).forEach(([k,w],c)=>{skin[4*i+c]=k;weight[4*i+c]=Math.round(255*w)})
    }
    const uv=g.attributes.uv
    pieces.push({P,N,skin,weight,uv:uv?Float32Array.from({length:2*n},(_,i)=>uv.getComponent(i>>1,i&1)):new Float32Array(2*n),
      index:g.index?Uint32Array.from(g.index.array):Uint32Array.from({length:n},(_,i)=>i),
      groups:Array.isArray(mesh.material)?g.groups.map(s=>[s.start,s.count,mesh.material[s.materialIndex]]):[[0,Infinity,mesh.material]],
      shapes:shapes.map(f=>f?.to??null),flip:slopes[0].determinant()<0})
  })
  if(!pieces.length)throw new Error('That file has a skeleton but no figure on it.')
  // Stand on the ground, one unit tall, with the middle of the hips above the origin.
  let low=Infinity,high=-Infinity
  const head=new Set(['head','eye_l','eye_r'].map(k=>number[k]))
  for(const {P,skin} of pieces)for(let i=0;i<P.length;i+=3){low=Math.min(low,P[i+1]);if(head.has(skin[4*i/3]))high=Math.max(high,P[i+1])}
  if(!(high-low>1e-6)||!Number.isFinite(high-low))throw new Error('That figure has no size.')
  const size=1/(high-low),dx=place.pelvis.x
  const settle=(x,y,z)=>[(x-dx)*size,(y-low)*size,z*size]
  for(const f of pieces){
    for(let i=0;i<f.P.length;i+=3)[f.P[i],f.P[i+1],f.P[i+2]]=settle(f.P[i],f.P[i+1],f.P[i+2])
    for(const D of f.shapes)if(D)for(let i=0;i<D.length;i++)D[i]*=size
  }
  for(const k in place)place[k].set(...settle(place[k].x,place[k].y,place[k].z))
  const {rest,tips}=complete(place,base,model,1/model.height)
  share(pieces,rest,number)
  // The front of the face at the height of the eyes, if there are no eye bones.
  let eye=place.eye_l&&place.eye_r?rest.eye_l.clone().add(rest.eye_r).multiplyScalar(.5):null
  if(!eye||eye.y<rest.head.y||eye.y>.985){
    const y=rest.head.y+.5*(1-rest.head.y);let front=rest.head.z
    for(const {P,skin} of pieces)for(let i=0;i<P.length;i+=3)if(Math.abs(P[i+1]-y)<.008&&Math.abs(P[i])<.03&&head.has(skin[4*i/3]))front=Math.max(front,P[i+2])
    eye=V(0,y,front-.012)
  }
  return {name,pieces,rest,tips,eye,order,parents:base.bones.map(b=>b[1])}
}

// Our skeleton spreads a turned wrist or shoulder over extra joints, and bends
// the foot where the toes begin. Hand the skin near them its share.
function share(pieces,rest,number){
  const p=V(),d=V()
  const along=(P,i,a,b)=>{d.subVectors(b,a);return T.MathUtils.clamp(p.set(P[3*i],P[3*i+1],P[3*i+2]).sub(a).dot(d)/d.lengthSq(),0,1)}
  const splits=[]
  for(const s of sides){
    const N=k=>number[k+'_'+s],R=k=>rest[k+'_'+s]
    splits.push([N('lowerarm'),(P,i)=>{const t=2*along(P,i,R('lowerarm'),R('hand'));return t<1?[[N('lowerarm'),1-t],[N('lowerarm_twist_01'),t]]:[[N('lowerarm_twist_01'),2-t],[N('lowerarm_twist_02'),t-1]]}])
    for(const [k,e] of [['upperarm','lowerarm'],['thigh','calf']])splits.push([N(k),(P,i)=>{const t=along(P,i,R(k),R(e));return [[N(k),t],[N(k+'_twist_01'),1-t]]}])
    splits.push([N('foot'),(P,i)=>{const t=T.MathUtils.smoothstep(P[3*i+2],R('ball').z-.012,R('ball').z+.012);return [[N('foot'),1-t],[N('ball'),t]]}])
  }
  const rule=new Map(splits)
  for(const {P,skin,weight} of pieces)for(let i=0;i<skin.length/4;i++){
    const all=new Map()
    for(let c=0;c<4;c++){
      const w=weight[4*i+c],k=skin[4*i+c];if(!w)continue
      for(const [b,t] of rule.get(k)?.(P,i)??[[k,1]])if(t>0)all.set(b,(all.get(b)??0)+t*w)
    }
    const top=[...all].sort((a,b)=>b[1]-a[1]).slice(0,4),sum=top.reduce((s,t)=>s+t[1],0)||1
    let left=255
    for(let c=3;c>=0;c--){
      const t=top[c],w=t?c?Math.round(255*t[1]/sum):left:0
      skin[4*i+c]=t?.[0]??0;weight[4*i+c]=w;left-=w
    }
  }
}

function material(src){
  for(const k of ['map','normalMap'])smaller(src[k])
  const clear=src.transparent,m=new T.MeshStandardMaterial({name:'Guest',map:src.map??null,normalMap:src.normalMap??null,color:src.color??0xffffff,
    roughness:T.MathUtils.clamp(src.roughness??.8,.35,1),metalness:Math.min(.6,src.isMeshStandardMaterial?src.metalness??0:0),
    side:src.side,alphaTest:src.alphaTest||(clear?.06:0),transparent:clear,opacity:src.opacity??1,vertexColors:false})
  // A bare metal value without a map is an exporter's default, not a choice.
  if(!src.metalnessMap)m.metalness=Math.min(m.metalness,.1)
  if(src.normalScale)m.normalScale.copy(src.normalScale)
  m.userData.person='cloth'
  return m
}

let newest=null
// Read a file for the first time. `keep(id)` ties the result to its place in
// the store, so that it is not read twice.
export async function examine(buffer){
  const figure=await prepare(buffer)
  return {name:figure.name.slice(0,24),keep(id){newest={id,figure}}}
}
async function find(spec){
  if(newest?.id===spec.model)return newest.figure
  const buffer=await fetchModel(spec.model).catch(()=>null)
  if(!buffer)throw new Error(spec.name+' needs a file that is no longer on this device.')
  const figure=await prepare(buffer);newest={id:spec.model,figure}
  return figure
}

// Height in metres for the slider, within what ordinary adults reach.
export const tall=x=>1.5+.45*x

// The same contract as createFigure().
export async function createGuest(spec,{light}={}){
  const {pieces,rest:R,tips:E,eye:e,order,parents}=await find(spec),height=tall(spec.body.height)
  const root=new T.Group();root.name='Person';root.userData.noBake=true
  const bones={},rest={},tips={},list=[]
  order.forEach((name,i)=>{
    rest[name]=R[name].clone().multiplyScalar(height);tips[name]=E[name].clone().multiplyScalar(height)
    const bone=new T.Bone();bone.name=name;bone.position.copy(rest[name])
    if(parents[i]>=0){bone.position.sub(rest[order[parents[i]]]);bones[order[parents[i]]].add(bone)}
    bone.userData.rest=bone.position.clone();bones[name]=bone;list.push(bone)
  })
  root.add(list[0]);root.updateMatrixWorld(true)
  const rig=new T.Skeleton(list),still=new T.Matrix4(),parts={},shown=[],made=[],coats=new Map()
  const region=order.map(k=>/^(head|neck_01|eye_)/.test(k)?'head':/^(hand|thumb|index|middle|ring|pinky)_/.test(k)?'hands':'body')
  for(const f of pieces){
    const where=i=>{const w={head:0,hands:0,body:0};for(let c=0;c<4;c++)w[region[f.skin[4*i+c]]]+=f.weight[4*i+c];return w.head>127?'head':w.hands>127?'hands':'body'}
    for(const [start,count,src] of f.groups){
      const lists={head:[],hands:[],body:[]}
      for(let t=start;t<Math.min(f.index.length,start+count)-2;t+=3){
        const [a,b,c]=[f.index[t],f.index[t+1],f.index[t+2]],v=[where(a),where(b),where(c)]
        lists[v[0]===v[1]||v[0]===v[2]?v[0]:v[1]].push(a,f.flip?c:b,f.flip?b:c)
      }
      for(const [kind,index] of Object.entries(lists)){
        if(!index.length)continue
        const at=new Map(),pick=[],small=index.map(i=>{if(!at.has(i)){at.set(i,pick.length);pick.push(i)}return at.get(i)})
        const gather=(A,size,k=1)=>{const o=new A.constructor(size*pick.length);pick.forEach((i,j)=>{for(let c=0;c<size;c++)o[size*j+c]=k===1?A[size*i+c]:A[size*i+c]*k});return o}
        const g=new T.BufferGeometry()
        g.setAttribute('position',new T.BufferAttribute(gather(f.P,3,height),3));g.setAttribute('normal',new T.BufferAttribute(gather(f.N,3),3))
        g.setAttribute('uv',new T.BufferAttribute(gather(f.uv,2),2));g.setAttribute('skinIndex',new T.BufferAttribute(gather(f.skin,4),4))
        g.setAttribute('skinWeight',new T.BufferAttribute(gather(f.weight,4),4,true));g.setIndex(small)
        if(f.shapes.some(Boolean)){
          g.morphTargetsRelative=true
          g.morphAttributes.position=f.shapes.map(D=>new T.BufferAttribute(D?gather(D,3,height):new Float32Array(3*pick.length),3))
        }
        // Corners that share a place count as one, which closes the neck below the head.
        const P=g.attributes.position.array,weld=new Map()
        g.userData.from=pick.map((_,j)=>{const k=[0,1,2].map(c=>Math.round(P[3*j+c]*2e4)).join();if(!weld.has(k))weld.set(k,j);return weld.get(k)})
        if(!coats.has(src)){coats.set(src,material(src));made.push(coats.get(src))}
        const mat=coats.get(src),mesh=new T.SkinnedMesh(g,mat)
        let name=kind,n=2;while(parts[name])name=kind+'-'+n++
        mesh.name=name;mesh.frustumCulled=false;mesh.userData.noBake=true
        if(mat.alphaTest&&mat.map)mesh.userData.cutout=mat.map
        mesh.bind(rig,still);root.add(mesh);parts[name]=mesh;shown.push({mesh,head:kind==='head'});made.push(g)
      }
    }
  }
  // The largest piece of the head is the one the collar is measured on.
  const heads=Object.keys(parts).filter(k=>k.startsWith('head')).sort((a,b)=>parts[b].geometry.index.count-parts[a].geometry.index.count)
  if(heads[0]&&heads[0]!=='head'){const [a,b]=[parts.head,parts[heads[0]]];parts.head=b;parts[heads[0]]=a}
  root.userData.figure={bones,rest,tips,parts}
  light?.(root)
  const deforming=Object.values(parts).filter(m=>m.geometry.morphAttributes.position)
  for(const m of deforming)m.updateMorphTargets()
  const values={},q=new T.Quaternion(),d=V(),dir={}
  for(const s of sides)for(const k of ['upperarm','lowerarm','thigh'])dir[k+'_'+s]=tips[k+'_'+s].clone().sub(rest[k+'_'+s]).normalize()
  function roll(rotation,axis,share,out){
    const t=d.set(rotation.x,rotation.y,rotation.z).dot(axis)
    q.set(axis.x*t,axis.y*t,axis.z*t,rotation.w)
    if(q.lengthSq()<1e-8)return out.identity()
    q.normalize();if(q.w<0)q.set(-q.x,-q.y,-q.z,-q.w)
    return out.identity().slerp(q,share)
  }
  return {root,spec,bones,rest,tips,parts,eye:e.clone().multiplyScalar(height),height,sole:.018*height,rig,
    twist(){
      for(const s of sides){
        const hand=bones['hand_'+s].quaternion,a=dir['lowerarm_'+s]
        roll(hand,a,.45,bones['lowerarm_twist_01_'+s].quaternion);roll(hand,a,.9,bones['lowerarm_twist_02_'+s].quaternion)
        for(const k of ['upperarm','thigh'])roll(bones[k+'_'+s].quaternion,dir[k+'_'+s],.8,bones[k+'_twist_01_'+s].quaternion).invert()
      }
    },
    face:{
      set(name,value){
        const i=expressions.indexOf(name);if(i<0||values[name]===value)return
        values[name]=value;for(const m of deforming)m.morphTargetInfluences[i]=value
      },
      get:name=>values[name]??0
    },
    inside(own){for(const {mesh,head} of shown)mesh.visible=!(own&&head)},
    dispose(){
      root.removeFromParent();rig.dispose()
      for(const m of made)m.dispose()
      for(const m of coats.values())for(const k of ['map','normalMap'])if(newest?.id!==spec.model)m[k]?.dispose()
    }
  }
}
