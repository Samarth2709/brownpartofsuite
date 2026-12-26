// Coming home, as a visitor plays it. Whole keys and whole mouse counts go
// through the public listeners. Nothing here writes a position or a door state.
// The same sequence runs in Node against the Walker for the gait tests.
export const sensitivity=.0021
export function createArrival(walker,{interact=true}={}) {
  const steps=[],marks=[],trace=[]
  let label='Outside',time=0,k=0,age=0,steady=0,turn=0,tilt=0,rx=0,ry=0
  const add=s=>steps.push({label,...s})
  const zone=s=>{label=s}
  // Look toward a world point and wait for the view to settle.
  const look=(x,z,pitch,hold=.4)=>add({kind:'look',x,z,pitch,hold})
  // Walk through (x,z). `keys` hold for the whole leg, gaze stays on (tx,tz).
  const walk=(x,z,pitch=-.17,near=.2)=>add({kind:'walk',x,z,pitch,near,keys:['KeyW']})
  const hold=(keys,seconds,mark)=>add({kind:'hold',keys,seconds,mark})
  const until=(keys,test,mark)=>add({kind:'until',keys,test,mark})
  const press=(code,test,mark)=>add({kind:'press',code,test,mark})
  const rest=(seconds,mark)=>hold([],seconds,mark)

  rest(.6)
  look(5.955,.06,-.17,.3)
  press('KeyE',s=>s.door('H206')>=1)
  zone('Entry')
  walk(5.98,1.02,-.2)
  walk(7.2,1.12,-.16)
  walk(7.86,1.72,-.06,.26)
  zone('Flight 1 up')
  walk(7.865,4.62,.02,.12)
  walk(7.7,4.96,-.08,.16)
  zone('A/B landing')
  walk(6.86,4.96,-.06,.22)
  look(6.72,3.0,.03,.08)
  zone('Flight 2 up')
  until(['KeyW'],w=>w.z<3.52)
  rest(1.15,'mid-flight stop')
  until(['KeyS'],w=>w.z>3.98,'reversal')
  rest(.35)
  until(['KeyW'],w=>w.z<2.52)
  walk(6.7,2.30,-.12,.14)
  zone('Lounge threshold')
  look(0,2.36,-.1,1.5)
  hold(['KeyD'],.42,'sideways step')
  hold(['KeyA'],.42)
  rest(.55)
  zone('Lounge')
  walk(5.45,2.36,-.14)
  walk(4.62,2.62,-.2)
  look(3.55,4.80,-.4,1.1)
  walk(4.55,3.55,-.28,.16)
  if(interact){
    zone('Sofa')
    look(5.98,3.98,-.16,.35)
    press('KeyE',s=>s.seated,'reach for the controller')
    rest(2.3,'seated')
    press('KeyE',s=>!s.seated,'stand up')
    rest(.7)
  }
  zone('Toward the window')
  walk(4.62,2.66,-.12)
  look(0,2.55,-.08,.5)
  walk(2.95,2.62,-.08)
  walk(1.98,2.0,-.08,.24)
  walk(.98,1.42,-.06,.2)
  look(-1,2.3,-.02,1.1)
  look(5.4,1.9,-.12,.9)
  zone('Kitchen counter')
  walk(1.9,1.07,-.12,.22)
  look(2.62,.2,-.12,.35)
  hold(['KeyD'],.5,'fridge sidestep')
  hold(['KeyA'],.5)
  look(4.6,1.02,-.18,.1)
  walk(4.5,1.04,-.24)
  walk(4.86,2.2,-.16,.22)
  walk(6.55,2.3,-.12,.2)
  zone('Flight 2 down')
  look(6.72,4.4,-.34,.1)
  walk(6.72,4.62,-.42,.14)
  zone('A/B landing')
  walk(6.86,4.98,-.12,.2)
  walk(7.7,4.96,-.1,.2)
  look(7.8,5.42,-.1,.05)
  hold(['KeyW'],.9,'walk into the wall')
  rest(.3)
  look(7.865,3.0,-.34,.1)
  zone('Flight 1 down')
  walk(7.865,2.3,-.42,.16)
  walk(7.84,1.5,-.2,.24)
  zone('Entry')
  walk(6.4,1.16,-.16,.2)
  rest(.8,'home again')

  const cap=(v,r)=>Math.min(r,Math.max(-r,v))
  function next(){marks.push({label:steps[k].label,mark:steps[k].mark,end:+time.toFixed(3)});k++;age=steady=0}
  function slew(speed,error,limit,accel,dt){
    const wanted=cap(6.2*error,Math.min(limit,Math.sqrt(1.7*accel*Math.abs(error))))
    return speed+cap(wanted-speed,dt*accel)
  }
  // Returns keys currently down, taps for this frame and mouse counts.
  function control(dt,state){
    const out={keys:[],taps:[],dx:0,dy:0}
    if(k>=steps.length)return out
    time+=dt;age+=dt
    const a=steps[k],w=walker
    if(age>14)throw Error('Stuck at step '+k+' '+JSON.stringify(a)+' '+[w.x,w.y,w.z].map(v=>v.toFixed(3)))
    if(a.mark&&!a.begun){a.begun=true;marks.push({label:a.label,mark:a.mark,start:+time.toFixed(3)})}
    let yaw=0,pitch=0
    const dx=a.x-w.x,dz=a.z-w.z
    if(a.x!==undefined){
      // Hold the last bearing over the final half step.
      if(a.kind==='look'||a.bearing===undefined||Math.hypot(dx,dz)>.55)a.bearing=Math.atan2(-dx,-dz)
      const d=a.bearing-w.yaw
      yaw=Math.atan2(Math.sin(d),Math.cos(d));pitch=a.pitch-w.pitch
    }
    turn=slew(turn,yaw,2.05,6.5,dt);tilt=slew(tilt,pitch,.95,3.6,dt)
    rx+=-turn*dt/sensitivity;ry+=-tilt*dt/sensitivity
    out.dx=Math.trunc(rx);out.dy=Math.trunc(ry);rx-=out.dx;ry-=out.dy
    if(a.kind==='look'){
      if(Math.abs(yaw)<.05&&Math.abs(pitch)<.05)steady+=dt
      if(steady>=a.hold)next()
    }else if(a.kind==='walk'){
      // A player keeps W down through a gentle bend and lifts it for a hard turn.
      if(Math.abs(yaw)<.85)out.keys=a.keys
      const passed=dx*-Math.sin(a.bearing)+dz*-Math.cos(a.bearing)<.02
      if(Math.hypot(dx,dz)<a.near||(passed&&Math.hypot(dx,dz)<.45)){
        const b=steps[k+1]
        next()
        if(b?.kind!=='walk')out.keys=[]
      }
    }else if(a.kind==='hold'){
      out.keys=a.keys
      if(age>=a.seconds){out.keys=[];next()}
    }else if(a.kind==='until'){
      out.keys=a.keys
      if(a.test(w)){out.keys=[];next()}
    }else if(a.kind==='press'){
      if(!a.sent){a.sent=true;out.taps.push(a.code)}
      else if(a.test(state))next()
    }
    return out
  }
  return {control,steps,marks,trace,get done(){return k>=steps.length},get elapsed(){return time},
    get label(){return steps[k]?.label||'Complete'},get mark(){return steps[k]?.mark},get index(){return k}}
}
