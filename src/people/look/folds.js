import * as T from 'three'
import {texture} from './textures.js'

// Cloth gathers where a joint closes and hangs where it is loose. The garment
// meshes are too coarse for that and never change, so the folds are drawn from
// one picture laid round each limb, and grow with the bend of the real joint.
// The left side is measured and the right one mirrors it.
const loose={jersey:.75,knit:.6,fleece:1,twill:.85,denim:.8,wool:.55,canvas:.75,leather:.3,
  // Frames and other hard things keep their shape.
  plastic:0,metal:0,rubber:0,straw:.1}

export function folds(kind,part){
  const V=()=>({value:new T.Vector4()}),P=()=>({value:new T.Vector3()})
  return {foldMap:{value:texture('skin-folds.webp',false,true)},
    foldDeep:{value:part==='shoes'?0:(loose[kind]??.6)*(part==='hat'?.3:1)},
    foldElbow:P(),foldArm:V(),foldKnee:P(),foldLeg:V(),foldWaist:P(),
    // Left elbow, right elbow, left knee, right knee, then shoulders and hips.
    foldBend:V(),foldLift:V()}
}

const down=new T.Vector3(0,-1,0),d=new T.Vector3()
export function adornFolds(mesh,{rest}){
  const u=mesh.material.folds,g=mesh.geometry,{skinIndex,skinWeight}=g.attributes
  if(!u||!u.foldDeep.value)return
  const names=mesh.skeleton.bones.map(b=>b.name),limb=new Uint8Array(4*skinIndex.count)
  const arm=names.map(n=>/^(upperarm|lowerarm|hand)/.test(n)),leg=names.map(n=>/^(thigh|calf|foot|ball)/.test(n))
  for(let i=0;i<skinIndex.count;i++)for(let k=0;k<4;k++){
    const b=skinIndex.getComponent(i,k),w=255*skinWeight.getComponent(i,k)
    if(arm[b])limb[4*i]+=w
    else if(leg[b])limb[4*i+1]+=w
  }
  g.setAttribute('limb',new T.BufferAttribute(limb,4,true))
  const measure=(axis,a,b,c)=>{
    d.subVectors(c,a);axis.value.set(d.x,d.y,d.z,0).divideScalar(d.length())
    axis.value.w=c.distanceTo(b)
  }
  u.foldElbow.value.copy(rest.lowerarm_l);measure(u.foldArm,rest.upperarm_l,rest.lowerarm_l,rest.hand_l)
  u.foldKnee.value.copy(rest.calf_l);measure(u.foldLeg,rest.thigh_l,rest.calf_l,rest.foot_l)
  // Belt height, and how far above the knee and the elbow the limbs begin.
  u.foldWaist.value.set(rest.spine_01.y,rest.thigh_l.distanceTo(rest.calf_l),rest.upperarm_l.distanceTo(rest.lowerarm_l))
  const bone=Object.fromEntries(mesh.skeleton.bones.map(b=>[b.name,b]))
  const line=(a,b)=>rest[b].clone().sub(rest[a]).normalize()
  const lines=['l','r'].map(s=>({fore:line('lowerarm_'+s,'hand_'+s),upper:line('upperarm_'+s,'lowerarm_'+s),shin:line('calf_'+s,'foot_'+s),thigh:line('thigh_'+s,'calf_'+s)}))
  mesh.onBeforeRender=()=>{
    const bend=u.foldBend.value,lift=u.foldLift.value
    lines.forEach((l,i)=>{
      const s=i?'r':'l'
      bend.setComponent(i,d.copy(l.fore).applyQuaternion(bone['lowerarm_'+s].quaternion).angleTo(l.fore))
      bend.setComponent(i+2,d.copy(l.shin).applyQuaternion(bone['calf_'+s].quaternion).angleTo(l.shin))
      lift.setComponent(i,d.copy(l.upper).applyQuaternion(bone['upperarm_'+s].quaternion).angleTo(down))
      d.copy(l.thigh).applyQuaternion(bone['thigh_'+s].quaternion)
      lift.setComponent(i+2,Math.max(0,Math.atan2(d.z,-d.y)))
    })
  }
}

export const foldVertex=/* glsl */`
attribute vec4 limb;
varying vec3 foldRest;
varying vec2 foldLimb;
`
export const foldFunctions=/* glsl */`
uniform sampler2D foldMap;
uniform float foldDeep;
uniform vec3 foldElbow,foldKnee,foldWaist;
uniform vec4 foldArm,foldLeg,foldBend,foldLift;
varying vec3 foldRest;
varying vec2 foldLimb;
float foldShut=0.;
float foldNear(float d,float wide){d/=wide;return exp(-d*d);}
// Lay the picture round one limb and press the slopes into the normal.
vec3 foldPress(vec3 n,vec3 along,vec3 down,vec2 at,vec2 deep){
  vec2 du=dFdx(at),dv=dFdy(at);
  du.x-=floor(du.x+.5);dv.x-=floor(dv.x+.5);
  const vec2 px=vec2(2.,0.)/512.;
  vec2 here=textureGrad(foldMap,at,du,dv).rg;
  vec2 x=textureGrad(foldMap,at+px.xy,du,dv).rg-textureGrad(foldMap,at-px.xy,du,dv).rg;
  vec2 y=textureGrad(foldMap,at+px.yx,du,dv).rg-textureGrad(foldMap,at-px.yx,du,dv).rg;
  foldShut+=dot(clamp(.5-here,0.,1.),deep)*42.;
  return reliefNormal(n,along,down,du,dv,vec2(dot(x,deep),dot(y,deep))/(2.*px.x));
}
// How worn cloth lies between its folds: faint creases and a slack surface.
// at is metres of cloth, so the marks keep their size on every garment.
vec3 foldRumple(vec3 n,vec3 along,vec3 down,vec2 at){
  at/=.25;
  vec2 du=dFdx(at),dv=dFdy(at),px=vec2(max(1.5,384.*max(length(du),length(dv))),0.)/512.;
  float here=textureGrad(foldMap,at,du,dv).b;
  vec2 slope=vec2(textureGrad(foldMap,at+px.xy,du,dv).b,textureGrad(foldMap,at+px.yx,du,dv).b)
    -vec2(textureGrad(foldMap,at-px.xy,du,dv).b,textureGrad(foldMap,at-px.yx,du,dv).b);
  foldShut+=clamp(.42-here,0.,1.)*.22*foldDeep;
  return reliefNormal(n,along,down,du,dv,slope*(.0040*foldDeep)/(2.*px.x));
}
vec3 foldCloth(vec3 n,vec3 along,vec3 down){
  if(foldDeep<=0.)return n;
  float side=foldRest.x<0.?1.:0.;
  vec3 p=vec3(abs(foldRest.x),foldRest.yz);
  float arm=clamp(foldLimb.x,0.,1.),leg=clamp(foldLimb.y,0.,1.),trunk=clamp(1.-arm-leg,0.,1.);
  vec2 bend=side<.5?foldBend.xz:foldBend.yw,lift=side<.5?foldLift.xz:foldLift.yw;
  if(arm>.02){
    vec3 q=p-foldElbow;
    float t=dot(q,foldArm.xyz);q-=foldArm.xyz*t;
    float r=max(length(q),.001),front=.5+.5*q.z/r,close=smoothstep(.25,1.9,bend.x);
    float shoulder=t+foldWaist.z;
    float gather=.16+1.1*close*foldNear(t,.075)*(.2+.8*front)
      +.55*foldNear(foldArm.w-.035-t,.055)+.5*foldNear(shoulder-.02,.07)*(1.-front*.4);
    float hang=.30+.45*close*foldNear(t,.17)+.35*smoothstep(.2,1.3,lift.x)*foldNear(shoulder,.13);
    n=foldPress(n,along,down,vec2(atan(q.x,q.z)*.15915+.37*side,t*2.+.43*side),arm*foldDeep*vec2(.021*gather,.030*hang));
  }
  if(leg>.02){
    vec3 q=p-foldKnee;
    float t=dot(q,foldLeg.xyz);q-=foldLeg.xyz*t;
    float r=max(length(q),.001),back=.5-.5*q.z/r,close=smoothstep(.2,1.6,bend.y),sat=smoothstep(.3,1.5,lift.y);
    float hip=t+foldWaist.y;
    float gather=.10+.95*close*foldNear(t,.085)*(.2+.8*back)+.5*foldNear(foldLeg.w-.02-t,.07)
      +(.22+.85*sat)*foldNear(hip-.05,.075)*(1.-.75*back);
    float hang=.26+.35*close*foldNear(t+.06,.16)+.3*sat*foldNear(hip-.1,.16);
    n=foldPress(n,along,down,vec2(atan(q.x,q.z)*.15915+.61*side,t*2.+.27*side),leg*foldDeep*vec2(.021*gather,.030*hang));
  }
  if(trunk>.02){
    float up=foldRest.y-foldWaist.x,sat=smoothstep(.3,1.5,.5*(foldLift.z+foldLift.w));
    float gather=.05+(.20+.65*sat)*foldNear(up,.10);
    float hang=.30+.25*foldNear(up-.33,.12);
    n=foldPress(n,along,down,vec2(atan(foldRest.x,foldRest.z)*.3183,up*2.+.19),trunk*foldDeep*vec2(.020*gather,.034*hang));
  }
  return n;
}
`
