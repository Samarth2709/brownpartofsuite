import * as T from 'three'

// The head is left out of the visitor's own view, and looking straight down on
// a wide lens would show the hole it leaves in the collar. Close it with skin,
// from the lower edge of the neck to a point in the middle.
export function collar(figure){
  const {head}=figure.parts,{rest}=figure
  if(!head?.geometry.userData.from)return null
  const g=head.geometry,from=g.userData.from,index=g.index.array,P=g.attributes.position
  const edges=new Map(),low=rest.neck_01.y+.075
  for(let t=0;t<index.length;t+=3)for(let k=0;k<3;k++){
    const a=index[t+k],b=index[t+(k+1)%3],i=from[a],j=from[b],key=Math.min(i,j)*65536+Math.max(i,j)
    edges.set(key,edges.has(key)?null:[a,b])
  }
  const rim=[...edges.values()].filter(e=>e&&P.getY(e[0])<low&&P.getY(e[1])<low)
  if(rim.length<6)return null
  // Two corners on the rim, two a little way in and the middle for every edge.
  const ids=rim.flat(),n=ids.length,geo=new T.BufferGeometry(),middle=new T.Vector3(),p=new T.Vector3()
  for(const i of ids)middle.add(p.fromBufferAttribute(P,i))
  middle.divideScalar(n)
  // The neck is cut at a slant, higher at the back. Its edge is ragged.
  let yz=0,zz=1e-9
  for(const i of ids){const z=P.getZ(i)-middle.z;yz+=z*(P.getY(i)-middle.y);zz+=z*z}
  const slope=yz/zz
  for(const [name,A] of Object.entries(g.attributes)){
    if(name.startsWith('morph'))continue
    const B=new A.array.constructor(3*n*A.itemSize)
    // The same skin all over.
    const plain=name!=='position'&&!name.startsWith('skin')
    for(let k=0;k<3*n;k++)for(let c=0;c<A.itemSize;c++)B[k*A.itemSize+c]=A.array[ids[plain||k>=2*n?0:k%n]*A.itemSize+c]
    geo.setAttribute(name,new T.BufferAttribute(B,A.itemSize,A.normalized))
  }
  // All but the rim moves as one, with most of what holds the rim. Otherwise a
  // bent neck would pleat it.
  const {skinIndex:I,skinWeight:S}=geo.attributes,pull=new Map()
  for(let k=0;k<n;k++)for(let c=0;c<4;c++){const b=I.getComponent(k,c),w=S.getComponent(k,c);if(w)pull.set(b,(pull.get(b)??0)+w/n)}
  const held=[...pull].sort((a,b)=>b[1]-a[1]).slice(0,4),sum=held.reduce((v,e)=>v+e[1],0)
  for(let k=n;k<3*n;k++)for(let c=0;c<4;c++){I.setComponent(k,c,held[c]?.[0]??0);S.setComponent(k,c,(held[c]?.[1]??0)/sum)}
  const {position:Q,normal:N}=geo.attributes,up=new T.Vector3(0,1,-slope).normalize()
  for(let k=0;k<3*n;k++){
    const t=k<n?0:k<2*n?.22:1
    p.fromBufferAttribute(P,ids[k%n]).lerp(middle,t)
    if(t)p.y=middle.y+slope*(p.z-middle.z)+.004*t
    Q.setXYZ(k,p.x,p.y,p.z)
    p.fromBufferAttribute(g.attributes.normal,ids[k%n]).lerp(up,t?1:0).normalize()
    N.setXYZ(k,p.x,p.y,p.z)
  }
  // Lay the skin picture flat over it, at the size it has on the neck.
  const U=g.attributes.uv,V=geo.attributes.uv,[a,b]=rim[0]
  const size=Math.hypot(U.getX(a)-U.getX(b),U.getY(a)-U.getY(b))/Math.hypot(P.getX(a)-P.getX(b),P.getY(a)-P.getY(b),P.getZ(a)-P.getZ(b))
  for(let k=0;k<3*n;k++)V.setXY(k,U.getX(a)+.6*size*(Q.getX(k)-middle.x),U.getY(a)+.6*size*(Q.getZ(k)-middle.z))
  const list=[]
  for(let e=0;e<n;e+=2)list.push(e,e+1,n+e,e+1,n+e+1,n+e,n+e,n+e+1,2*n+e)
  geo.setIndex(list)
  const mesh=new T.SkinnedMesh(geo,head.material)
  mesh.name='Neck';mesh.frustumCulled=false;mesh.userData.noBake=true
  mesh.bind(figure.rig,new T.Matrix4())
  figure.root.add(mesh)
  return mesh
}
