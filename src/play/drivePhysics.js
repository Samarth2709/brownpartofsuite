// Metres, seconds, clockwise headings from north (-Z). Both the city renderer
// and the physics use the same avenues, block footprints and checkpoint order.
export const avenue=78, coast=3*avenue, curb=10, frontage=14
const {abs,cos,sin,min,max,hypot,sign,PI}=Math
const clamp=(v,a,b)=>max(a,min(b,v))
export const gates=[
  [-3,1.5],[-3,-.5],[-3,-2.5],[-1.5,-3],[.5,-3],[1,-1.5],
  [1,.5],[2.5,1],[3,2.5],[1.5,3],[-.5,3],[-2.5,3],[-3,2.5]
].map(([x,z])=>({x:x*avenue,z:z*avenue,eastWest:!Number.isInteger(x)}))

export const blocks=[]
for(let i=-3;i<3;i++)for(let j=-3;j<3;j++){
  blocks.push({x:(i+.5)*avenue,z:(j+.5)*avenue})
}
export const halfBlock=avenue/2-frontage
export const palms=[]
for(const {x,z} of blocks)for(const i of [-1,1])for(const j of [-1,1]){
  palms.push({x:x+i*(halfBlock+2.5),z:z+j*15})
}
for(let i=-3;i<3;i++){
  for(let j=0;j<4;j++)palms.push({x:-coast-11,z:(i+(j+.34)/4)*avenue})
  for(const s of [-1,1])palms.push({x:avenue*(i+.33),z:s*(coast+11)})
}

// Traffic circulates continuously around rectangular routes. Each corner
// joins two tangents with a quarter-circle that's inside the intersection.
function trafficCar(i){
  const r=13,lane=6.7
  const x=(-3+i%4)*avenue-lane,z=(-3+(i*3)%4)*avenue-lane
  const w=3*avenue+2*lane-2*r,d=(i===0?6:2+i%2)*avenue+2*lane-2*r
  const bend=PI*r/2,perimeter=2*(w+d)+4*bend
  // One car cruises north on the promenade just ahead of the player.
  let distance=i===0?perimeter-bend-(2*avenue-z-r):(.15+i*.382)%1*perimeter
  const speed=8+i%5*1.2
  function update(dt,car){
    if(dt){
      const dx=car.x-this.x,dz=car.z-this.z
      const ahead=dx*sin(this.angle)-dz*cos(this.angle)
      if(ahead>0&&ahead<6&&abs(dx*cos(this.angle)+dz*sin(this.angle))<2.1)return
      distance=(distance+speed*dt)%perimeter
    }
    let s=distance
    for(let side=0;side<4;side++){
      const len=side%2?d:w
      if(s>len+bend){s-=len+bend;continue}
      const a=side*PI/2,t=max(0,s-len)/r
      const along=min(len,s)+r*sin(t),across=r*(1-cos(t))
      this.x=x+r+(side===1?w+r:side===2?w:side===3?-r:0)+along*cos(a)-across*sin(a)
      this.z=z+(side===1?r:side===2?d+2*r:side===3?d+r:0)+along*sin(a)+across*cos(a)
      this.angle=a+t+PI/2
      break
    }
  }
  const vehicle={update}
  vehicle.update(0)
  return vehicle
}

function boundary(car,axis,limit,normal){
  car[axis]=limit
  const velocity=axis==='x'?'vx':'vz'
  if(car[velocity]*normal<0)car[velocity]*=-.22
}

function collide(car){
  for(const other of car.traffic)avoid(car,other,false)
  for(const tree of palms)avoid(car,tree,true)

  // Allow the nose and tail to swing through a corner as the car turns.
  const rx=1+abs(sin(car.angle))*1.1,rz=1+abs(cos(car.angle))*1.1
  const rail=coast+curb+2
  if(abs(car.x)>rail-rx)boundary(car,'x',sign(car.x)*(rail-rx),-sign(car.x))
  if(abs(car.z)>rail-rz)boundary(car,'z',sign(car.z)*(rail-rz),-sign(car.z))
  const x=(Math.floor(car.x/avenue)+.5)*avenue,z=(Math.floor(car.z/avenue)+.5)*avenue
  const dx=car.x-x,dz=car.z-z,px=halfBlock+rx-abs(dx),pz=halfBlock+rz-abs(dz)
  if(px>0&&pz>0){
    if(px<pz)boundary(car,'x',x+sign(dx)*(halfBlock+rx),sign(dx))
    else boundary(car,'z',z+sign(dz)*(halfBlock+rz),sign(dz))
  }
}

function avoid(car,other,tree){
  const dx=car.x-other.x,dz=car.z-other.z
  if(abs(dx)>4.5||abs(dz)>4.5)return
  const distance=hypot(dx,dz)
  if(distance<.001)return
  const nx=dx/distance,nz=dz/distance
  const extent=a=>1+1.1*(nx*sin(a)-nz*cos(a))**2
  const overlap=(tree?.32:extent(other.angle))+extent(car.angle)-distance
  if(overlap<=0)return
  const closing=min(0,car.vx*nx+car.vz*nz)
  car.vx-=1.12*nx*closing;car.vz-=1.12*nz*closing
  car.x+=nx*overlap;car.z+=nz*overlap
}

function checkpoint(car){
  const gate=gates[car.gates],dx=abs(car.x-gate.x),dz=abs(car.z-gate.z)
  if(gate.eastWest?dx>1||dz>curb:dz>1||dx>curb)return
  car.gates++
  car.flash=1
  car.boost=min(1,car.boost+.2)
  if(car.gates===gates.length){
    car.gates=0
    car.lap++
    car.last=car.time
    car.best=min(car.best,car.time)
    car.time=0
    car.flash=3
  }
}

function step(car,dt,gas,steer,handbrake,boost){
  if(gas||car.time||car.lap)car.time+=dt
  car.flash=max(0,car.flash-dt)
  car.steer+=(steer-car.steer)*(1-Math.exp(-11*dt))
  const a=car.angle
  let forward=car.vx*sin(a)-car.vz*cos(a)
  car.braking=gas*forward<0||handbrake
  car.boosting=boost&&gas>0&&!car.braking&&car.boost>0
  car.boost=clamp(car.boost+dt*(car.boosting?-.29:boost?0:.072),0,1)
  const drifting=handbrake&&abs(forward)>5
  const turn=clamp(forward/7,-1,1)*(drifting?2.48:1.8/(1+abs(forward)*.012))
  car.angle+=car.steer*turn*dt
  // Preserve sideways momentum independently from traction. Releasing the
  // handbrake brings the tyres back into line over a fraction of a second.
  const sx=sin(car.angle),sz=-cos(car.angle)
  forward=car.vx*sx+car.vz*sz
  car.slip=(-car.vx*sz+car.vz*sx)*Math.exp(-dt*(drifting?1.7:10))
  const accel=gas*forward<0?23:car.boosting?24:gas<0?7:11
  forward+=gas*accel*dt
  forward=sign(forward)*max(0,abs(forward)-dt*((handbrake?14:gas?0:2.5)+.008*forward**2))
  forward=max(-11,forward)
  car.vx=forward*sx-car.slip*sz
  car.vz=forward*sz+car.slip*sx
  car.x+=car.vx*dt;car.z+=car.vz*dt
  for(const other of car.traffic)other.update(dt,car)
  collide(car)
  car.speed=car.vx*sx+car.vz*sz
  car.roll+=car.speed*dt/.36
  checkpoint(car)
}

export function driver(){
  const state={}
  let cameraHeld=false,resetHeld=false
  function reset(){
    Object.assign(state,{x:-coast+2.55,z:2.5*avenue,angle:0,vx:0,vz:0,speed:0,steer:0,
      slip:0,roll:0,boost:1,boosting:false,braking:false,time:0,flash:0,gates:0,
      lap:0,last:0,best:Infinity,camera:0,traffic:Array.from({length:12},(_,i)=>trafficCar(i))})
    cameraHeld=resetHeld=false
  }
  function update(dt,keys){
    const pressed=(a,b)=>Number(keys.has(a)||keys.has(b))
    if(keys.has('KeyR')&&!resetHeld)reset()
    if(keys.has('KeyC')&&!cameraHeld)state.camera=1-state.camera
    cameraHeld=keys.has('KeyC')
    resetHeld=keys.has('KeyR')
    const gas=pressed('KeyW','ArrowUp')-pressed('KeyS','ArrowDown')
    const steer=pressed('KeyD','ArrowRight')-pressed('KeyA','ArrowLeft')
    const handbrake=keys.has('Space'),boost=keys.has('ShiftLeft')||keys.has('ShiftRight')
    const steps=Math.ceil(dt*120)
    for(let i=0;i<steps;i++)step(state,dt/steps,gas,steer,handbrake,boost)
  }
  reset()
  return {state,update,reset}
}
