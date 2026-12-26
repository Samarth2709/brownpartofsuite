import * as T from 'three'

const {exp,hypot,min,max,sqrt,floor}=Math
export const bell=x=>exp(-x*x)

// Clamped cubic B-spline.
export function spline(points,t) {
  const i=floor(t), a=t-i, b=1-a
  const p=points[max(0,i-1)],q=points[i]
  const r=points[min(i+1,points.length-1)],s=points[min(i+2,points.length-1)]
  return q.map((v,j)=>(b*b*b*p[j]+(4-6*a*a+3*a*a*a)*v+
    (4-6*b*b+3*b*b*b)*r[j]+a*a*a*s[j])/6)
}

// Creases and the slack pushed up beside them, for soft pile fabrics. Each
// line is a list of X, Z, depth and half-width in mm, traced from the video.
function trace(points){
  const out=[]
  for(let i=0;i<points.length-1;i++)for(let k=0;k<9;k++)out.push(spline(points,i+k/9))
  return out
}
function closest(path,x,z){
  let best=1e9,at
  for(const q of path){
    const d=(q[0]-x)**2+(q[1]-z)**2
    if(d<best){best=d;at=q}
  }
  return [sqrt(best),at[2],at[3]]
}
export function creases(lines,banks){
  const folds=lines.map(trace),ridges=banks.map(trace)
  // Relief at a point, and how far into a fold it lies.
  return (x,z,edge=1)=>{
    let y=0,inside=0
    for(const path of folds){
      const [d,depth,width]=closest(path,x,z)
      // Two soft shoulders meeting in a narrow line, not a groove.
      const slit=exp(-(hypot(d,3.4)-3.4)/width)
      y-=edge*depth*(slit-.26*bell((d-2.35*width)/(1.35*width)))
      inside=max(inside,edge*depth*slit)
    }
    for(const path of ridges){
      const [d,height,width]=closest(path,x,z)
      y+=edge*height*bell(d/width)
    }
    return [y,inside]
  }
}

// Where one layer lies over another. The upper layer is on the left of the
// line, seen from above with Z up the page. It rolls over at the edge and the
// layer under it is pressed down. Each point is X, Z, height and reach in mm.
export function laps(lines){
  const paths=lines.map(trace)
  return (x,z,edge=1)=>{
    let y=0,inside=0
    for(const path of paths){
      let best=1e9,side=0,height=0,reach=1
      for(let i=1;i<path.length;i++){
        const a=path[i-1],b=path[i],dx=b[0]-a[0],dz=b[1]-a[1]
        const t=min(1,max(0,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz)))
        const px=x-a[0]-t*dx,pz=z-a[1]-t*dz,d=px*px+pz*pz
        if(d<best){best=d;side=dx*pz-dz*px;height=a[2]+t*(b[2]-a[2]);reach=a[3]+t*(b[3]-a[3])}
      }
      // The foot of the drop is rounded, so light still reaches the bottom.
      const d=hypot(sqrt(best),2.6)-2.6,h=edge*height
      if(side>=0)y+=h*(1.12*(1-exp(-d/5))*exp(-((d/reach)**2))-.28*exp(-d/5))
      else y-=.28*h*exp(-d/(.34*reach))
      inside=max(inside,h*exp(-d/(side<0?7:3)))
    }
    return [y,inside]
  }
}

// A crumpled cover with a rolled edge. The outline gives X and the two Z
// margins. The skirt lists an outward offset and a height fraction. Texture
// coordinates carry on over the edge, so there is no seam to match.
export function heap({outline,nx,nz,surface,skirt,low=()=>0,color,scale=.001}){
  const pos=[],uv=[],rgb=[],index=[],stride=nz+1
  const put=(x,y,z,u,v,inside)=>{
    pos.push(x*.001,y*.001,z*.001)
    uv.push(u*scale,v*scale)
    rgb.push(...color(u*.001,v*.001,inside))
    return pos.length/3-1
  }
  for(let i=0;i<=nx;i++){
    const u=i/nx,[x,front,back]=spline(outline,u*(outline.length-1))
    for(let j=0;j<=nz;j++){
      const v=j/nz,z=front+(back-front)*v
      const [y,inside]=surface(x,z,u,v)
      const k=put(x,y,z,x,z,inside)
      if(i&&j)index.push(k-stride-1,k-1,k-stride,k-stride,k-1,k)
    }
  }
  const rim=[]
  for(let i=0;i<nx;i++)rim.push(stride*i)
  for(let j=0;j<nz;j++)rim.push(stride*nx+j)
  for(let i=nx;i>0;i--)rim.push(stride*i+nz)
  for(let j=nz;j>0;j--)rim.push(j)
  const n=rim.length,at=i=>rim[(i+n)%n]*3
  const loops=[rim]
  for(const [out,t] of skirt){
    loops.push(rim.map((k,i)=>{
      // Average the outward direction over a few points around the ends.
      let dx=0,dz=0
      for(const s of [2,4,6]){
        const a=at(i-s),b=at(i+s)
        dx+=pos[a+2]-pos[b+2];dz+=pos[b]-pos[a]
      }
      const l=hypot(dx,dz)||1,x=pos[3*k]*1000,y=pos[3*k+1]*1000,z=pos[3*k+2]*1000
      const base=low(x),reach=out+(y-base)*(1-t)
      return put(x+out*dx/l,base+(y-base)*t,z+out*dz/l,x+reach*dx/l,z+reach*dz/l,0)
    }))
  }
  for(let r=1;r<loops.length;r++)for(let i=0;i<n;i++){
    const a=loops[r-1][i],b=loops[r-1][(i+1)%n],c=loops[r][i],d=loops[r][(i+1)%n]
    index.push(a,c,b,b,c,d)
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
  geo.setIndex(index)
  geo.computeVertexNormals()
  return geo
}
