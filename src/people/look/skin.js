import * as T from 'three'
import {texture} from './textures.js'
import {relief} from './relief.js'

// Skin. The colour is one number in the person's description. The pictures only
// say where there is more pigment, more blood, or a crease, and the shading in
// lighting/flesh.js lets light travel a little way under the surface.
export const complexions=['clear','natural','mature','weathered']
export function complexion(spec){
  const c=spec.skin?.complexion??'auto',{age=.1,gender=.5}=spec.body??{}
  if(complexions.includes(c))return c
  if(c==='freckled')return 'clear'
  if(c==='ruddy')return 'natural'
  return age>.55?'weathered':age>.27?'mature':gender<.5?'clear':'natural'
}

const pars=/* glsl */`
varying vec4 cFlesh,cZone;
varying vec3 cMarks,vRest;
`
// At the edge of a triangle the middle of the pixel can lie outside it, where
// these would run past their range.
const steady='vec4 vFlesh=clamp(cFlesh,0.,1.),vZone=clamp(cZone,0.,1.);vec3 vMarks=clamp(cMarks,0.,1.);\n'
const functions=/* glsl */`
uniform sampler2D skinMap,skinGrain;
uniform vec3 skinTone,skinLips,skinHair;
uniform vec4 skinCare,skinMarks;
uniform float skinRepeat,skinDark,skinScalp;
float skinHash(vec2 p){p=fract(p*vec2(.1031,.1137));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x*p.y*37.);}
float skinNoise(vec2 p){
  vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(skinHash(i),skinHash(i+vec2(1,0)),f.x),mix(skinHash(i+vec2(0,1)),skinHash(i+1.),f.x),f.y);
}
// A scatter of round spots of uneven size and strength.
float skinSpots(vec2 p){
  vec2 i=floor(p),f=fract(p);
  float v=0.;
  for(int k=0;k<4;k++){
    vec2 o=vec2(k&1,k>>1)-step(f,vec2(.5)),c=i+o;
    vec2 j=vec2(skinHash(c+3.1),skinHash(c+17.7));
    float size=mix(.12,.42,skinHash(c+41.3));
    v=max(v,step(.45,skinHash(c+71.9))*smoothstep(size,size*.35,length(f-o-.2-.6*j)));
  }
  return v;
}
${relief}
`
// Pigment and blood each darken their own colours.
const colour=/* glsl */`
vec3 pigment=texture2D(skinMap,vMapUv).rgb-.5;
float blood=pigment.r*1.6,melanin=pigment.b*1.2;
#ifdef SKIN_HAND
  // Hands are blotchier than the averaged photograph they came from.
  blood*=mix(1.4,.95,vZone.z);melanin*=1.45;
#endif
#ifndef SKIN_HEAD
  blood*=vMarks.y;melanin*=vMarks.y;
  float shaved=0.;
#else
  float shaved=vMarks.y;
#endif
vec3 grain=texture2D(skinGrain,vMapUv*skinRepeat).rgb-.5;
blood+=grain.r*1.1;melanin+=grain.b;
float lipArea=vZone.x,palmArea=vZone.z*step(vZone.x+vZone.y,.5),nailArea=vZone.w;
blood+=(skinCare.x-.3)*1.1*vMarks.x+.05*(skinCare.x-.3);
#ifdef SKIN_HAND
  blood+=(skinCare.x-.3)*.25;
#endif
float freckle=0.;
if(skinCare.y>.004){
  // Freckles crowd together where the sun falls: nose, cheeks, forearms.
  vec2 at=vMapUv*skinSpot;
  float crowd=smoothstep(.55-.65*skinCare.y,.95-.6*skinCare.y,skinNoise(at*.17)+.3*vMarks.x);
  float dots=max(skinSpots(at),.7*skinSpots(at*1.73+7.));
  freckle=1.15*skinCare.y*dots*crowd*(1.-lipArea)*(1.-palmArea)*(1.-nailArea)*(1.-vZone.y)*SKIN_SPOT;
}
const vec3 melaninTint=vec3(.4143,.3570,.8372),bloodTint=vec3(.2988,.6838,.6657);
float bloodSeen=mix(1.,.42,skinDark);
vec3 skin=skinTone*exp(-(melanin*mix(1.,1.25,skinDark)*melaninTint+blood*bloodSeen*bloodTint));
// The pigment in freckles is the redder kind.
skin*=exp(-freckle*vec3(.30,.55,.80));
// Palms and soles hold little pigment in anybody.
skin=mix(skin,skin/skinTone*mix(skinTone,max(skinTone,vec3(.36,.185,.122)),.85*skinDark),palmArea);
skin=mix(skin,min(mix(skin,vec3(.62,.37,.31),.35*skinDark),vec3(.72,.55,.47)),nailArea);
// Lips: thinner skin over more blood, in any complexion.
vec3 lipTone=skinLips.r>=0.?skinLips*exp(-1.1*(blood-.45)*vec3(.35,.6,.6)):skin*mix(vec3(.93,.80,.80),vec3(.86,.72,.80),skinDark);
skin=mix(skin,lipTone,lipArea*(skinLips.r>=0.?.88:.75));
// The moist inner rim of the lids and the inside of the mouth.
float wet=smoothstep(.80,1.,vZone.y);
skin=mix(skin,mix(vec3(.46,.22,.18),skin,.5),wet);
// Shaved hair under the surface, bluish through pale skin, and the scalp
// between the roots of longer hair.
float shadow=shaved*skinCare.w,follicle=0.;
if(shadow>.01)follicle=mix(.4,max(skinSpots(vMapUv*820.),skinSpots(vMapUv*610.+3.)),smoothstep(.9,.3,fwidth(vMapUv.x)*820.));

skin=mix(skin,mix(skinHair,skin*vec3(.62,.70,.76),.55),clamp(shadow*(.30+.75*follicle),0.,.85));
skin=mix(skin,mix(skinHair,skin,.18),clamp(smoothstep(.1,.9,vMarks.z)*skinScalp*(.80+.6*grain.r),0.,.92));
diffuseColor.rgb=skin;
`
const surface=/* glsl */`
// Relief in metres, taken from the pictures and turned by real distances.
{
  vec3 along=dFdx(-vViewPosition),down=dFdy(-vViewPosition);
  vec2 du=dFdx(vMapUv),dv=dFdy(vMapUv);
  float deep=skinCare.z*(1.-.6*wet);
  vec2 slope=reliefSlope(skinMap,vMapUv,.0008)*mix(.35,1.,step(.001,skinCare.z))*(.35+1.3*skinCare.z)*SKIN_DEEP;
  vec2 fine=reliefSlope(skinGrain,vMapUv*skinRepeat,.0002)*skinRepeat*SKIN_FINE*deep*(1.-.92*nailArea)*mix(1.,.35,lipArea)*mix(1.,.25,palmArea);
  // Lips crease down their length.
  if(lipArea>.02){
    float x=vRest.x*1500.,y=vRest.y*260.;
    float e=.06;
    float a=skinNoise(vec2(x-e,y)),b=skinNoise(vec2(x+e,y));
    vec3 side=normalize((viewMatrix*vec4(1.,0.,0.,0.)).xyz);
    normal=normalize(normal-side*(b-a)*lipArea*.55*skinCare.z/e*.12);
  }
  normal=reliefNormal(normal,along,down,du,dv,slope+fine);
}
float skinRough=mix(.53,.42,vFlesh.w);
#ifdef SKIN_HAND
  skinRough=mix(.53,.50,palmArea);
#endif
skinRough+=.05*grain.g*2.-.10*(skinCare2-.5)*2.;
skinRough=mix(skinRough,.40-.05*(skinCare2-.5),lipArea);
skinRough=mix(skinRough,.24,nailArea);
skinRough=mix(skinRough,.17,wet);
skinRough=mix(skinRough,.62,.8*vMarks.z*skinScalp);
vec3 turnX=dFdx(normal),turnY=dFdy(normal);
float glint=min(.35*(dot(turnX,turnX)+dot(turnY,turnY)),.12);
roughnessFactor=sqrt(sqrt(pow(clamp(skinRough,.09,1.),4.)+glint));
`
const set=/* glsl */`
#ifdef H_FLESH
  personOpen=vFlesh.x;
  fleshCurve=clamp(vFlesh.z*500.,8.,260.);
  fleshThick=vFlesh.y*.03;
  fleshReach*=mix(1.,.62,skinDark)*(1.-.75*nailArea);
  fleshGlow*=mix(1.,.55,skinDark);
  fleshOil=mix(.10,.24,vFlesh.w)*(.5+skinCare2);
  fleshOil=mix(fleshOil,.42,max(lipArea,wet));
  fleshF0=mix(.028,.045,nailArea);
  // A chin or a finger reflects the body beside it at a shallow angle, not
  // the bright room beyond.
  float facingEye=clamp(dot(normal,normalize(vViewPosition)),0.,1.);
  float clearView=mix(personGloss(min(vFlesh.x,hShade.w),facingEye,material.roughness),1.,.15);
  material.specularColor=vec3(fleshF0*clearView);
  material.specularColorBlended=vec3(fleshF0*clearView);
  material.specularF90=.55*clearView;
#endif
`
const lum=c=>.2126*c.r+.7152*c.g+.0722*c.b

export function skin(part,spec){
  const s=spec.skin??{},tone=new T.Color(s.tone??0xc68e6e),hand=part==='hands'
  const shade=T.MathUtils.clamp((.40-lum(tone))/.36,0,1)
  const m=new T.MeshStandardMaterial({color:0xffffff,roughness:.5})
  m.name='Skin · '+part
  m.userData.person=hand?'hands':'flesh'
  const map=texture(hand?'skin-hand.webp':'skin-'+complexion(spec)+'.webp')
  // three derives vMapUv and its transform from here.
  m.map=map
  const hair=new T.Color(spec.hair?.colour??0x2a1c14).lerp(new T.Color(0x8f8b86),.7*(spec.hair?.grey??0))
  const lips=s.lips==null?new T.Color(-1,-1,-1):new T.Color(s.lips)
  const freckled=s.complexion==='freckled'?Math.max(.6,s.freckles??0):s.freckles??0
  const flush=s.complexion==='ruddy'?Math.max(.7,s.flush??.3):s.flush??.3
  const uniforms={skinMap:{value:map},skinGrain:{value:texture('skin-grain.webp',false,true)},
    skinTone:{value:tone},skinLips:{value:lips},skinHair:{value:hair},
    skinCare:{value:new T.Vector4(flush,freckled,s.detail??.5,s.stubble??0)},skinCare2:{value:s.shine??.5},
    skinRepeat:{value:hand?8.1:23},skinSpot:{value:hand?105:300},skinDark:{value:shade},
    skinScalp:{value:spec.wear?.some(w=>w.id.startsWith('hair'))?1:0}}
  m.customProgramCacheKey=()=>'skin/'+part
  m.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,uniforms)
    if(hand)shader.defines.SKIN_HAND=1
    if(part==='head')shader.defines.SKIN_HEAD=1
    // Relief survives the averaging of the pictures better on the face.
    shader.defines.SKIN_DEEP=hand?'1.75':'1.25'
    shader.defines.SKIN_SPOT=hand?'.6':'1.'
    shader.defines.SKIN_FINE=hand?'3.4':'1.5'
    shader.vertexShader='attribute vec4 flesh,zone;attribute vec3 marks;\n'+pars+shader.vertexShader
      .replace('#include <begin_vertex>','#include <begin_vertex>\ncFlesh=flesh;cZone=zone;cMarks=marks;vRest=position;')
    shader.fragmentShader=pars+'uniform float skinCare2,skinSpot;\n'+shader.fragmentShader
      .replace('void main() {',functions+'void main() {\n'+steady)
      .replace('#include <map_fragment>',colour)
      .replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\n'+surface)
      .replace('#include <lights_fragment_begin>',set+'#include <lights_fragment_begin>')
  }
  return m
}
