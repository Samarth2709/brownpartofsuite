import {load} from '../pack.js'
import {qlerp,qunit} from './maths.js'

// Motion capture, unpacked once and shared by everyone. scripts/people/motion.py
// describes the file. Clips give the turn of each joint from its parent for a
// standard body. rig.js adapts them to the figure at hand.
export const BONES=['pelvis','spine_01','spine_02','spine_03','neck_01','head',
  'clavicle_l','upperarm_l','lowerarm_l','hand_l','clavicle_r','upperarm_r','lowerarm_r','hand_r',
  'thigh_l','calf_l','foot_l','ball_l','thigh_r','calf_r','foot_r','ball_r']
export const at=Object.fromEntries(BONES.map((b,i)=>[b,i]))
export const PARENT=BONES.map(b=>{
  const s=b.slice(-2)
  return at[{pelvis:'',spine_01:'pelvis',spine_02:'spine_01',spine_03:'spine_02',neck_01:'spine_03',head:'neck_01',
    ['clavicle'+s]:'spine_03',['upperarm'+s]:'clavicle'+s,['lowerarm'+s]:'upperarm'+s,['hand'+s]:'lowerarm'+s,
    ['thigh'+s]:'pelvis',['calf'+s]:'thigh'+s,['foot'+s]:'calf'+s,['ball'+s]:'foot'+s}[b]]??-1
})
const n=4*BONES.length

export function decode(pack){
  const all={}
  const undo=(A,from,count,wide,scale)=>{
    const out=new Float32Array(count*wide)
    for(let c=0;c<wide;c++)for(let i=0,v=0;i<count;i++){
      v=(v+A[from+c*count+i])<<16>>16
      out[i*wide+c]=v/scale
    }
    return out
  }
  for(const c of pack.clips)all[c.who+'-'+c.name]={...c,
    turn:undo(pack.turn,n*c.at,c.count,n,32767),shift:undo(pack.shift,3*c.at,c.count,3,16384)}
  // One foot through a stride, averaged over both ordinary walks.
  const N=pack.cycle,row=k=>{
    const out=new Float32Array(N)
    for(let i=0;i<N;i++)out[i]=(pack.foot[(4+k)*N+i]+pack.foot[(16+k)*N+i])/2
    return out
  }
  return {clips:all,rest:pack.rest,foot:{pitch:row(0),toe:row(1),forward:row(2),high:row(3)}}
}
let library=null,job=null
export const loaded=()=>library
export const ready=()=>job??=load('motion').then(p=>library=decode(p)).catch(e=>{job=null;throw e})
export const offer=pack=>library=decode(pack)

// Value of a looping curve where one unit is a full stride.
export function curve(row,t){
  const N=row.length,x=(t-Math.floor(t))*N,i=Math.floor(x)%N,f=x-Math.floor(x)
  return row[i]+(row[(i+1)%N]-row[i])*f
}

// A pose is 22 turns followed by the pelvis offset in leg lengths.
export const newPose=()=>new Float64Array(n+3)
export function sample(clip,t,out){
  const last=clip.count-(clip.loop?0:1)
  let x=clip.loop?(t-Math.floor(t))*last:Math.min(last,Math.max(0,t/clip.seconds*last))
  const i=Math.min(clip.count-1,Math.floor(x)),j=clip.loop?(i+1)%clip.count:Math.min(clip.count-1,i+1),f=x-i
  for(let b=0;b<n;b+=4)qlerp(out,b,clip.turn,i*n+b,clip.turn,j*n+b,f)
  for(let k=0;k<3;k++)out[n+k]=clip.shift[3*i+k]*(1-f)+clip.shift[3*j+k]*f
  return out
}
export function blend(out,a,b,t){
  if(t<=0){if(out!==a)out.set(a);return out}
  if(t>=1){if(out!==b)out.set(b);return out}
  for(let i=0;i<n;i+=4)qlerp(out,i,a,i,b,i,t)
  for(let k=n;k<n+3;k++)out[k]=a[k]+(b[k]-a[k])*t
  return out
}
// The same movement by somebody with the other hand.
const twin=BONES.map(b=>at[b.replace(/_[lr]$/,s=>s==='_l'?'_r':'_l')])
export function mirror(out,a){
  for(let b=0;b<BONES.length;b++){
    const i=4*b,j=4*twin[b]
    out[i]=a[j];out[i+1]=-a[j+1];out[i+2]=-a[j+2];out[i+3]=a[j+3]
    qunit(out,i)
  }
  out[n]=-a[n];out[n+1]=a[n+1];out[n+2]=a[n+2]
  return out
}
