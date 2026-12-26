"""Play the homecoming in Chrome with key and mouse events, at normal speed.

Record with --record, or measure frame times without it. Never do both at once.
Traces and movies stay in private/firstperson/.
"""
import argparse,base64,json,math
from pathlib import Path
from capture import launch,load,describe,sync_playwright,validate

PAGE='''async ({record,width,height})=>{
%s
const h=h206,w=h.walker,canvas=h.renderer.domElement
const motion=createArrival(w)
const door=id=>h.world.doors.find(d=>d.id===id).fraction
const state={door,get seated(){return !!h.tv?.active}}
// The existing hook keeps the browser from capturing the real pointer.
h.state.pilot=()=>null
const fire=(type,code)=>document.body.dispatchEvent(new KeyboardEvent(type,{code,bubbles:true,cancelable:true}))
const down=new Set(),rows=[],frames=[]
let rec,stop,pending=Promise.resolve()
if(record){
  const mime=['video/mp4;codecs=avc1.640028','video/webm;codecs=vp9','video/webm;codecs=vp8'].find(x=>MediaRecorder.isTypeSupported(x))
  rec=new MediaRecorder(canvas.captureStream(30),{mimeType:mime,videoBitsPerSecond:record*1e6})
  rec.ondataavailable=e=>{
    if(e.data.size)pending=pending.then(()=>new Promise((ok,no)=>{
      const r=new FileReader();r.onerror=no;r.onload=()=>ok(onChunk(r.result));r.readAsDataURL(e.data)}))
  }
  stop=new Promise(r=>rec.onstop=r)
  rec.start(1000)
}
h.reset();h.enter()
const m=()=>{const f=h.film.uniforms;return [f.exposure.value,...f.white.value.toArray(),f.mixedWhite?.value??0]}
const started=performance.now()
await new Promise((ok,no)=>{
  let last=null
  function frame(t){
    try{
      if(last!==null){
        const dt=Math.min(.075,(t-last)/1000)
        const c=h.cam,d=h.drawInfo
        frames.push([Math.round((t-last)*100)/100,d.calls,d.triangles])
        rows.push([+(t-started).toFixed(2),motion.index,...[w.x,w.y,w.z,w.viewY,w.yaw,w.pitch,w.distance,
          ...c.position.toArray(),c.rotation.x,c.rotation.y,c.rotation.z,c.zoom,...m(),w.step].map(v=>+v.toFixed(5))])
        const now=motion.control(dt,state)
        for(const k of [...down])if(!now.keys.includes(k)){fire('keyup',k);down.delete(k)}
        for(const k of now.keys)if(!down.has(k)){fire('keydown',k);down.add(k)}
        for(const k of now.taps){fire('keydown',k);fire('keyup',k)}
        if(now.dx||now.dy)document.dispatchEvent(new MouseEvent('mousemove',{movementX:now.dx,movementY:now.dy,buttons:1,bubbles:true}))
      }
      last=t
      if(motion.done)ok();else requestAnimationFrame(frame)
    }catch(e){no(e)}
  }
  requestAnimationFrame(frame)
})
for(const k of down)fire('keyup',k)
h.pause()
if(rec){rec.stop();await stop;await pending}
return {rows,frames,marks:motion.marks,labels:motion.steps.map(s=>s.label),elapsed:motion.elapsed,mime:rec?.mimeType}
}'''

def summary(frames):
  v=sorted(f[0] for f in frames);n=len(v)
  return dict(frames=n,seconds=round(sum(v)/1000,2),fps=round(1000*n/sum(v),2),medianMs=v[n//2],
    p95Ms=v[math.ceil(.95*n)-1],p99Ms=v[math.ceil(.99*n)-1],worstMs=v[-1],over20ms=sum(x>20 for x in v),
    peakCalls=max(f[1] for f in frames),peakTriangles=max(f[2] for f in frames))

if __name__=='__main__':
  a=argparse.ArgumentParser(description=__doc__)
  a.add_argument('name');a.add_argument('--record',type=float,default=0,help='Movie bitrate in Mbps')
  a.add_argument('--width',type=int,default=1920);a.add_argument('--query',default='')
  v=a.parse_args();out=Path('private/firstperson');out.mkdir(parents=True,exist_ok=True)
  code=Path('scripts/arrive.mjs').read_text().replace('export const','const').replace('export function','function')
  with sync_playwright() as p:
    b=launch(p)
    try:
      pg=load(b,'?inspect&'+v.query,v.width,round(v.width*9/16))
      info=describe(pg);print('Chrome',b.version,info['renderer'],info['size'],'bake',info['stats']['signature'],flush=True)
      movie=None
      if v.record:
        movie=open(out/(v.name+'.part'),'wb')
        pg.expose_function('onChunk',lambda s:movie.write(base64.b64decode(s.split(',',1)[1])) and None)
      pg.set_default_timeout(240000)
      r=pg.evaluate(PAGE.replace('%s',code),dict(record=v.record,width=v.width,height=round(v.width*9/16)))
      validate(pg)
      if movie:
        movie.close();ext='.mp4' if 'mp4' in r['mime'] else '.webm'
        (out/(v.name+'.part')).rename(out/(v.name+ext))
      stats=summary(r['frames'])
      (out/(v.name+'.json')).write_text(json.dumps(dict(chrome=b.version,recorded=bool(v.record),info=info,stats=stats,**r)))
      print(json.dumps(stats),flush=True)
      for m in r['marks']:
        if m.get('mark'):print(m,flush=True)
    finally:b.close()
