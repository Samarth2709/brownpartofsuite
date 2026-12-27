import test from 'node:test'
import assert from 'node:assert/strict'
import {createPace,levels,slow} from '../src/pace.js'

// A display that shows a frame once it's ready, never sooner than `tick`.
// `fixed` is the part of a frame that doesn't shrink with the picture.
function play(pace,seconds,{pixels,fixed=8,tick=1000/60,timer=true},seen=[]){
  for(let t=0;t<seconds*1000;){
    const card=fixed+pixels*pace.scale**2,ms=Math.max(tick,card)
    if(timer&&seen.length%4===0)pace.measured(card)
    pace.frame(ms);seen.push([ms,pace.scale]);t+=ms
  }
  return seen
}
const last=(seen,n=60)=>seen.slice(-n)
const changes=seen=>seen.filter((q,i)=>i&&q[1]!==seen[i-1][1]).length

test('a view the machine can carry is drawn in full',()=>{
  const seen=play(createPace(),20,{pixels:9})
  assert.ok(seen.every(q=>q[1]===1))
})

test('a heavy view is back above 40 frames a second in well under a second',()=>{
  for(const timer of [true,false])for(const pixels of [18,26,40]){
    const pace=createPace()
    play(pace,3,{pixels:6,timer})
    const seen=play(pace,12,{pixels,timer})
    let t=0
    for(const [ms] of seen){t+=ms;if(t>700)assert.ok(ms<25,`${pixels}: ${ms} ms at ${t}`)}
    assert.ok(changes(seen)<=3,'settles instead of hunting')
  }
})

test('the full picture returns once the view is light again',()=>{
  const pace=createPace()
  play(pace,3,{pixels:34})
  assert.ok(pace.scale<.8)
  assert.equal(last(play(pace,14,{pixels:6}))[0][1],1)
})

test('no step up can overshoot the limit that brings it down',()=>{
  for(let i=1;i<levels.length;i++)assert.ok(17.4*(levels[i-1]/levels[i])**2<slow+.1)
  for(let pixels=4;pixels<60;pixels+=1.5){
    const pace=createPace()
    play(pace,20,{pixels,timer:false})
    assert.equal(changes(play(pace,20,{pixels,timer:false})),0,`steady at ${pixels}`)
  }
})

test('a single hitch or a paused tab changes nothing',()=>{
  const pace=createPace()
  for(let i=0;i<600;i++){pace.frame(i%90===50?120:i===300?4000:16.7);assert.equal(pace.scale,1)}
})

test('a busy processor or a power saver does not cost the picture its detail',()=>{
  // With a graphics timer it is plain that the card is waiting.
  const seen=play(createPace(),20,{pixels:4,fixed:2,tick:33.3})
  assert.ok(last(seen).every(q=>q[1]===1))
  // Without one, trying brings nothing, and the picture is given back.
  const blind=play(createPace(),60,{pixels:4,fixed:2,tick:33.3,timer:false})
  assert.ok(blind.filter(q=>q[1]===1).length>blind.length*.85)
})
