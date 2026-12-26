import { group, mat, mesh } from '../kit.js'
import { tau } from '../common/forms.js'
import {bell,creases,heap,laps} from './folds.js'

// Fleece throw dropped in a heap against the arm. Millimetres from
// (5, .46, 4.75), traced over the calibrated views at 0:53 and 0:56. It has
// one tall peak against the back, a hollow in front of the peak where most
// of the folds meet, and a loose lobe slumped towards the empty seat.
const {sin,cos,min,max}=Math
const at=(x,z,cx,cz,wx,wz)=>bell((x-cx)/wx)*bell((z-cz)/wz)

const cover=[
  [ 190,132,322],[ 176, 86,368],[ 146, 58,392],[  96, 48,402],[  36, 45,406],
  [ -34, 48,409],[-104, 56,411],[-170, 64,410],[-222, 70,407],[-264, 92,403],
  [-306,124,398],[-352,146,388],[-396,180,364],[-424,226,320]
]
// Broad hollows under the folds.
const slack=creases([
  // The hollow, then the pull that climbs from it to the peak.
  [[138,356,8,22],[66,322,24,20],[-8,294,36,18],[-74,270,48,18],[-128,268,36,17],[-168,300,15,18]],
  // The sweep that separates the slumped lobe.
  [[-138,60,6,16],[-198,82,24,16],[-250,132,40,15],[-268,204,40,16],[-262,284,28,17],[-238,356,9,19]]
],[
  [[-34,398,6,18],[-68,352,14,16],[-96,308,9,15]],
  [[98,255,4,26],[114,161,11,22],[131,106,5,20]]
])
// Fold lines projected from the calibrated frame at 0:56 and checked at 0:59.
const folds=laps([
  // The body lies over the roll along the front.
  [[-104,70,1,38],[-60,64,27,44],[-8,68,35,46],[46,72,39,46],[112,86,36,46],[166,128,1,40]],
  // A puff pushed up against the right end of it.
  [[-254,207,1,26],[-243,155,27,34],[-222,84,38,38],[-186,62,38,38],[-146,58,32,36],[-116,72,1,30]],
  // Two shallow folds and one deep one meet in the hollow.
  [[-90,212,1,30],[-46,230,35,40],[8,274,35,40],[56,320,19,36],[95,342,1,30]],
  [[-84,314,1,20],[-38,300,27,24],[28,330,1,22]],
  [[-84,342,1,20],[-22,350,23,24],[51,368,1,20]],
  // The strap that hangs from the peak.
  [[-112,238,1,22],[-98,286,32,26],[-82,340,35,26],[-58,392,1,22]],
  [[-88,384,1,22],[-112,338,31,26],[-134,290,36,26],[-152,244,1,22]],
  // The loose panel beside it ends in two layers.
  [[-235,347,1,32],[-226,289,28,40],[-196,238,40,44],[-166,214,1,34]],
  [[-243,226,1,20],[-222,180,27,26],[-184,166,30,26],[-150,176,1,20]],
  // Folds fanned across the slumped lobe.
  [[-232,84,1,24],[-262,116,27,28],[-262,176,30,28],[-248,232,1,24]],
  [[-288,140,1,24],[-308,174,32,28],[-306,214,32,28],[-288,300,1,24]],
  [[-332,118,1,20],[-354,162,24,24],[-352,204,27,24],[-324,276,1,20]],
  [[-396,190,1,16],[-386,222,19,20],[-356,268,1,16]],
  // Slack across the middle and a few short puckers.
  [[-60,196,1,30],[-54,130,27,34],[-26,84,1,30]],
  [[-210,122,1,16],[-168,134,19,19],[-122,126,1,16]],
  [[-150,100,1,16],[-112,114,19,20],[-84,150,19,20],[-78,190,1,16]],
  [[62,214,1,30],[36,156,22,34],[26,104,1,28]],
  [[182,214,1,26],[146,222,19,32],[96,206,1,28]],
  [[-190,392,1,20],[-206,340,19,24],[-196,296,1,20]]
])
function surface(x,z,u,v){
  const across=1-(2*u-1)**8
  let y=50+(64*(1-Math.exp(-6.4*v))-8*v)*across
  y+=112*at(x,z,-72,412,104,92)+68*at(x,z,126,374,82,96)+24*at(x,z,64,158,112,84)
  y+=20*at(x,z,-120,140,84,68)+36*at(x,z,-338,272,72,104)+34*at(x,z,-214,404,66,74)
  const edge=min(1,9*v,8*u,8*(1-u)),[relief,deep]=slack(x,z,edge),[lap,tucked]=folds(x,z,edge)
  y+=relief+lap+2.6*sin(.041*x+.018*z)*cos(.034*z-.012*x)+1.3*sin(.083*x-.052*z)
  return [max(40+.02*x,y),min(1,deep/90+tucked/30)]
}
// The hem it was dropped on. It shows as one uneven roll along the front.
const hem=[
  [ 190,112,300],[ 178, 70,340],[ 150, 34,360],[ 112, 14,370],[  66, 22,372],
  [  14, 12,372],[ -40, 32,372],[ -92, 25,372],[-142, 40,372],[-192, 34,370],[-228, 60,360],[-246, 96,330]
]

// Cream bars edged in dusty rose on a paler rose ground, 130 mm apart.
const stripe=t=>{
  const d=Math.abs(t-Math.round(t))
  return .55+.75*bell((d-.17)/.055)-.75/(1+Math.exp((d-.105)/.012))
}
function check(u,v,inside){
  const a=stripe((u+.5*v)/.131),b=stripe((v-.5*u)/.137)
  const tint=.115*a+.105*b+.30*min(1,inside)
  return [1-tint,1-tint*1.2,1-tint*1.14]
}

export function throwBlanket(parent){
  const g=group(parent,'Folded fleece throw',5,.46,4.75)
  const m=mat('terry',{color:0xead6c9,vertexColors:true})
  // The seat crown eases down at the seam and towards the backrest.
  const seat=(x,z)=>2-7*bell((x+367)/49)-4*bell((x-188)/59)-3.4*max(0,(z-300)/100)
  mesh(g,m,heap({outline:cover,nx:168,nz:92,color:check,
    surface:(x,z,u,v)=>{const [y,inside]=surface(x,z,u,v);return [y+seat(x,z),inside]},
    skirt:[[7,.93],[13,.80],[15,.64],[13,.47],[7,.30],[-3,.15],[-17,.04],[-34,0]],
    low:x=>(17+9*sin(.034*x+.6)+4*sin(.081*x))*(1-min(1,max(0,(-x-232)/46)))+seat(x,200)
  })).name='Cream and dusty rose check'
  mesh(g,m,heap({outline:hem,nx:44,nz:6,color:(u,v)=>check(u,v,.35),
    surface:(x,z)=>[37+3.2*sin(.031*x+.7)+1.8*sin(.083*x)+seat(x,z),0],
    skirt:[[6,.95],[12,.83],[16,.67],[17,.50],[15,.32],[10,.15],[2,0]],
    low:x=>seat(x,120)
  })).name='Doubled hem'
  return g
}
