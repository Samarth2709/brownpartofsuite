// What the editor offers, in words people use. The numbers behind each slider
// are pairs of face and body targets from spec.js.

// [label, low end, high end, target below the middle, target above it]
const pair=(label,low,high,a,b)=>({label,low,high,below:a,above:b})
const both=(label,low,high,name)=>pair(label,low,high,name+'-decr',name+'-incr')
const part=(label,low,high,path,frame)=>({label,low,high,path,frame})

export const bodySliders=[
  part('Presentation','Feminine','Masculine','body.gender'),
  part('Height','Shorter','Taller','body.height'),
  part('Weight','Lighter','Heavier','body.weight'),
  part('Muscle','Softer','Stronger','body.muscle'),
  part('Age','Twenties','Eighties','body.age'),
  part('Proportions','Compact','Long-limbed','body.proportions')
]
export const figureSliders=[
  both('Shoulders','Narrow','Broad','measure-shoulder-dist'),
  both('Waist','Slim','Full','measure-waist-circ'),
  both('Hips','Slim','Full','measure-hips-circ'),
  both('Leg length','Short','Long','upperlegs-height')
]
export const origins=[['caucasian','European'],['african','African'],['asian','Asian']]
export const faceShapes=[[null,'Balanced'],['head-oval','Oval'],['head-round','Round'],['head-square','Square'],['head-rectangular','Long'],['head-diamond','Diamond'],['head-triangular','Pear'],['head-invertedtriangular','Heart']]
export const faceGroups=[
  ['Shape',[both('Face width','Narrow','Wide','head-scale-horiz'),both('Fullness','Lean','Full','head-fat'),both('Cheekbones','Flat','High','cheek-bones'),both('Cheeks','Hollow','Round','cheek-volume')]],
  ['Eyes',[both('Size','Small','Large','eye-scale'),pair('Spacing','Close','Wide','eye-trans-in','eye-trans-out'),pair('Tilt','Down','Up','eye-corner2-down','eye-corner2-up'),
    pair('Eyelid','Open','Hooded','eye-eyefold-up','eye-eyefold-down'),pair('Brow height','Low','High','eyebrows-trans-down','eyebrows-trans-up'),pair('Brow angle','Stern','Soft','eyebrows-angle-down','eyebrows-angle-up')]],
  ['Nose',[both('Length','Short','Long','nose-scale-vert'),both('Width','Narrow','Wide','nose-scale-horiz'),both('Bridge','Scooped','Arched','nose-hump'),pair('Tip','Down','Up','nose-point-down','nose-point-up'),both('Nostrils','Slim','Flared','nose-flaring')]],
  ['Mouth',[both('Width','Narrow','Wide','mouth-scale-horiz'),both('Upper lip','Thin','Full','mouth-upperlip-volume'),both('Lower lip','Thin','Full','mouth-lowerlip-volume'),pair('Corners','Down','Up','mouth-angles-down','mouth-angles-up')]],
  ['Jaw',[both('Jaw','Slim','Strong','chin-bones'),both('Chin width','Narrow','Broad','chin-width'),both('Chin length','Short','Long','chin-height'),both('Chin forward','Soft','Prominent','chin-prominent')]],
  ['Ears',[both('Size','Small','Large','ear-scale'),both('Angle','Close','Out','ear-wing')]]
]

const colours=text=>text.trim().split('\n').map(l=>{const [hex,...name]=l.trim().split(' ');return [parseInt(hex,16),name.join(' ')]})
export const tones=colours(`f0cdb4 Porcelain
  e6bb9c Fair
  dcae92 Rose
  d6a582 Sand
  c99474 Honey
  c28a63 Golden
  b67f5c Olive
  a26c49 Tan
  8a5a3e Umber
  7b4c33 Chestnut
  5f3a27 Cocoa
  452a1e Ebony`)
export const complexions=[['auto','Matched'],['clear','Clear'],['natural','Natural'],['ruddy','Ruddy'],['freckled','Freckled'],['mature','Mature'],['weathered','Weathered']]
export const skinSliders=[part('Freckles','None','Many','skin.freckles'),part('Flush','Pale','Rosy','skin.flush'),part('Pores and lines','Smooth','Marked','skin.detail'),part('Shine','Dry','Dewy','skin.shine')]
export const lipColours=[[null,'Natural'],...colours(`b5655c Rose
  9c4148 Berry
  a83a34 Red
  8a5548 Nude`)]
export const eyeColours=colours(`2c190f Dark brown
  4a2c18 Brown
  7a5230 Amber
  6d6a3c Hazel
  5d7553 Green
  5f7f8c Blue
  7f97a3 Pale blue
  6f747a Grey`)
export const hairColours=colours(`120d0b Black
  2a1c14 Dark brown
  4b3222 Brown
  7a5232 Chestnut
  7a4322 Auburn
  a5552c Copper
  b48a55 Dark blonde
  d9b97f Blonde
  8d8a86 Grey
  dcd9d2 White
  5a3f7d Violet
  2f6670 Teal`)
export const cloths=colours(`f1eee6 White
  d8cfbd Oat
  a08a6a Sand
  6b5a45 Khaki
  2b2b2d Black
  6d7276 Grey
  2f3a4c Navy
  4c6280 Blue
  8fa9bf Sky
  3f5a4c Forest
  7d8c62 Olive
  d9a441 Mustard
  b8603c Rust
  8c2f39 Red
  7a3b56 Plum
  d99a9e Pink`)
export const leathers=colours(`2a2320 Black
  4a3022 Dark brown
  6b4128 Brown
  9a6a3f Tan
  5a2f28 Oxblood
  c9b99c Stone`)
export const frames=colours(`1d1b1a Black
  4a2e1e Tortoise
  3a3a3c Graphite
  b79b62 Gold
  a9adb0 Silver
  8c2f39 Red
  3f5a7c Blue`)

// Everything to wear, by slot: [id, name]. null takes the thing off.
export const wardrobe={
  hair:[[null,'Shaved'],['hair-buzz','Buzz cut'],['hair-crop-01','Swept up'],['hair-short-01','Short'],['hair-short-02','Mop'],['hair-short-03','Side fringe'],['hair-short-04','Swept back'],
    ['hair-curls','Curls'],['hair-afro','Afro'],['hair-bob-01','Long-fringe bob'],['hair-bob-02','Bob'],['hair-long-01','Long, tucked back'],['hair-long-03','Long, loose'],
    ['hair-ponytail-01','Ponytail'],['hair-bun-01','Bun'],['hair-braid-01','Low braid'],['hair-braids-02','Two braids'],['hair-braid-03','French braid']],
  brows:[['brows-01','Straight'],['brows-02','Arched'],['brows-03','Light'],['brows-04','Heavy'],['brows-05','Tapered'],['brows-06','Fine']],
  lashes:[['lashes-01','Natural'],['lashes-02','Long']],
  beard:[[null,'None'],['moustache','Moustache'],['beard-chin','Goatee'],['beard-short','Short beard'],['beard-full','Full beard']],
  outfit:[[null,'Separates'],['dungarees','Dungarees'],['suit','Suit'],['suit-fit','Fitted suit']],
  top:[['tee','T-shirt'],['tee-fit','Fitted tee'],['longsleeve','Long sleeve'],['polo','Polo'],['shirt','Shirt'],['shirt-fit','Fitted shirt'],['sweater','Sweater'],['hoodie','Hoodie'],['jacket','Jacket']],
  bottom:[['jeans','Jeans'],['jeans-slim','Slim jeans'],['chinos','Chinos'],['joggers','Joggers'],['leggings','Leggings'],['shorts','Shorts']],
  shoes:[['sneakers','Canvas shoes'],['trainers','Trainers'],['boots','Ankle boots'],['derby','Derbies']],
  hat:[[null,'None'],['cap','Cap'],['beanie','Beanie']],
  glasses:[[null,'None'],['glasses-01','Bold frames'],['glasses-02','Wire frames']],
  headphones:[[null,'None'],['headphones','Headphones']]
}
export const nameOf=id=>Object.values(wardrobe).flat().find(([k])=>k===id)?.[1]??id
// Clothes with a second colour, and what it is.
export const second={jacket:'Shirt and collar',hoodie:'Cords',dungarees:'T-shirt',suit:'Shirt','suit-fit':'Shirt',sneakers:'Soles',trainers:'Soles',boots:'Soles',derby:'Soles',headphones:'Cushions'}
// A sensible first colour, so nothing arrives plain white.
export const starting={tee:0xd8cfbd,'tee-fit':0xb8603c,longsleeve:0x3f5a4c,polo:0x2f3a4c,shirt:0x8fa9bf,'shirt-fit':0xf1eee6,sweater:0x6b5a45,hoodie:0x6d7276,jacket:0x4b5442,
  jeans:0x4c6280,'jeans-slim':0x3d4d66,chinos:0xa08a6a,joggers:0x2f3338,leggings:0x26282c,shorts:0xa08a6a,sneakers:0xf1eee6,trainers:0xd9dcde,boots:0x4a3022,derby:0x2a2320,
  dungarees:0x4c6280,suit:0x2f3a4c,'suit-fit':0x3a3a40,cap:0x2f3a4c,beanie:0x8c2f39,'glasses-01':0x1d1b1a,'glasses-02':0x3a3a3c,headphones:0xe4e2dc}
export const paletteOf=id=>/^(boots|derby)$/.test(id)?leathers:/^glasses/.test(id)?frames:cloths
export const patterned=new Set(['tee','tee-fit','longsleeve','polo','shirt','shirt-fit','sweater','hoodie'])
export const patterns=[['plain','Plain'],['stripe','Stripes'],['check','Check'],['heather','Marl']]
