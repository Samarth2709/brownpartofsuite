import * as T from 'three'

// Which way the strands run in a painted hair picture. Measured once from the
// picture itself, so a new hairstyle needs no extra file. The direction is
// stored at twice its angle, because a strand has no head or tail and only
// then can neighbouring directions be averaged.
const size=256,wide=1024,done=new Map()
function measure(image){
  const canvas=document.createElement('canvas');canvas.width=canvas.height=size
  const pen=canvas.getContext('2d',{willReadFrequently:true})
  pen.drawImage(image,0,0,size,size)
  const px=pen.getImageData(0,0,size,size).data,n=size*size
  const lum=new Float32Array(n),hold=new Float32Array(n)
  for(let i=0;i<n;i++){hold[i]=px[4*i+3]/255;lum[i]=Math.sqrt((.3*px[4*i]+.59*px[4*i+1]+.11*px[4*i+2])/255)}
  let c=new Float32Array(n),s=new Float32Array(n),w=new Float32Array(n)
  for(let y=1;y<size-1;y++)for(let x=1;x<size-1;x++){
    const i=x+y*size
    if(hold[i]*hold[i-1]*hold[i+1]*hold[i-size]*hold[i+size]<.3)continue
    // Compare in ratio, so that bright bands do not outvote dark hair.
    const m=.02+lum[i],gx=(lum[i+1]-lum[i-1])/m,gy=(lum[i-size]-lum[i+size])/m
    c[i]=gy*gy-gx*gx;s[i]=-2*gx*gy;w[i]=gx*gx+gy*gy+1e-5
  }
  // Three passes of a box are close to a smooth bell.
  const box=(a,r)=>{
    const b=new Float32Array(n)
    for(const [step,line] of [[1,size],[size,1]]){
      for(let k=0;k<size;k++){
        let sum=0
        for(let j=-r;j<size+r;j++){
          if(j+r<size)sum+=a[k*line+(j+r)*step]
          if(j-r-1>=0)sum-=a[k*line+(j-r-1)*step]
          if(j>=0&&j<size)b[k*line+j*step]=sum
        }
      }
      a=b.slice()
    }
    return a
  }
  for(let k=0;k<3;k++){c=box(c,3);s=box(s,3);w=box(w,3)}
  let combed=0,solid=0
  const comb=drag(hold,c,s),out=new Uint8Array(4*wide*wide),times=wide/size
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    // The picture is stored from the top, texture coordinates run upwards.
    const i=x+y*size,l=Math.hypot(c[i],s[i])||1,sure=255*Math.min(1,1.3*l/(w[i]||1))
    if(hold[i]>.8){combed+=sure/255;solid++}
    for(let v=0;v<times;v++)for(let u=0;u<times;u++){
      const j=x*times+u+(y*times+v)*wide,o=4*(x*times+u+(wide-1-y*times-v)*wide)
      out[o]=127.5+127.5*c[i]/l;out[o+1]=127.5+127.5*s[i]/l
      out[o+2]=sure;out[o+3]=127.5+127.5*comb[j]
    }
  }
  return {out,combed:solid?combed/solid:1}
}
// Single strands, for pictures too soft to show any: grains of noise dragged
// along the direction of the hair. Each pass doubles their length.
function drag(hold,c,s){
  const n=wide*wide,times=wide/size
  let a=new Float32Array(n),b=new Float32Array(n)
  const grain=i=>{i=Math.imul(i^i>>>15,2246822519);i=Math.imul(i^i>>>13,3266489917);return ((i^i>>>16)>>>8&1023)/511.5-1}
  // Single hairs, and the small locks they cling together in.
  for(let y=0,i=0;y<wide;y++)for(let x=0;x<wide;x++,i++)a[i]=.75*grain(i+1)+.55*grain((x>>2)+(y>>2)*4099+n)+.35*grain((x>>4)+(y>>4)*8209+2*n)
  for(let reach=1;reach<=16;reach*=2){
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      const k=x+y*size
      if(hold[k]<.02)continue
      const turn=.5*Math.atan2(s[k],c[k]),dx=.5*reach*Math.cos(turn),dy=-.5*reach*Math.sin(turn)
      for(let v=0;v<times;v++)for(let u=0;u<times;u++){
        const px=x*times+u,py=y*times+v
        // Whole steps would lean every strand to the nearest eighth of a turn.
        const jit=((px*7+py*13)&7)/8-.4375
        const x1=Math.round(px+dx+jit)&wide-1,y1=Math.round(py+dy+jit)&wide-1,x0=Math.round(px-dx+jit)&wide-1,y0=Math.round(py-dy+jit)&wide-1
        b[px+py*wide]=.5*(a[x1+y1*wide]+a[x0+y0*wide])
      }
    }
    [a,b]=[b,a]
  }
  let sum=0,count=0
  for(let i=0;i<n;i+=17)if(a[i]){sum+=a[i]*a[i];count++}
  const scale=.42/Math.sqrt(sum/Math.max(1,count)||1)
  for(let i=0;i<n;i++)a[i]=Math.max(-1,Math.min(1,a[i]*scale))
  return a
}
// Run once the picture of a style has arrived.
export function whenReady(map,run){
  if(typeof document==='undefined')return
  if(map.image?.complete&&map.image.width)run()
  else map.addEventListener('ready',function once(){map.removeEventListener('ready',once);run()})
}
// Opacity at each corner of a mesh, read from its picture.
export function opacity(map,uv){
  const n=128,canvas=document.createElement('canvas');canvas.width=canvas.height=n
  const pen=canvas.getContext('2d',{willReadFrequently:true})
  pen.drawImage(map.image,0,0,n,n)
  const px=pen.getImageData(0,0,n,n).data,at=x=>Math.min(n-1,Math.max(0,Math.floor(x*n)))
  return Float32Array.from({length:uv.length/2},(_,i)=>px[4*(at(uv[2*i])+n*at(1-uv[2*i+1]))+3]/255)
}
export function strands(map){
  if(done.has(map))return done.get(map)
  // Hanging straight down until the picture has been measured.
  const t=new T.DataTexture(new Uint8Array([0,128,128,128]),1,1)
  t.name='Strands of '+map.name;t.generateMipmaps=true
  t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter
  // One where the hair has no common direction: an afro, or tight curls.
  t.userData.frizz={value:0}
  t.needsUpdate=true;done.set(map,t)
  whenReady(map,()=>{
    const {out,combed}=measure(map.image)
    t.userData.frizz.value=1-T.MathUtils.smoothstep(combed,.42,.5)
    t.dispose();t.image={data:out,width:wide,height:wide};t.needsUpdate=true
  })
  return t
}
