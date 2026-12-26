// Body shape from numbers. Every slider is a sparse displacement of the same
// mesh, so clothes, joints and skin weights carry over to any figure.

const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x))

// Age runs from a young adult at 0 to about eighty at 1. Muscle, weight,
// height and proportions are neutral at .5.
export const neutral={gender:.5,age:0,muscle:.5,weight:.5,height:.5,proportions:.5,
  ancestry:{african:1/3,asian:1/3,caucasian:1/3}}

const split=(x,low,mid,high)=>x<.5?[[low,1-2*x],[mid,2*x]]:[[mid,2-2*x],[high,2*x-1]]

// Shares of each stored target for the broad build of a person.
export function build(body={}){
  const b={...neutral,...body},race={...neutral.ancestry,...body.ancestry}
  const total=race.african+race.asian+race.caucasian||1
  const out={},add=(k,w)=>{if(w>1e-5)out[k]=(out[k]??0)+w}
  const g=clamp(b.gender),a=clamp(b.age)
  for(const [sex,s] of [['female',1-g],['male',g]])for(const [age,y] of [['young',1-a],['old',a]]){
    const w=s*y,k=sex+'-'+age
    if(!w)continue
    for(const r of ['african','asian','caucasian'])add(r+'-'+k,w*race[r]/total)
    for(const [m,mw] of split(clamp(b.muscle),'min','average','max'))
      for(const [f,fw] of split(clamp(b.weight),'min','average','max'))
        add(`${k}-${m}muscle-${f}weight`,w*mw*fw)
    // The stored extremes run from 1.2 to 2.5 m. Stay with ordinary adults.
    const h=.36*(2*clamp(b.height)-1),p=2*clamp(b.proportions)-1
    add(`${k}-${h<0?'min':'max'}height`,w*Math.abs(h))
    add(`${k}-${p<0?'uncommon':'ideal'}proportions`,w*Math.abs(p))
  }
  return out
}

const tables=new WeakMap()
function table(pack){
  if(!tables.has(pack))tables.set(pack,new Map(pack.targets.map(([name,...row])=>[name,row])))
  return tables.get(pack)
}
export const targetNames=pack=>[...table(pack).keys()]

// The chest is always covered. Its fine detail is evened out, so that it never
// shows through a shirt.
const chests=new WeakMap()
function even(base,P){
  if(!chests.has(base)){
    const {position:B,index,source}=base,near=new Map(),count=base.groups.body[0][1]+1
    for(let i=0;i<count;i++)if(B[3*i+1]>.235&&B[3*i+1]<.415&&B[3*i+2]>.075&&Math.abs(B[3*i])<.155)near.set(i,new Set())
    for(let t=0;t<index.length;t+=3)for(let k=0;k<3;k++){
      const a=source[index[t+k]],b=source[index[t+(k+1)%3]]
      near.get(a)?.add(b);near.get(b)?.add(a)
    }
    chests.set(base,[...near].map(([i,s])=>[3*i,[...s].map(j=>3*j)]))
  }
  const list=chests.get(base),Q=new Float32Array(3*list.length)
  for(let pass=24;pass--;){
    list.forEach(([,near],i)=>{for(let k=0;k<3;k++){let v=0;for(const j of near)v+=P[j+k];Q[3*i+k]=v/near.length}})
    list.forEach(([v],i)=>{for(let k=0;k<3;k++)P[v+k]=Q[3*i+k]})
  }
}

// Displaced copy of the base mesh in metres, standing on y=0. Unknown names
// are ignored so an older saved person still loads.
export function morph(base,pack,{body,shape={}}={}){
  const P=base.position.slice(),rows=table(pack),{index,delta}=pack
  for(const [name,w] of Object.entries({...shape,...build(body)})){
    const row=rows.get(name)
    if(!row||!w)continue
    const [at,count,step]=row,k=step*w
    for(let i=at;i<at+count;i++){
      const v=3*index[i],d=3*i
      P[v]+=k*delta[d];P[v+1]+=k*delta[d+1];P[v+2]+=k*delta[d+2]
    }
  }
  even(base,P)
  const [[first,last]]=base.groups.body
  let low=Infinity
  for(let i=first;i<=last;i++)low=Math.min(low,P[3*i+1])
  for(let i=1;i<P.length;i+=3)P[i]-=low
  return P
}

// Hang a garment, or any other fitted mesh, on a shaped body.
export function fit(wear,P){
  const {ref,offset,share}=wear,n=ref.length/3,out=new Float32Array(3*n)
  // Draped files hold whole numbers: shares of 65535 and steps of a length.
  const part=wear.step?1/65535:1,step=wear.step??1
  const scale=wear.scale.map((s,k)=>s?Math.abs(P[3*s[0]+k]-P[3*s[1]+k])/s[2]:1)
  for(let i=0;i<n;i++)for(let k=0;k<3;k++){
    let v=offset[3*i+k]*scale[k]*step
    for(let c=0;c<3;c++)v+=part*share[3*i+c]*P[3*ref[3*i+c]+k]
    out[3*i+k]=v
  }
  return wear.rest?settle(wear,P,out):out
}

// Neighbours of each vertex, in one flat list.
const webs=new WeakMap()
function web(wear){
  if(!webs.has(wear)){
    const {index,source}=wear,n=wear.ref.length/3,near=Array.from({length:n},()=>new Set())
    for(let t=0;t<index.length;t+=3)for(let k=0;k<3;k++){
      const a=source[index[t+k]],b=source[index[t+(k+1)%3]]
      near[a].add(b);near[b].add(a)
    }
    // The layers of one outfit are tied, so that they move together.
    wear.tie?.forEach((b,a)=>{if(a!==b){near[a].add(b);near[b].add(a)}})
    const start=new Uint32Array(n+1),list=[]
    near.forEach((s,i)=>{list.push(...s);start[i+1]=list.length})
    webs.set(wear,{start,list:Uint16Array.from(list)})
  }
  return webs.get(wear)
}
// Cloth keeps the shape it was draped in. Only its movement from that body to
// this one is spread out, so a shirt bridges a chest and keeps its folds. Then
// it is lifted wherever the skin would come through.
function settle(wear,P,Q){
  const {rest,slack,ref,share,gap,step}=wear,{start,list}=web(wear),n=slack.length
  let D=new Float32Array(3*n),E=new Float32Array(3*n)
  for(let i=0;i<3*n;i++)D[i]=Q[i]-rest[i]*step
  for(let pass=wear.smooth??0;pass--;){
    for(let i=0;i<n;i++){
      const a=start[i],b=start[i+1],w=slack[i]/255/(b-a||1),keep=1-slack[i]/255
      for(let k=0;k<3;k++){
        let v=0
        for(let j=a;j<b;j++)v+=D[3*list[j]+k]
        E[3*i+k]=keep*D[3*i+k]+w*v
      }
    }
    [D,E]=[E,D]
  }
  const need=new Float32Array(n),out=new Float32Array(3*n)
  for(let i=0;i<n;i++){
    const v=[0,0,0],at=[0,0,0],[a,b,c]=[3*ref[3*i],3*ref[3*i+1],3*ref[3*i+2]]
    for(let k=0;k<3;k++){
      v[k]=Q[3*i+k]=rest[3*i+k]*step+D[3*i+k]
      at[k]=(share[3*i]*P[a+k]+share[3*i+1]*P[b+k]+share[3*i+2]*P[c+k])/65535
    }
    const ux=P[b]-P[a],uy=P[b+1]-P[a+1],uz=P[b+2]-P[a+2],vx=P[c]-P[a],vy=P[c+1]-P[a+1],vz=P[c+2]-P[a+2]
    const x=uy*vz-uz*vy,y=uz*vx-ux*vz,z=ux*vy-uy*vx,l=Math.hypot(x,y,z)||1
    out.set([x/l,y/l,z/l],3*i)
    need[i]=Math.max(0,gap[i]*1e-4-((v[0]-at[0])*x+(v[1]-at[1])*y+(v[2]-at[2])*z)/l)
  }
  return lift(wear,Q,out,need)
}
// Raise cloth where it must clear something, and stretch it like a tent
// between those places so that it never wraps them.
function lift(wear,Q,out,need){
  if(!need.some(x=>x>0))return Q
  const {start,list}=web(wear),n=need.length
  let h=need.slice(),g=new Float32Array(n)
  for(let pass=48;pass--;){
    for(let i=0;i<n;i++){
      let v=0
      for(let j=start[i];j<start[i+1];j++)v+=h[list[j]]
      g[i]=Math.max(need[i],v/(start[i+1]-start[i]||1))
    }
    [h,g]=[g,h]
  }
  for(let i=0;i<3*n;i++)Q[i]+=h[(i/3)|0]*out[i]
  return Q
}
// Keep one garment outside another that is already fitted, such as the tail of
// a shirt over trousers. `room` is the least distance between them.
export function layer(wear,Q,below,R,room=.004){
  const M=normals(R,below.index,below.source),N=normals(Q,wear.index,wear.source),cell=.03,grid=new Map(),shoe=below.kind==='shoes'
  const key=(x,y,z)=>((x+512)<<20)|((y+512)<<10)|(z+512),at=v=>Math.floor(v/cell)
  let low=Infinity,high=-Infinity
  for(let i=0;i<R.length;i+=3){
    const k=key(at(R[i]),at(R[i+1]),at(R[i+2]));grid.has(k)?grid.get(k).push(i):grid.set(k,[i])
    low=Math.min(low,R[i+1]);high=Math.max(high,R[i+1])
  }
  const need=new Float32Array(Q.length/3)
  for(let i=0;i<Q.length;i+=3){
    if(Q[i+1]<low||Q[i+1]>high+.01)continue
    const a=at(Q[i]),b=at(Q[i+1]),c=at(Q[i+2])
    let best=cell*cell,hit=-1,out=0
    for(let x=a-1;x<=a+1;x++)for(let y=b-1;y<=b+1;y++)for(let z=c-1;z<=c+1;z++)for(const j of grid.get(key(x,y,z))??[]){
      const d=(Q[i]-R[j])**2+(Q[i+1]-R[j+1])**2+(Q[i+2]-R[j+2])**2
      // A tongue or a lace stands up through a hem without facing it.
      if(shoe){const u=(R[j]-Q[i])*N[i]+(R[j+1]-Q[i+1])*N[i+1]+(R[j+2]-Q[i+2])*N[i+2];if(u<.011&&d-u*u<1e-4)out=Math.max(out,u+room)}
      // The far side of a turned hem faces the other way.
      if(d<best&&M[j]*N[i]+M[j+1]*N[i+1]+M[j+2]*N[i+2]>-.2){best=d;hit=j}
    }
    need[i/3]=out
    if(hit<0)continue
    const h=(Q[i]-R[hit])*M[hit]+(Q[i+1]-R[hit+1])*M[hit+1]+(Q[i+2]-R[hit+2])*M[hit+2]
    if(h<room)need[i/3]=Math.max(out,room-h)
  }
  return lift(wear,Q,N,need)
}

// One expression as a displacement of every base vertex.
export function expression(base,name){
  const row=base.faces.find(f=>f[0]===name)
  if(!row)throw new Error('Unknown expression '+name)
  const D=new Float32Array(base.position.length),[,at,count,step]=row
  for(let i=at;i<at+count;i++)for(let k=0;k<3;k++)D[3*base.faceIndex[i]+k]=step*base.faceDelta[3*i+k]
  return D
}
export function follow(wear,D){
  const {ref,share}=wear,out=new Float32Array(ref.length),part=wear.step?1/65535:1
  for(let i=0;i<ref.length/3;i++)for(let k=0;k<3;k++)
    for(let c=0;c<3;c++)out[3*i+k]+=part*share[3*i+c]*D[3*ref[3*i+c]+k]
  return out
}

// Smooth normals over the welded mesh, so texture seams stay invisible.
export function normals(P,index,source){
  const N=new Float32Array(P.length)
  for(let t=0;t<index.length;t+=3){
    const a=3*source[index[t]],b=3*source[index[t+1]],c=3*source[index[t+2]]
    const ux=P[b]-P[a],uy=P[b+1]-P[a+1],uz=P[b+2]-P[a+2]
    const vx=P[c]-P[a],vy=P[c+1]-P[a+1],vz=P[c+2]-P[a+2]
    const x=uy*vz-uz*vy,y=uz*vx-ux*vz,z=ux*vy-uy*vx
    for(const v of [a,b,c]){N[v]+=x;N[v+1]+=y;N[v+2]+=z}
  }
  for(let i=0;i<N.length;i+=3){
    const l=Math.hypot(N[i],N[i+1],N[i+2])||1
    N[i]/=l;N[i+1]/=l;N[i+2]/=l
  }
  return N
}
