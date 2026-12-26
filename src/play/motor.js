// A low engine pulse, a higher exhaust note and filtered tyre hiss. Synthesis
// keeps the motor in sync with wheel slip, gear changes and boost.
export function motor(){
  if(!window.AudioContext)return null
  const ctx=new AudioContext()
  const out=ctx.createGain(),engine=ctx.createGain(),tyres=ctx.createGain()
  out.gain.value=engine.gain.value=tyres.gain.value=0
  engine.connect(out);tyres.connect(out);out.connect(ctx.destination)
  const tones=['triangle','sine'].map(type=>{
    const osc=ctx.createOscillator()
    osc.type=type
    osc.connect(engine);osc.start()
    return osc
  })
  const buffer=ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate)
  const data=buffer.getChannelData(0)
  for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1
  const air=ctx.createBufferSource(),filter=ctx.createBiquadFilter()
  air.buffer=buffer;air.loop=true
  filter.type='bandpass'
  air.connect(filter);filter.connect(tyres);air.start()
  // Opening the audio device takes about a tenth of a second. Open it when the
  // walk starts and leave it idle until the TV is first turned on.
  ctx.suspend().catch(()=>{})
  function glide(param,value){param.setTargetAtTime(value,ctx.currentTime,.065)}
  return {
    enable(v){
      if(v&&ctx.state==='suspended')ctx.resume().catch(()=>{})
      glide(out.gain,v?.42:0)
    },
    tick(car,pressed,gain=1){
      const speed=Math.abs(car.speed)
      const rpm=43+speed*3.6-Math.min(4,Math.floor(speed/10))*22+(pressed?11:0)
      glide(tones[0].frequency,rpm)
      glide(tones[1].frequency,rpm*2.012)
      glide(engine.gain,gain*((pressed?.068:.023)+speed*.00056))
      const slide=Math.min(1,Math.abs(car.slip)*.16)
      glide(filter.frequency,490+speed*24+slide*570)
      glide(tyres.gain,gain*(.38*slide+speed*.0018+(car.boosting?.19:0)))
    },
    dispose(){ctx.close()}
  }
}
