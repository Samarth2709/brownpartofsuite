// How a body rides over the floor. The walker keeps a smooth collision ramp;
// these curves place the head from the real treads instead. On a stair every
// offset depends on where the body is, never on a clock, so stopping halfway,
// backing down a step or meeting a wall needs no special case.
import {L} from './layout.js'

const {PI,sin,cos,round,max,min,abs}=Math
const cap=(x,lo,hi)=>min(hi,max(lo,x))
export const smooth=(x,a,b)=>{const t=cap((x-a)/(b-a),0,1);return t*t*(3-2*t)}

// `s` counts treads uphill from the first riser. Riser n is at s=n, so the
// foot on tread n stands near s=n+.5. The body starts to rise half a tread
// before the first riser and is level again half a tread past the last.
export const flights=L.stairs.map(f=>({...f,start:f.dir===1?f.z0:f.z1}))
export function onFlight(x,y,z,reach=4){
  for(const f of flights){
    if(x<f.x0-.02||x>f.x1+.02)continue
    const s=f.dir*(z-f.start)/f.going
    if(s<-reach||s>f.risers-1+reach)continue
    const ramp=f.y+f.rise*f.risers*cap(s/(f.risers-1),0,1)
    if(abs(ramp-y)<.3)return {f,s,ramp}
  }
  return null
}

// Vertical speed over a tread. Uphill the body settles over the planted foot,
// then the leg lifts it. Downhill it is let down early and caught softly.
// `climb` runs from -1 (down) to 1 (up). Zero drive gives a plain eased slope.
export function treadHeight(f,s,climb=0,drive=1){
  const n=f.risers
  const q=cap(s+.5,0,n),edge=1-min(smooth(q,0,.9),smooth(n-q,0,.9))
  const up=.5+.5*climb
  const k=drive*(.34+.10*up)*(1-edge)+edge
  const r=drive*(.20-.06*up)*(1-edge)
  const a=2*PI*q
  return f.y+f.rise*(q-(k*sin(a)+r*(1-cos(a)))/(2*PI))
}

// Forward speed within one step, relative to the mean. Pushing up over the
// front leg slows the climb. Going down, each landing takes off some speed.
export function surge(s,climb){
  return climb>=0?1+.17*climb*cos(2*PI*(s-.80)):1-.12*climb*cos(2*PI*(s-.14))
}

// Slow down over the last couple of steps before a stair and pick the pace up
// again on the landing. Crossing a landing past the stairwell changes nothing.
export function stairPace(f,s,along){
  const n=f.risers-1
  return smooth(s,-3.1,-.7)*(1-smooth(s,n+.7,n+3.1))*smooth(abs(along),.35,.8)
}

export const stepLength=v=>.36+.225*v

// One phase unit per step. Whole numbers fall at midstance, on alternate feet.
// The last strides before a stair stretch or shorten a little, so that a foot
// is ready for the first tread. From there each foot belongs to its own tread.
export class Stride {
  phase=0;foot=null;slip=0
  reset(){this.phase=0;this.foot=null;this.slip=0}
  advance(distance,speed,step,along){
    if(!step||abs(along)<.35){this.foot=null;this.phase+=distance/stepLength(speed);return}
    const {f,s}=step,sense=along>0?1:-1
    const inside=min(s+.5,f.risers-.5-s),planted=sense*(s+.5)
    if(inside<0){
      this.foot=null
      const next=this.phase+distance/stepLength(speed),error=planted+round(next-planted)-next
      // Reverse the sign once the stair is behind us.
      const ahead=along*(f.risers/2-.5-s)>0?1:0
      this.phase=next+ahead*error*min(1,distance/max(distance,.001-inside*f.going))
      return
    }
    if(this.foot===null){
      const n=round(this.phase-planted)
      this.foot=n&1;this.slip=this.phase-planted-n
    }
    this.slip*=Math.exp(-distance/.07)
    this.phase=planted+this.foot+this.slip
  }
}
