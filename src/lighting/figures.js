import * as T from 'three'
import {fullyBlocked} from './occluders.js'
import {bodyLimbs,limbSet} from './limbs.js'

// Shadows of people. A person throws a proper shadow from the few lamps that
// light them most. Each of those lamps sees them through one square of the
// shared atlas, aimed and framed on their joints. A receiver behind the whole
// figure reads a prefiltered square, and one in among the limbs compares
// depths. Every other lamp falls back on the plain shape in visitor.js.
export const people=[{lamps:3,at:0},{lamps:2,at:3}]
const views=5,corners=[[1,0],[2,0],[3,0],[2,1],[3,1]],tile=512
const contactWide=1.9
// Contact squares: under the visitor, under the reader, and under whatever the
// reader rests on the table. The last one leaves out all that is below the top.
const stands=[{person:0,slot:[1,0]},{person:1,slot:[1,1]},{person:1,slot:[1,2],desk:true}]
const skipped=new Set(['eyes','teeth','lashes','brows','glasses'])

const vertexShader=/* glsl */`
  #include <common>
  #include <skinning_pars_vertex>
  uniform mat4 view;
  uniform vec4 base;
  uniform vec3 level;
  uniform vec2 corner,reach;
  varying vec2 coord,mapUV;
  varying float away;
  void main(){
    mapUV=uv;
    #include <skinbase_vertex>
    #include <begin_vertex>
    #include <skinning_vertex>
    vec4 p=modelMatrix*vec4(transformed,1.);
    #ifdef CONTACT
      // Looking up at whatever comes closest to the floor or the seat.
      vec3 d=p.xyz-vec3(base.x,level.x,base.z);
      coord=.5+d.xz/base.w;
      away=d.y;
      gl_Position=vec4((corner+coord)/vec2(8.,4.)*2.-1.,clamp(d.y,-1.,2.)*.6-.2,1.);
    #else
      vec3 q=(view*p).xyz;
      coord=.5+q.xy/max(q.z,.02);
      away=q.z;
      vec2 centre=(corner+.5)/vec2(4.,2.)*2.-1.;
      gl_Position=vec4(centre*q.z+q.xy*vec2(.5,1.),(2.*(q.z-reach.x)/(reach.y-reach.x)-1.)*q.z,q.z);
    #endif
  }
`
const fragmentShader=/* glsl */`
  uniform vec3 level;
  varying vec2 coord,mapUV;
  varying float away;
  #ifdef CUT
    uniform sampler2D map;
  #endif
  void main(){
    #ifdef CONTACT
      const float edge=.25/256.;
    #else
      const float edge=.25/512.;
    #endif
    if(any(lessThan(coord,vec2(edge)))||any(greaterThan(coord,vec2(1.-edge))))discard;
    #ifdef CUT
      if(texture2D(map,mapUV).a<.42)discard;
    #endif
    #ifdef CONTACT
      if(away<level.z)discard;
      float h=max(away,0.);
      gl_FragColor=vec4(exp(-36.*max(away-level.y,0.)),exp(-36.*h),exp(-8.4*h),1.);
    #else
      gl_FragColor=vec4(away,0.,0.,1.);
    #endif
  }
`

// Three sends the bones to the graphics card again for every pass. In the
// middle of a large picture that forces the card to put the picture away and
// fetch it back, which costs more than drawing the person. Send them only when
// something has moved: the shadows, drawn first, then take the new pose.
const steady=new WeakSet(),skinning=new T.Matrix4()
function settle(rig){
  if(steady.has(rig))return
  steady.add(rig)
  rig.update=()=>{
    const {bones,boneInverses,boneMatrices:m,boneTexture}=rig
    let moved=false
    for(let i=0;i<bones.length;i++){
      const {elements}=skinning.multiplyMatrices(bones[i].matrixWorld,boneInverses[i])
      for(let j=0,k=16*i;j<16;j++,k++){
        const v=Math.fround(elements[j])
        if(m[k]!==v){m[k]=v;moved=true}
      }
    }
    if(moved&&boneTexture)boneTexture.needsUpdate=true
  }
}

function proxy(mesh,material){
  const copy=mesh.isSkinnedMesh?new T.SkinnedMesh(mesh.geometry,material):new T.Mesh(mesh.geometry,material)
  if(mesh.isSkinnedMesh){
    copy.skeleton=mesh.skeleton
    copy.bindMatrix=mesh.bindMatrix;copy.bindMatrixInverse=mesh.bindMatrixInverse
  }
  copy.matrixWorld=mesh.matrixWorld
  copy.matrixAutoUpdate=copy.matrixWorldAutoUpdate=false
  copy.frustumCulled=false
  return copy
}

export function figureShadows(scene,sources,planes,circuits){
  const uniforms={
    hFigureViews:{value:Array.from({length:views},()=>new T.Matrix4())},
    // Lamp id, strength of this shadow, nearest and farthest part of the figure.
    hFigureLamps:{value:Array.from({length:views},()=>new T.Vector4(-1,0,0,0))},
    hFigureTiles:{value:corners.map(([x,y])=>new T.Vector3(x,y,1))},
    hStanding:{value:stands.map(()=>new T.Vector4(0,-1e3,0,0))},
    // How far the seat is above the soles.
    hSeat:{value:new T.Vector3()}
  }
  const stats={casters:0,tiles:0,lamps:[]}
  const powers=[0,1,2,3].map(()=>1)
  const places=sources.map(l=>l.p.toArray())
  const slots=people.map(({lamps,at},k)=>{
    const under=stands.flatMap((s,i)=>s.person===k?[i]:[])
    const squares=Array.from({length:lamps+under.length},(_,i)=>{
      const contact=i>=lamps,stand=under[i-lamps],group=new T.Group()
      group.visible=false;scene.add(group)
      const own={view:{value:contact?new T.Matrix4():uniforms.hFigureViews.value[at+i]},
        base:{value:uniforms.hStanding.value[stand??k]},reach:{value:new T.Vector2()},level:{value:new T.Vector3(0,0,-9)},
        corner:{value:new T.Vector2(...(contact?stands[stand].slot:corners[at+i]))}}
      const make=map=>new T.ShaderMaterial({vertexShader,fragmentShader,side:T.DoubleSide,blending:T.NoBlending,
        uniforms:map?{...own,map:{value:map}}:own,defines:{...(contact?{CONTACT:1}:{}),...(map?{CUT:1}:{})}})
      return {group,own,make,solid:make(null),cut:new Map(),stand}
    })
    return {squares,at,lamps,under,known:[],shown:null,eased:new Float32Array(sources.length),chosen:Array(lamps).fill(-1)}
  })

  // Called once for each new person. The one in the room is picked per frame,
  // since a new character may still be loading or may have been discarded.
  function adopt(root,self){
    const {bones,rest,tips,parts,desk}=root.userData.figure,held=[]
    const limbs=limbSet({bones,rest,tips,parts}),ball=new T.Sphere()
    // One sphere round the whole pose decides whether a camera or a mirror
    // can see any of it.
    root.traverse(m=>{
      if(m.isSkinnedMesh){
        m.boundingSphere=ball;m.frustumCulled=true;settle(m.skeleton)
        // Nothing stands nearer to the visitor's eye, or to their mirror image,
        // than their own body. Drawn first, it saves lighting what it hides.
        if(self&&!m.material.transparent)m.renderOrder=-1
      }
      else if(m.isMesh&&m.userData.casts)held.push(m)
    })
    slots[self?0:1].known.push({root,limbs,parts,ball,held,desk})
    return limbs.uniform
  }
  function dress(slot,person){
    slot.shown=person
    for(const square of slot.squares){
      square.group.clear()
      if(!person)continue
      for(const [name,mesh] of Object.entries(person.parts)){
        if(skipped.has(name.replace(/-\d+$/,''))||!mesh.isSkinnedMesh)continue
        const map=mesh.userData.cutout
        if(map&&!square.cut.has(map))square.cut.set(map,square.make(map))
        square.group.add(proxy(mesh,map?square.cut.get(map):square.solid))
      }
      for(const mesh of person.held)square.group.add(proxy(mesh,square.solid))
    }
  }
  const back=new T.Matrix4(),middle=new T.Vector3(),foot=new T.Vector3(),toward=new T.Vector3(),side=new T.Vector3(),up=new T.Vector3(),
    p=new T.Vector3(),ranked=[]
  function present(root){
    for(let n=root;n;n=n.parent){
      if(!n.visible)return false
      if(n.isScene)return true
    }
    return false
  }
  function rank(slot,values,dt){
    middle.set(0,0,0)
    for(const i of [2,3,4])middle.add(p.fromArray(values,8*i))
    middle.multiplyScalar(1/3)
    foot.fromArray(values,8*10+4).add(p.fromArray(values,8*16+4)).multiplyScalar(.5)
    ranked.length=0
    const at=middle.toArray()
    sources.forEach((l,id)=>{
      const d2=l.p.distanceToSquared(middle),range2=l.range*l.range
      let energy=0
      if(d2<range2&&l.range>.6){
        toward.subVectors(l.p,middle)
        const d=Math.sqrt(d2),c=-toward.dot(l.axis)/d
        const open=l.axis.lengthSq()<.5?1:T.MathUtils.clamp(.3+c,.04,1)
        energy=l.rgb.g*powers[l.circuit]*open*(1-(d2/range2)**2)**2/Math.max(d2,.05)
        if(energy>.004&&fullyBlocked(planes,places[id],at,.3,l.r))energy=0
      }
      if(energy>.004)ranked.push({id,energy})
      else slot.eased[id]=Math.max(0,slot.eased[id]-5*dt)
    })
    ranked.sort((a,b)=>b.energy-a.energy)
    const margin=ranked[slot.lamps]?.energy??0
    const best=ranked.slice(0,slot.lamps)
    for(const {id,energy} of ranked){
      const goal=best.some(l=>l.id===id)?T.MathUtils.smoothstep(energy,margin,1.2*margin+.004):0
      slot.eased[id]+=T.MathUtils.clamp(goal-slot.eased[id],-5*dt,5*dt)
    }
    // A lamp keeps its square while its shadow is fading.
    slot.chosen.forEach((id,i)=>{if(id>=0&&slot.eased[id]<=0&&!best.some(l=>l.id===id))slot.chosen[i]=-1})
    for(const {id} of best){
      if(slot.chosen.includes(id))continue
      const free=slot.chosen.indexOf(-1)
      if(free>=0)slot.chosen[free]=id
    }
  }
  // Aim one lamp's square at the joints and frame it tightly round them.
  function frame(light,values,list,view,reach){
    toward.subVectors(middle,light)
    if(toward.lengthSq()<.04)return false
    toward.normalize()
    side.set(Math.abs(toward.y)>.9?1:0,Math.abs(toward.y)>.9?0:1,0).cross(toward).normalize()
    up.crossVectors(toward,side)
    let half=.02,near=1e3,far=0
    for(let i=0;i<bodyLimbs;i++){
      const r=Math.max(list[i].reach,list[i].r)+.012
      for(const o of [0,4]){
        p.fromArray(values,8*i+o).sub(light)
        const z=Math.max(p.dot(toward),.06)
        // The near side of a head close under a lamp spans a wider angle.
        const front=Math.max(z-.6*r,.05)
        near=Math.min(near,z-r-.05);far=Math.max(far,z+r+.05)
        half=Math.max(half,(Math.abs(p.dot(side))+r)/front,(Math.abs(p.dot(up))+r)/front)
      }
    }
    half=Math.min(half,2.6);near=Math.max(near,.03)
    const s=.5/half
    view.set(side.x*s,side.y*s,side.z*s,-s*side.dot(light),up.x*s,up.y*s,up.z*s,-s*up.dot(light),
      toward.x,toward.y,toward.z,-toward.dot(light),0,0,0,1)
    reach.set(near,far)
    return s
  }
  const box=new T.Box3(),ends=[0,4]
  function surround({root,limbs,ball}){
    const v=limbs.uniform.value
    box.makeEmpty()
    for(let i=0;i<bodyLimbs;i++)for(const o of ends)box.expandByPoint(p.fromArray(v,8*i+o))
    box.getBoundingSphere(ball)
    ball.center.applyMatrix4(back.copy(root.matrixWorld).invert())
    ball.radius+=.3
  }
  let last=0
  // The lower of the two soles. Contact shade shifts from here to a stair
  // tread or a cushion by itself.
  const sole=v=>Math.min(v[81]-v[83],v[85]-v[83],v[129]-v[131],v[133]-v[131])
  function update(camera){
    const now=performance.now(),dt=T.MathUtils.clamp((now-last)/1000,0,.1);last=now
    const {x,y,z}=circuits.value
    powers[1]=x;powers[2]=y;powers[3]=z
    let tiles=0
    stats.casters=0;stats.lamps.length=0
    slots.forEach((slot,k)=>{
      const {squares,at,lamps,under}=slot
      if(slot.known.length>1)slot.known=slot.known.filter((f,i)=>f.root.parent||i===slot.known.length-1)
      const person=slot.known.findLast(f=>present(f.root))??null
      if(person!==slot.shown){
        dress(slot,person)
        slot.eased.fill(0);slot.chosen.fill(-1)
      }
      if(person){
        person.root.updateWorldMatrix(true,true)
        person.limbs.update();surround(person)
      }
      const near=person&&camera.position.distanceTo(p.setFromMatrixPosition(person.root.matrixWorld))<9.5&&Math.abs(camera.position.y-p.y)<3.6
      for(const i of under)uniforms.hStanding.value[i].w=0
      for(let i=0;i<lamps;i++)uniforms.hFigureLamps.value[at+i].set(-1,0,0,0)
      for(const s of squares)s.group.visible=false
      if(!near)return
      const values=person.limbs.uniform.value
      const first=slot.chosen.every(id=>id<0)
      rank(slot,values,first?1:dt)
      stats.casters+=squares[0].group.children.length
      slot.chosen.forEach((id,i)=>{
        if(id<0||slot.eased[id]<=0)return
        const {own,group}=squares[i],s=frame(sources[id].p,values,person.limbs.list,own.view.value,own.reach.value)
        if(!s)return
        group.visible=true
        uniforms.hFigureTiles.value[at+i].z=s
        uniforms.hFigureLamps.value[at+i].set(id,slot.eased[id],own.reach.value.x,own.reach.value.y)
        stats.lamps.push([k,id,+slot.eased[id].toFixed(2)])
        tiles++
      })
      // Seated, the hips are far closer to the feet than anyone can stand.
      const ground=sole(values),hips=values[33]-values[35]-ground
      uniforms.hSeat.value.setComponent(k,hips<.62?hips:0)
      under.forEach((i,j)=>{
        const {own,group}=squares[lamps+j],{desk}=stands[i]
        if(desk&&!person.desk)return
        const y=desk?person.desk+person.root.matrixWorld.elements[13]:ground
        uniforms.hStanding.value[i].set(.5*(middle.x+foot.x),y,.5*(middle.z+foot.z),contactWide)
        own.level.value.set(y,desk?0:uniforms.hSeat.value.getComponent(k),desk?-.02:-9)
        group.visible=true;tiles++
      })
    })
    stats.tiles=tiles
    return tiles
  }
  return {uniforms,adopt,update,stats,
    // Where the visitor's own body is, for the plain shape that stands in.
    stance:()=>slots[0].shown?.limbs.uniform.value??null,
    dispose(){for(const {squares} of slots)for(const s of squares){s.solid.dispose();for(const m of s.cut.values())m.dispose()}}
  }
}

export const figureFunctions=/* glsl */`
#ifdef H_FIGURES
  uniform mat4 hFigureViews[5];
  uniform vec4 hFigureLamps[5];
  uniform vec3 hFigureTiles[5];
  uniform vec4 hStanding[3];
  uniform vec3 hSeat;
  uniform bool hOccupied;
  uniform sampler2D hSilhouettes;
  // Reads spread evenly over a disc, each a golden angle past the last. They
  // are worked out in place: a table of offsets would sit in slow memory and
  // nearly double the time of a whole frame.
  const mat2 hGolden=mat2(-.73737,.67549,-.67549,-.73737);
  vec4 hFigureTap(vec2 corner,vec2 uv,float lod){
    vec2 p=clamp(uv,vec2(.75*exp2(ceil(lod))/512.),vec2(1.-.75*exp2(ceil(lod))/512.));
    return textureLod(hSilhouettes,(corner+p)*vec2(.25,.5),lod);
  }
  // How much of one lamp the person in one square hides from a place. The code
  // is written out twice inside the lamp loop of every surface in the suite,
  // so both kinds of receiver share the same few reads.
  float hFigureShadow(int k,vec3 pos,vec3 n,mat2 spin,float skin){
    vec4 who=hFigureLamps[k];
    vec3 q=(hFigureViews[k]*vec4(pos+n*skin,1.)).xyz;
    if(q.z<=who.z)return 0.;
    vec2 uv=q.xy/q.z+.5;
    vec2 off=abs(uv-.5);
    if(max(off.x,off.y)>=.5)return 0.;
    vec4 lamp=texelFetch(hSources,ivec2(0,int(who.x)),0);
    #ifndef H_SOFT
      if(dot(lamp.xyz-pos,n)<=0.)return 0.;
    #endif
    vec3 square=hFigureTiles[k];
    vec2 corner=square.xy;
    float size=512.*square.z*lamp.w/q.z,bias=.006+.35*skin;
    // Clear of the whole figure, one mean depth and a blurred outline will do.
    bool clear=q.z>who.w;
    float search=clamp(size*(q.z-who.z)/who.z,3.,56.);
    vec2 ray=spin[0];
    // One wide read passes by the empty parts of the square.
    vec4 broad=hFigureTap(corner,uv,clear?4.4:log2(search)+1.);
    if(broad.a<.0003)return 0.;
    if(!clear){
      float far=clamp(log2(search*.5),0.,4.);
      broad=vec4(0.);
      for(int i=0;i<6;i++){
        ray=hGolden*ray;
        vec4 t=hFigureTap(corner,uv+ray*sqrt((float(i)+.5)/6.)*search/512.,far);
        if(t.a>.004&&t.r/t.a<q.z-bias)broad+=t;
      }
      if(broad.a<.004)return 0.;
    }
    float depth=broad.r/broad.a,wide=size*(q.z-depth)/depth;
    float lod=clear?clamp(log2(max(1.,1.1*wide)),.4,6.):0.;
    if(clear)wide*=.5;
    else{wide=clamp(wide,1.3,search);lod=clamp(log2(wide*.4),0.,3.);}
    float blocked=0.;
    for(int i=0;i<12;i++){
      ray=hGolden*ray;
      vec4 t=hFigureTap(corner,uv+ray*sqrt((float(i)+.5)/12.)*wide/512.,lod);
      if(clear)blocked+=t.a;
      else if(t.a>.004)blocked+=t.a*smoothstep(bias,2.*bias+.004,q.z-t.r/t.a);
    }
    return blocked/12.;
  }
  // What is left of each lamp, the visitor's three and the reader's two.
  vec3 hSelfSeen=vec3(1.);
  vec2 hOtherSeen=vec2(1.);
  void hFigureLook(vec3 pos,vec3 n,mat2 spin,float skin){
    if(!hOccupied)return;
    for(int k=0;k<5;k++){
      if(hFigureLamps[k].x<0.)continue;
      float seen=1.-.985*hFigureLamps[k].y*hFigureShadow(k,pos,n,spin,skin);
      if(k==0)hSelfSeen.x=seen;
      if(k==1)hSelfSeen.y=seen;
      if(k==2)hSelfSeen.z=seen;
      if(k==3)hOtherSeen.x=seen;
      if(k==4)hOtherSeen.y=seen;
    }
  }
  // Light from one lamp left by whichever people stand in its way.
  float hFigureVisibility(int id,vec3 pos,vec3 toward,vec4 lamp){
    float plain=1.,drawn=1.,share=0.;
    if(int(hFigureLamps[0].x)==id){drawn=hSelfSeen.x;share=hFigureLamps[0].y;}
    if(int(hFigureLamps[1].x)==id){drawn=hSelfSeen.y;share=hFigureLamps[1].y;}
    if(int(hFigureLamps[2].x)==id){drawn=hSelfSeen.z;share=hFigureLamps[2].y;}
    #ifndef H_SELF
      if(share<1.)plain=mix(hVisitorVisibility(pos,toward,lamp.w),1.,share);
    #endif
    plain*=drawn;
    if(int(hFigureLamps[3].x)==id)plain*=hOtherSeen.x;
    if(int(hFigureLamps[4].x)==id)plain*=hOtherSeen.y;
    return plain;
  }
  // How much of what the square saw lies just above this height. The stored
  // falloff is exponential, so it can be shifted to a stair tread or a
  // cushion. Whatever is further down than the surface can't shade it.
  float hNear(float seen,float stored,float rate,float height){
    if(seen<.002)return 0.;
    float gap=log(max(stored/seen,1e-7))/rate+height;
    return seen*exp(rate*min(gap,0.))*(1.-smoothstep(.02,.07,gap));
  }
  // Soles, seat and hands close to a surface.
  float hTouch(vec3 pos,vec3 n){
    if(!hOccupied||n.y<.22)return 1.;
    float obscured=0.;
    for(int i=0;i<3;i++){
      vec4 a=hStanding[i];
      vec3 d=pos-a.xyz;
      if(a.w<=0.||abs(d.y)>1.1||max(abs(d.x),abs(d.z))>.5*a.w)continue;
      vec2 uv=.5+d.xz/a.w;
      vec2 corner=vec2(1.,float(i));
      float amount=0.;
      for(int j=0;j<3;j++){
        float lod=j==0?1.6:j==1?3.2:4.7,border=.75*exp2(ceil(lod))/256.;
        vec4 t=textureLod(hSilhouettes,(corner+clamp(uv,vec2(border),vec2(1.-border)))*vec2(.125,.25),lod);
        float near=j>0?hNear(t.a,t.b,8.4,d.y):
          i<2&&hSeat[i]>.05&&d.y>.5*hSeat[i]?hNear(t.a,t.r,36.,d.y-hSeat[i]):hNear(t.a,t.g,36.,d.y);
        amount+=near*(j==0?.72:j==1?.38:.18);
      }
      float bound=1.-smoothstep(.39,.50,max(abs(uv.x-.5),abs(uv.y-.5)));
      obscured+=amount*bound;
    }
    return 1.-min(.86,obscured)*smoothstep(.22,.82,n.y);
  }
#endif
`
