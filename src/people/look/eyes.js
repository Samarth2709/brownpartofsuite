import * as T from 'three'

// Eyes. One rounded shell is drawn. The iris is a flat disc a few millimetres
// behind the clear cornea, found by bending the line of sight at the surface,
// so it shifts and foreshortens like a real one. Lids shade the eyeball where
// they lie over it, wherever it turns.
const margin=[7747,7772]        // the edge of the left lids, on the shared body

export function adornEyes(mesh,{P,rest}){
  const g=mesh.geometry,{position}=g.attributes,n=position.count
  const eye=rest.eye_l,globe=new Float32Array(4*n)
  let size=0
  for(let i=0;i<n;i++){
    const side=position.getX(i)>0?1:-1
    globe[4*i]=side*position.getX(i)-eye.x
    globe[4*i+1]=position.getY(i)-eye.y
    globe[4*i+2]=position.getZ(i)-eye.z
    globe[4*i+3]=side
    size=Math.max(size,Math.hypot(globe[4*i],globe[4*i+1]))
  }
  g.setAttribute('globe',new T.BufferAttribute(globe,4))
  // The painted iris behind the shell is not needed. It lies wholly inside.
  const index=g.index.array,parent=Int32Array.from({length:n},(_,i)=>i)
  const top=i=>{while(parent[i]!==i)i=parent[i]=parent[parent[i]];return i}
  const same=new Map()
  for(let i=0;i<n;i++){
    const key=[0,1,2].map(k=>Math.round(position.getComponent(i,k)*2e5)).join()
    if(same.has(key))parent[top(i)]=top(same.get(key));else same.set(key,i)
  }
  for(let t=0;t<index.length;t+=3){parent[top(index[t])]=top(index[t+1]);parent[top(index[t+1])]=top(index[t+2])}
  const front=new Map()
  for(let i=0;i<n;i++)front.set(top(i),Math.max(front.get(top(i))??0,globe[4*i+2]))
  const far=Math.max(...front.values())
  g.setIndex([...index].filter((_,i)=>front.get(top(index[i-i%3]))>far-.0006))
  // Fit a curve to the edge of each lid.
  const edge=[]
  for(let i=margin[0];i<=margin[1];i++)edge.push([P[3*i]-eye.x,P[3*i+1]-eye.y])
  const inner=edge.reduce((a,b)=>b[0]<a[0]?b:a),outer=edge.reduce((a,b)=>b[0]>a[0]?b:a)
  const chord=x=>inner[1]+(outer[1]-inner[1])*(x-inner[0])/(outer[0]-inner[0])
  const curve=points=>{
    // Least squares through the corners: y = chord + k(x-a)(b-x)(1+m x)
    let aa=0,ab=0,bb=0,ay=0,by=0
    for(const [x,y] of points){
      const u=(x-inner[0])*(outer[0]-x),v=u*x,d=y-chord(x)
      aa+=u*u;ab+=u*v;bb+=v*v;ay+=u*d;by+=v*d
    }
    const det=aa*bb-ab*ab||1
    return new T.Vector2((ay*bb-by*ab)/det,(aa*by-ab*ay)/det)
  }
  const u=mesh.material.userData.uniforms
  u.eyeSize.value=size/.01495
  u.eyeLids.value.set(inner[0],inner[1],outer[0],outer[1])
  u.eyeUpper.value.copy(curve(edge.filter(([x,y])=>y>chord(x))))
  u.eyeLower.value.copy(curve(edge.filter(([x,y])=>y<=chord(x))))
  const turns=u.eyeTurn.value,q=['eye_l','eye_r'].map(k=>mesh.skeleton.bones.find(b=>b.name===k))
  const blink=['eyeBlinkLeft','eyeBlinkRight'],m=new T.Matrix4()
  mesh.onBeforeRender=()=>q.forEach((bone,i)=>{
    turns[i].setFromMatrix4(m.makeRotationFromQuaternion(bone.quaternion))
    // Mirrored, so that both eyes share the curves of the left one.
    if(i){const e=turns[i].elements;for(const k of [1,2,3,6])e[k]=-e[k]}
  })
}

const pars='varying vec4 vGlobe;varying vec3 vSight,vRight,vUp;\n'
const functions=/* glsl */`
uniform vec3 irisTone;
uniform float eyeSize;
uniform vec4 eyeLids;
uniform vec2 eyeUpper,eyeLower;
uniform mat3 eyeTurn[2];
float eyeHash(vec2 p){p=fract(p*vec2(.1031,.1137));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x*p.y*37.);}
float eyeNoise(vec2 p){
  vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(eyeHash(i),eyeHash(i+vec2(1,0)),f.x),mix(eyeHash(i+vec2(0,1)),eyeHash(i+1.),f.x),f.y);
}
// Fine vessels: the thin valleys between two noises.
float eyeVessel(vec2 p){
  vec2 w=vec2(eyeNoise(p*.7+3.),eyeNoise(p*.7+19.))*2.2;
  return smoothstep(.10,.0,abs(eyeNoise(p*vec2(.55,2.1)+w)-.5));
}
float lidGap(vec2 k,float x){
  float t=(x-eyeLids.x)/(eyeLids.z-eyeLids.x);
  return mix(eyeLids.y,eyeLids.w,t)+(x-eyeLids.x)*(eyeLids.z-x)*(k.x+k.y*x);
}
float eyeWet=0.,eyeOpen=1.;
vec3 eyeNormal;
`
const colour=/* glsl */`
{
  // Millimetres on an eyeball of ordinary size.
  vec3 p=vGlobe.xyz*1000./eyeSize;
  vec3 sight=normalize(vSight);
  const float limbus=6.05,apex=15.95,bend=8.1;
  float r=length(p.xy);
  float clear=smoothstep(6.5,5.2,r);
  eyeNormal=normalize(mix(normalize(p),normalize(p-vec3(0.,0.,apex-bend)),clear));
  vec3 inward=refract(-sight,eyeNormal,1./1.336);
  float depth=(12.55-p.z)/min(inward.z,-.05);
  vec2 q=(p.xy+inward.xy*clamp(depth,0.,9.))/limbus;
  float rho=length(q),turn=atan(q.y,q.x);
  // Fibres run from the collar round the pupil to the rim.
  float seed=vGlobe.w*7.+20.;
  vec2 ray=vec2(cos(turn),sin(turn));
  float fibre=eyeNoise(ray*17.+seed+rho*vec2(1.6,-1.1))*.5+eyeNoise(ray*43.+seed+rho*2.4)*.32+eyeNoise(ray*92.-seed+rho*3.)*.18;
  float cover=max(fwidth(turn)*30.,0.);
  fibre=mix(fibre,.5,clamp(cover-.6,0.,1.));
  float collar=.50+.06*eyeNoise(ray*6.+seed);
  float inside=smoothstep(collar+.05,collar-.07,rho);
  vec3 iris=irisTone*(.42+1.25*fibre);
  iris=mix(iris,iris*vec3(1.35,1.02,.70)+irisTone*.08,.55*inside);
  iris*=1.-.35*smoothstep(.05,.0,abs(rho-collar))*fibre;
  // Dark crypts, a dark rim, and the pupil.
  iris*=1.-.42*smoothstep(.62,.80,eyeNoise(vec2(turn*4.2+seed,rho*5.)))*smoothstep(.96,.7,rho);
  iris*=1.-.78*smoothstep(.76,1.0,rho);
  float pupil=smoothstep(.345,.315,rho+.012*eyeNoise(ray*9.));
  iris=mix(iris,vec3(.0022),pupil);
  // White of the eye, warmer and redder towards the corners.
  float edge=smoothstep(5.5,13.,abs(p.x));
  vec3 white=mix(vec3(.66,.615,.565),vec3(.60,.42,.35),.8*edge*edge);
  vec2 v=vec2(atan(p.x,p.z),atan(p.y,p.z))*vec2(9.,9.);
  float vessel=max(eyeVessel(v+seed),.6*eyeVessel(v*2.3-seed));
  white=mix(white,vec3(.50,.16,.13),vessel*(.10+.38*edge)*smoothstep(6.4,8.5,r));
  // Blue-grey where the iris shows through the edge of the white.
  white=mix(white,white*vec3(.66,.70,.74),smoothstep(7.4,5.9,r));
  float ring=smoothstep(1.075,.93,mix(rho,r/limbus,.45));
  diffuseColor.rgb=mix(white,iris,ring);

  // Where the lids and lashes keep the light out.
  int s=vGlobe.w>0.?0:1;
  vec3 h=eyeTurn[s]*vGlobe.xyz;
  float up=(lidGap(eyeUpper,h.x)-h.y)*1000.,low=(h.y-lidGap(eyeLower,h.x))*1000.;
  float side=min(h.x-eyeLids.x,eyeLids.z-h.x)*1000.;
  eyeOpen=mix(.10,1.,smoothstep(-1.2,3.8,up))*mix(.30,1.,smoothstep(-.8,1.9,low))*mix(.45,1.,smoothstep(-.5,3.6,side));
  // Tears gather along the lower lid and in the inner corner.
  float pool=smoothstep(.95,.25,low)*smoothstep(-.6,.1,low);
  eyeWet=max(pool,smoothstep(2.2,.4,side)*step(h.x,0.));
  eyeNormal=normalize(eyeNormal+inverse(mat3(eyeTurn[s]))*vec3(0.,.55*pool,0.));
  roughnessFactorEye=mix(mix(.34,.06,clear),.12,eyeWet);
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.46,.24,.20),.35*smoothstep(1.2,.0,low)+.5*smoothstep(1.8,.0,side)*step(h.x,0.));
}
`
// Blue and grey eyes owe their colour to haze, not dye, so they are paler than
// a flat patch of the chosen colour suggests.
function tint(hex){
  const c=new T.Color(hex),light=.3*c.r+.59*c.g+.11*c.b
  return c.lerp(new T.Color(light,light,light),.34*T.MathUtils.smoothstep(c.b-c.r,.02,.12))
}
export function eyes(spec){
  const m=new T.MeshStandardMaterial({color:0xffffff,roughness:.1})
  m.name='Eyes';m.userData.person='eye'
  const uniforms=m.userData.uniforms={irisTone:{value:tint(spec.eyes?.colour??0x5a3a22)},eyeSize:{value:1},
    eyeLids:{value:new T.Vector4(-.0105,0,.0132,0)},eyeUpper:{value:new T.Vector2()},eyeLower:{value:new T.Vector2()},
    eyeTurn:{value:[new T.Matrix3(),new T.Matrix3()]}}
  m.customProgramCacheKey=()=>'eyes'
  m.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,uniforms)
    shader.vertexShader='attribute vec4 globe;\n'+pars+shader.vertexShader
      .replace('#include <skinning_vertex>',`#include <skinning_vertex>
        vGlobe=globe;
        mat3 facing=mat3(boneMatX);
        vRight=facing[0]*globe.w;vUp=facing[1];
        vec3 sight=transpose(facing)*(cameraPosition-(modelMatrix*vec4(transformed,1.)).xyz);
        vSight=vec3(sight.x*globe.w,sight.yz);`)
    shader.fragmentShader=pars+shader.fragmentShader
      .replace('void main() {',functions+'void main() {\nfloat roughnessFactorEye=.1;')
      .replace('#include <map_fragment>',colour)
      .replace('#include <roughnessmap_fragment>','float roughnessFactor=roughnessFactorEye;')
      .replace('#include <normal_fragment_maps>',`
        {
          vec3 x=normalize(vRight),y=normalize(vUp),z=cross(x,y)*vGlobe.w;
          normal=normalize((viewMatrix*vec4(x*eyeNormal.x+y*eyeNormal.y+z*eyeNormal.z,0.)).xyz);
        }`)
      .replace('#include <lights_fragment_begin>',`
        #ifdef H_PERSON
          personOpen=eyeOpen;personHush=.8;
          // Lashes, brows and the visitor's own nose stand in the reflected room.
          material.specularColor*=.8*eyeOpen;material.specularColorBlended*=.8*eyeOpen;
        #endif
        material.roughness=max(roughnessFactor,.045);
        #include <lights_fragment_begin>`)
  }
  return m
}

// Teeth and gums sit in the dark of the mouth. Only an open jaw lets light in.
export function teeth(spec,map){
  const m=new T.MeshStandardMaterial({color:new T.Color(.80,.74,.66),roughness:.22,map})
  m.name='Teeth';m.userData.person='eye'
  const lit={value:.12}
  m.userData.uniforms={mouthOpen:lit}
  m.customProgramCacheKey=()=>'teeth'
  m.onBeforeCompile=shader=>{
    shader.uniforms.mouthOpen=lit
    shader.vertexShader='varying float vDeep;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvDeep=position.z;')
    shader.fragmentShader='uniform float mouthOpen;uniform float mouthFront;varying float vDeep;\n'+shader.fragmentShader
      .replace('#include <lights_fragment_begin>',`
        #ifdef H_PERSON
          personOpen=mouthOpen*smoothstep(mouthFront-.034,mouthFront,vDeep);personHush=1.;
          material.specularColor*=personOpen;material.specularColorBlended*=personOpen;
        #endif
        #include <lights_fragment_begin>`)
    shader.uniforms.mouthFront=m.userData.front??={value:.12}
  }
  return m
}
export function adornTeeth(mesh,head){
  const g=mesh.geometry;g.computeBoundingBox()
  const u=mesh.material.userData
  u.front??={value:0};u.front.value=g.boundingBox.max.z
  mesh.onBeforeRender=()=>{
    const jaw=head?.morphTargetInfluences?.[6]??0
    u.uniforms.mouthOpen.value=.05+.5*jaw
  }
}
