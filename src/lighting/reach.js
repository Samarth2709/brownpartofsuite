import * as T from 'three'

// Which light cells a lamp can reach at all, read from the lamp's own depth
// map once behind the loading screen. Walls made of several pieces round a
// doorway hide most of the suite from any one lamp, and a surface should not
// have to consider the lamps it can never see. Doors are left out, so a cell
// that is reached only through an open door keeps its lamps.
export const block=8
const near=[[0,1],[0,-1],[1,1],[1,-1],[2,1],[2,-1]]

// `texels(x,y)` gives the farthest and the nearest depth in one block of the
// atlas. Everything errs towards keeping the lamp.
export function reachable({texels,cols,tile,half}){
  const px=2*half/tile,blocks=tile/block
  function scan(face,x0,x1,y0,y1,most){
    const X=face%cols*blocks,Y=Math.floor(face/cols)*blocks
    const at=v=>Math.min(blocks-1,Math.max(0,Math.floor((v/px+.5*tile)/block)))
    let result=most?0:Infinity
    for(let y=at(y0);y<=at(y1);y++)for(let x=at(x0);x<=at(x1);x++){
      const [far,close]=texels(X+x,Y+y)
      // Nothing was drawn here, so the way is open.
      if(far<=0||far>900){if(most)return Infinity}
      result=most?Math.max(result,far):Math.min(result,close>0?close:Infinity)
    }
    return result
  }
  // A lamp at p, how far it extends along each axis, and a cube with the given
  // centre and half width. A flat lamp under a ceiling has no height.
  function touches(id,p,size,center,reach){
    const lo=center.map((v,i)=>v-reach-p[i]),hi=center.map((v,i)=>v+reach-p[i])
    for(let f=0;f<6;f++){
      const [axis,s]=near[f],zf=s>0?hi[axis]:-lo[axis]
      // Only the part of the cell inside this face's view counts. Off to the
      // side, that part starts further from the lamp.
      let zn=s>0?lo[axis]:-hi[axis]
      for(const i of [0,1,2])if(i!==axis)zn=Math.max(zn,Math.max(lo[i],-hi[i])/half)
      if(zf<=0||zn>zf)continue
      if(zn<.12+size[axis])return true
      // The two directions across the face, signed as in cubeBasis.
      const [u,us]=axis===0?[2,s]:[0,axis===1?-1:-s],[v,vs]=axis===1?[2,-s]:[1,1]
      const span=(i,q)=>{
        const a=q>0?lo[i]:-hi[i],b=q>0?hi[i]:-lo[i]
        return [Math.min(a/zn,a/zf),Math.max(b/zn,b/zf)]
      }
      const [x0,x1]=span(u,us),[y0,y1]=span(v,vs)
      if(x0>half||x1<-half||y0>half||y1<-half)continue
      // The rim of the lamp sees past an edge that hides its middle, the
      // further the closer that edge is. Widen the search until it takes in
      // everything near enough to matter: a ray from the rim then enters in
      // front of all of it, and has to pass through to arrive behind it.
      let su=2*px,sv=su
      for(let k=0;k<12;k++){
        const edge=scan(6*id+f,x0-su,x1+su,y0-sv,y1+sv,false)
        const gap=1.1*Math.max(0,1/Math.max(edge,.02)-1/zf)
        // Coming nearer along the view spreads what is off to the side.
        const side=(i,a,b,soft)=>gap*(size[i]+size[axis]*Math.min(half,Math.max(-a,b)+soft))+2*px
        const nu=side(u,x0,x1,su),nv=side(v,y0,y1,sv)
        if(nu<=su&&nv<=sv)break
        su=Math.max(su,nu);sv=Math.max(sv,nv)
      }
      if(scan(6*id+f,x0-su,x1+su,y0-sv,y1+sv,true)>zn-.03)return true
    }
    return false
  }
  // Beside a wall that runs away from the lamp, a whole cell spans depths both
  // in front of the wall and behind it. Its eighths can be told apart.
  return function sees(id,p,size,center,reach,finer=2){
    if(!touches(id,p,size,center,reach))return false
    if(!finer)return true
    const h=.5*reach
    for(let k=0;k<8;k++)
      if(sees(id,p,size,[center[0]+(k&1?h:-h),center[1]+(k&2?h:-h),center[2]+(k&4?h:-h)],h,finer-1))return true
    return false
  }
}

// Reduce the atlas to the farthest and nearest depth of each block.
export function farthest(renderer,atlas,quad){
  const width=atlas.width/block,height=atlas.height/block
  const small=new T.WebGLRenderTarget(width,height,{type:T.FloatType,depthBuffer:false,generateMipmaps:false,
    minFilter:T.NearestFilter,magFilter:T.NearestFilter})
  const material=new T.ShaderMaterial({depthTest:false,depthWrite:false,blending:T.NoBlending,
    uniforms:{depths:{value:atlas.texture}},
    vertexShader:'void main(){gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:`
      uniform highp sampler2D depths;
      void main(){
        ivec2 corner=ivec2(gl_FragCoord.xy)*${block};
        float far=0.,close=1e4;
        for(int i=0;i<${block*block};i++){
          float z=texelFetch(depths,corner+ivec2(i%${block},i/${block}),0).r;
          far=max(far,z<=0.?1e4:z);
          if(z>0.)close=min(close,z);
        }
        gl_FragColor=vec4(far,close,0.,1.);
      }`})
  const mesh=new T.Mesh(quad,material),scene=new T.Scene(),before=renderer.getRenderTarget(),clear=renderer.autoClear
  mesh.frustumCulled=false;scene.add(mesh)
  const values=new Float32Array(width*height*4)
  try{
    renderer.autoClear=false
    renderer.setRenderTarget(small)
    renderer.render(scene,new T.OrthographicCamera())
    renderer.readRenderTargetPixels(small,0,0,width,height,values)
  }finally{
    renderer.setRenderTarget(before);renderer.autoClear=clear
    small.dispose();material.dispose()
  }
  return (x,y)=>{const i=4*(x+width*y);return [values[i],values[i+1]]}
}
