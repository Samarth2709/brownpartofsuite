// Turn a height picture into a normal without a tangent frame. Heights are in
// metres and distances are measured on the surface, so a crease keeps its true
// steepness however the picture is stretched. The green channel holds height.
export const relief=/* glsl */`
vec2 reliefSlope(sampler2D map,vec2 at,float full){
  vec2 size=vec2(textureSize(map,0)),px=max(fwidth(at)*size*.5,vec2(.75))/size;
  float x=texture2D(map,at+vec2(px.x,0.)).g-texture2D(map,at-vec2(px.x,0.)).g;
  float y=texture2D(map,at+vec2(0.,px.y)).g-texture2D(map,at-vec2(0.,px.y)).g;
  return vec2(x,y)*full/(2.*px);
}
vec3 reliefNormal(vec3 n,vec3 along,vec3 down,vec2 du,vec2 dv,vec2 slope){
  vec3 a=cross(down,n),b=cross(n,along);
  float d=dot(along,a);
  if(!(abs(d)>1e-13))return n;
  vec3 g=(dot(slope,du)*a+dot(slope,dv)*b)/d;
  float steep=length(g);
  // Nothing on skin or cloth is steeper than this once it is a pixel wide.
  // The test also catches slivers, where the division has no meaning.
  if(!(steep<1e4))return n;
  return normalize(n-g*min(1.,1.6/max(steep,1e-5)));
}
`
