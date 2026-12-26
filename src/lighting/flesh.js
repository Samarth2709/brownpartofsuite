// How a person takes the room's light. Skin passes red light further than
// green or blue, so its shadows end in a warm edge and thin parts glow. Hair
// reflects along its strands. The materials in people/look fill in the values.
export const fleshFunctions=/* glsl */`
#ifdef H_PERSON
  // How open a place is to the room, and how far that dims single lamps too.
  float personOpen=1.,personHush=.5;
  // Light that bounces between nearby skin and cloth keeps their colour.
  vec3 personBounce(float open,vec3 albedo){
    vec3 a=2.0404*albedo-.3324,b=-4.7951*albedo+.6417,c=2.7552*albedo+.6903;
    return max(vec3(open),((open*a+b)*open+c)*open);
  }
  float personGloss(float open,float nv,float rough){
    return clamp(pow(nv+open,exp2(-16.*rough-1.))-1.+open,0.,1.);
  }
#endif
#ifdef H_FLESH
  // Curvature in 1/m, flesh behind the surface in m, and an oily second lobe.
  float fleshCurve=30.,fleshThick=.03,fleshOil=.15,fleshF0=.028;
  vec3 fleshReach=vec3(.0021,.00085,.00045);
  vec3 fleshSoft=vec3(.78,.42,.16);
  vec3 fleshGlow=vec3(.0046,.0014,.0009);
  vec3 fleshRound(vec3 x,vec3 w){
    return (x+sqrt(x*x+w*w))/(1.+sqrt(1.+w*w));
  }
  float fleshLobe(float a2,float nh,float nl,float nv){
    float k=nh*nh*(a2-1.)+1.;
    float v=nl*sqrt(a2+(1.-a2)*nv*nv)+nv*sqrt(a2+(1.-a2)*nl*nl);
    return .5*a2/(3.14159265*k*k*max(v,.0001));
  }
#endif
#ifdef H_HAIR
  // Unit direction of the strand in view space, its colour, and how deep it
  // lies under the others.
  vec3 strandAlong=vec3(0.,1.,0.),strandTint=vec3(.1);
  float strandShift=0.,strandLean=1.,strandDeep=0.,strandRough=.3,strandShine=1.;
  float strandLobe(float shift,float rough,vec3 h,vec3 n){
    vec3 t=normalize(strandAlong+n*shift);
    float th=dot(t,h),s2=max(0.,1.-th*th),e=1./(rough*rough);
    return smoothstep(-1.,.0,th)*exp(-(1.-s2)*e)*sqrt(e)*.36;
  }
#endif
`

// Direct light from one lamp. light is unshadowed, seen is visibility and
// spread the square of the lamp's apparent radius.
export const fleshLight=/* glsl */`
#ifdef H_FLESH
{
  vec3 L=directLight.direction,V=geometryViewDir,N=geometryNormal,S=nonPerturbedNormal;
  float sharp=dot(N,L),broad=dot(S,L);
  vec3 facing=mix(vec3(sharp),vec3(broad),fleshSoft);
  vec3 body=fleshRound(facing,1.35*fleshCurve*fleshReach);
  // Open the last of the shadow to red first.
  vec3 reach=pow(vec3(seen),vec3(.70,1.,1.14));
  float cavity=mix(1.,personOpen,.45);
  vec3 through=exp(-fleshThick/fleshGlow)*clamp(.22-.78*broad,0.,1.)*roomSeen;
  reflectedLight.directDiffuse+=light*material.diffuseContribution*RECIPROCAL_PI*(.965*body*reach*cavity+.6*through);
  float nl=clamp(sharp,0.,1.)*smoothstep(-.02,.12,broad);
  if(nl>0.&&seen>0.){
    vec3 H=normalize(L+V);
    float nh=clamp(dot(N,H),0.,1.),nv=clamp(dot(N,V),.03,1.),vh=clamp(dot(V,H),0.,1.);
    float a=pow4(material.roughness)+.22*spread,b=pow4(.52*material.roughness)+.22*spread;
    float f=fleshF0+(1.-fleshF0)*pow(1.-vh,5.);
    reflectedLight.directSpecular+=light*seen*nl*f*cavity*mix(fleshLobe(a,nh,nl,nv),fleshLobe(b,nh,nl,nv),fleshOil);
  }
}
#endif
#ifdef H_HAIR
{
  vec3 L=directLight.direction,V=geometryViewDir,N=geometryNormal;
  vec3 H=normalize(L+V);
  float broad=dot(N,L),wrap=clamp(.5+.5*broad,0.,1.),lit=seen*mix(1.,personOpen,.5);
  // A volume of strands: light seeps round it and dims with depth.
  float body=mix(wrap*wrap,clamp(broad,0.,1.),.35);
  reflectedLight.directDiffuse+=light*lit*material.diffuseContribution*RECIPROCAL_PI*body;
  float rim=pow(clamp(1.-dot(V,N),0.,1.),3.),front=smoothstep(-.15,.45,broad)*lit*strandShine*(1.-.75*strandDeep);
  float w=strandRough+.35*sqrt(spread);
  float one=strandLobe(-.10*strandLean+strandShift,w,H,N),two=strandLobe(.16*strandLean+strandShift,1.7*w,H,N);
  reflectedLight.directSpecular+=light*front*(.029*one*(1.+rim)+.085*two*strandTint);
  // Light from behind shows through the outer strands.
  float past=pow(clamp(-dot(L,V),0.,1.),5.)*(1.-abs(dot(strandAlong,L)));
  reflectedLight.directSpecular+=light*lit*past*rim*.22*strandTint;
}
#endif
`
