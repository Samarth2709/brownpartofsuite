// Small quaternion and vector steps on flat arrays. Every function writes into
// an array the caller owns, so posing a figure allocates nothing.
const {sin,cos,sqrt,min,max,exp,hypot,atan2,acos,PI}=Math

export const clamp=(x,a=0,b=1)=>min(b,max(a,x))
export const mix=(a,b,t)=>a+(b-a)*t
export const smooth=(x,a=0,b=1)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t)}
// Zero speed and zero acceleration at both ends, for anything a person moves.
export const glide=(x,a=0,b=1)=>{const t=clamp((x-a)/(b-a));return t*t*t*(t*(6*t-15)+10)}
export const fade=(rate,dt)=>1-exp(-rate*dt)
export const turnTo=(a,b)=>{const d=(b-a)%(2*PI);return d>PI?d-2*PI:d<-PI?d+2*PI:d}

// Critically damped spring. `s` holds [value, speed].
export function spring(s,goal,rate,dt){
  const d=s[0]-goal,c=s[1]+rate*d,e=exp(-rate*dt)
  s[0]=goal+(d+c*dt)*e
  s[1]=(s[1]-rate*c*dt)*e
  return s[0]
}

export function qset(o,i,x,y,z,w){o[i]=x;o[i+1]=y;o[i+2]=z;o[i+3]=w}
export function qcopy(o,i,a,j){o[i]=a[j];o[i+1]=a[j+1];o[i+2]=a[j+2];o[i+3]=a[j+3]}
export function qmul(o,i,a,j,b,k){
  const ax=a[j],ay=a[j+1],az=a[j+2],aw=a[j+3],bx=b[k],by=b[k+1],bz=b[k+2],bw=b[k+3]
  o[i]=ax*bw+aw*bx+ay*bz-az*by
  o[i+1]=ay*bw+aw*by+az*bx-ax*bz
  o[i+2]=az*bw+aw*bz+ax*by-ay*bx
  o[i+3]=aw*bw-ax*bx-ay*by-az*bz
}
// conj(a) times b.
export function qdiv(o,i,a,j,b,k){
  const ax=-a[j],ay=-a[j+1],az=-a[j+2],aw=a[j+3],bx=b[k],by=b[k+1],bz=b[k+2],bw=b[k+3]
  o[i]=ax*bw+aw*bx+ay*bz-az*by
  o[i+1]=ay*bw+aw*by+az*bx-ax*bz
  o[i+2]=az*bw+aw*bz+ax*by-ay*bx
  o[i+3]=aw*bw-ax*bx-ay*by-az*bz
}
export function qunit(o,i){
  const l=1/(sqrt(o[i]*o[i]+o[i+1]*o[i+1]+o[i+2]*o[i+2]+o[i+3]*o[i+3])||1)
  o[i]*=l;o[i+1]*=l;o[i+2]*=l;o[i+3]*=l
}
export function qaxis(o,i,x,y,z,angle){
  const l=hypot(x,y,z)
  if(l<1e-9)return qset(o,i,0,0,0,1)
  const s=sin(angle/2)/l
  o[i]=x*s;o[i+1]=y*s;o[i+2]=z*s;o[i+3]=cos(angle/2)
}
// Rotation vector, whose length is the angle. Used to share one turn among
// several joints.
export function qvector(o,i,x,y,z){qaxis(o,i,x,y,z,hypot(x,y,z))}
export function vectorOf(o,i,q,j){
  let x=q[j],y=q[j+1],z=q[j+2],w=q[j+3]
  if(w<0){x=-x;y=-y;z=-z;w=-w}
  const s=hypot(x,y,z),k=s<1e-9?2:2*atan2(s,w)/s
  o[i]=x*k;o[i+1]=y*k;o[i+2]=z*k
}
export function qrot(o,i,q,j,x,y,z){
  const qx=q[j],qy=q[j+1],qz=q[j+2],qw=q[j+3]
  const tx=2*(qy*z-qz*y),ty=2*(qz*x-qx*z),tz=2*(qx*y-qy*x)
  o[i]=x+qw*tx+qy*tz-qz*ty
  o[i+1]=y+qw*ty+qz*tx-qx*tz
  o[i+2]=z+qw*tz+qx*ty-qy*tx
}
// Nearest turn from a towards b, by `t`. Fine for the small gaps between poses.
export function qlerp(o,i,a,j,b,k,t){
  const d=a[j]*b[k]+a[j+1]*b[k+1]+a[j+2]*b[k+2]+a[j+3]*b[k+3],s=1-t,u=d<0?-t:t
  o[i]=s*a[j]+u*b[k];o[i+1]=s*a[j+1]+u*b[k+1];o[i+2]=s*a[j+2]+u*b[k+2];o[i+3]=s*a[j+3]+u*b[k+3]
  qunit(o,i)
}
// Rotation whose second column is `along` and whose first is `side`, squared up
// against it. Limbs are described this way: the bone and its hinge.
export function qframe(o,i,sx,sy,sz,ax,ay,az){
  let l=1/(hypot(ax,ay,az)||1);ax*=l;ay*=l;az*=l
  const d=sx*ax+sy*ay+sz*az
  sx-=d*ax;sy-=d*ay;sz-=d*az
  l=1/(hypot(sx,sy,sz)||1);sx*=l;sy*=l;sz*=l
  const zx=sy*az-sz*ay,zy=sz*ax-sx*az,zz=sx*ay-sy*ax
  // Columns (s, a, z).
  const t=sx+ay+zz
  if(t>0){
    const s=.5/sqrt(t+1);o[i+3]=.25/s;o[i]=(az-zy)*s;o[i+1]=(zx-sz)*s;o[i+2]=(sy-ax)*s
  }else if(sx>ay&&sx>zz){
    const s=2*sqrt(1+sx-ay-zz);o[i+3]=(az-zy)/s;o[i]=.25*s;o[i+1]=(ax+sy)/s;o[i+2]=(zx+sz)/s
  }else if(ay>zz){
    const s=2*sqrt(1+ay-sx-zz);o[i+3]=(zx-sz)/s;o[i]=(ax+sy)/s;o[i+1]=.25*s;o[i+2]=(zy+az)/s
  }else{
    const s=2*sqrt(1+zz-sx-ay);o[i+3]=(sy-ax)/s;o[i]=(zx+sz)/s;o[i+1]=(zy+az)/s;o[i+2]=.25*s
  }
}
export const angleBetween=(a,j,b,k)=>2*acos(min(1,Math.abs(a[j]*b[k]+a[j+1]*b[k+1]+a[j+2]*b[k+2]+a[j+3]*b[k+3])))
