// Who a figure is, as plain JSON that can be saved, shared and edited.
//
// {
//   v:1                 format version
//   id                  preset name, or 'me-…' for one kept on this device
//   name, about         plain text, never markup. `about` is one short line
//
//   body:{              broad build. Every number runs from 0 to 1
//     gender            0 feminine … 1 masculine
//     age               0 is a young adult (about 22), 1 about 80. No children
//     muscle, weight, height, proportions      .5 is average
//     ancestry:{african,asian,caucasian}       shares, normalised when used
//   }
//   shape:{target:0…1}  finer targets of human-shape.mesh, from SHAPES below
//
//   skin:{
//     tone              0xRRGGBB, the lit cheek colour in sRGB
//     complexion        'auto' follows sex, age and ancestry. Otherwise one of
//                       COMPLEXIONS: which photographed skin supplies the
//                       pores, blotches and creases. It never sets the tone
//     freckles, flush   0…1. Flush reddens cheeks, nose, ears and knuckles
//     detail            0…1 strength of pores and lines. .5 is as photographed
//     shine             0…1 from dry to oily. .5 is ordinary
//     stubble           0…1 shadow of shaved hair, in the hair colour
//     lips              0xRRGGBB, or null for the natural lip of this tone
//   }
//   eyes:{colour}       0xRRGGBB, the middle of the iris
//   hair:{colour,grey}  0xRRGGBB and the share of grey strands. The style is
//                       the worn item of kind 'hair'. No such item means bald
//   brows:{colour}      0xRRGGBB, or null to follow the hair
//
//   wear:[{             everything put on, including eyes, teeth and lashes.
//                       A missing top, bottom, eyes or teeth is filled in
//     id                file name public/life/wear-ID.mesh, listed in WEAR
//     tint              0xRRGGBB cloth colour, or null for the cloth as it is.
//                       Recolourable maps are pale and neutral, so the shown
//                       colour is simply map × tint
//     trim              0xRRGGBB second colour where the mesh has one (soles,
//                       ribbing, a shirt under a jacket), or null
//     pattern           'plain', or one of PATTERNS woven in with `trim`
//   }]
//
//   model               only for a figure imported from the visitor's own disk:
//                       the key of its file in IndexedDB. See import.js
// }
//
// Each garment's mesh header says what it is made of: `cloth` is one of
// 'jersey','knit','fleece','twill','denim','wool','leather','canvas','rubber',
// 'metal','plastic','straw', `weave` is metres covered by one unit of its
// texture coordinates (for tiling thread detail). figure.js turns `trim` into
// vertex colours, so a material only has to multiply by `tint`.
//
// Colours are numbers. Unknown fields are dropped by clean(), so a person made
// by a newer or damaged link still loads.

export const VERSION=1
export const COMPLEXIONS=['auto','clear','natural','ruddy','freckled','mature','weathered']
export const PATTERNS=['plain','stripe','check','heather']

// Append only: shared codes store the position in these two lists.
export const SHAPES=`head-scale-horiz-decr head-scale-horiz-incr head-scale-vert-decr head-scale-vert-incr
head-fat-decr head-fat-incr head-oval head-square head-round head-rectangular head-triangular head-invertedtriangular head-diamond
head-scale-depth-decr head-scale-depth-incr head-angle-in head-angle-out head-back-scale-depth-decr head-back-scale-depth-incr
cheek-bones-decr cheek-bones-incr cheek-volume-decr cheek-volume-incr cheek-inner-decr cheek-inner-incr cheek-trans-down cheek-trans-up
forehead-scale-vert-decr forehead-scale-vert-incr forehead-trans-backward forehead-trans-forward forehead-temple-decr forehead-temple-incr forehead-nubian-decr forehead-nubian-incr
eye-scale-decr eye-scale-incr eye-trans-in eye-trans-out eye-trans-down eye-trans-up eye-corner1-down eye-corner1-up eye-corner2-down eye-corner2-up
eye-epicanthus-in eye-epicanthus-out eye-eyefold-down eye-eyefold-up eye-eyefold-angle-down eye-eyefold-angle-up eye-eyefold-concave eye-eyefold-convex
eye-height1-decr eye-height1-incr eye-height2-decr eye-height2-incr eye-height3-decr eye-height3-incr eye-push1-in eye-push1-out eye-push2-in eye-push2-out
eye-bag-decr eye-bag-incr eye-bag-in eye-bag-out eye-bag-height-decr eye-bag-height-incr
eyebrows-trans-down eyebrows-trans-up eyebrows-angle-down eyebrows-angle-up eyebrows-trans-backward eyebrows-trans-forward
nose-scale-vert-decr nose-scale-vert-incr nose-scale-horiz-decr nose-scale-horiz-incr nose-scale-depth-decr nose-scale-depth-incr
nose-hump-decr nose-hump-incr nose-curve-concave nose-curve-convex nose-greek-decr nose-greek-incr nose-volume-decr nose-volume-incr
nose-width1-decr nose-width1-incr nose-width2-decr nose-width2-incr nose-width3-decr nose-width3-incr
nose-point-down nose-point-up nose-point-width-decr nose-point-width-incr nose-base-down nose-base-up nose-septumangle-decr nose-septumangle-incr
nose-flaring-decr nose-flaring-incr nose-nostrils-width-decr nose-nostrils-width-incr nose-nostrils-angle-down nose-nostrils-angle-up
nose-trans-down nose-trans-up nose-compression-compress nose-compression-uncompress
mouth-scale-horiz-decr mouth-scale-horiz-incr mouth-scale-vert-decr mouth-scale-vert-incr mouth-scale-depth-decr mouth-scale-depth-incr
mouth-trans-down mouth-trans-up mouth-trans-backward mouth-trans-forward mouth-angles-down mouth-angles-up
mouth-upperlip-volume-decr mouth-upperlip-volume-incr mouth-upperlip-height-decr mouth-upperlip-height-incr mouth-upperlip-width-decr mouth-upperlip-width-incr
mouth-lowerlip-volume-decr mouth-lowerlip-volume-incr mouth-lowerlip-height-decr mouth-lowerlip-height-incr mouth-lowerlip-width-decr mouth-lowerlip-width-incr
mouth-cupidsbow-decr mouth-cupidsbow-incr mouth-philtrum-volume-decr mouth-philtrum-volume-incr mouth-laugh-lines-in mouth-laugh-lines-out mouth-dimples-in mouth-dimples-out
chin-bones-decr chin-bones-incr chin-width-decr chin-width-incr chin-height-decr chin-height-incr chin-prominent-decr chin-prominent-incr
chin-jaw-drop-decr chin-jaw-drop-incr chin-cleft-decr chin-cleft-incr chin-prognathism-decr chin-prognathism-incr chin-triangle neck-double-decr neck-double-incr
ear-scale-decr ear-scale-incr ear-wing-decr ear-wing-incr ear-lobe-decr ear-lobe-incr ear-rot-backward ear-rot-forward ear-trans-down ear-trans-up ear-scale-vert-decr ear-scale-vert-incr
neck-scale-horiz-decr neck-scale-horiz-incr neck-scale-vert-decr neck-scale-vert-incr neck-scale-depth-decr neck-scale-depth-incr
measure-shoulder-dist-decr measure-shoulder-dist-incr measure-waist-circ-decr measure-waist-circ-incr measure-hips-circ-decr measure-hips-circ-incr
torso-vshape-decr torso-vshape-incr stomach-tone-decr stomach-tone-incr upperlegs-height-decr upperlegs-height-incr lowerlegs-height-decr lowerlegs-height-incr
measure-upperarm-circ-decr measure-upperarm-circ-incr measure-thigh-circ-decr measure-thigh-circ-incr hand-scale-decr hand-scale-incr hand-fingers-length-decr hand-fingers-length-incr`.split(/\s+/)
const shapeAt=new Map(SHAPES.map((name,i)=>[name,i]))

// What can be worn, by slot. Append only, for the same reason.
export const WEAR=Object.entries({
  eyes:'eyes',teeth:'teeth',lashes:'lashes-01 lashes-02',
  brows:'brows-01 brows-02 brows-03 brows-04 brows-05 brows-06',
  hair:`hair-buzz hair-crop-01 hair-short-01 hair-short-02 hair-short-03 hair-short-04 hair-curls hair-afro
    hair-bob-01 hair-bob-02 hair-long-01 hair-long-03 hair-ponytail-01 hair-bun-01 hair-braid-01 hair-braids-02 hair-braid-03`,
  beard:'beard-short beard-full beard-chin moustache',hat:'cap beanie',glasses:'glasses-01 glasses-02',headphones:'headphones',
  outfit:'dungarees suit suit-fit',top:'tee tee-fit longsleeve polo shirt shirt-fit sweater hoodie jacket',
  bottom:'jeans jeans-slim chinos joggers leggings shorts',shoes:'sneakers trainers boots derby'
}).flatMap(([slot,ids])=>ids.split(/\s+/).map(id=>[id,slot]))
const wearAt=new Map(WEAR.map(([id],i)=>[id,i]))
export const slotOf=id=>WEAR[wearAt.get(id)]?.[1]??null
// Drawing order, and the slots nobody can take off.
export const SLOTS=['eyes','teeth','lashes','brows','beard','hair','hat','glasses','headphones','outfit','top','bottom','shoes']
const always={eyes:'eyes',teeth:'teeth'}
const modest={top:body=>body.gender<.5?'tee-fit':'tee',bottom:body=>body.gender<.5?'jeans-slim':'jeans'}

const number=(x,low,high,fallback)=>typeof x==='number'&&Number.isFinite(x)?Math.min(high,Math.max(low,x)):fallback
const unit=(x,fallback)=>number(x,0,1,fallback)
const colour=(x,fallback)=>typeof x==='number'&&Number.isInteger(x)&&x>=0&&x<=0xffffff?x:fallback
const maybe=x=>colour(x,null)
const object=x=>x&&typeof x==='object'&&!Array.isArray(x)?x:{}
// Names are shown as text only. Control and direction marks still have no use.
export const plain=(x,most,fallback='')=>typeof x==='string'
  ?[...x.normalize('NFC').replace(/[\p{C}\p{Zl}\p{Zp}]/gu,' ').replace(/\s+/g,' ').trim()].slice(0,most).join('').trim()||fallback:fallback
const ident=x=>typeof x==='string'&&/^[a-z0-9][a-z0-9-]{0,39}$/.test(x)?x:null

// A safe, complete copy of whatever was given. Never throws.
export function clean(raw){
  const s=object(raw),b=object(s.body),a=object(b.ancestry),k=object(s.skin),e=object(s.eyes),h=object(s.hair),w=object(s.brows)
  const race={african:unit(a.african,1/3),asian:unit(a.asian,1/3),caucasian:unit(a.caucasian,1/3)}
  const total=race.african+race.asian+race.caucasian
  if(total<1e-3)race.african=race.asian=race.caucasian=1/3
  // Shares that already make a whole stay as they are, so cleaning twice changes nothing.
  else if(Math.abs(total-1)>1e-6)for(const r in race)race[r]/=total
  const body={gender:unit(b.gender,.5),age:unit(b.age,.05),muscle:unit(b.muscle,.5),weight:unit(b.weight,.5),
    height:unit(b.height,.5),proportions:unit(b.proportions,.6),ancestry:race}
  const shape={}
  for(const [name,value] of Object.entries(object(s.shape)).slice(0,400)){
    const v=unit(value,0)
    if(v>.004&&shapeAt.has(name))shape[name]=v
  }
  const worn=new Map()
  for(const item of Array.isArray(s.wear)?s.wear.slice(0,40):[]){
    const id=object(item).id,slot=slotOf(id)
    if(!slot)continue
    worn.set(slot,{id,tint:maybe(item.tint),trim:maybe(item.trim),pattern:PATTERNS.includes(item.pattern)?item.pattern:'plain'})
  }
  const add=id=>worn.set(slotOf(id),{id,tint:null,trim:null,pattern:'plain'})
  for(const slot in always)if(!worn.has(slot))add(always[slot])
  // An outfit is both halves. Nobody goes out half dressed.
  if(worn.has('outfit')){worn.delete('top');worn.delete('bottom')}
  else if(!worn.has('top')||!worn.has('bottom')){
    if(!worn.has('top'))add(modest.top(body))
    if(!worn.has('bottom'))add(modest.bottom(body))
  }
  const out={v:VERSION,id:ident(s.id)??'me-new',name:plain(s.name,24,'Someone'),about:plain(s.about,80),body,shape,
    skin:{tone:colour(k.tone,0xc68e6e),complexion:COMPLEXIONS.includes(k.complexion)?k.complexion:'auto',
      freckles:unit(k.freckles,0),flush:unit(k.flush,.3),detail:unit(k.detail,.5),shine:unit(k.shine,.5),stubble:unit(k.stubble,0),lips:maybe(k.lips)},
    eyes:{colour:colour(e.colour,0x5a3a22)},
    hair:{colour:colour(h.colour,0x2a1c14),grey:unit(h.grey,0)},
    brows:{colour:maybe(w.colour)},
    wear:SLOTS.filter(slot=>worn.has(slot)).map(slot=>worn.get(slot))}
  const model=ident(s.model)
  if(model)out.model=model
  return out
}

// Eight people to start from. The first one is who a new visitor is.
// Each entry of `wear` is [id, tint, trim, pattern].
const face=[['eyes'],['teeth']]
const person=(id,name,about,body,shape,skin,eyes,hair,wear,brows)=>clean({id,name,about,body,shape,skin,eyes:{colour:eyes},
  hair:{colour:hair[0],grey:hair[1]??0},brows:{colour:brows??null},wear:[...face,...wear].map(([id,tint,trim,pattern])=>({id,tint,trim,pattern}))})
export const presets=[
  person('maya','Maya','Graduate student, always between two libraries',
    {gender:.06,age:.07,muscle:.48,weight:.47,height:.6305,proportions:.5,ancestry:{african:.12,asian:.42,caucasian:.46}},
    {'head-oval':.6,'head-scale-horiz-decr':.45,'cheek-bones-incr':.35,'cheek-volume-decr':.15,'eye-scale-incr':.45,'eye-corner2-up':.3,'nose-scale-horiz-decr':.45,'nose-point-width-decr':.3,'nose-hump-incr':.1,
      'mouth-upperlip-volume-incr':.35,'mouth-lowerlip-volume-incr':.35,'chin-width-decr':.45,'chin-bones-decr':.35,'chin-prominent-incr':.1,'measure-shoulder-dist-decr':.45,'mouth-angles-up':.3,'eyebrows-angle-up':.3},
    {tone:0xb67f5c,freckles:.12,flush:.3},0x4a2c18,[0x4b3222],
    [['lashes-01'],['brows-01'],['hair-long-03'],['longsleeve',0x7a3b36],['jeans-slim',0x4c6280],['sneakers',0xeeebe2]]),
  person('theo','Theo','Runs late, runs marathons',
    {gender:.96,age:.05,muscle:.56,weight:.42,height:.6132,proportions:.5,ancestry:{african:.02,asian:.05,caucasian:.93}},
    {'head-rectangular':.4,'head-scale-horiz-decr':.2,'nose-scale-vert-incr':.25,'nose-curve-convex':.15,'nose-width2-decr':.2,'chin-prominent-incr':.25,'chin-width-decr':.1,
      'cheek-bones-incr':.2,'cheek-volume-decr':.3,'eyebrows-angle-up':.1,'mouth-upperlip-volume-decr':.2,'ear-wing-incr':.2,'measure-shoulder-dist-decr':.15,'neck-scale-horiz-decr':.15},
    {tone:0xd8a688,complexion:'freckled',freckles:.6,flush:.45,stubble:.25},0x5f7f8c,[0x7a4322],
    [['lashes-01'],['brows-04'],['hair-curls'],['hoodie',0x5f7466],['jeans',0x3d4d66],['trainers',0xd9dcde,0x3f5f7c]]),
  person('amara','Amara','Architect with an opinion on every doorway',
    {gender:.08,age:.17,muscle:.52,weight:.5,height:.5436,proportions:.52,ancestry:{african:.94,asian:.02,caucasian:.04}},
    {'head-diamond':.35,'cheek-bones-incr':.5,'eye-scale-incr':.2,'nose-width3-incr':.15,'nose-point-width-incr':.1,'mouth-upperlip-volume-incr':.45,'mouth-lowerlip-volume-incr':.4,
      'chin-width-decr':.25,'chin-height-decr':.1,'neck-scale-vert-incr':.3,'forehead-scale-vert-incr':.2,'measure-shoulder-dist-decr':.35},
    {tone:0x7b4c33,flush:.2,shine:.55},0x2c190f,[0x120d0b],
    [['lashes-02'],['brows-05'],['hair-afro'],['shirt-fit',0xd9a441],['chinos',0x2f3a45],['boots',0x5b3a28]]),
  person('jun','Jun','Plays bass, collects fountain pens',
    {gender:.97,age:.20,muscle:.52,weight:.44,height:.6745,proportions:.5,ancestry:{african:.02,asian:.94,caucasian:.04}},
    {'head-rectangular':.35,'head-scale-horiz-decr':.2,'cheek-bones-incr':.45,'cheek-volume-decr':.45,'eye-epicanthus-in':.2,'eye-eyefold-down':.2,'nose-scale-vert-incr':.15,'mouth-lowerlip-volume-incr':.1,
      'chin-height-incr':.2,'chin-bones-incr':.25,'eyebrows-angle-up':.2,'measure-shoulder-dist-decr':.15},
    {tone:0xcc9a72,flush:.3,stubble:.35},0x33200f,[0x15100e],
    [['lashes-01'],['brows-01'],['hair-crop-01'],['glasses-02',0x3a3a3c],['jacket',0x3b4657,0xe6e2d6],['chinos',0x8d7a5f],['derby',0x3a2a22]]),
  person('rosa','Rosa','Has taught here longer than the lift has worked',
    {gender:.03,age:.5,muscle:.45,weight:.66,height:.4381,proportions:.45,ancestry:{african:.18,asian:.30,caucasian:.52}},
    {'head-round':.45,'cheek-volume-incr':.35,'nose-width1-incr':.2,'nose-hump-incr':.25,'mouth-angles-up':.35,'mouth-laugh-lines-in':.3,'eyebrows-angle-up':.3,'chin-height-decr':.1,'eye-bag-incr':.25,'eye-corner2-down':.2,
      'neck-double-incr':.2,'measure-shoulder-dist-decr':.35},
    {tone:0xc48d68,complexion:'mature',freckles:.1,flush:.4},0x4c3119,[0x7a6f66],
    [['lashes-01'],['brows-05'],['hair-braid-03'],['sweater',0x4d6b66],['jeans',0x2c3444],['derby',0x5a2f28]]),
  person('ike','Ike','Night-shift nurse, morning person anyway',
    {gender:1,age:.25,muscle:.66,weight:.60,height:.4203,proportions:.5,ancestry:{african:.96,asian:.0,caucasian:.04}},
    {'head-square':.4,'head-fat-incr':.1,'cheek-bones-incr':.2,'nose-scale-horiz-incr':.15,'nose-flaring-incr':.15,'mouth-lowerlip-volume-incr':.3,'chin-width-incr':.2,'chin-bones-incr':.25,'eyebrows-trans-down':.2,
      'forehead-nubian-incr':.1,'ear-scale-decr':.15,'neck-scale-horiz-incr':.1},
    {tone:0x5f3a27,flush:.15,shine:.55},0x26160d,[0x100c0a],
    [['lashes-01'],['brows-01'],['hair-buzz'],['beard-short'],['polo',0x8c2f39],['jeans',0x272d38],['sneakers',0xf1eee6]]),
  person('walter','Walter','Retired, not that you could tell',
    {gender:.98,age:.80,muscle:.42,weight:.55,height:.4902,proportions:.45,ancestry:{african:.0,asian:.04,caucasian:.96}},
    {'head-rectangular':.3,'nose-scale-vert-incr':.3,'nose-volume-incr':.2,'nose-point-down':.2,'ear-scale-incr':.35,'ear-lobe-incr':.3,'eyebrows-trans-down':.2,'eye-bag-incr':.4,'mouth-upperlip-volume-decr':.35,
      'mouth-laugh-lines-in':.35,'chin-prominent-incr':.15,'measure-shoulder-dist-decr':.2},
    {tone:0xd9a98d,complexion:'weathered',freckles:.2,flush:.5},0x6f8a94,[0x4a3b30,.92],
    [['lashes-01'],['brows-04'],['hair-short-04'],['beard-full'],['glasses-01',0x4a2e1e],['shirt',0x9fb3c4,null,'check'],['chinos',0x5a5140],['boots',0x4a3022]]),
  person('linh','Linh','Fixes bikes and other people\u2019s code',
    {gender:.04,age:.19,muscle:.5,weight:.42,height:.6276,proportions:.5,ancestry:{african:.02,asian:.95,caucasian:.03}},
    {'head-oval':.5,'head-scale-horiz-decr':.6,'cheek-bones-incr':.4,'cheek-volume-decr':.45,'eye-scale-incr':.35,'eye-epicanthus-in':.2,'eye-corner2-up':.2,'eyebrows-angle-up':.4,'eyebrows-trans-up':.15,'nose-scale-horiz-decr':.3,'mouth-upperlip-volume-incr':.15,'mouth-angles-up':.25,
      'chin-width-decr':.45,'chin-bones-decr':.4,'chin-prominent-incr':.15,'measure-shoulder-dist-decr':.4},
    {tone:0xd6a582,flush:.4},0x3a2413,[0x1d1512],
    [['lashes-02'],['brows-01'],['hair-braids-02'],['cap',0x2f3a4c],['dungarees',0x55708f,0xefe9dd],['trainers',0xe9e6df,0xb5563d]])
]
