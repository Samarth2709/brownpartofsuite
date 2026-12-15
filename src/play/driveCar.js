import * as T from 'three'

const {PI,sin,cos,abs,min}=Math
const black=0x181525,glass=0x202b48,silver=0xe3dbea

// A single vertex-coloured mesh per body keeps the traffic and all the trim
// inexpensive. Sections run nose to tail, with a chamfer under the sill.
function bodywork(){
  const positions=[],colors=[],indices=[]
  function shape(rings,paint){
    const start=positions.length/3,n=rings[0].length
    const color=new T.Color(paint)
    for(const ring of rings)for(const [x,y,z] of ring){
      positions.push(x,y,z);colors.push(color.r,color.g,color.b)
    }
    const end=start+(rings.length-1)*n
    for(let i=start;i<end;i++){
      const j=(i-start)%n===n-1?i+1-n:i+1
      indices.push(i,j,j+n,i,j+n,i+n)
    }
    for(let i=1;i<n-1;i++)indices.push(start,start+i+1,start+i,end,end+i,end+i+1)
  }
  function box(color,x,y,z,w,h,d){
    const a=x-w/2,b=x+w/2,c=y-h/2,e=y+h/2
    shape([z-d/2,z+d/2].map(f=>[[a,c,f],[b,c,f],[b,e,f],[a,e,f]]),color)
  }
  function shell(color,sections){
    shape(sections.map(([z,w,y,h,u,top])=>[
      [.87*-w,y,z],[.87*w,y,z],[w,y+.07,z],[w,h,z],
      [u,top,z],[-u,top,z],[-w,h,z],[-w,y+.07,z]
    ]),color)
  }
  function geometry(){
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    g.setIndex(indices)
    const flat=g.toNonIndexed()
    flat.computeVertexNormals()
    return flat
  }
  return {shell,box,geometry}
}

function coupe(paint,hero=false){
  const {shell,box,geometry}=bodywork()
  shell(paint,[
    [-2.27,.83,.2,.41,.74,.51],[-2.08,.98,.16,.56,.86,.68],[-1.46,1.035,.15,.68,.85,.77],
    [-.72,.98,.16,.69,.78,.8],[.73,.99,.16,.72,.84,.82],[1.43,1.07,.17,.77,.92,.89],
    [2.06,1.035,.22,.76,.91,.87],[2.2,.93,.32,.68,.85,.78]
  ])
  shell(glass,[[-1.03,.76,.68,.72,.7,.79],[-.27,.81,.7,.77,.62,1.22],
    [.48,.84,.71,.8,.64,1.23],[1.55,.84,.74,.79,.73,.9]])
  box(paint,0,1.224,.105,1.29,.045,.81)
  box(black,0,.482,2.197,1.87,.24,.047)
  box(black,0,.242,2.07,1.86,.174,.28)
  box(black,0,.265,-2.262,1.45,.16,.035)
  for(const side of [-1,1]){
    box(0xfff4c9,side*.604,.465,-2.234,.414,.068,.104)
    box(0xe9323e,side*.57,.53,2.225,.616,.065,.028)
  }
  if(hero){
    box(black,0,.178,-2.195,1.93,.057,.23)
    // Recessed bonnet vents visible from the driver's camera.
    for(const s of [-1,1]){
      for(let i=0;i<4;i++)box(black,s*.458,.704+.0145*i,-1.982+.10*i,.301,.018,.066)
    }
    box(black,0,.974,1.976,2.19,.061,.26)
    box(paint,0,.998,1.964,2.178,.024,.23)
    box(0xf7e7a0,0,.472,2.23,.38,.136,.02)
    for(let j=-2;j<=2;j++)box(black,j*.05,.479,2.243,.029,.073,.014)
    box(silver,0,.71,2.17,.214,.019,.017)
    box(silver,0,.687,2.197,.09,.019,.017)
    for(let i=0;i<6;i++)box(black,0,1.197-i*.048,.656+i*.15,1.39+i*.022,.037,.117)
    for(let i=-2;i<=2;i++)box(black,i*.148,.177,2.138,.028,.15,.254)
    for(const s of [-1,1]){
      box(paint,s*1.063,.852,-.622,.242,.104,.145)
      box(black,s*.573,.907,1.97,.072,.156,.146)
      box(black,s*1.074,1.006,1.983,.041,.151,.37)
      box(black,s*.983,.155,0,.077,.105,2.037)
      box(black,s*.773,.942,.356,.079,.338,.105)
      for(let j=0;j<2;j++){
        box(silver,s*(.625+j*.196),.252,2.222,.174,.128,.09)
        box(black,s*(.625+j*.196),.252,2.27,.142,.092,.012)
      }
    }
  }else{
    for(const s of [-1,1])for(const t of [-1,1])box(black,s*.92,.32,t*1.39,.267,.65,.61)
  }
  return geometry()
}

function wheel(){
  const {box,geometry}=bodywork()
  for(let i=0;i<5;i++)box(silver,0,.12,0,.05,.22,.046)
  // Wheel axle is X. Rotate each spoke's corners about the same hub.
  const g=geometry(),positions=g.attributes.position,normals=g.attributes.normal
  const v=new T.Vector3(),axis=new T.Vector3(1,0,0)
  for(let i=0;i<positions.count;i++){
    const a=2*PI*Math.floor(i*5/positions.count)/5
    for(const attr of [positions,normals]){
      v.fromBufferAttribute(attr,i).applyAxisAngle(axis,a)
      attr.setXYZ(i,v.x,v.y,v.z)
    }
  }
  return g
}

function shadow(){
  const plane=new T.Mesh(new T.PlaneGeometry(4.7,7.8),new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:`
      varying vec2 v;
      void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
    `,
    fragmentShader:`
      varying vec2 v;
      void main(){
        vec2 d=max(vec2(0.),(abs(v-.5)-vec2(.19,.24))*vec2(1.,1.4));
        gl_FragColor=vec4(.002,.001,.006,.91*(1.-smoothstep(.025,.29,length(d))));
      }
    `
  }))
  plane.rotation.x=-PI/2
  plane.position.set(.16,.018,.52)
  return plane
}

function exhaust(){
  return new T.Mesh(new T.ConeGeometry(.19,1.18,16,1,true).rotateX(PI/2),
    new T.ShaderMaterial({
      transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide,
      vertexShader:`
        varying float tip,edge;
        void main(){
          tip=uv.y;
          edge=abs(normalize(normalMatrix*normal).z);
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }
      `,
      fragmentShader:`
        varying float tip,edge;
        void main(){
          float hot=smoothstep(.1,.68,edge)*(1.-tip);
          vec3 c=mix(vec3(.12,.19,1.),vec3(.28,1.,.98),hot);
          gl_FragColor=vec4(c,(.18+.85*hot)*(1.-tip));
        }
      `
    }))
}

// Join successive rear wheel contact patches as a pair of ribbons. Reuse the
// oldest triangles once the buffer fills, with no allocations while sliding.
function skidMarks(scene,car){
  const pos=new T.BufferAttribute(new Float32Array(36*168),3).setUsage(T.DynamicDrawUsage)
  const g=new T.BufferGeometry().setAttribute('position',pos)
  g.setDrawRange(0,0)
  const strips=new T.Mesh(g,new T.MeshBasicMaterial({
    color:0x131226,transparent:true,opacity:.74,side:T.DoubleSide,depthWrite:false
  }))
  strips.frustumCulled=false
  scene.add(strips)
  let pointer=0,started=false,x,z,a
  return function update(){
    if(!car.time&&!car.lap){pointer=0;g.setDrawRange(0,0)}
    if(abs(car.slip)<4&&(!car.braking||abs(car.speed)<6)){started=false;return}
    if(started){
      if((x-car.x)**2+(z-car.z)**2<.04)return
      for(let side=-1;side<=1;side+=2){
        for(let i=0;i<6;i++){
          const prev=i===0||i===1||i===3
          const angle=prev?a:car.angle
          const offset=.93*side+(i===0||i===2||i===4?-.112:.112)
          pos.setXYZ(pointer++,(prev?x:car.x)+offset*cos(angle)-1.4*sin(angle),.009,
            (prev?z:car.z)+offset*sin(angle)+1.4*cos(angle))
        }
      }
      g.setDrawRange(0,Math.max(g.drawRange.count,pointer))
      pointer%=pos.count
      pos.needsUpdate=true
    }
    started=true;x=car.x;z=car.z;a=car.angle
  }
}

export function cars(scene,state){
  const sunlight=new T.DirectionalLight(0xffe3b8,3.2)
  sunlight.position.set(-.33,.55,-.929)
  scene.add(sunlight,new T.HemisphereLight(0xffecff,0xb390cc,1.91))
  const material=new T.MeshPhongMaterial({vertexColors:true,shininess:30,specular:0x62505e})
  const player=new T.Group(),body=new T.Mesh(coupe(0xff401d,true),material)
  const shade=shadow()
  const skids=skidMarks(scene,state)
  player.add(body,shade);scene.add(player)
  const lamps=new T.MeshBasicMaterial({color:0xff443a})
  const wheels=[],tyre=new T.CylinderGeometry(.362,.362,.31,20).rotateZ(PI/2)
  const rubber=new T.MeshBasicMaterial({color:0x181523})
  const spokes=wheel(),flames=[]
  for(const s of [-1,1]){
    const led=new T.Mesh(new T.BoxGeometry(.585,.052,.018),lamps)
    led.position.set(s*.57,.531,2.244)
    const glow=exhaust()
    glow.visible=false
    glow.position.set(s*.72,.247,2.84)
    flames.push(glow)
    body.add(led,glow)
    for(const t of [-1,1]){
      const wheel=new T.Mesh(tyre,rubber),rim=new T.Mesh(spokes,material)
      wheel.position.set(s*.958,.36,t*1.46)
      rim.position.x=s*.159
      wheel.add(rim);player.add(wheel)
      wheels.push(wheel)
    }
  }
  const traffic=[0x72b8cb,0xffd467,0xe0dce5,0x64548d].map(color=>coupe(color))
  const others=state.traffic.map((_,i)=>{
    const other=new T.Mesh(traffic[i%4],material)
    other.add(shade.clone());scene.add(other)
    return other
  })
  return function update(){
    skids()
    player.position.set(state.x,0,state.z)
    player.rotation.y=-state.angle
    body.rotation.z=.047*state.steer*min(1,abs(state.speed)/14)
    body.rotation.x=state.braking?-.032:state.boosting?.025:0
    lamps.color.set(state.braking?0xffd8a0:0xff4934)
    for(const glow of flames){
      glow.visible=state.boosting&&state.speed>1
      glow.scale.z=.94+.21*sin(state.time*54)
      glow.position.z=2.26+.59*glow.scale.z
    }
    for(const wheel of wheels){
      wheel.rotation.set(-state.roll,wheel.position.z<0?-.36*state.steer:0,0,'YXZ')
    }
    others.forEach((other,i)=>{
      const {x,z,angle}=state.traffic[i]
      other.position.set(x,0,z);other.rotation.y=-angle
    })
  }
}
