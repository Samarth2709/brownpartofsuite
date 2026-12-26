import {clean,slotOf} from '../spec.js'
import {faceGroups,faceShapes,tones,hairColours,eyeColours,second} from '../catalog.js'

// Somebody new who could plausibly live next door. Colours of skin, eyes and
// hair go together, clothes come from small sets that match, and faces stay
// close to ordinary: a few features are marked, the rest barely differ.
const people=[
  // share, ancestry, tones, hair colours, eye colours, names (f, m)
  [.3,{african:.02,asian:.06,caucasian:.92},[0,1,1,2,3],[1,2,3,3,4,5,6,7],[1,2,3,4,5,6,7],'Clara Ines Freya Alice Nora Greta Lucy Elena','Oscar Felix Hugo Emil Leo Tomas Anton Owen'],
  [.2,{african:.94,asian:.02,caucasian:.04},[7,8,8,9,9,10,11],[0,0,0,1],[0,0,1],'Zuri Naomi Ada Imani Thandi Abena Simone Nia','Kofi Malik Tunde Elijah Kwame Samuel Jabari Marcus'],
  [.2,{african:.02,asian:.94,caucasian:.04},[1,2,3,3,4,5],[0,0,0,1,1],[0,0,1],'Mei Yuna Hana Sora Lan Akari Jia Min','Kenji Wei Minh Tao Hiro Joon Bao Ren'],
  [.16,{african:.1,asian:.42,caucasian:.48},[3,4,5,6,7],[0,0,1,1,2],[0,1,1,2,3],'Priya Anika Leila Yasmin Meera Farah Noor Asha','Arjun Rohan Omar Samir Karim Vikram Darius Nikhil'],
  [.14,{african:.3,asian:.26,caucasian:.44},[3,4,5,6,7],[0,1,1,2,3],[0,1,1,2,3],'Lucia Camila Marisol Ana Talia Dani Paz Vera','Mateo Diego Rafael Andre Luis Nico Javier Milo']
]
const sets=[
  // top, bottom and shoe colours that sit well together
  [0xf1eee6,0x4c6280,0xf1eee6],[0x2f3a4c,0xa08a6a,0x4a3022],[0x8c2f39,0x272d38,0x2a2320],[0x3f5a4c,0x5a5140,0x6b4128],[0xd9a441,0x2f3a4c,0x5b3a28],
  [0x8fa9bf,0x3a3a40,0xf1eee6],[0xd8cfbd,0x4d3f33,0x4a3022],[0x6d7276,0x2c3444,0xd9dcde],[0xb8603c,0x3d4d66,0x4a3022],[0x7a3b56,0x2b2b2d,0x2a2320],
  [0x2b2b2d,0x6d7276,0xf1eee6],[0x7d8c62,0x4c6280,0xc9b99c],[0xd99a9e,0x4c6280,0xf1eee6],[0x4d6b66,0xa08a6a,0x6b4128],[0x4c6280,0xd8cfbd,0x9a6a3f]
]
const styles={
  long:['hair-bob-01','hair-bob-02','hair-long-01','hair-long-03','hair-ponytail-01','hair-braid-01','hair-braids-02','hair-braid-03'],
  short:['hair-crop-01','hair-short-01','hair-short-02','hair-short-03','hair-short-04'],
  coily:['hair-afro','hair-curls','hair-buzz','hair-bun-01','hair-braids-02']
}

export function randomise(rng=Math.random){
  const pick=list=>list[Math.min(list.length-1,Math.floor(rng()*list.length))]
  // Around the middle, with the ends rare.
  const near=(mid,spread)=>Math.min(1,Math.max(0,mid+spread*(rng()+rng()+rng()-1.5)))
  let r=rng(),kind=people[people.length-1]
  for(const p of people){if((r-=p[0])<0){kind=p;break}}
  const [,ancestry,toneAt,hairAt,eyeAt,women,men]=kind
  // Most people are clearly one or the other, some are in between.
  const man=rng()<.5,gender=rng()<.12?near(.5,.25):man?near(.94,.08):near(.06,.08)
  // Many are students. A few are much older.
  const age=rng()<.62?.02+.14*rng():rng()<.6?.18+.3*rng():.5+.38*rng()
  const shape={},form=pick(faceShapes.slice(1))[0]
  shape[form]=.2+.3*rng()
  for(const [,list] of faceGroups)for(const s of list){
    const v=(rng()+rng()+rng()-1.5)*(rng()<.22?.62:.26)
    if(Math.abs(v)>.03)shape[v>0?s.above:s.below]=Math.abs(v)
  }
  // Everyone at ease: the sternest settings read as anger on a still face.
  delete shape['eyebrows-angle-down'];delete shape['mouth-angles-down']
  shape['eyebrows-angle-up']=.2+.2*rng()
  if(ancestry.asian>.8)shape['eye-epicanthus-in']=.15+.15*rng()
  if(!man)Object.assign(shape,{'measure-shoulder-dist-decr':.3+.15*rng(),'head-scale-horiz-decr':.2+.3*rng(),'chin-bones-decr':.15+.25*rng(),'eye-scale-incr':.1+.3*rng()})
  for(const k of ['head-scale-horiz-incr','chin-bones-incr','eye-scale-decr'])if(!man)delete shape[k]
  const tone=tones[pick(toneAt)][0],grey=age>.42?Math.min(1,(age-.36)*1.5*(.6+.8*rng())):0
  const colour=hairColours[rng()<.04?pick([10,11]):pick(hairAt)][0]
  const coily=ancestry.african>.8
  const hair=gender>.6?(rng()<.09?null:pick(coily?['hair-buzz','hair-curls','hair-buzz','hair-afro']:[...styles.short,'hair-curls','hair-buzz']))
    :pick(coily?styles.coily:gender>.35?[...styles.short,...styles.long]:rng()<.16?styles.short:styles.long)
  const [a,b,c]=pick(sets),wear=[{id:'eyes'},{id:'teeth'},{id:pick(['lashes-01',man?'lashes-01':'lashes-02'])},
    {id:man?pick(['brows-01','brows-04']):pick(['brows-01','brows-02','brows-05','brows-06'])}]
  const add=(id,tint=null,trim=null,pattern='plain')=>wear.push({id,tint,trim,pattern})
  if(hair)add(hair)
  if(gender>.7&&rng()<.42)add(pick(['beard-short','beard-short','beard-full','beard-chin','moustache']))
  const fitted=gender<.5
  if(rng()<.09)add('dungarees',pick([0x4c6280,0x55708f,0x5a5140]),pick([0xefe9dd,0xb8603c,0x2f3a4c]))
  else if(rng()<.05)add(fitted?'suit-fit':'suit',pick([0x2f3a4c,0x3a3a40,0x5a5046]),0xf1eee6)
  else{
    const top=pick(fitted?['tee-fit','longsleeve','shirt-fit','sweater','hoodie','jacket','tee-fit','sweater']:['tee','longsleeve','polo','shirt','sweater','hoodie','jacket','tee'])
    const pattern=/shirt/.test(top)&&rng()<.4?'check':/tee|sleeve/.test(top)&&rng()<.22?'stripe':/sweater|hoodie/.test(top)&&rng()<.3?'heather':'plain'
    add(top,a,second[top]||pattern!=='plain'?0xefe9dd:null,pattern)
    const bottom=pick(fitted?['jeans-slim','jeans','chinos','leggings','jeans-slim']:['jeans','chinos','joggers','jeans','shorts'])
    add(bottom,/jeans/.test(bottom)?pick([0x4c6280,0x3d4d66,0x2c3444,0x272d38]):b)
  }
  const shoes=pick(['sneakers','trainers','boots','derby','sneakers'])
  add(shoes,/sneak|train/.test(shoes)?pick([0xf1eee6,0xd9dcde,c]):pick([0x4a3022,0x2a2320,0x5a2f28,0x6b4128]))
  if(rng()<.2)add(pick(['glasses-01','glasses-02']),pick([0x1d1b1a,0x4a2e1e,0x3a3a3c]))
  if(rng()<.1)add(pick(['cap','beanie']),pick([0x2f3a4c,0x8c2f39,0x3f5a4c,0x2b2b2d]))
  else if(rng()<.07)add('headphones',pick([0xe4e2dc,0x2b2b2d]))
  return clean({id:'me-new',name:pick((gender>.5?men:women).split(' ')),
    body:{gender,age,muscle:near(.5,.22),weight:near(.48,.26),height:near(man?.5:.52,.3),proportions:near(.5,.12),ancestry},
    shape,skin:{tone,complexion:'auto',freckles:tone>0xc00000&&rng()<.3?.2+.6*rng():0,flush:.2+.3*rng(),detail:.5,shine:.45+.15*rng(),stubble:gender>.7&&rng()<.5?.15+.3*rng():0},
    eyes:{colour:eyeColours[pick(eyeAt)][0]},hair:{colour,grey},brows:{},
    wear:wear.filter(w=>slotOf(w.id))})
}
