import {el,button} from './controls.js'

// A small question over the page. Resolves with the value of the button that
// was pressed, or null when it is dismissed.
export function ask({title,text,body=[],actions=[],wide=false}){
  return new Promise(resolve=>{
    const before=document.activeElement
    const box=el('dialog',{class:'ask'+(wide?' wide':''),'aria-label':title})
    const end=value=>{box.close();box.remove();before?.focus?.({preventScroll:true});resolve(value)}
    const quit=button('',{sign:'close',class:'quit','aria-label':'Close',on:{click:()=>end(null)}})
    const made=typeof body==='function'?body(end):body
    box.append(el('header',{},el('h2',{text:title}),quit),...text?[el('p',{text})]:[],...made)
    if(actions.length)box.append(el('footer',{},...actions.map(([value,label,kind])=>button(label,{class:kind??'pill',on:{click:()=>end(value)}}))))
    // The room listens for single keys. None of them are meant for it now.
    box.addEventListener('keydown',e=>e.stopPropagation())
    box.addEventListener('cancel',e=>{e.preventDefault();end(null)})
    box.addEventListener('pointerdown',e=>{if(e.target===box){const r=box.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)end(null)}})
    document.getElementById('room').append(box)
    box.showModal()
    ;(box.querySelector('[autofocus]')??box.querySelector('.primary')??quit).focus()
  })
}
