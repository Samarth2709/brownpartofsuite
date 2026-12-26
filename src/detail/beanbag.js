import * as T from 'three'
import { block, group, mat, mesh } from '../kit.js'
import {bell,creases,spline} from './folds.js'

// Outline of the loose upper panel in mm, from the high shoulder to the end
// nearest the console. Each row gives X, then Z at the near and sofa edges.
// Traced over the calibrated views at 0:53 and 0:56.
const outline = [
  [ 378, -58,122],[ 340,-128,216],[ 285,-186,288],[ 216,-232,326],
  [ 145,-270,346],[  70,-289,353],[  -5,-288,350],[ -80,-276,341],
  [-150,-264,336],[-215,-247,336],[-275,-214,328],[-330,-166,303],
  [-380,-110,262],[-425, -52,206],[-462,  16,142]
]

const {sin,cos,exp,hypot,min,max}=Math

// Folds in the fleece as X, Z, depth and half-width. Someone sat here last:
// all of the slack runs into one hollow behind the front roll. The long
// folds come down from the sofa side and turn there. None crosses the bag.
const crumple = creases([
  [[226,280,5,38],[160,230,24,36],[92,165,46,32],[24,92,66,28],[-56,22,84,25],
    [-124,-32,100,23],[-172,-70,104,23],[-204,-90,48,21],[-236,-108,8,20]],
  [[-172,-70,110,21],[-214,-24,84,19],[-264,16,64,18],[-322,48,40,18],[-382,74,12,18]],
  [[52,322,5,30],[8,262,20,26],[-46,212,42,20],[-102,178,64,16],[-160,146,68,15],
    [-214,108,48,17],[-256,72,18,20]],
  [[-352,38,4,16],[-392,50,28,13],[-424,20,26,13],[-446,-22,6,16]],
  [[-24,146,4,12],[-66,108,15,11],[-98,84,6,12]],
  [[-164,-88,14,13],[-138,-134,8,15],[-104,-190,2,18]],
  [[-200,-104,15,13],[-240,-152,8,16],[-268,-206,2,19]],
  [[118,60,2,18],[66,34,10,15],[8,-4,13,14],[-52,-50,3,16]],
  [[-286,236,3,18],[-318,186,17,15],[-330,138,14,15],[-322,100,3,18]]
],[
  // Fabric pushed up between them, before it rolls into the hollow.
  [[104,262,5,44],[24,186,21,36],[-54,110,29,31],[-130,64,30,27],[-222,66,25,26],[-316,96,11,32]],
  [[-60,-176,3,52],[-170,-158,13,46],[-286,-92,14,46],[-372,-28,5,52]]
])

// Height above the seam, and how far a point lies inside a fold.
function surface(x,z,v,u) {
  const across=1-(2*v-1)**4, along=1-(2*u-1)**6
  let y=184+58*across*(.38+.62*along)
  y+=17*bell(hypot(x-205,z+34)/185)-9*bell(hypot(x-330,z-60)/90)
  y+=9*bell(hypot(x+150,z-262)/120)+6*bell(hypot(x+330,z-190)/90)
  y-=30*bell(hypot(x+158,z+48)/128)*across
  const [relief,inside]=crumple(x,z,min(1,5.5*v,5.5*(1-v),7*u,7*(1-u)))
  y+=relief+2.6*sin(.017*x+.013*z)*cos(.019*z-.006*x)+.8*sin(.041*x-.029*z)
  return [max(74,y),inside/110]
}

// Radial offsets, fractions of the panel-edge height and the spread of
// the filling towards the floor. The small turned-in seam sits just above
// the undercut of the heavier, overhanging roll.
const skirt = [
  [ 14,.94,0],[ 25,.85,0],[ 30,.77,0],[ 28,.741,0],
  [ 30,.72,0],[ 28,.65,0],[ 22,.58,0],[ 15,.548,.04],
  [ 11,.51,.16],[ 12,.455,.34],[ 18,.34,.69],[ 25,.21,.96],
  [ 29,.115,1],[ 23,.04,1],[ -6,0,.96]
]

export function floorCushion(p,f) {
  const g=group(p,'Ivory fleece floor nest',f.x,.009,f.z,f.yaw)
  const nx=92,nz=72,stride=nz+1
  const positions=[],uv=[],colors=[],indices=[],edge=[]
  const ca=cos(f.yaw),sa=sin(f.yaw)
  function vertex(x,y,z,u,v,tint=1) {
    x*=f.w/896
    y*=f.h/283
    z*=f.d/634
    // Pack the loose fabric against the upholstered front without cutting
    // a plane through it. The soft limit also preserves the tangent there.
    const gap=f.x+x*ca+z*sa-f.side
    if(gap<.042) {
      const shift=.042*exp(gap/.042-1)-gap
      x+=ca*shift
      z+=sa*shift
    }
    positions.push(x,y,z)
    uv.push(u,v)
    colors.push(tint,tint,tint)
    return positions.length/3-1
  }
  function quad(a,b,c,d) {
    indices.push(a,b,c,c,b,d)
  }
  for(let i=0;i<=nx;i++) {
    const u=i/nx, [ox,front,back]=spline(outline,u*(outline.length-1))
    for(let j=0;j<=nz;j++) {
      const v=j/nz
      // Bow the two ends so that the outline closes in a round shoulder.
      const x=ox+(26*bell((ox+462)/70)-26*bell((ox-378)/80))*((1-v)**3+v**3)
      const z=front+(back-front)*v
      const [y,inside]=surface(x,z,v,u)
      const nap=.985+.014*sin(x*.033+cos(.058*z))*cos(.043*z-.011*x)-.085*inside
      const k=vertex(x,y,z,.55*x*.001-.45*u*f.w,-.55*z*.001-.45*v*f.d,nap)
      if(i&&j)quad(k-stride-1,k-1,k-stride,k)
      if(i===0||i===nx||j===0||j===nz)edge[k]=[x,y,z]
    }
  }

  // Follow the panel boundary counterclockwise as seen from above.
  const rim=[]
  for(let i=0;i<nx;i++)rim.push(stride*i)
  for(let j=0;j<nz;j++)rim.push(stride*nx+j)
  for(let i=nx;i>0;i--)rim.push(stride*i+nz)
  for(let j=nz;j>0;j--)rim.push(j)
  const base=vertex(0,0,0,0,0), last=skirt.length
  let length=0,foot,previous
  const weld=[]
  for(let i=0;i<=rim.length;i++) {
    const k=rim[i%rim.length]
    const [x,y,z]=edge[k]
    if(i) {
      const [a,b,c]=edge[rim[i-1]]
      length+=hypot(x-a,y-b,z-c)*.001
    }
    const top=vertex(x,y,z,length,0,colors[3*k])
    weld.push([k,top])
    // The broad skirt needs only half as many samples as the upper panel.
    // Join each pair of edges to a single span, without T-junctions.
    if(i%2)continue
    const r=hypot(x,z),dx=x/r,dz=z/r
    const spread=72*bell((x+214)/152)*bell((z+150)/147)
    const lip=bell((x-64)/84)*bell((z+262)/81)
    const shift=4*sin(.022*x+.012*z)+2*cos(.058*z-.025*x)+13*bell((x+367)/143)
    let distance=0, prev=0, h0=y
    for(let j=0;j<last;j++){
      const [out,t,w]=skirt[j], s=sin(Math.PI*t)
      const h=y*t+s*(shift+24*lip)
      const ripple=3.5*sin(.033*x+.026*z+5*t)+2*cos(.047*x-.044*z+7*t)
      const pinch=bell((t-.44)/.2)
      const seam=j===3 ? 1.4-3*lip : 0
      const d=out+spread*w+s*ripple+pinch*7*cos(.014*x-.013*z)+seam-
        6*bell((x-5)/14)*lip*bell((t-.825)/.175)
      distance+=hypot(d-prev,h-h0)*.001
      prev=d
      h0=h
      const id=vertex(x+d*dx,h,z+d*dz,length,-distance,j===3 ? .96-.36*lip : 1)
      if(i&&j===0){
        const mid=weld[i-1][1]
        indices.push(previous,previous+1,mid, mid,previous+1,id, mid,id,top)
      } else if(i)quad(previous+j,previous+j+1,id-1,id)
    }
    // The flat underside has a separate planar cut in the fabric.
    const ax=positions[3*(top+last)],az=positions[3*(top+last)+2]
    const id=positions.length/3
    positions.push(ax,0,az)
    colors.push(1,1,1)
    uv.push(ax,az)
    if(i)indices.push(id,foot,base)
    foot=id
    previous=top
  }
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  // UV cuts around the crown and down the skirt share smooth shading.
  const n=geometry.attributes.normal
  function join(a,b) {
    const sum=new T.Vector3().fromBufferAttribute(n,a).add(new T.Vector3().fromBufferAttribute(n,b)).normalize()
    n.setXYZ(a,sum.x,sum.y,sum.z)
    n.setXYZ(b,sum.x,sum.y,sum.z)
  }
  for(let j=0;j<=last;j++)join(weld[0][1]+j,weld.at(-1)[1]+j)
  for(const [a,b] of weld.slice(0,-1))join(a,b)
  n.copyAt(weld.at(-1)[1],n,weld[0][1])
  mesh(g,mat('terry',{color:0xf8f0e9,vertexColors:true}),geometry)
  block(g,0,f.h/2,0,f.w*.77,f.h,f.d*.76)
}
