import * as T from 'three'
import {avenue,blocks,coast,curb,halfBlock,palms} from './drivePhysics.js'

const {sin,cos,PI}=Math
const atmosphere=`
  const vec3 sun=vec3(-.184,.123,-.975);
  const vec3 haze=vec3(.92,.412,.30);
  float hash(vec2 p){
    return fract(52.982*fract(dot(p,vec2(.06711,.00584))));
  }
  float noise(vec2 p){
    vec2 i=floor(p),f=fract(p);
    f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
               mix(hash(i+vec2(0,1)),hash(i+vec2(1)),f.x),f.y);
  }
  vec3 aerial(vec3 c, float distance){
    return mix(c,haze,1.-exp(-.000017*distance*distance));
  }`

const worldVertex=`
  varying vec3 p;
  void main(){
    p=(modelMatrix*vec4(position,1.)).xyz;
    gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
  }`

function horizon(scene,shadows){
  const sky=new T.Mesh(new T.SphereGeometry(1450,32,16),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,vertexShader:worldVertex,
    fragmentShader:atmosphere+`
      varying vec3 p;
      void main(){
        vec3 ray=normalize(p-cameraPosition);
        float r=length(ray-sun),h=max(ray.y,0.);
        vec3 c=mix(haze,vec3(.26,.19,.59),smoothstep(.05,.29,h));
        c=mix(c,vec3(.048,.15,.49),smoothstep(.35,.76,h));
        vec2 uv=ray.xz/max(.01,h)*vec2(1.,6.);
        float clouds=noise(uv*.7)+.32*noise(uv*2.);
        c=mix(c,vec3(1.,.63,.52),smoothstep(.73,1.,clouds)*smoothstep(.08,.3,h)*.52);
        c+=vec3(.49,.25,.025)*exp(-6.*r);
        c=mix(c,vec3(1.,.97,.71),1.-smoothstep(.061,.064,r));
        float x=atan(ray.x,ray.z);
        float ridge=noise(vec2(x*5.,0.))*.06+noise(vec2(x*22.,1.))*.026;
        c=mix(c,vec3(.54,.29,.38),1.-smoothstep(ridge,ridge+.002,h));
        c=mix(c,vec3(.32,.20,.33),1.-smoothstep(.55*ridge,.55*ridge+.002,h));
        gl_FragColor=vec4(c,1.);
      }`
  }))
  sky.renderOrder=-10
  scene.add(sky)
  const clock={value:0}
  const floor=new T.Mesh(new T.PlaneGeometry(2500,2500),new T.ShaderMaterial({
    uniforms:{shadows:{value:shadows},clock},vertexShader:worldVertex,
    fragmentShader:atmosphere+`
      varying vec3 p;
      uniform float clock;
      uniform sampler2D shadows;
      const float edge=${(coast+curb+2.3).toFixed(2)},street=${avenue.toFixed(1)};
      float line(float d,float width,float aa){
        return 1.-smoothstep(width-aa,width+aa,abs(d));
      }
      void main(){
        vec2 q=p.xz;
        vec3 ray=normalize(p-cameraPosition);
        float dist=length(p-cameraPosition);
        if(max(abs(p.x),abs(p.z))>edge){
          vec2 uv=q*vec2(.5,2.)+vec2(clock*.3,clock);
          float ripples=noise(uv)+.34*noise(uv*2.9);
          float glint=exp(-10.*length(ray.xz-sun.xz));
          vec3 water=mix(vec3(.017,.20,.26),vec3(.35,.17,.38),ripples*.65);
          water+=vec3(1.,.63,.24)*glint*(.35+smoothstep(.42,.83,ripples));
          gl_FragColor=vec4(mix(water,haze,smoothstep(90.,530.,dist)*.69),1.);
          return;
        }
        vec2 grid=abs(mod(q+street*.5,street)-street*.5);
        float d=min(grid.x,grid.y),lengthwise=max(grid.x,grid.y);
        float aa=clamp(.65*max(fwidth(grid.x),fwidth(grid.y)),.015,.5);
        float wear=noise(q*.22)*.012+hash(floor(q*16.))*.012;
        vec3 c=vec3(.032,.032,.053)+wear;
        c+=vec3(.085,.042,.032)*pow(max(0.,dot(ray.xz,sun.xz)),24.)*(.25+noise(q*.91));
        float outline=line(d-9.55,.095,aa);
        float dash=line(d-4.85,.11,aa)*step(3.,mod(lengthwise,7.));
        float middle=line(d-.23,.076,aa);
        float stripes=line(mod(d+.62,1.24)-.62,.42,aa)*line(lengthwise-12.,1.57,aa)*step(d,9.4);
        float paint=smoothstep(12.,14.,lengthwise);
        c=mix(c,vec3(.77,.70,.63),max((outline+dash)*paint,stripes*.88));
        c=mix(c,vec3(.99,.51,.08),middle*paint);
        float tile=step(.042,min(mod(q.x,2.),mod(q.y,2.)));
        c=mix(c,vec3(.56,.33,.30)*(.86+.14*tile),smoothstep(9.98,10.05,d));
        c*=texture2D(shadows,.5+q/512.).rgb;
        gl_FragColor=vec4(aerial(c,dist),1.);
      }`
  }))
  floor.rotation.x=-PI/2
  scene.add(floor)
  return clock
}

// Repeated surfaces share one draw per material, including the window grid.
// Window positions are derived from world coordinates so towers stay cheap.
function surface(windows=false){
  return new T.ShaderMaterial({
    side:T.DoubleSide,
    vertexShader:`
      varying vec3 p,n,tint;
      void main(){
        mat4 m=modelMatrix*instanceMatrix;
        p=(m*vec4(position,1.)).xyz;
        n=normalize(mat3(m)*normal);
        tint=instanceColor;
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader:atmosphere+`
      varying vec3 p,n,tint;
      void main(){
        vec3 eye=cameraPosition-p;
        vec3 c=tint*(vec3(.46,.41,.57)+vec3(.83,.50,.22)*max(dot(n,sun),0.)+.27*n.y);
        ${windows?`
        if(abs(n.y)<.5){
          vec2 uv=vec2((p.x+p.z)*.42,p.y*.32);
          vec2 tile=abs(fract(uv)-.5);
          float panel=step(tile.x,.426)*step(tile.y,.33);
          float reflection=clamp(.5+.5*reflect(-normalize(eye),n).y,0.,1.);
          vec3 glass=mix(vec3(.042,.04,.115),vec3(.38,.23,.38),reflection);
          glass+=vec3(.8,.36,.08)*step(.84,hash(floor(uv)+floor(n.xz*2.)));
          glass+=vec3(.25,.114,.012)*pow(max(0.,dot(reflect(-normalize(eye),n),sun)),8.);
          c=mix(c,glass,panel);
          c*=.62+.38*smoothstep(0.,12.,p.y);
        }`:''}
        gl_FragColor=vec4(aerial(c,length(eye)),1.);
      }`
  })
}

function batch(parent,geometry=new T.BoxGeometry(),material=surface()){
  const transforms=[],colors=[],obj=new T.Object3D()
  return {
    add(color,x,y,z,w,h,d,rx=0,ry=0,rz=0){
      obj.position.set(x,y,z);obj.scale.set(w,h,d);obj.rotation.set(rx,ry,rz)
      obj.updateMatrix()
      transforms.push(obj.matrix.clone());colors.push(new T.Color(color))
    },
    build(){
      const mesh=new T.InstancedMesh(geometry,material,transforms.length)
      for(let i=0;i<transforms.length;i++){
        mesh.setMatrixAt(i,transforms[i]);mesh.setColorAt(i,colors[i])
      }
      parent.add(mesh)
    }
  }
}

function frond(){
  const vertices=[]
  for(let i=0;i<=6;i++){
    const t=i/6,w=Math.sin(PI*t)*.46,h=1.15*Math.sin(t*PI)-t*.65
    vertices.push(t*3.9,h,-w,t*3.9,h+.3*w,0,t*3.9,h,w)
  }
  const g=new T.BufferGeometry(),index=[]
  g.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
  for(let i=0;i<18;i+=3)for(let j=i;j<i+2;j++)index.push(j,j+1,j+3,j+1,j+4,j+3)
  g.setIndex(index);g.computeVertexNormals()
  return g
}

function wheel(scene){
  const pivot=new T.Group()
  pivot.position.set(-283,24,73)
  scene.add(pivot)
  const rim=batch(pivot)
  for(let i=0;i<32;i++){
    const angle=i*PI/16,dy=cos(angle),dx=sin(angle)
    rim.add(0xffecd4,dx*21,dy*21,0,4.5,.36,.62,0,0,-angle)
    if(i%2)continue
    rim.add(0xeecab9,dx*10.5,dy*10.5,0,.23,21,.4,0,0,-angle)
    rim.add(i%4?0x1adce6:0xf95563,dx*21,dy*21,0,2.6,2.4,3.1,0,0,-angle)
  }
  rim.build()
  return pivot
}

export function city(scene){
  let seed=206
  const random=()=>((seed=(1664525*seed+1013904223)>>>0)/4294967296)
  const randomTint=colors=>colors[Math.floor(random()*colors.length)]
  const buildings=batch(scene,new T.BoxGeometry(),surface(true)),details=batch(scene)
  const trunks=batch(scene,new T.CylinderGeometry(.15,.32,1,7)),leaves=batch(scene,frond())
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=1024
  const ink=canvas.getContext('2d')
  ink.setTransform(2,0,0,2,512,512)
  ink.fillStyle='#fff';ink.fillRect(-256,-256,512,512)
  ink.fillStyle='#69618e'
  const shadows=new T.CanvasTexture(canvas)
  shadows.flipY=false
  const clock=horizon(scene,shadows)
  function palm(x,z){
    const h=6+random()*5,tilt=random()*.19-.095
    trunks.add(0x975854,x,h/2,z,1,h,1,0,0,tilt)
    for(let i=0;i<12;i++){
      const a=i*2.4
      leaves.add(i%2?0x159074:0x1c6054,x-h*tilt/2,h,z,1,1,1,0,a,i%2?.49:-.23)
    }
    ink.beginPath();ink.moveTo(x,z);ink.lineTo(x+h*.56,z+h*1.65)
    ink.lineWidth=.5;ink.strokeStyle=ink.fillStyle;ink.stroke()
    ink.beginPath();ink.ellipse(x+h*.56,z+h*1.65,2.8,4,-.4,0,PI*2);ink.fill()
  }
  function tower(x,z,w,d,h,color){
    buildings.add(color,x,h/2,z,w,h,d)
    details.add(0xffd6bb,x,h,z,w+.5,.6,d+.5)
    details.add(0x826778,x,h+1.4,z,w*.5,2.4,d*.6)
    if(h>32)details.add(0x725669,x,h+6,z,.3,10,.3)
    const a=x-w/2,b=x+w/2,c=z-d/2,e=z+d/2
    ink.beginPath();ink.moveTo(a,c);ink.lineTo(b,c);ink.lineTo(b+h*.6,c+h*1.6)
    ink.lineTo(b+h*.6,e+h*1.6);ink.lineTo(a+h*.6,e+h*1.6);ink.lineTo(a,e);ink.fill()
  }
  for(const {x,z} of blocks){
    const size=halfBlock*2
    const palette=[0xf58474,0x6495bb,0xffcc9c,0x8a91b8,0x6cc9bd,0xffe3ca]
    const trim=randomTint([0xff506a,0x53f8e2,0xffce63])
    buildings.add(0xe7bea8,x,2.5,z,size,5,size)
    details.add(trim,x,4.1,z,size+.65,.42,size+.65)
    for(const a of [-1,1])for(const b of [-1,1]){
      const h=8+Math.floor(random()**2*(x<-180?20:64))
      tower(x+a*12,z+b*12,17+random()*5,16+random()*6,h,randomTint(palette))
    }
  }
  for(const p of palms)palm(p.x,p.z)
  const rail=coast+curb+2
  for(const s of [-1,1]){
    details.add(0xffecce,rail*s,.46,0,.36,.92,rail*2)
    details.add(0xffecce,0,.46,rail*s,rail*2,.92,.36)
    for(let i=-240;i<242;i+=12){
      details.add(0xea545b,rail*s,.46,i,.43,.86,4)
      details.add(0xea545b,i,.46,rail*s,4,.86,.43)
    }
    details.add(0xe5d5c2,-283+s*5,11.6,73,1.5,25,1.5,0,0,s*.41)
  }
  details.add(0x926070,-267,.8,73,42,1.3,9)
  for(let i=0;i<14;i++){
    const x=-310-random()*115,z=random()*600-300
    details.add(0xffcc9c,x,.7,z,3,1.4,11)
    details.add(0xffecdf,x,8,z,.19,16,.19)
    details.add(0xffecdf,x,6,z+2.6,.17,8,4.1,-.18)
  }
  buildings.build();details.build();trunks.build();leaves.build()
  const ferris=wheel(scene)
  return {
    update(dt){ferris.rotation.z+=dt*.16;clock.value+=dt},
    dispose(){shadows.dispose()}
  }
}
