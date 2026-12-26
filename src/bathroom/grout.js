import * as T from 'three'
import {L} from '../layout.js'
import {mat,mesh} from '../kit.js'
import {seeded} from '../common/forms.js'

// At 1:58 the shower's upright joints, its lowest courses and the bead along
// the floor have browned with use. The glazed tile map repeats, so the stain
// is laid over the actual joints, half a millimetre proud of the grout.
const clean=[226,225,220], aged=[176,140,102], bead=[196,158,112]
export function buildGrout(parent){
  const {shower:s}=L.baths, rand=seeded(1158)
  const pos=[],norm=[],uv=[],color=[],index=[]
  const c=new T.Color()
  // Runs along a wall in short lengths, so that the stain can come and go.
  function strip(at,normal,length,width,tone,strength){
    const n=Math.max(2,Math.round(length/.045))
    const base=pos.length/3
    const wander=Array.from({length:n+1},()=>rand())
    for(let i=0;i<=n;i++){
      const t=i/n, k=Math.min(1,Math.max(0,strength(t)*(.45+.4*wander[i]+.3*wander[Math.max(0,i-1)])))
      c.setRGB(...clean.map((v,j)=>(v+(tone[j]-v)*k)/255),T.SRGBColorSpace)
      const half=.5*width*(.72+.5*wander[i])
      for(const side of [-1,1]){
        pos.push(...at(t*length,side*half));norm.push(...normal)
        uv.push(t*length,side*half);color.push(c.r,c.g,c.b)
      }
      const k0=base+2*i
      if(i)index.push(k0-2,k0-1,k0,k0-1,k0+1,k0)
    }
  }
  const west=s.x0+.0026, north=s.z0+.0006, top=1.7
  // Joint registers follow tileCourses in shell.js.
  const course=j=>.081+.125*j
  for(const z of [.7-.356,.7-.712,.7+.356,.7])
    strip((a,b)=>[west,a+.01,z-b],[1,0,0],top,.0026,aged,t=>.95*(1-t*.75))
  for(const x of [6.44,6.796])
    strip((a,b)=>[x+b,a+.01,north],[0,0,1],top,.0026,aged,t=>.62*(1-t))
  for(let j=0;j<8;j++){
    const f=.9*(1-j/8)
    strip((a,b)=>[west,course(j)+b,s.z1-a],[1,0,0],s.z1-s.z0,.0022,aged,t=>f*(.35+.65*Math.sin(9*t+2.3*j)**2))
    if(j<4)strip((a,b)=>[s.x0+a,course(j)+b,north],[0,0,1],s.x1-s.x0,.0022,aged,()=>.5*f)
  }
  // The old bead covers the round seal between the wall and the floor.
  const d=Math.SQRT1_2
  strip((a,b)=>[s.x0+.0072+b*d,.0062-b*d,s.z1-a],[d,d,0],s.z1-s.z0,.012,bead,()=>1)
  strip((a,b)=>[s.x0+a,.0062-b*d,s.z0+.0052+b*d],[0,d,d],s.x1-s.x0,.011,bead,()=>.72)
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.setAttribute('normal',new T.Float32BufferAttribute(norm,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.setAttribute('color',new T.Float32BufferAttribute(color,3))
  // Wind every strip to face its own normal.
  const a=new T.Vector3(),b=new T.Vector3(),e=new T.Vector3(),n=new T.Vector3()
  for(let i=0;i<index.length;i+=3){
    const [p,q,r]=[index[i],index[i+1],index[i+2]]
    a.fromArray(pos,3*p);b.fromArray(pos,3*q).sub(a);e.fromArray(pos,3*r).sub(a);n.fromArray(norm,3*p)
    if(b.cross(e).dot(n)<0){index[i+1]=r;index[i+2]=q}
  }
  g.setIndex(index)
  mesh(parent,mat(0xffffff,{roughness:.62,vertexColors:true}),g).name='Aged grout and floor bead'
}
