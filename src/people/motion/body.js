import {clamp,smooth} from './maths.js'

// Measurements of the dressed figure that joints alone can't give: how thick
// the soles are and how they roll, how wide the hips are for the arms to
// clear, and which skin rests on a chair.
const {sin,cos,max,min,abs,floor,PI}=Math
const worn=new Set(['body','hands','outfit','top','bottom','shoes','socks'])

// Rest position and four weighted bones of everything on the body.
export function surface(figure,wanted=worn){
  const names=figure.rig?.bones?.map(b=>b.name)??figure.names,list=[]
  for(const [name,mesh] of Object.entries(figure.parts)){
    if(!wanted.has(name.split('-')[0]))continue
    const {position,skinIndex,skinWeight}=mesh.geometry.attributes
    list.push({name,P:position.array,I:skinIndex.array,W:skinWeight.array,count:position.array.length/3})
  }
  return {names,list}
}
// How far the toes bend before the foot rolls on over their tips.
export const bend=46*PI/180
const degree=PI/180,step=3*degree,low=-72,high=48,N=(high-low)/3+1

// Height of a joint above the ground when what hangs from it is tilted and
// just touches. Its integral is how far the joint rolls along the ground, so
// a foot can rock over its heel or toes without sliding.
class Rocker{
  constructor(points){
    this.h=new Float64Array(N);this.x=new Float64Array(N)
    for(let i=0;i<N;i++){
      const a=(low+3*i)*degree,c=cos(a),s=sin(a)
      let least=0
      // Toes up is positive. `z` runs forward from the joint.
      for(let k=0;k<points.length;k+=2)least=min(least,points[k]*c+points[k+1]*s)
      this.h[i]=-least
    }
    const zero=-low/3
    for(let i=zero+1;i<N;i++)this.x[i]=this.x[i-1]-step*(this.h[i]+this.h[i-1])/2
    for(let i=zero-1;i>=0;i--)this.x[i]=this.x[i+1]+step*(this.h[i]+this.h[i+1])/2
  }
  at(A,a){
    const t=clamp((a/degree-low)/3,0,N-1.0001),i=floor(t)
    return A[i]+(A[i+1]-A[i])*(t-i)
  }
  height(a){return this.at(this.h,a)}
  along(a){return this.at(this.x,a)}
}

export function soles(figure){
  const {names,list}=surface(figure),{rest}=figure
  return ['_l','_r'].map(s=>{
    const foot=rest['foot'+s],ball=rest['ball'+s],f=names.indexOf('foot'+s),b=names.indexOf('ball'+s)
    const whole=[],heel=[],toe=[],mixed=[]
    let back=0,front=0,left=0,right=0
    const yaw=Math.atan2(ball.x-foot.x,ball.z-foot.z)
    for(const {name,P,I,W,count} of list)for(let i=0;i<count;i++){
      const y=P[3*i+1];if(y>.09)continue
      let wf=0,wb=0
      if(name.startsWith('shoes')){
        // All of a shoe is foot, and it creases where the toes begin.
        if(P[3*i]*foot.x<0)continue
        wb=smooth(P[3*i+2]-ball.z,-.02,.02);wf=1-wb
      }else for(let k=0;k<4;k++){const w=W[4*i+k]/255;if(I[4*i+k]===f)wf+=w;else if(I[4*i+k]===b)wb+=w}
      if(wf+wb<.7)continue
      const dx=P[3*i]-foot.x,z=P[3*i+2]
      whole.push(y-foot.y,z-foot.z)
      if(y<.03)mixed.push(y,z-foot.z,wb/(wf+wb))
      if(wb<.25)heel.push(y-foot.y,z-foot.z)
      if(wb>.5)toe.push(y-ball.y,z-ball.z)
      if(y<.03){back=min(back,z-foot.z);front=max(front,z-foot.z);left=max(left,dx);right=min(right,dx)}
    }
    // A bare skeleton in a test still has somewhere to stand.
    if(!whole.length){
      back=-.06;front=.2;left=.05;right=-.05
      whole.push(-foot.y,back,-foot.y,front);heel.push(-foot.y,back,-foot.y,ball.z-foot.z);toe.push(-ball.y,0,-ball.y,front-ball.z+foot.z)
    }
    const sole={yaw,back,front,left,right,high:foot.y,ballY:ball.y,ball:ball.z-foot.z,
      whole:new Rocker(whole),heel:new Rocker(heel),toe:new Rocker(toe)}
    // Leather bends between two bones, and the crease dips under the ball of
    // the foot by a few millimetres as the heel comes up.
    sole.crease=Float64Array.from({length:22},(_,k)=>{
      const a=-3*k*degree,e=min(0,a+bend),h=sole.high-sole.ballY,cf=cos(-a),sf=sin(-a),ct=cos(-e),st=sin(-e)
      const by=sole.toe.height(e),fy=by+h*cf+sole.ball*sf
      let least=9
      for(let i=0;i<mixed.length;i+=3){
        const y=mixed[i],z=mixed[i+1],w=mixed[i+2]
        const u=fy+(y-sole.high)*cf-z*sf,v=by+(y-sole.ballY)*ct-(z-sole.ball)*st
        least=min(least,u*(1-w)+v*w)
      }
      return least>8?0:-least
    })
    return sole
  })
}

// Half width of the body at each height with the legs together, in 2 cm bands.
export function outline(figure){
  const {names,list}=surface(figure),{rest}=figure,wide=new Float32Array(100)
  const kind=names.map(b=>/^thigh/.test(b)?2:/^(pelvis|spine)/.test(b)?1:0)
  const hip=rest.thigh_l,lean=Math.asin((rest.foot_l.x-.09)/(hip.y-rest.foot_l.y)),c=cos(lean),s=sin(lean)
  for(const {P,I,W,count} of list)for(let i=0;i<count;i++){
    let trunk=0,leg=0
    for(let k=0;k<4;k++){const w=W[4*i+k]/255,t=kind[I[4*i+k]];if(t===2)leg+=w;else if(t)trunk+=w}
    if(trunk+leg<.75)continue
    let x=abs(P[3*i]),y=P[3*i+1]
    if(leg>trunk){const dx=x-hip.x,dy=y-hip.y;x=hip.x+dx*c+dy*s;y=hip.y+dy*c-dx*s}
    const band=clamp(floor(y*50),0,99)
    wide[band]=max(wide[band],x)
  }
  return y=>max(wide[clamp(floor(y*50)-1,0,99)],wide[clamp(floor(y*50),0,99)],wide[clamp(floor(y*50)+1,0,99)])
}

// Skin that follows the given bones, kept small for repeated tests.
export function patch(figure,rule,wanted){
  const {names,list}=surface(figure,wanted),P=[],I=[],W=[]
  for(const part of list)for(let i=0;i<part.count;i++){
    const bones=[0,1,2,3].map(k=>[names[part.I[4*i+k]],part.W[4*i+k]/255]).filter(b=>b[1]>0)
    const x=part.P[3*i],y=part.P[3*i+1],z=part.P[3*i+2]
    if(!rule(bones,x,y,z,part.name))continue
    P.push(x,y,z)
    for(let k=0;k<4;k++){I.push(part.I[4*i+k]);W.push(part.W[4*i+k]/255)}
  }
  return {P:Float32Array.from(P),I:Uint8Array.from(I),W:Float32Array.from(W),count:P.length/3}
}

// Where a patch of skin is once the figure is posed, in the space its root
// stands in. Slow for a whole body and cheap for the few points that touch.
export class Skin{
  constructor(figure,piece){
    this.figure=figure;this.piece=piece;this.at=new Float32Array(3*piece.count)
    this.bones=[...new Set(piece.I)]
    this.M=new Map(this.bones.map(i=>[i,new Float64Array(12)]))
  }
  // Keep only the points that `keep` still wants.
  trim(keep){
    const {P,I,W,count}=this.piece,ids=[]
    for(let i=0;i<count;i++)if(keep(i,this.at[3*i],this.at[3*i+1],this.at[3*i+2]))ids.push(i)
    const take=(A,n)=>A.constructor.from(ids.flatMap(i=>[...A.subarray(n*i,n*i+n)]))
    return new Skin(this.figure,{P:take(P,3),I:take(I,4),W:take(W,4),count:ids.length})
  }
  update(){
    const {figure:{rig,root},piece:{P,I,W,count},at}=this
    root.updateMatrixWorld(true)
    const up=root.parent?.matrixWorld.elements,t=up?undoTurn(up):null
    for(const i of this.bones){
      const a=rig.bones[i].matrixWorld.elements,b=rig.boneInverses[i].elements,m=this.M.get(i)
      for(let r=0;r<3;r++)for(let c=0;c<4;c++){
        let v=0
        for(let k=0;k<4;k++)v+=a[r+4*k]*b[k+4*c]
        m[4*r+c]=v
      }
    }
    for(let i=0;i<count;i++){
      let x=0,y=0,z=0
      const a=P[3*i],b=P[3*i+1],c=P[3*i+2]
      for(let k=0;k<4;k++){
        const w=W[4*i+k];if(!w)continue
        const m=this.M.get(I[4*i+k])
        x+=w*(m[0]*a+m[1]*b+m[2]*c+m[3]);y+=w*(m[4]*a+m[5]*b+m[6]*c+m[7]);z+=w*(m[8]*a+m[9]*b+m[10]*c+m[11])
      }
      if(t){
        x-=up[12];y-=up[13];z-=up[14]
        at[3*i]=t[0]*x+t[1]*y+t[2]*z;at[3*i+1]=t[3]*x+t[4]*y+t[5]*z;at[3*i+2]=t[6]*x+t[7]*y+t[8]*z
      }else{at[3*i]=x;at[3*i+1]=y;at[3*i+2]=z}
    }
    return at
  }
}
const T9=new Float64Array(9)
function undoTurn(e){
  const s=1/(e[0]*e[0]+e[1]*e[1]+e[2]*e[2])
  for(let r=0;r<3;r++)for(let c=0;c<3;c++)T9[3*r+c]=e[4*r+c]*s
  return T9
}
