import * as T from 'three'

// The person holding the camera, as a tapered upright body. It dims bounced
// light and the lamps too weak to earn a drawn silhouette in figures.js. On the
// way up the first flight the visitor stands between the lobby lamps and the
// risers, so the steps ahead are darker than the walls.
export function visitorShade(){
  const uniforms={hVisitor:{value:new T.Vector4(0,-1e3,0,-1e3)}}
  return {uniforms,
    // Stand where the drawn figure stands: over the hips, up to the eyes.
    fit(limbs){
      if(!limbs)return
      const mean=k=>(limbs[k]+limbs[k+4]+limbs[24+k]+limbs[28+k]+limbs[32+k]+limbs[36+k])/6
      uniforms.hVisitor.value.set(mean(0),.5*(limbs[1]+limbs[5])+.02,mean(2),Math.min(limbs[85]-limbs[83],limbs[133]-limbs[131]))
    },
    // The eye, the way it faces, and the height of whatever holds them up.
    follow(eye,yaw,support){
      const back=.10
      uniforms.hVisitor.value.set(eye.x+back*Math.sin(yaw),eye.y+.02,eye.z+back*Math.cos(yaw),support)
    }}
}

export const visitorFunctions=/* glsl */`
uniform vec4 hVisitor;
// Half-width at a depth below the eye: head, shoulders, then legs.
float hGirth(float below){
  return .095+.125*smoothstep(.10,.34,below)-.105*smoothstep(.62,1.45,below);
}
// Share of the cosine-weighted hemisphere taken up by the body.
float hVisitorCover(vec3 pos,vec3 n){
  vec2 h=hVisitor.xz-pos.xz;
  float d2=dot(h,h);
  float over=pos.y-hVisitor.y,under=hVisitor.w-pos.y;
  if(d2>4.8||over>1.2||under>1.9)return 0.;
  float d=sqrt(max(d2,.0004)),top=-over,foot=under+.03;
  float width=asin(min(1.,hGirth(clamp(top-.35*d,0.,1.5))/d));
  float a=inversesqrt(d2+top*top+.0004),b=inversesqrt(d2+foot*foot+.0004);
  vec2 s=vec2(top*a,foot*b),c=vec2(d*a,d*b);
  // A level surface sees only what is on its own side of the horizon.
  vec2 side=n.y>0.?max(s,0.):min(s,0.);
  vec2 wide=.5*(atan(s,c)+s*c),tall=.5*side*side;
  float facing=dot(n.xz,h)/d;
  float cover=.6366*width*(facing*(wide.x-wide.y)+n.y*(tall.x-tall.y));
  // In a corridor less than a metre wide the body fills the way the light
  // comes in, so it takes more than its even share of the hemisphere.
  cover=1.-pow(1.-clamp(cover,0.,.9),1.4);
  // Between two legs there is more light than inside one pillar.
  cover*=mix(.3,1.,smoothstep(.06,.5,d));
  return min(cover,.86)*(1.-smoothstep(2.6,4.8,d2))
    *(1.-smoothstep(.7,1.2,over))*(1.-smoothstep(1.2,1.9,under));
}
// One lamp of finite size behind the body. Closest approach of the ray to
// the upright axis, with a penumbra as wide as the lamp appears from there.
float hVisitorVisibility(vec3 pos,vec3 toward,float lamp){
  vec2 h=hVisitor.xz-pos.xz,l=toward.xz;
  float along=clamp(dot(h,l)/max(dot(l,l),.0001),0.,1.);
  float y=clamp(pos.y+along*toward.y,hVisitor.w+.08,hVisitor.y);
  vec3 axis=vec3(h.x,y-pos.y,h.y);
  along=clamp(dot(axis,toward)/dot(toward,toward),0.,1.);
  float gap=distance(axis,along*toward);
  float soft=.018+lamp*along;
  float girth=hGirth(hVisitor.y-y);
  if(along<=.0||gap>girth+soft)return 1.;
  return 1.-.94*min(1.,1.2*girth/soft)*smoothstep(-soft,soft,girth-gap);
}
`
