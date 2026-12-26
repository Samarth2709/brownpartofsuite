import * as T from 'three'
import {texture,flat} from './textures.js'
import {relief} from './relief.js'
import {folds,foldFunctions,foldVertex} from './folds.js'

// Clothes, shoes and other worn things. The garment's own maps hold folds and
// seams. Threads are far finer than those maps, so they are drawn by rule from
// the kind of cloth and its real size, and fade out before they would shimmer.
//          kind, thread mm, relief mm, roughness, fuzz, sheen of the fibre
const kinds={
  jersey:  [0,.62,.10,.90,.45],
  knit:    [0,3.1,.75,.94,.95],
  fleece:  [0,.95,.16,.95,.85],
  twill:   [1,.95,.09,.84,.18],
  denim:   [2,1.0,.14,.88,.22],
  wool:    [3,1.3,.20,.96,1.0],
  canvas:  [3,.85,.12,.86,.15],
  straw:   [3,3.4,.60,.70,.05],
  leather: [4,1.5,.10,.46,0],
  rubber:  [5,1.2,.04,.78,0],
  plastic: [5,1.0,.012,.36,0],
  metal:   [5,1.0,.006,.30,0],
  none:    [6,1.0,0,.86,.30]
}
// How uneven the yarn and its dye are.
const yarn={jersey:.13,knit:.24,fleece:.21,twill:.13,denim:.32,wool:.28,canvas:.2,straw:.3}
const functions=/* glsl */`
uniform vec4 clothKind;
uniform vec3 clothLook;
uniform vec4 clothPattern;
uniform vec3 clothTrim;
uniform vec2 clothMaps;
uniform sampler2D clothOpen,clothNormal;
float clothHash(vec2 p){p=fract(p*vec2(.1031,.1137));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x*p.y*37.);}
float clothNoise(vec2 p){
  vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(clothHash(i),clothHash(i+vec2(1,0)),f.x),mix(clothHash(i+vec2(0,1)),clothHash(i+1.),f.x),f.y);
}
// Height of the threads from 0 to 1. p counts threads, not millimetres.
float clothThread(vec2 p){
  int k=int(clothKind.x+.5);
  if(k==0){
    // Knitted: columns of interlocked Vs.
    vec2 c=vec2(p.x,p.y*1.35);
    float lane=fract(c.x)-.5,v=fract(c.y+abs(lane)*1.15);
    float leg=1.-smoothstep(.10,.36,abs(abs(lane)-.24));
    return leg*(.45+.55*sin(3.14159*v));
  }
  if(k==1||k==2){
    // Twill: each thread passes over two and under one, a step along per row.
    float slant=p.x+p.y*.62;
    float ridge=.5+.5*cos(6.2832*slant),thread=.5+.5*cos(6.2832*(p.y*2.1-p.x*.35));
    return ridge*(.72+.28*thread);
  }
  if(k==3){
    vec2 c=p*.5,f=fract(c)-.5;
    float over=step(0.,f.x*f.y);
    vec2 q=fract(p)-.5;
    return mix(cos(3.14159*q.x)*(.6+.4*cos(3.14159*q.y)),cos(3.14159*q.y)*(.6+.4*cos(3.14159*q.x)),over);
  }
  if(k==4){
    vec2 i=floor(p),f=fract(p);
    float a=9.,b=9.;
    for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
      vec2 o=vec2(x,y);
      float d=length(o+vec2(clothHash(i+o),clothHash(i+o+57.))*.86-f);
      if(d<a){b=a;a=d;}else b=min(b,d);
    }
    return smoothstep(0.,.28,b-a);
  }
  if(k==5)return clothNoise(p*2.);
  return .5;
}
${relief}
${foldFunctions}
float clothSeen=1.;
uniform float clothYarn;
`
const colour=/* glsl */`
vec3 cloth=texture2D(map,vMapUv).rgb;
vec2 clothAt=vMapUv*clothLook.x*1000./clothKind.y;
float clothPixel=max(length(dFdx(clothAt)),length(dFdy(clothAt)));
clothSeen=1.-smoothstep(.12,.32,clothPixel);
float clothHigh=clothSeen>.001?clothThread(clothAt):.5;
{
  float k=clothKind.x;
  // Gaps between threads are darker. Worn denim shows its white core.
  float dim=k>4.5?0.:k>3.5?.25:.34;
  cloth*=mix(1.,1.-dim*(1.-clothHigh)*1.15+dim*.35,clothSeen);
  if(k>1.5&&k<2.5){
    float yarn=clothNoise(vec2(clothAt.x*.9,clothAt.y*.06));
    cloth*=mix(.93,1.08,yarn);
    cloth=mix(cloth,max(cloth,vec3(.30,.33,.38)),.26*clothSeen*(1.-clothHigh)*step(.45,clothNoise(clothAt*vec2(.5,1.3))));
  }
  vec2 mm=vMapUv*clothLook.x*1000.;
  if(k<4.){
    // Yarn is never even: a fibre more here, a little less dye there. This
    // is what still tells cloth from paint once the threads are too fine.
    float even=texture2D(foldMap,mm/vec2(17.,23.)).b+.35*texture2D(foldMap,mm.yx/vec2(61.,71.)).b-.675;
    cloth*=1.+clothYarn*even;
  }
  if(clothPattern.x>2.5){
    // Heather: single fibres of the second colour spun into the yarn.
    float far=1.-smoothstep(.5,2.2,clothPixel*clothKind.y);
    float fleck=mix(.5,smoothstep(.42,.72,clothNoise(mm*vec2(2.6,.55))*.6+clothNoise(mm*vec2(5.,1.6)+9.)*.4),far);
    cloth=mix(cloth,cloth*clothTrim,.62*fleck);
  }else if(clothPattern.x>.5){
    float soft=max(clothPixel*clothKind.y,.35);
    vec2 band=vec2(smoothstep(-soft,soft,clothPattern.z*.5-abs(fract(mm.x/clothPattern.y)-.5)*clothPattern.y),
      smoothstep(-soft,soft,clothPattern.z*.5-abs(fract(mm.y/clothPattern.y)-.5)*clothPattern.y));
    float share=clothPattern.x<1.5?band.y:.5*(band.x+band.y);
    cloth=mix(cloth,cloth*clothTrim,share);
  }
}
diffuseColor.rgb*=cloth;
`
const surface=/* glsl */`
{
  vec3 along=dFdx(-vViewPosition),down=dFdy(-vViewPosition);
  // Inside a turned hem the smoothed direction can point away from the eye,
  // which would light it like a rim. The flat face is right there.
  normal=normalize(mix(normal,normalize(cross(along,down)),1.-smoothstep(-.25,.05,dot(normal,normalize(vViewPosition)))));
  vec2 du=dFdx(vMapUv),dv=dFdy(vMapUv);
  float d=du.x*dv.y-du.y*dv.x;
  if(clothMaps.x>.5&&abs(d)>1e-14){
    // Folds and seams from the garment's own map.
    vec3 bump=texture2D(clothNormal,vMapUv).xyz*2.-1.;
    vec3 t=(along*dv.y-down*du.y)/d,b=(down*du.x-along*dv.x)/d;
    t=normalize(t-normal*dot(t,normal));b=normalize(b-normal*dot(b,normal));
    normal=normalize(t*bump.x*clothLook.z+b*bump.y*clothLook.z+normal*max(bump.z,.05));
  }
  normal=foldCloth(normal,along,down);
  if(foldDeep>0.)normal=foldRumple(normal,along,down,vMapUv*clothLook.x);
  if(clothSeen>.001&&clothKind.z>0.){
    float e=max(clothPixel*.6,.03);
    vec2 slope=vec2(clothThread(clothAt+vec2(e,0.))-clothThread(clothAt-vec2(e,0.)),
      clothThread(clothAt+vec2(0.,e))-clothThread(clothAt-vec2(0.,e)))/(2.*e);
    // Threads to metres of height per unit of texture.
    slope*=clothKind.z*.001*(clothLook.x*1000./clothKind.y)*clothSeen;
    normal=reliefNormal(normal,along,down,du,dv,slope);
  }
}
roughnessFactor=mix(clothKind.w,min(1.,clothKind.w+.06),clothSeen);
`
const set=/* glsl */`
#ifdef H_PERSON
  personOpen=(clothMaps.y>.5?texture2D(clothOpen,vMapUv).r:1.)*(1.-min(.42,foldShut));
#endif
#include <lights_fragment_begin>
`
// Loose fibres catch light at the edge of a sleeve, more on wool than twill.
const fuzz=/* glsl */`
#include <lights_fragment_end>
{
  float edge=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.);
  vec3 halo=mix(vec3(1.),1./max(diffuseColor.rgb+.12,vec3(.12))*.22+.6,.5);
  reflectedLight.directDiffuse*=1.+clothLook.y*edge*halo;
  reflectedLight.indirectDiffuse*=1.+clothLook.y*edge*halo;
}
`
export function cloth(part,spec,wear,look){
  const {maps={}}=wear,made=kinds[wear.cloth]??(part==='shoes'?kinds.rubber:kinds.none)
  const [kind,thread,high,rough,fuzzy]=made,shoes=part==='shoes'&&!wear.cloth
  const m=new T.MeshStandardMaterial({roughness:rough,metalness:wear.cloth==='metal'?.9:0,
    // Down a collar or up a sleeve the inside of the cloth is seen.
    side:part==='shoes'?T.FrontSide:T.DoubleSide,
    map:maps.albedo?texture(maps.albedo,true):flat('White cloth',255,255,255,255)})
  m.name='Cloth · '+part;m.userData.person='cloth'
  m.folds=folds(wear.cloth,part)
  if(look.tint!=null)m.color.set(look.tint)
  const pattern=['plain','stripe','check','heather'].indexOf(look.pattern??'plain')
  const second=new T.Color(look.trim??0xe8e5de),tint=m.color
  // The pattern multiplies the cloth, which already carries its tint.
  for(const k of ['r','g','b'])second[k]=Math.min(12,second[k]/Math.max(tint[k],.02))
  const uniforms={
    clothKind:{value:new T.Vector4(kind,thread,high,rough)},
    clothLook:{value:new T.Vector3(wear.weave??1.5,fuzzy*.9,shoes?.8:1)},
    clothPattern:{value:new T.Vector4(Math.max(0,pattern),pattern===1?26:58,pattern===1?11:22,0)},
    clothTrim:{value:second},
    clothMaps:{value:new T.Vector2(+!!maps.normal,+!!maps.ao)},
    clothNormal:{value:maps.normal?texture(maps.normal):flat('Flat cloth',128,128,255,255)},
    clothOpen:{value:maps.ao?texture(maps.ao):flat('Open cloth',255,255,255,255)},
    clothYarn:{value:yarn[wear.cloth]??.12},
    ...m.folds
  }
  m.customProgramCacheKey=()=>'cloth'
  m.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,uniforms)
    shader.vertexShader=shader.vertexShader.replace('void main() {',foldVertex+'void main() {')
      .replace('#include <begin_vertex>','#include <begin_vertex>\n  foldRest=position;foldLimb=limb.xy;')
    shader.fragmentShader=shader.fragmentShader
      .replace('void main() {',functions+'void main() {')
      .replace('#include <map_fragment>',colour)
      .replace('#include <roughnessmap_fragment>','float roughnessFactor=roughness;')
      .replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\n'+surface)
      .replace('#include <lights_fragment_begin>',set)
      .replace('#include <lights_fragment_end>',fuzz)
  }
  return m
}
