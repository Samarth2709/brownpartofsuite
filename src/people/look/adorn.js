import * as T from 'three'
import {fit} from '../shape.js'
import {texture} from './textures.js'
import {opacity,whenReady} from './strands.js'

// What the materials need to know at each corner of the bare body: how open,
// thin and curved the skin is, where lips, lids, palms and nails are, and where
// blood, beard and the roots of the hair show.
const smooth=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t)}

// The scalp is wherever the chosen hairstyle lies over the head. Long hair
// also hangs over a cheek or down the neck without growing there.
function roots(Q,solid,geo,eye){
  const {position:P,normal:N}=geo.attributes,mark=new Float32Array(P.count)
  const size=.014,grid=new Map(),cell=(x,y,z)=>Math.floor(x/size)+','+Math.floor(y/size)+','+Math.floor(z/size)
  for(let i=0;i<Q.length;i+=3){
    if(solid[i/3]<.55)continue
    const key=cell(Q[i],Q[i+1],Q[i+2])
    if(!grid.has(key))grid.set(key,[])
    grid.get(key).push(i)
  }
  const n=new T.Vector3(),p=new T.Vector3(),d=new T.Vector3()
  for(let v=0;v<P.count;v++){
    p.fromBufferAttribute(P,v);n.fromBufferAttribute(N,v)
    const up_=p.y-eye.y,face=smooth(-.078,-.058,p.z-eye.z)*smooth(.066,.042,up_)
    const grows=(1-face)*smooth(-.088,-.062,up_)
    if(grows<.01)continue
    let near=1
    for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++)for(let z=-1;z<=1;z++)
      for(const i of grid.get(cell(p.x+x*size,p.y+y*size,p.z+z*size))??[]){
        d.fromArray(Q,i).sub(p)
        const up=d.dot(n)
        if(up>-.009&&up<.016)near=Math.min(near,Math.sqrt(Math.max(0,d.lengthSq()-up*up)))
      }
    mark[v]=grows*smooth(.0095,.0035,near)
  }
  // A single lock that dips to the forehead does not make it scalp. Compare
  // every corner with its neighbours, across the seams of the picture too.
  const same=new Map(),id=Array.from({length:P.count},(_,v)=>{
    const key=[P.getX(v),P.getY(v),P.getZ(v)].map(x=>Math.round(x*2e4)).join()
    return same.get(key)??(same.set(key,v),v)
  }),near=Array.from({length:P.count},()=>new Set()),from=geo.index.array
  for(let t=0;t<from.length;t+=3)for(let k=0;k<3;k++){
    const a=id[from[t+k]],b=id[from[t+(k+1)%3]]
    if(a!==b){near[a].add(b);near[b].add(a)}
  }
  for(let pass=0;pass<2;pass++){
    const old=mark.slice()
    for(let v=0;v<P.count;v++){
      if(id[v]!==v){mark[v]=mark[id[v]];continue}
      if(!near[v].size)continue
      let sum=0
      for(const o of near[v])sum+=old[o]
      sum/=near[v].size
      mark[v]=Math.min(old[v],1.5*sum)*.6+sum*.4
    }
  }
  return mark
}

// Cut each triangle in four, bowed out to the round shape its normals
// describe. Fingertips in the visitor's own view need the smoother outline.
function round(g,home){
  const {position:P,normal:N,skinIndex:I,skinWeight:W}=g.attributes,old=P.count
  const mids=new Map(),pairs=[],from=g.index.array,index=[]
  // An edge with one triangle borders the forearm. It has to stay straight,
  // or a gap would open at the wrist.
  const seen=new Map(),name=(a,b)=>Math.min(home[a],home[b])*65536+Math.max(home[a],home[b])
  for(let t=0;t<from.length;t+=3)for(let k=0;k<3;k++){
    const key=name(from[t+k],from[t+(k+1)%3]);seen.set(key,(seen.get(key)??0)+1)
  }
  const mid=(a,b)=>{
    const key=a<b?a*65536+b:b*65536+a
    if(!mids.has(key)){mids.set(key,old+pairs.length);pairs.push([a,b])}
    return mids.get(key)
  }
  for(let t=0;t<from.length;t+=3){
    const [a,b,c]=[from[t],from[t+1],from[t+2]],d=mid(a,b),e=mid(b,c),f=mid(c,a)
    index.push(a,d,f,d,b,e,f,e,c,d,e,f)
  }
  const count=old+pairs.length,out={}
  for(const [name,A] of Object.entries(g.attributes)){
    const B=new A.array.constructor(count*A.itemSize)
    B.set(A.array)
    if(name!=='skinIndex'&&name!=='skinWeight')pairs.forEach(([a,b],i)=>{
      for(let k=0;k<A.itemSize;k++)B[(old+i)*A.itemSize+k]=(A.array[a*A.itemSize+k]+A.array[b*A.itemSize+k])/2
    })
    out[name]=new T.BufferAttribute(B,A.itemSize,A.normalized)
  }
  const p=new T.Vector3(),q=new T.Vector3(),a_=new T.Vector3(),b_=new T.Vector3(),n=new T.Vector3()
  pairs.forEach(([a,b],i)=>{
    a_.fromBufferAttribute(P,a);b_.fromBufferAttribute(P,b)
    p.addVectors(a_,b_).multiplyScalar(.5);q.set(0,0,0)
    for(const [v,k] of [[a_,a],[b_,b]]){
      n.fromBufferAttribute(N,k)
      q.addScaledVector(p,.5).addScaledVector(n,-.5*n.dot(v.subVectors(p,v)))
    }
    p.lerp(q,seen.get(name(a,b))>1?.8:0).toArray(out.position.array,3*(old+i))
    n.fromArray(out.normal.array,3*(old+i)).normalize().toArray(out.normal.array,3*(old+i))
    // Bones of both ends, the four strongest.
    const share=new Map()
    for(const v of [a,b])for(let k=0;k<4;k++){
      const w=W.array[4*v+k]
      if(w)share.set(I.array[4*v+k],(share.get(I.array[4*v+k])??0)+w)
    }
    const best=[...share].sort((x,y)=>y[1]-x[1]).slice(0,4),sum=best.reduce((s,x)=>s+x[1],0)
    let left=255
    best.forEach(([bone,w],k)=>{
      const v=k===best.length-1?left:Math.min(left,Math.round(255*w/sum));left-=v
      out.skinIndex.array[4*(old+i)+k]=bone;out.skinWeight.array[4*(old+i)+k]=v
    })
  })
  for(const name in out)g.setAttribute(name,out[name])
  g.setIndex(new T.BufferAttribute(new Uint16Array(index),1))
}

export function adornSkin(geo,part,from,{base,form,worn,P,rest}){
  const n=from.length,flesh=new Uint8Array(4*n),zone=new Uint8Array(4*n),marks=new Uint8Array(3*n)
  // Arms and hands use two pictures. Both fade to the plain tone at the wrist.
  const finger=base.bones.map(b=>/^(hand|thumb|index|middle|ring|pinky)_/.test(b[0]))
  const wrist=v=>{
    let h=0
    for(let k=0;k<4;k++)if(finger[base.skin[4*v+k]])h+=base.weight[4*v+k]/255
    return part==='hands'?smooth(.5,.97,h):smooth(.5,.06,h)
  }
  for(let i=0;i<n;i++){
    const v=from[i]
    for(let k=0;k<4;k++){flesh[4*i+k]=form.flesh[4*v+k];zone[4*i+k]=form.zone[4*v+k]}
    if(part==='head'){
      // Lids are thin, but an eyeball lies behind them, not a lamp.
      const lid=Math.min(...['eye_l','eye_r'].map(e=>Math.hypot(P[3*v]-rest[e].x,P[3*v+1]-rest[e].y,P[3*v+2]-rest[e].z)))
      const near=smooth(.032,.02,lid)
      flesh[4*i+1]+=near*(255-flesh[4*i+1]);flesh[4*i+2]-=near*Math.max(0,flesh[4*i+2]-34)
    }
    marks[3*i]=form.flush[v];marks[3*i+1]=part==='head'?form.beard[v]:255*wrist(v);marks[3*i+2]=0
  }
  geo.setAttribute('flesh',new T.BufferAttribute(flesh,4,true))
  geo.setAttribute('zone',new T.BufferAttribute(zone,4,true))
  geo.setAttribute('marks',new T.BufferAttribute(marks,3,true))
  const style=part==='head'&&worn.find(w=>w.kind==='hair'&&w.maps.albedo)
  if(style){
    const map=texture(style.maps.albedo,true)
    whenReady(map,()=>{
      const seen=opacity(map,style.uv),solid=new Float32Array(style.ref.length/3)
      style.source.forEach((s,i)=>{solid[s]=Math.max(solid[s],seen[i])})
      roots(fit(style,P),solid,geo,rest.eye_l).forEach((v,i)=>{marks[3*i+2]=255*v})
      geo.attributes.marks.needsUpdate=true
    })
  }
  if(part!=='hands')return
  // Both hands share one close-up picture, drawn for the left.
  const {crop:[u,v,w],mirror}=form.hand,uv=geo.attributes.uv
  for(let i=0;i<n;i++){
    const x=uv.getX(i)
    uv.setXY(i,((x<u?mirror-x:x)-u)/w,(uv.getY(i)-v)/w)
  }
  round(geo,from)
}
