import * as T from 'three'

// Rounded limbs that stand in for a person when their own body blocks the
// room's light: an arm beside the chest, a chin over the neck, fingers closing
// over a palm. The skin itself is lit per vertex from these.
const sides=['l','r'],digits=['thumb','index','middle','ring','pinky']
const trunk=[['head'],['neck_01'],['spine_03','neck_01'],['spine_02','spine_03'],['pelvis','spine_02']]
const limbs=sides.flatMap(s=>[['upperarm_'+s],['lowerarm_'+s],['hand_'+s,'middle_01_'+s],['thigh_'+s],['calf_'+s],['foot_'+s]])
const fingers=sides.flatMap(s=>digits.flatMap(f=>f==='thumb'
  ?[['thumb_02_'+s],['thumb_03_'+s]]:[[f+'_01_'+s],[f+'_02_'+s,null,f+'_03_'+s]]))
export const bodyLimbs=trunk.length+limbs.length,allLimbs=bodyLimbs+fingers.length

// Twist joints carry the skin of the limb they belong to.
const owner=name=>name.replace('_twist_01','').replace('_twist_02','').replace('ball_','foot_').replace(/_03_([lr])$/,(m,s)=>'_02_'+s)

// Bones without a limb of their own: whatever moves with them is near this one.
const near=name=>name.startsWith('clavicle')?'spine_03':name.startsWith('spine_01')?'pelvis':name.startsWith('eye')?'head':''

export function limbSet({bones,rest,tips,parts}){
  const list=[...trunk,...limbs,...fingers].map(([from,to,past])=>{
    const end=to?rest[to]:past?tips[past]:tips[from]
    return {bone:bones[from],far:bones[to??past]??null,tip:past?tips[past].clone().sub(rest[past]):end.clone().sub(rest[from]),
      follow:!!(to||past),name:from,a:rest[from],b:end,sum:0,count:0,reach:0}
  })
  const at=new Map()
  list.forEach((l,i)=>at.set(l.name.startsWith('thumb_03')?l.name:owner(l.name),i))
  // Measure each radius on the figure as dressed, so sleeves count. `reach` is
  // the farthest anything goes, hair and hats too, and frames the shadows.
  const p=new T.Vector3(),d=new T.Vector3(),q=new T.Vector3()
  for(const [name,mesh] of Object.entries(parts)){
    if(!mesh.isSkinnedMesh)continue
    const loose=/^(eyes|teeth|lashes|brows|hair|hat|beard|glasses|headphones)/.test(name)
    const {position,skinIndex,skinWeight}=mesh.geometry.attributes,list_=mesh.skeleton.bones
    for(let i=0;i<position.count;i+=2){
      let top=0
      for(let k=1;k<4;k++)if(skinWeight.getComponent(i,k)>skinWeight.getComponent(i,top))top=k
      const key=list_[skinIndex.getComponent(i,top)].name
      const j=at.get(key.startsWith('thumb_03')?key:owner(key))??at.get(near(key))
      if(j===undefined)continue
      const l=list[j]
      p.fromBufferAttribute(position,i);d.subVectors(l.b,l.a)
      const t=T.MathUtils.clamp(q.subVectors(p,l.a).dot(d)/d.lengthSq(),0,1)
      const away=p.distanceTo(q.copy(l.a).addScaledVector(d,t))
      l.reach=Math.max(l.reach,away)
      if(!loose&&skinWeight.getX(i)>=.6){l.sum+=away;l.count++}
    }
  }
  const typical={head:.085,neck_01:.055,spine_03:.12,spine_02:.12,pelvis:.12}
  for(const l of list){
    const limit=typical[l.name]??(l.name.startsWith('thigh')?.075:l.name.startsWith('calf')?.05:/arm/.test(l.name)?.04:/hand|foot/.test(l.name)?.032:.0085)
    l.r=T.MathUtils.clamp(l.count>6?.94*l.sum/l.count:limit,.7*limit,1.5*limit)
  }
  const values=new Float32Array(8*list.length)
  function update(){
    list.forEach((l,i)=>{
      const m=l.bone.matrixWorld
      p.setFromMatrixPosition(m).toArray(values,8*i);values[8*i+3]=l.r
      if(l.far&&!l.name.match(/_02_/))q.setFromMatrixPosition(l.far.matrixWorld)
      else if(l.far)q.copy(l.tip).applyMatrix4(l.far.matrixWorld)
      else q.copy(l.tip).applyMatrix4(m)
      q.toArray(values,8*i+4)
    })
  }
  return {uniform:{value:values},update,list}
}

export const limbFunctions=/* glsl */`
#ifdef H_PERSON
  uniform vec4 hLimbs[2*H_LIMBS];
  varying vec4 hShade;
  // How open the skin is to the room, and which way it leans to find it.
  vec4 hEnclosure(vec3 p,vec3 n){
    float open=1.;
    vec3 lean=vec3(0.);
    for(int i=0;i<H_LIMBS;i++){
      vec4 a=hLimbs[2*i];
      vec3 ab=hLimbs[2*i+1].xyz-a.xyz,q=p+n*a.w*.8-a.xyz;
      vec3 d=a.xyz+ab*clamp(dot(q,ab)/dot(ab,ab),0.,1.)-p;
      float l2=dot(d,d),l=sqrt(l2),c=dot(n,d)/l;
      if(l>9.*a.w||c<=-.1)continue;
      // The limb this skin belongs to lies behind it and drops out here.
      float share=min(1.,a.w*a.w/l2)*clamp((c+.1)/1.1,0.,1.)*smoothstep(.72,1.12,l/a.w);
      open*=1.-.92*share;
      lean-=d/l*share;
    }
    return vec4(lean,open);
  }
#endif
`
