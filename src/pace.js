// Keeps the walk smooth. While a view costs too much, the room is drawn into
// fewer pixels and enlarged to the same canvas. Still pictures are never reduced.
//
// Every browser tells the time between frames, but not how long a quick frame
// waited for the display. So the way back up is one small step at a time. A
// step adds at most 26% more pixels, which can't take a view that ran under
// `quick` past `slow`, so the two never chase each other.
export const levels=[1,.891,.794,.707,.63,.561,.5,.445,.397]
export const slow=22,quick=17.4
const aim=19.5
const pause=250            // longer than this is a break, not a frame
const settling=3           // frames still on their way at the old size

export function createPace(){
  const recent=[]
  let level=0,skip=settling,gpu=null
  let calm=0,wait=.9,raised=Infinity          // seconds
  let descent=null,hold=0,patience=20

  function set(next){
    // The old timing stands in until the next one, and only ever reads long.
    if(gpu!==null&&next<level)gpu*=(levels[next]/levels[level])**2
    level=next;skip=settling;calm=0;recent.length=0
  }
  // Leaves out the longest frame. One hitch says nothing about the view.
  function mean(){
    let sum=0,most=0
    for(const v of recent){sum+=v;most=Math.max(most,v)}
    return (sum-most)/(recent.length-1)
  }
  function lower(ms){
    calm=0
    // Fewer pixels don't help a busy processor, or a browser that keeps to
    // 30 frames a second to save power.
    if(hold>0||gpu!==null&&gpu<.6*ms)return
    if(level===levels.length-1){
      // Without a graphics timer, having gained nothing all the way down is
      // the only sign of that. Give the picture back and leave it for a while.
      if(descent&&ms>.92*descent.ms){hold=patience;patience=Math.min(240,patience*2);set(descent.from)}
      descent=null
      return
    }
    // What was too much soon after a step up will be again.
    if(raised<6)wait=Math.min(8,wait*2)
    raised=Infinity
    descent??={from:level,ms}
    descent.age=0
    const want=levels[level]*Math.sqrt(aim/ms)*1.02
    let next=level+1
    while(next<levels.length-1&&levels[next]>want)next++
    set(next)
  }
  return {
    get scale(){return levels[level]},
    // The time one frame took on the graphics card. Frames that overlap can
    // only make it read long.
    measured(ms){gpu=ms},
    // `ms` is the time since the previous frame.
    frame(ms){
      if(!(ms>0)||ms>pause){recent.length=0;calm=0;return}
      const dt=ms/1000
      raised+=dt;hold=Math.max(0,hold-dt)
      if(descent&&(descent.age+=dt)>4)descent=null
      if(skip>0){skip--;return}
      recent.push(ms)
      if(recent.length>12)recent.shift()
      if(recent.length<6)return
      const m=mean()
      if(m>slow&&recent.filter(v=>v>slow).length>=recent.length*.4)return lower(m)
      calm=m<quick||gpu!==null&&gpu*1.27<quick?calm+dt:0
      if(level>0&&calm>=wait){set(level-1);raised=0}
      else if(raised>20&&raised<Infinity){wait=Math.max(.9,wait/2);raised=6}
    }
  }
}

// Times every fourth frame on the graphics card, without waiting for answers.
export function gpuClock(gl,report){
  const timer=gl.getExtension('EXT_disjoint_timer_query_webgl2')
  if(!timer)return draw=>draw()
  let turn=0,query=null
  return draw=>{
    if(query&&gl.getQueryParameter(query,gl.QUERY_RESULT_AVAILABLE)){
      const ns=gl.getQueryParameter(query,gl.QUERY_RESULT)
      gl.deleteQuery(query);query=null
      if(ns>0)report(ns/1e6)
    }
    if(query||turn++%4)return draw()
    query=gl.createQuery()
    gl.beginQuery(timer.TIME_ELAPSED_EXT,query)
    try{return draw()}finally{gl.endQuery(timer.TIME_ELAPSED_EXT)}
  }
}
