import {MathUtils} from 'three'
import {group} from '../kit.js'
import {createFigure} from '../people/figure.js'
import {createSeated,ready} from '../people/motion/index.js'
import {headgear} from './headgear.js'
import {notebook} from './book.js'

// The student who reads at the table. The same kind of person as the visitor,
// in the same light, with a cap, headphones and an open notebook.
export const reader={id:'reader',name:'The reader',
  body:{gender:.96,age:.07,muscle:.46,weight:.44,height:.47,proportions:.62,ancestry:{african:.12,asian:.58,caucasian:.30}},
  shape:{'head-oval':.4,'nose-scale-depth-decr':.2,'cheek-bones-incr':.25,'chin-width-decr':.2,'mouth-scale-horiz-decr':.15,'eyebrows-trans-up':.2},
  skin:{tone:0xb58260,complexion:'natural',freckles:.08,flush:.34,detail:.5,shine:.45,stubble:.16,lips:null},
  eyes:{colour:0x3f2816},hair:{colour:0x17110d,grey:0},brows:{colour:null},
  wear:[{id:'eyes'},{id:'teeth'},{id:'lashes-01'},{id:'brows-01'},{id:'hair-short-04'},
    {id:'hoodie',tint:0x242a3a},{id:'jeans',tint:0x5b6470,whole:true},{id:'sneakers',tint:0x20242c}]}
export const seat={x:0,y:.4575,z:-.042,front:.18},desk={y:.76,edge:.197}

const smooth=MathUtils.smoothstep
// Sitting down pulls a long hem up out of the way. Left as it hangs on somebody
// standing, it would lie between the jeans and the chair like a cushion.
// The back of it stays with the hips, or the raised thighs would push it out
// through the chair.
function rideUp({parts,rest,bones}){
  const {position:a,skinIndex:s,skinWeight:w}=parts.top.geometry.attributes,high=rest.pelvis.y+.10,hem=rest.pelvis.y-.03
  const names=parts.top.skeleton.bones,hip=names.indexOf(bones.pelvis)
  for(let i=0;i<a.count;i++){
    if(a.getY(i)>high||a.getZ(i)>rest.pelvis.z+.03)continue
    for(let k=0;k<4;k++)if(w.getComponent(i,k)&&names[s.getComponent(i,k)].name.startsWith('thigh'))s.setComponent(i,k,hip)
  }
  let low=high
  for(let i=0;i<a.count;i++)if(Math.abs(a.getX(i))<.24)low=Math.min(low,a.getY(i))
  const k=(high-hem)/(high-low)
  for(let i=0;i<a.count;i++){
    const y=a.getY(i)
    if(y<high&&Math.abs(a.getX(i))<.24)a.setY(i,high-(high-y)*Math.min(1,k))
  }
  // The back of the chair, which curves, presses the loose cloth flat.
  for(const [part,room] of [['body',.026],['bottom',.012],['top',0]]){
    const p=parts[part]?.geometry.attributes.position
    if(!p)continue
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),y=p.getY(i)-rest.pelvis.y,slack=.8*x*x-.073+room-p.getZ(i)
      if(slack>0&&Math.abs(x)<.24)p.setZ(i,p.getZ(i)+.92*slack*smooth(y,-.04,.05)*(1-smooth(y,.26,.40)))
    }
  }
}

export async function student(parent){
  const [figure]=await Promise.all([createFigure(reader),ready()])
  rideUp(figure)
  const g=group(parent,'Reader at the north chair',1.351,0,2.449,-.008)
  const {root}=figure
  root.name='Reader';g.add(root)
  headgear(figure)
  const book=notebook(root)
  // Things worn and held are part of the figure: they share its shade. Their
  // finishes belong to the room, so they get copies of their own.
  const copies=new Map()
  root.traverse(m=>{
    if(!m.isMesh||m.isSkinnedMesh)return
    if(!copies.has(m.material)){
      const copy=m.material.clone()
      copy.userData={...m.material.userData,person:'cloth'}
      copies.set(m.material,copy)
    }
    m.material=copies.get(m.material);m.userData.casts=true
  })
  root.userData.figure.desk=desk.y
  const seated=createSeated(figure,{seat,desk,book})
  const update=(time,eye)=>seated.update(time,eye)
  return Object.assign(update,{root:g,figure,seated,
    greet:()=>seated.greet(),
    react:point=>seated.react(point),
    reset:()=>seated.reset()})
}
