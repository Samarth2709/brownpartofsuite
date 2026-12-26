import {clamp,mix} from './maths.js'

// How two hands hold a game controller. Found by fitting the finger joints of
// small and large hands to its sticks, triggers and grips, all in the pad's
// own frame: +X to the player's right, +Y out of the buttons, +Z towards them.
// The left hand is written down and the right one mirrors it, apart from the
// thumb that lies over the buttons instead of a stick.
const turn=Math.PI/180,rows=(...r)=>Float32Array.from(r.flat(),d=>d*turn)
const small={wrist:[-.093,.034,.076],along:[.006,-.281,-.808],back:[-.959,.124,.253],
  fingers:rows([66,51,37,-11],[-7,-10,26,28],[0,-7,87,42],[0,32,70,45],[1,75,33,20]),thumb:rows([-6,-10,-13,66])}
const large={wrist:[-.093,.028,.096],along:[.014,-.33,-.864],back:[-.894,-.123,.5],
  fingers:rows([38,29,48,14],[0,-10,51,41],[-6,7,97,50],[7,41,78,56],[11,80,46,29]),thumb:rows([-13,-15,12,72])}
// What the joints add for a stick pushed to the right or towards the player,
// a button pressed, a thumb slid over the buttons, and a trigger pulled.
const right=rows([8,30,-25,-9]),near=rows([5,1,8,4]),press=rows([-4,8,-12,4]),
  out=rows([4,16,-22,18]),down=rows([8,-1,16,4]),pull=rows([-2,-3,14,12])

// `size` is the length of the hand from the wrist to the middle fingertip.
export function padGrip(size){
  const t=clamp((size-.165)/.05,-.1,1.3),row=k=>small[k].map((v,i)=>mix(v,large[k][i],t))
  const fingers=row('fingers'),other=fingers.slice();other.set(row('thumb'))
  return [{wrist:row('wrist'),along:row('along'),back:row('back'),fingers},
    {wrist:mirror(row('wrist')),along:mirror(row('along')),back:mirror(row('back')),fingers:other}]
}
const mirror=([x,y,z])=>[-x,y,z]

// Fingers of one side with the thumb and trigger where the game has them.
export function play(o,base,side,{steer,gas,brake,slide,boost}){
  o.set(base)
  const a=side?boost-.17*slide:steer,b=side?.8*slide-.85*boost:.24*(brake-gas),c=side?slide+.48*boost:0
  const A=side?out:right,B=side?down:near,trigger=side?gas:brake
  for(let i=0;i<4;i++){
    o[i]+=a*A[i]+b*B[i]+c*press[i]
    o[4+i]+=trigger*pull[i]
  }
  return o
}
