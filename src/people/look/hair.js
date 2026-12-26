import * as T from 'three'
import {texture} from './textures.js'
import {strands} from './strands.js'

// Hair, brows and lashes. The painted picture gives the shape and the fine
// light and dark of single strands. Its own colour and the highlights painted
// into it are divided out, so the colour in the description is the colour seen
// and the shine comes from the lamps in the room.
const functions=/* glsl */`
uniform sampler2D hairFlow;
uniform vec3 hairTone;
uniform float hairGrey,hairClip,hairFrizz;
varying float vDeep,vUnder;
varying vec3 vHang,vRest;
vec4 hairSample;
vec3 hairFlowAt;
float hairFine,hairComb;
float hairHash(vec2 p){p=fract(p*vec2(.1031,.1137));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x*p.y*37.);}
float hairNoise(vec2 p,float turns){
  vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  float a=mod(i.x,turns),b=mod(i.x+1.,turns);
  return mix(mix(hairHash(vec2(a,i.y)),hairHash(vec2(b,i.y)),f.x),mix(hairHash(vec2(a,i.y+1.)),hairHash(vec2(b,i.y+1.)),f.x),f.y);
}
// Strands that fall from the crown, counted round the head, for a picture
// stretched so far that its own can't be told apart.
float hairFall(){
  float turn=atan(vRest.x,-vRest.z)*.15915+.5,y=vRest.y+.02*sin(vRest.y*31.+turn*40.);
  float step1=fwidth(vRest.x)+fwidth(vRest.y)+fwidth(vRest.z),sum=0.,size=.0006;
  for(int i=0;i<4;i++){
    float turns=floor(.62/size),keep=1.-smoothstep(.35,.95,step1*.6/size);
    if(keep>0.)sum+=keep*(hairNoise(vec2(turn*turns,y*(26.-5.*float(i))+19.*float(i)),turns)-.5)*(i==3?1.1:.95);
    size*=2.7;
  }
  return clamp(sum,-1.,1.);
}
// Clipped hair seen end on, for the layer that lies on the skin.
float hairStub(){
  const float size=.0011,turns=520.;
  vec2 at=vec2((atan(vRest.x,-vRest.z)*.15915+.5)*turns,vRest.y/size);
  float seen=1.-smoothstep(.4,1.1,(fwidth(vRest.x)+fwidth(vRest.y)+fwidth(vRest.z))*.6/size);
  return mix(.5,.6*hairNoise(at,turns)+.4*hairNoise(vec2(at.x*.25+at.y*.14,at.y*.21+1.6*sin(at.x*.03625)+7.),turns*.25),seen);
}
`
const colour=/* glsl */`
{
  hairSample=texture2D(map,vMapUv);
  vec4 broad=textureLod(map,vMapUv,5.5),beside=textureLod(map,vMapUv,3.2);
  const vec3 grey=vec3(.3,.59,.11);
  float near=sqrt(dot(hairSample.rgb,grey)),mean=sqrt(dot(broad.rgb/max(broad.a,.05),grey)),
    around=sqrt(dot(beside.rgb/max(beside.a,.05),grey));
  // Single strands keep most of their contrast. Whole locks painted light or
  // dark keep little, since here that is for the lamps to decide.
  hairFine=clamp(pow((near+.03)/(around+.03),.68)*pow((around+.02)/(mean+.02),.28),.45,1.8);
  vec4 f=vec4(textureLod(hairFlow,vMapUv,2.).rgb,texture2D(hairFlow,vMapUv).a);
  float turn=.5*atan(f.g*2.-1.,f.r*2.-1.);
  hairFlowAt=vec3(cos(turn),sin(turn),f.b);
  hairComb=(f.a*2.-1.)*smoothstep(.1,.5,f.b);
  #ifndef HAIR_FINE
    vec2 texel=vec2(textureSize(map,0));
    float coarse=smoothstep(.0007,.0017,max(length(dFdx(vViewPosition))/max(length(dFdx(vMapUv)*texel),1e-5),
      length(dFdy(vViewPosition))/max(length(dFdy(vMapUv)*texel),1e-5)));
    if(coarse>.01)hairComb=mix(hairComb,hairFall(),coarse);
  #endif
  hairFine*=1.+.38*hairComb;
  if(vUnder>.01){
    hairFine=mix(hairFine,.55+.8*hairStub(),vUnder);
    hairComb*=1.-vUnder;hairFlowAt.z*=1.-vUnder;
  }
  // Strands lighter than their neighbours go grey first, so the grey follows
  // single strands.
  float single=near/max(around,.03);
  float turned=smoothstep(-.22,.22,single-1.32+.62*hairGrey)*step(.004,hairGrey);
  vec3 tone=mix(hairTone,vec3(.47,.44,.39),mix(turned,1.,.55*hairGrey*hairGrey)*mix(.62,1.,hairGrey));
  // Light passes from strand to strand in fair hair. That evens it out, and
  // lifts it above the colour of a single strand.
  float fair=smoothstep(.03,.30,dot(tone,grey));
  tone=mix(tone,vec3(dot(tone,grey)),.16*fair)*(1.+.45*fair);
  tone*=pow(hairFine,mix(1.15,.5,fair));
  #ifndef HAIR_FINE
    // Strands near the scalp lie in the shade of those above.
    tone*=mix(.55,1.,smoothstep(.0,1.,vDeep));
  #endif
  diffuseColor.rgb=tone;
  diffuseColor.a*=hairSample.a;
}
`
// Solid strands are drawn first, with their edges smoothed by the samples in
// each pixel. The loose ends beyond them are blended over the finished picture.
const cut=/* glsl */`
#ifdef HAIR_EDGE
  if(diffuseColor.a>=.72||diffuseColor.a<.012)discard;
  diffuseColor.a=clamp(diffuseColor.a/.72,0.,1.);
#elif !defined(HAIR_FINE)
  diffuseColor.a=clamp((diffuseColor.a-.72)/max(fwidth(diffuseColor.a),.02)+.5,0.,1.);
  if(diffuseColor.a<.02)discard;
#else
  if(diffuseColor.a<.01)discard;
#endif
`
const set=/* glsl */`
#ifdef H_HAIR
{
  // Turn the direction in the picture into one in the room.
  vec3 along=dFdx(-vViewPosition),down=dFdy(-vViewPosition);
  vec2 du=dFdx(vMapUv),dv=dFdy(vMapUv);
  float d=du.x*dv.y-du.y*dv.x;
  vec3 run=normal;
  if(abs(d)>1e-14){
    vec3 across=(along*dv.y-down*du.y)/d,rise=(down*du.x-along*dv.x)/d;
    run=normalize(across)*hairFlowAt.x+normalize(rise)*hairFlowAt.y;
  }
  vec3 hang=normalize((viewMatrix*vec4(vHang,0.)).xyz);
  // A picture can't tell root from tip, but the two highlights lie on
  // opposite sides of a strand. Point it the way it falls, and where it
  // neither falls nor climbs let the two meet in the middle.
  hang=normalize(hang-normal*dot(hang,normal)+normal*.0001);
  float falls=dot(hang,run);
  strandLean=mix(1.,smoothstep(0.,.5,abs(falls)),smoothstep(.12,.45,hairFlowAt.z));
  run=mix(hang,run*(falls<0.?-1.:1.),smoothstep(.12,.45,hairFlowAt.z));
  strandAlong=normalize(run-normal*dot(run,normal)+normal*.0001);
  strandShift=.12*(hairFine-1.)+.10*hairComb;
  strandTint=clamp(pow(max(diffuseColor.rgb,vec3(.0015)),vec3(.5)),0.,1.);
  strandDeep=1.-smoothstep(0.,1.,vDeep);
  // Frizz and clipped hair point every way at once, so their shine spreads
  // over the whole head.
  strandRough=mix(.46,.155,smoothstep(.12,.45,hairFlowAt.z)*(1.-.75*hairClip)*(1.-hairFrizz));
  // Few strands in a frizz face a lamp at any one time.
  strandShine=1.-.82*hairFrizz*(1.-hairClip);
  personOpen=mix(.38,1.,smoothstep(0.,1.,vDeep))*clamp(hairFine,.55,1.);
  material.specularColor=vec3(.035);material.specularColorBlended=vec3(.016)*(1.-.8*vUnder)*hairFine*(1.+.8*hairComb)*mix(.3,1.,smoothstep(0.,1.,vDeep))*strandShine;
  material.roughness=.55;
}
#endif
`
function build(name,map,uniforms,options,defines,person){
  const m=new T.MeshStandardMaterial({map,roughness:.55,side:T.DoubleSide,...options})
  m.name=name;m.userData.person=person
  m.customProgramCacheKey=()=>'hair/'+Object.keys(defines).join()
  m.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,uniforms)
    Object.assign(shader.defines,defines)
    shader.vertexShader='attribute vec2 hang;uniform vec3 hairHub;varying float vDeep,vUnder;varying vec3 vHang,vRest;\n'+shader.vertexShader
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvDeep=hang.x;vUnder=step(hang.y,1.);vRest=position-hairHub;')
      .replace('#include <skinning_vertex>',`#include <skinning_vertex>
        vHang=(skinMatrix*vec4(normalize(vec3(position.x*hang.y,-1.,-.35)),0.)).xyz;`)
    shader.fragmentShader=shader.fragmentShader
      .replace('void main() {',functions+'void main() {')
      .replace('#include <map_fragment>',colour)
      .replace('#include <alphatest_fragment>',cut)
      .replace('#include <lights_fragment_begin>',set+'#include <lights_fragment_begin>')
  }
  return m
}
export function hair(part,spec,wear){
  const fine=part!=='hair',map=texture(wear.maps.albedo,true)
  const own=part==='brows'?spec.brows?.colour??null:part==='lashes'?0x0c0807:null
  const tone=new T.Color(own??spec.hair?.colour??0x2a1c14)
  if(part==='brows'&&own==null)tone.multiplyScalar(.72)
  const flow=strands(map)
  const uniforms={hairFlow:{value:flow},hairFrizz:flow.userData.frizz,hairTone:{value:tone},hairHub:{value:new T.Vector3()},hairClip:{value:0},
    hairGrey:{value:part==='lashes'?0:(spec.hair?.grey??0)*(part==='brows'?.7:1)}}
  if(fine)return build(part==='brows'?'Brows':'Lashes',map,uniforms,{transparent:true,depthWrite:false},{HAIR_FINE:1},'hair')
  // Filled in once the head is known.
  const m=build('Hair',map,uniforms,{alphaToCoverage:true},{},'hair')
  m.userData.hub=uniforms.hairHub.value
  m.userData.clip=uniforms.hairClip
  m.userData.edge=()=>build('Hair ends',map,uniforms,{transparent:true,depthWrite:false},{HAIR_FINE_EDGE:1,HAIR_EDGE:1},'hair')
  return m
}

// Loose strands are modelled as ribbons a millimetre wide, which look like wire
// beside the head. Draw them in to the width of a few hairs.
export function thin(g,from){
  const {position:P}=g.attributes,index=g.index.array,n=P.count,first=new Map()
  const id=Uint32Array.from({length:n},(_,i)=>{if(!first.has(from[i]))first.set(from[i],i);return first.get(from[i])})
  const part=id.slice(),top=a=>{while(part[a]!==a)a=part[a]=part[part[a]];return a}
  const dist=(a,b)=>Math.hypot(P.getX(a)-P.getX(b),P.getY(a)-P.getY(b),P.getZ(a)-P.getZ(b))
  for(let t=0;t<index.length;t+=3)for(let k=1;k<3;k++)part[top(id[index[t+k]])]=top(id[index[t]])
  // Each corner's closest neighbour stands across the ribbon.
  const area=new Float32Array(n),sides=new Map(),mate=new Int32Array(n).fill(-1),gap=new Float32Array(n).fill(1)
  for(let t=0;t<index.length;t+=3){
    const c=[0,1,2].map(k=>id[index[t+k]]),l=c.map((a,k)=>dist(a,c[(k+1)%3])),s=(l[0]+l[1]+l[2])/2
    area[top(c[0])]+=Math.sqrt(Math.max(0,s*(s-l[0])*(s-l[1])*(s-l[2])))
    c.forEach((a,k)=>{
      const b=c[(k+1)%3],key=Math.min(a,b)*65536+Math.max(a,b)
      if(sides.has(key))sides.set(key,0);else sides.set(key,l[k])
      if(l[k]<gap[a]){gap[a]=l[k];mate[a]=b}
      if(l[k]<gap[b]){gap[b]=l[k];mate[b]=a}
    })
  }
  const rim=new Float32Array(n)
  sides.forEach((l,key)=>{if(l)rim[top(Math.floor(key/65536))]+=l})
  const old=P.array.slice()
  let changed=0
  for(let i=0;i<n;i++){
    const o=top(id[i]),b=mate[id[i]],wide=2*area[o]/Math.max(rim[o],1e-6)
    if(b<0||rim[o]<.05||wide>.0024)continue
    const pull=.5*(1-Math.min(1,.0003/wide))
    for(let k=0;k<3;k++)P.array[3*i+k]+=pull*(old[3*b+k]-old[3*i+k])
    changed++
  }
  return changed
}

// How much hair stands over each corner of the layer that lies on the skin.
function covered(g,far){
  const {position:P,normal:N}=g.attributes,out=new Float32Array(P.count),size=.01,grid=new Map()
  const cell=(x,y,z)=>(Math.floor(x/size)+512)*1048576+(Math.floor(y/size)+512)*1024+Math.floor(z/size)+512
  for(let i=0;i<P.count;i++){
    if(far[i]<.002)continue
    const key=cell(P.getX(i),P.getY(i),P.getZ(i))
    grid.set(key,(grid.get(key)??0)+1)
  }
  for(let i=0;i<P.count;i++){
    if(far[i]>=.002)continue
    let sum=0
    for(let up=.005;up<.04;up+=size)
      sum+=grid.get(cell(P.getX(i)+N.getX(i)*up,P.getY(i)+N.getY(i)*up,P.getZ(i)+N.getZ(i)*up))??0
    out[i]=Math.min(1,sum/14)
  }
  return out
}

// How far each strand has grown out from the head, and the loose ends.
export function adornHair(mesh,wear,from,P){
  const g=mesh.geometry,n=from.length,hang=new Float32Array(2*n)
  const scale=wear.scale.map((s,k)=>s?Math.abs(P[3*s[0]+k]-P[3*s[1]+k])/s[2]:1),far=new Float32Array(n)
  for(let i=0;i<n;i++){
    const o=3*from[i];far[i]=Math.hypot(...[0,1,2].map(k=>wear.offset[o+k]*scale[k]*(wear.step??1)))
  }
  // A close crop has little depth, so measure against its own thickness.
  const deep=[...far].sort((a,b)=>a-b)[Math.floor(.8*n)]
  const cover=wear.lie?covered(g,far):null
  // Under a close crop there is hardly any shade, and none past its edge.
  const clip=wear.lie?1-T.MathUtils.smoothstep(deep,.012,.024):0,least=.42*clip
  if(mesh.material.userData.clip)mesh.material.userData.clip.value=clip
  for(let i=0;i<n;i++){
    const h=Math.min(1,far[i]/Math.max(.004,Math.min(deep,.013)))
    hang[2*i]=cover?Math.max(h,least,.7*(1-cover[i])):h;hang[2*i+1]=cover&&far[i]<.0012?0:6
  }
  g.setAttribute('hang',new T.BufferAttribute(hang,2))
  if(wear.kind==='hair')thin(g,from)
  const edge=mesh.material.userData.edge?.()
  if(!edge)return
  const ends=new T.SkinnedMesh(g,edge)
  ends.name='Hair ends';ends.frustumCulled=false;ends.renderOrder=2
  ends.userData.noBake=true
  ends.bind(mesh.skeleton,mesh.bindMatrix)
  mesh.add(ends)
  mesh.material.addEventListener('dispose',()=>edge.dispose())
}
