// The visitor goes down to the controller, takes it, steps back round the
// floor cushion and sits. Every value is a function of time so a dropped frame
// lands on the same path. Times are seconds, counted from when they stand
// before the controller. `far` is the horizontal distance to the seat.
import {MathUtils} from 'three'

const {smoothstep:ease,smootherstep:glide,clamp}=MathUtils
const {PI,sin,cos,exp,sqrt}=Math

export const contact=.64

// Hips take the last few centimetres at this rate, then the cushion gives.
const landing=.3,fall=.76,stiffness=9.5,loss=.74

// Fraction of the drop to seated eye height. It passes 1 briefly as the
// foam compresses. Speed is continuous where the weight is taken.
function lower(t,height){
  if(t<=0)return 0
  const s=t/fall,k=landing*fall/height
  if(s<1)return s*s*(3-2*s)+k*s*s*(s-1)
  const u=t-fall,w=stiffness*sqrt(1-loss*loss)
  return 1+landing/height*exp(-loss*stiffness*u)*sin(w*u)/w
}
const swell=(t,a,b,c)=>ease(t,a,b)*(1-ease(t,b,c))

export function sitDown(t,far,height){
  // Nobody walks backwards as fast as forwards.
  const set=contact,travel=1.1+.45*far,sit=set+.50*travel,down=sit+fall
  return {
    across:ease(t,set,set+travel),
    drop:lower(t-sit,height),
    // Shoulders come forward over the knees as the hips go back.
    lean:.09*swell(t,sit-.06,sit+.4,down+.22),
    // Down to the controller with knees and back, and up again with it.
    bend:swell(t,0,contact+.03,contact+.70),
    turn:glide(t,contact+.02,down),
    zoom:glide(t,sit,down+.12),
    // The hand arrives slowly enough to stop on the grip, and the weight
    // leaves the cushion after the fingers have closed.
    close:clamp(t/contact,0,1),
    take:glide(t,contact+.03,contact+.80),
    // Hips stay up a moment longer than the head, then go back and down.
    sit:ease(t,sit+.16,down+.05),
    done:t>down+.55
  }
}

export function standUp(t,far){
  const end=1.60+.03*far,rest=.70*end
  return {
    across:glide(t,.04,rest+.02),
    rise:glide(t,.14,end-.04),
    lean:.13*swell(t,0,.34,.9),
    bend:swell(t,.30*end,rest,end),
    turn:glide(t,.12,rest),
    zoom:glide(t,0,.6),
    take:1-glide(t,.3,rest),
    close:1-clamp((t-rest-.03)/(end-rest-.03),0,1),
    sit:1-ease(t,.10,.62),
    placed:t>=rest+.02,
    done:t>=end
  }
}
