import {Quaternion,Vector3} from 'three'
import {at,blend,loaded,newPose,ready,sample} from './clips.js'
import {Rig} from './rig.js'
import {Trunk} from './trunk.js'
import {Arms,joints,newReach} from './arms.js'
import {Skin,patch,soles} from './body.js'
import {Foot} from './feet.js'
import {poses} from './poses.js'
import {clamp,fade,glide,mix,qaxis,qmul,qrot,smooth,turnTo} from './maths.js'

// Somebody reading at a table. Everything is measured from the group the
// figure stands in, with the reader facing +Z:
//
//   seat  {x,y,z,front}  height of the seat, where the hips rest and how far
//                        forward the seat goes
//   desk  {y,edge}       top of the table and its nearer edge
//   book  the open notebook in the same group, moved with the hands. Its +Y is
//         the open pages, +X the reader's left and +Z the top of the page. The
//         origin is the middle of the cover boards, as in life/book.js
//
// update(time,eye) is a function of time, so a saved view always finds the
// same moment. `eye` is the visitor, in the same space as the group's parent.
const {sin,cos,max,min,abs,hypot,atan2,sqrt,floor,PI}=Math
const v=new Float64Array(12),q=new Float64Array(12)

const Q8=new Float64Array(4)
const q8=o=>{Q8[0]=o.x;Q8[1]=o.y;Q8[2]=o.z;Q8[3]=o.w;return Q8}

const takes=['table1','table2']

// Smooth pulse around `peak`, repeating every `period`.
function beat(t,period,peak,rise,held,fall){
  const u=((t-peak+2.5*period)%period+period)%period-period/2
  return glide(u,-rise,0)*(1-glide(u,held,held+fall))
}

class Reader{
  constructor(figure,{seat={},desk={},book=null,size={}},library){
    this.figure=figure;this.library=library
    this.seat={x:0,y:.4575,z:-.042,front:.18,wide:.22,...seat}
    this.desk={y:.76,edge:.197,...desk}
    this.book=book;this.size={half:.1435,deep:.1135,thick:.029,...size}
    // She sits up straighter to read than he does, so she plays every reader.
    this.who='f'
    this.rig=new Rig(figure,library);this.trunk=new Trunk(this.rig)
    this.arms=new Arms(this.rig,()=>0);this.soles=soles(figure)
    this.feet=this.soles.map((sole,s)=>new Foot(s,sole))
    this.pose=newPose();this.other=newPose()
    this.reach=[newReach(),newReach()]
    this.fingers=[new Float32Array(20),new Float32Array(20)]
    this.high=this.seat.y+.1;this.elbow=[this.desk.y+.05,this.desk.y+.05]
    // Short arms bring the book closer.
    this.close=clamp(.95*(.485-this.rig.arm),0,.05)
    this.lift=0;this.cuff=[0,0];this.busy=[0,0]
    this.last=null;this.noticed=-100;this.hit=-100;this.side=0;this.near=0;this.ignore=0
    this.gazeX=0;this.gazeY=0
    // The palm that lies against the cover, from the wrist.
    this.palm=['_l','_r'].map(s=>{
      const h=figure.rest['hand'+s],m=figure.rest['middle_01'+s],b=this.rig.hands[s==='_r'?1:0].back
      return m.clone().sub(h).multiplyScalar(.82).addScaledVector(b,-.017)
    })
    this.spine=new Vector3(0,this.desk.y+.112,.372);this.tilt=new Quaternion()
    this.settle()
  }
  // Find the seat with the actual clothes, then the points that touch.
  settle(){
    const {seat,figure}=this,{rest}=figure,on=(b,names)=>b.reduce((n,[k,w])=>names.some(s=>k.startsWith(s))?n+w:n,0)
    const cloth=new Set(['body','outfit','bottom','top'])
    let skin=new Skin(figure,patch(figure,(b,x,y)=>y<rest.pelvis.y+.08&&y>mix(rest.calf_l.y,rest.thigh_l.y,.4)&&on(b,['pelvis','thigh'])>.55,cloth))
    const over=(x,z)=>z<seat.front+.01&&abs(x-seat.x)<seat.wide
    for(let n=0;n<7;n++){
      this.compose(0,0,null)
      const p=skin.update();let low=9
      for(let i=0;i<p.length;i+=3)if(over(p[i],p[i+2]))low=min(low,p[i+1])
      // Flesh and cloth give by a few millimetres.
      this.high+=seat.y-.004-low
      if(n===5)skin=skin.trim((i,x,y,z)=>over(x,z)&&y<low+.012)
    }
    this.under=skin
    // Sleeves hang below the elbow as well, so take in the cloth around it.
    const arm=s=>{
      const e=rest['lowerarm'+s]
      return new Skin(figure,patch(figure,(b,x,y,z)=>on(b,['lowerarm'])+(hypot(x-e.x,y-e.y,z-e.z)<.15?on(b,['upperarm']):0)>.6&&x*e.x>0,new Set(['body','outfit','top','hands'])))
    }
    this.sleeves=['_l','_r'].map(arm)
    this.steady(0,12)
  }
  // Rest both forearms on the edge of the table to within a hair.
  steady(time,n){
    for(let k=0;k<n;k++){
      this.compose(time,0,null)
      this.contact(1)
    }
  }
  contact(gain,down=1){
    const {desk,seat,sleeves,elbow}=this
    const h=this.under.update();let sit=9
    for(let i=1;i<h.length;i+=3)sit=min(sit,h[i])
    this.high+=seat.y-.004-sit
    // Raising the elbow lifts a point by its share of the way there from the
    // wrist. Close to the wrist only the book, and the hands with it, can help.
    const {cuff}=this
    for(let s=0;s<2;s++){
      const p=sleeves[s].update(),{X}=this.rig,w=3*joints[s][3],l=3*joints[s][2]
      const dx=X[l]-X[w],dz=X[l+2]-X[w+2],n=1/(dx*dx+dz*dz+1e-6)
      let need=-9,book=-9
      for(let i=0;i<p.length;i+=3){
        // Cloth may hang in front of the table, less and less towards its edge.
        const front=desk.edge+.008-p[i+2]
        if(front>.05||p[i+1]>desk.y+.12)continue
        const f=clamp(((p[i]-X[w])*dx+(p[i+2]-X[w+2])*dz)*n),short=desk.y-1.2*max(0,front)-p[i+1]
        if(f<.2)book=max(book,short)
        else need=max(need,short/f)
      }
      // An arm that is away only has to come back above the table.
      if(this.busy[s])need=max(0,need)
      if(need>-8)elbow[s]=clamp(elbow[s]+(need>0?gain:.35*gain)*need,desk.y+.012,desk.y+.16)
      // Big hands and loose cuffs need the book a little higher off the table.
      if(book>-8&&!this.busy[s]){book+=this.lift-cuff[s]+(book>0?.0005:0);cuff[s]=clamp(cuff[s]+(book>0?book:book*down),0,.08)}
    }
    this.lift=max(cuff[0],cuff[1])
  }
  // Captured carriage of the back, one long take after another.
  carriage(time){
    const {library:{clips},who,pose,other}=this,list=takes
    let t=time%this.total(),k=0
    while(t>=clips[who+'-'+list[k]].seconds-1.6){t-=clips[who+'-'+list[k]].seconds-1.6;k++}
    sample(clips[who+'-'+list[k]],t,pose)
    if(t<1.6){
      const before=clips[who+'-'+list[(k+list.length-1)%list.length]]
      sample(before,before.seconds-1.6+t,other)
      blend(pose,other,pose,smooth(t,0,1.6))
    }
  }
  total(){
    if(!this.length)this.length=takes.reduce((n,c)=>n+this.library.clips[this.who+'-'+c].seconds-1.6,0)
    return this.length
  }
  // Where the eyes are in the text: four stops along a line and a sweep back.
  read(time){
    const line=2.15,lines=15,page=line*lines,t=time%(2*page),right=t>=page
    const row=floor((t%page)/line),u=(t%line)/line
    const stop=min(3,floor(u*4.6)),k=u*4.6-stop
    const x=u>.87?mix(.92,0,smooth(u,.87,.95)):mix(max(0,stop-1),stop,stop?smooth(k,0,.16):1)/3.26
    this.textX=(right?-.018:.122)-x*.098
    this.textZ=.082-.165*(row+smooth(u,.87,.97))/lines
    // The page is about to end. The thumb gets ready.
    this.turning=smooth(t%page,page-3,page-1.5)*(1-smooth(t%page,page-.6,page))
  }
  compose(time,dt,eye){
    const {rig,trunk,desk,seat,arms,book,size}=this,{X,G}=rig
    const inhale=.69*sin(time*1.37)+.31*sin(time*1.831+.55),slow=.51*sin(.828*time)+.49*sin(.3*time+.63)
    const t=time-this.hit,kick=glide(t,0,.09)*(1-glide(t,.1,.48)),start=glide(t,0,.14)*(1-glide(t,.48,2.05))
    const met=glide(time-this.noticed,0,.5)*(1-glide(time-this.noticed,2.3,3.5)),alert=max(met,start)
    const glance=beat(time,31.7,12.4,.55,1.5,.8)*(1-alert),listen=beat(time,47.3,34,.6,.9,.9)*(1-alert)
    const lean=beat(time,38.6,24,1.6,6,2.2),shift=beat(time,26.3,18.2,1.1,3.2,1.5)
    // One hand leaves the book now and then: a scratch, or a hand to the chin.
    const chin=beat(time,61,40,1.05,5.2,1.2)*(1-alert),itch=beat(time,83,64.5,.8,1.5,.95)*(1-alert)
    this.read(time);this.carriage(time)
    trunk.pose(this.pose,.03*slow+.05*shift,.06+.035*lean-.02*start+.05*listen,.10+.012*inhale+.03*lean-.05*kick,.012*shift)
    // Book first: it moves a little with the chest and the elbows.
    const B=this.spine,o=this.tilt
    B.set(seat.x+.006*slow+.02*chin-.015*itch,desk.y+.112+this.lift+.003*inhale+.010*lean-.012*(chin+itch)+.02*kick,desk.edge+.175-this.close-.010*lean+.006*sin(time*.41))
    qaxis(q,0,1,0,0,-.62-.045*lean+.03*slow+.10*(glance+listen+alert)+.05*(chin+itch))
    qaxis(q,4,0,1,0,.02*sin(time*.53)+.05*(chin-itch))
    qaxis(q,8,0,0,1,.02*slow+.07*(chin+itch));qmul(q,0,q,4,q,0);qmul(q,0,q,0,q,8)
    o.set(q[0],q[1],q[2],q[3])
    // Head towards the text, or up and round at whatever drew the eye.
    qrot(v,0,q,0,this.textX,size.thick,this.textZ)
    const tx=B.x+v[0],ty=B.y+v[1],tz=B.z+v[2]
    qrot(v,0,q,0,0,size.thick,.01)
    trunk.look(0,-.5)
    const ex=seat.x+trunk.eye[0],ey=this.high+trunk.eye[1],ez=seat.z+trunk.eye[2]
    const aim=(x,y,z)=>{this.yaw=atan2(x-ex,z-ez);this.pitch=atan2(y-ey,hypot(x-ex,z-ez))}
    aim(mix(B.x+v[0],tx,.35),mix(B.y+v[1],ty,.5),mix(B.z+v[2],tz,.5))
    let yaw=this.yaw,pitch=this.pitch+.36
    yaw+=.03*sin(time*.77)+.5*glance+.74*listen-.05*chin
    pitch=mix(mix(pitch,-.16,glance),-.05,listen)+.02*sin(time*1.1)+.06*chin
    let lookYaw=0,lookPitch=0
    if(eye){
      const p=this.figure.root.parent
      this.point.set(eye.x,eye.y,eye.z)
      if(p){p.updateWorldMatrix(true,false);p.worldToLocal(this.point)}
      aim(this.point.x,this.point.y,this.point.z)
      lookYaw=this.yaw;lookPitch=this.pitch
    }
    const to=clamp(lookYaw,-1.25,1.25),upTo=clamp(lookPitch,-.4,.45)
    yaw=mix(yaw,to*.86-.2*this.side*kick,alert);pitch=mix(pitch,upTo*.8,alert)
    trunk.look(yaw,pitch,.55)
    X[0]=seat.x;X[1]=this.high;X[2]=seat.z
    for(let i=1;i<6;i++)rig.place(i)
    // Eyes finish what the head began, and keep to the line being read.
    qrot(v,0,G,20,...rig.eye);const hx=X[15]+v[0],hy=X[16]+v[1],hz=X[17]+v[2]
    const gx=mix(tx,this.point.x,alert),gy=mix(ty,this.point.y,alert),gz=mix(tz,this.point.z,alert)
    q[8]=-G[20];q[9]=-G[21];q[10]=-G[22];q[11]=G[23]
    qrot(v,0,q,8,gx-hx,gy-hy,gz-hz)
    let across=atan2(v[0],v[2]),down=atan2(v[1],hypot(v[0],v[2]))
    const away=max(glance,listen)
    across=mix(across,.12*listen,away);down=mix(down,-.03,away)
    this.eyes(time,clamp(across,-.5,.5),clamp(down,-.62,.4),alert,t)
    this.legs(time,shift)
    this.hands(time,chin,itch,kick)
    rig.write(0,0,0,0)
    this.figure.twist()
    if(book){book.position.copy(B);book.quaternion.copy(o)}
  }
  point=new Vector3()
  eyes(time,across,down,alert,t){
    const {figure:{face},rig}=this
    for(const b of rig.eyes)b?.rotation.set(-down,across,0,'YXZ')
    const blink=max(beat(time,4.17,1.61,.07,.02,.13),beat(time,7.31,4.57,.07,.02,.13),glide(t,0,.05)*(1-glide(t,.16,.33)))
    const lid=clamp(-down*1.05)
    face.set('eyeBlinkLeft',blink);face.set('eyeBlinkRight',blink)
    face.set('eyeLookDownLeft',lid*(1-blink));face.set('eyeLookDownRight',lid*(1-blink))
    face.set('mouthSmileLeft',.34*alert*(t>3?1:0));face.set('mouthSmileRight',.30*alert*(t>3?1:0))
    face.set('browInnerUp',.25*alert)
  }
  legs(time,shift){
    const {rig,seat,soles}=this,{X,G,length}=rig
    for(let s=0;s<2;s++){
      const i=s?at.thigh_r:at.thigh_l,k=s?-1:1,sole=soles[s]
      rig.place(i)
      // Shins close to upright, one foot a little further out than the other.
      const rise=sole.high+length[i+1]-X[3*i+1],reach=sqrt(max(.04,length[i]**2-rise*rise))
      const z=X[3*i+2]+reach+(s?-.015:.035)-.02,x=seat.x+k*(.125+.01*(s?1:-1)),yaw=k*.16
      // The reader's own weight shift lifts one heel for a while.
      const f=this.feet[s];f.x=x;f.y=0;f.z=z;f.yaw=yaw
      f.rock(f,-(s?.32*shift:.05*sin(time*.21)**8))
      rig.limb(i,...f.ankle,cos(k*.10),0,-sin(k*.10))
      G.set(f.turn,4*(i+2))
      rig.place(i+3)
    }
  }
  hands(time,chin,itch,kick){
    const {rig,arms,trunk,pose,spine:B,tilt:o,size}=this,{X,G}=rig
    q[8]=o.x;q[9]=o.y;q[10]=o.z;q[11]=o.w
    for(let s=0;s<2;s++){
      const k=s?-1:1,r=this.reach[s],[c,u,l,w]=joints[s],free=s?max(chin,itch):0
      rig.fk(c,pose);rig.fk(u,pose);rig.fk(l,pose);rig.fk(w,pose)
      // Fingers behind the cover, pointing in and up the page. The back of
      // the hand faces away from the pages.
      const slide=.010*sin(time*.19+s*2)+(s?.014*this.turning:0)
      const fx=-k*.62,fy=.13,fz=.78,bx=-k*.05,by=-.97,bz=.20
      qrot(v,0,q,8,fx,fy,fz);qrot(v,3,q,8,bx,by,bz)
      rig.grip(r.turn,0,s,v[0],v[1],v[2],v[3],v[4],v[5])
      const p=this.palm[s]
      qrot(v,6,q,8,k*(size.half-.030+1.1*max(0,.186-rig.hands[s].size)),-.004,-.052+slide)
      qrot(v,9,r.turn,0,p.x,p.y,p.z)
      r.x=B.x+v[6]-v[9];r.y=B.y+v[7]-v[10];r.z=B.z+v[8]-v[11];r.w=1;r.shrug=.6
      this.busy[s]=free
      if(free>0)this.away(r,free,itch>chin,time)
      this.point2(s,r)
      arms.reach(s,r)
      const F=this.fingers[s],A=poses.book,E=itch>chin?poses.page:poses.rest
      for(let i=0;i<20;i++)F[i]=mix(A[i],E[i],smooth(free,.1,.7))+.02*sin(time*.7+i*1.3+s)
      F[1]+=(s?.22:.06)*this.turning
      if(free<.02){
        // Fingertips on the cover, whatever their length.
        qrot(v,0,q8(o),0,0,-.0035,0);qrot(v,3,Q8,0,0,-1,0)
        rig.hands[s].touch(G,4*w,F,B.x+v[0]-X[3*w],B.y+v[1]-X[3*w+1],B.z+v[2]-X[3*w+2],v[3],v[4],v[5])
        // The thumb lies on the margin of the open page.
        qrot(v,0,Q8,0,0,size.thick+.001,0)
        rig.hands[s].touch(G,4*w,F,B.x+v[0]-X[3*w],B.y+v[1]-X[3*w+1],B.z+v[2]-X[3*w+2],-v[3],-v[4],-v[5],0,0,-.4,1.2)
      }
      rig.hands[s].set(F)
    }
  }
  // Height of the elbow decides how the forearm lies on the table.
  point2(s,r){
    const {rig}=this,{X,length}=rig,u=joints[s][1],k=s?-1:1
    const sx=X[3*u],sy=X[3*u+1],sz=X[3*u+2],dx=r.x-sx,dy=r.y-sy,dz=r.z-sz,d=hypot(dx,dy,dz)
    const l1=length[u],l2=length[u+1],m=(l1*l1-l2*l2+d*d)/(2*d),h=sqrt(max(1e-4,l1*l1-m*m))
    const ux=dx/d,uy=dy/d,uz=dz/d
    // Straight down, squared up against the line from shoulder to wrist.
    let ax=uy*ux,ay=uy*uy-1,az=uy*uz
    const n=hypot(ax,ay,az)||1;ax/=n;ay/=n;az/=n
    let ox=ay*uz-az*uy,oy=az*ux-ax*uz,oz=ax*uy-ay*ux
    if(ox*k<0){ox=-ox;oy=-oy;oz=-oz}
    const y=this.elbow[s]+.035*smooth(this.busy[s],0,.12),c=clamp((y-sy-m*uy)/(h*ay),-.2,1),e=sqrt(1-c*c)
    r.elbow[0]=c*ax+e*ox;r.elbow[1]=c*ay+e*oy;r.elbow[2]=c*az+e*oz
  }
  // Take the right hand from the book to the chin, or to behind the ear.
  away(r,w,itch,time){
    const {rig,figure}=this,{G,X}=rig,h=at.head,s=figure.height/1.7
    const rub=itch?.012*sin(time*17)*smooth(w,.85,1):.006*sin(time*2.3)
    // Fingertips on the spot, seen from the head joint.
    const px=itch?-.078*s:-.022*s,py=itch?.075*s:-.022*s+rub,pz=itch?-.004+rub:.118*s
    qrot(v,0,G,4*h,px,py,pz)
    const tx=X[3*h]+v[0],ty=X[3*h+1]+v[1],tz=X[3*h+2]+v[2]
    if(itch){qrot(v,3,G,4*h,.60,.72,-.34);qrot(v,6,G,4*h,-.86,.42,.10)}
    else{qrot(v,3,G,4*h,.30,.90,-.05);qrot(v,6,G,4*h,-.30,-.05,.93)}
    rig.grip(q,0,1,v[3],v[4],v[5],v[6],v[7],v[8])
    const tip=.155*s*(itch?.86:.80)
    const e=glide(w),lift=sin(PI*e)*.05
    const o=r.turn,d=o[0]*q[0]+o[1]*q[1]+o[2]*q[2]+o[3]*q[3],m=d<0?-e:e
    let n=0
    for(let i=0;i<4;i++){o[i]=o[i]*(1-e)+q[i]*m;n+=o[i]*o[i]}
    n=1/sqrt(n);for(let i=0;i<4;i++)o[i]*=n
    // Swing out around the edge of the book on the way.
    r.x=mix(r.x,tx-v[3]*tip,e)-.05*sin(PI*e);r.y=mix(r.y,ty-v[4]*tip,e)+lift;r.z=mix(r.z,tz-v[5]*tip,e)
  }
  update(time,eye){
    const dt=this.last===null?0:time-this.last,jump=!(dt>=0&&dt<.5)
    this.last=time
    if(jump){this.near=0;this.ignore=0}
    // Somebody who comes close is looked at once, and then left alone.
    if(eye&&dt>0&&!jump){
      const p=this.figure.root.parent
      this.point.set(eye.x,eye.y,eye.z);p?.worldToLocal(this.point)
      const d=hypot(this.point.x,this.point.z),seen=this.point.z>-.35*abs(this.point.x)-.1&&this.point.y>0&&this.point.y<2.4
      this.near=d<2.3&&seen?this.near+dt:0
      this.ignore=max(0,this.ignore-dt)
      if(this.near>.7&&!this.ignore){this.noticed=time;this.ignore=26}
    }
    if(jump)this.steady(time,8)
    this.compose(time,dt,eye);this.contact(1,jump?1:min(1,1.5*dt))
    this.compose(time,0,eye)
  }
}

export function createSeated(figure,options={}){
  let body=loaded()?new Reader(figure,options,loaded()):null,last=null
  if(!body){
    figure.root.visible=false
    ready().then(library=>{body=new Reader(figure,options,library);figure.root.visible=true;if(last)body.update(...last)})
  }
  return {
    get body(){return body},
    update(time,eye){if(body)body.update(time,eye);else last=[time,eye]},
    greet(){if(body)body.noticed=body.last??0},
    react(point){
      const now=body?.last??0
      if(!body||now-body.hit<.45)return false
      body.hit=body.noticed=now
      body.side=point?.x<figure.root.getWorldPosition(new Vector3()).x?-1:1
      return true
    },
    reset(){if(body){body.hit=body.noticed=-100;body.last=null;body.side=0}}
  }
}
