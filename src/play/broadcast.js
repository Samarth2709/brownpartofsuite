import * as T from 'three'

// Public HLS playlists listed by Steam for Grand Theft Auto V Legacy (271590).
// The player fetches only the selected trailer. No film is bundled with H206.
export const trailers=[
  ['Los Santos Tuners','508926/54ee251eb23c861ae530164b8fe9cbe405b7a85c/1751269260'],
  ['Cunning Stunts','64377/684667ee60f647c4cc011be16a2fcbf2ebd91c5b/1751268898'],
  ['Transform Races','127917/ef164559980d762175d50a7791620fa59e3ae74f/1751269127'],
  ['Special Vehicle Circuit','94576/1bb14f97ee42d66866ce23240c0352d3238c66c2/1751269010'],
  ['First Person Experience','27282/3a5cc58839aa553ce484c9c6290021e343a50fd3/1751268742']
].map(([title,path])=>({title,url:'https://video.akamai.steamstatic.com/store_trailers/271590/'+path+'/hls_264_master.m3u8'}))

function stopTracks(stream){
  stream?.getTracks().forEach(track=>track.stop())
}

export function broadcast({show,notice,ended}){
  let video=null,texture=null,player=null,paused=false,muted=false
  function stop(){
    const old=video
    video=null
    player?.destroy()
    player=null
    texture?.dispose()
    texture=null
    if(!old)return
    old.pause()
    stopTracks(old.srcObject)
    old.srcObject=null
    old.removeAttribute('src')
    old.load()
  }
  function play(){
    const v=video
    if(!v||paused)return
    v.play().catch(err=>{
      if(video!==v||paused||err.name==='AbortError')return
      if(err.name==='NotAllowedError'&&!v.muted){
        v.muted=true
        play()
      }else fail(v)
    })
  }
  function fail(v){
    if(video!==v)return
    stop()
    notice('Signal lost','Try another clip or switch to Drive.')
  }
  function receiver(){
    stop()
    const v=video=document.createElement('video')
    v.playsInline=true
    v.crossOrigin='anonymous'
    v.volume=.38
    v.muted=muted
    v.onplaying=()=>{
      if(video!==v||texture)return
      texture=new T.VideoTexture(v)
      texture.colorSpace=T.SRGBColorSpace
      show(texture)
    }
    v.onerror=()=>fail(v)
    return v
  }
  async function tune(i){
    const v=receiver(),{title,url}=trailers[i]
    v.onended=()=>{if(video===v)ended()}
    notice(title,'Tuning in to GTA TV…')
    try{
      if(v.canPlayType('application/vnd.apple.mpegurl')){
        v.src=url
      }else{
        const {default:Hls}=await import('hls.js')
        if(video!==v)return
        if(!Hls.isSupported())return fail(v)
        player=new Hls({enableWorker:false,maxBufferLength:14,backBufferLength:6,startLevel:2})
        player.on(Hls.Events.ERROR,(_,data)=>{if(data.fatal)fail(v)})
        player.attachMedia(v)
        player.loadSource(url)
      }
      play()
    }catch{fail(v)}
  }
  async function live(){
    const v=receiver()
    if(!navigator.mediaDevices?.getDisplayMedia){
      stop()
      notice('Live input unavailable','Open the suite in a desktop browser on localhost.')
      return
    }
    notice('Select a game window','Play with the controller connected to your game.')
    try{
      // Only display the user's chosen feed locally. Never record, send
      // input to another window, or keep a capture alive after a source change.
      const stream=await navigator.mediaDevices.getDisplayMedia({
        video:{displaySurface:'window',frameRate:{ideal:60}},audio:false,
        selfBrowserSurface:'exclude',monitorTypeSurfaces:'exclude',surfaceSwitching:'exclude'
      })
      if(video!==v){stopTracks(stream);return}
      v.srcObject=stream
      stream.getVideoTracks()[0].onended=()=>{
        if(video!==v)return
        stop()
        notice('Game disconnected','Choose Live input to connect again.')
      }
      play()
    }catch{
      if(video!==v)return
      stop()
      notice('No game connected','Choose Live input to try again, or switch to Drive.')
    }
  }
  return {tune,live,stop,
    get video(){return video},
    mute(value){muted=value;if(video)video.muted=value},
    pause(value){
      if(paused===value)return
      paused=value
      if(value)video?.pause()
      else if(video?.srcObject||video?.src)play()
    },
    volume(value){if(video)video.volume=value}
  }
}
