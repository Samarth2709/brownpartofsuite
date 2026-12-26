import * as T from 'three'

// The camera pass assumes a lit room. Compensate for its soft shoulder on
// the emissive panel and preserve the aspect ratio of arbitrary game windows.
export function screenSurface(panel){
  const off=panel.material,material=new T.MeshBasicMaterial({toneMapped:false})
  const fit={value:new T.Vector2(1,1)}
  material.onBeforeCompile=shader=>{
    shader.uniforms.fit=fit
    shader.fragmentShader='uniform vec2 fit;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
      vec2 screenUV=(vMapUv-.5)*fit;
      vec4 signal=texture2D(map,screenUV+.5);
      #ifdef DECODE_VIDEO_TEXTURE
        signal=sRGBTransferEOTF(signal);
      #endif
      diffuseColor.rgb=pow(signal.rgb,vec3(1.16))*1.31;
      if(max(abs(screenUV.x),abs(screenUV.y))>.5)diffuseColor.rgb=vec3(0.);
    `)
  }

  // The backlight samples a coarse grid around the edge of the current
  // broadcast. Interpolate the pools of colour across the wall on the GPU.
  const light=new T.ShaderMaterial({
    transparent:true,blending:T.AdditiveBlending,depthWrite:false,
    uniforms:{image:{value:null},video:{value:false}},
    vertexShader:`
      uniform sampler2D image;
      uniform bool video;
      varying vec3 glow;
      void main(){
        vec2 outside=max(abs(position.xy)-vec2(.76,.43),vec2(0.));
        vec2 p=.5+clamp(position.xy/vec2(1.52,.86),vec2(-.36),vec2(.36));
        vec3 sum=vec3(0.);
        for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
          vec3 tap=texture2D(image,p+vec2(float(i),float(j))*.105).rgb;
          sum+=video?tap*tap:tap;
        }
        glow=sum*(.045*exp(-dot(outside,outside)*23.));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec3 glow;
      void main(){
        gl_FragColor=vec4(glow,1.);
        #include <colorspace_fragment>
      }`
  })
  const wash=new T.Mesh(new T.PlaneGeometry(2.52,1.85,24,16),light)
  wash.name='TV backlight'
  wash.position.z=-.306
  wash.visible=false
  panel.add(wash)
  function fitVideo(){
    const v=material.map?.image
    if(!v?.videoWidth||!v.videoHeight)return
    const ratio=(v.videoWidth/v.videoHeight)/(16/9)
    fit.value.set(Math.max(1,1/ratio),Math.max(1,ratio))
  }
  function show(texture){
    material.map?.image?.removeEventListener?.('resize',fitVideo)
    material.map=texture
    if(texture?.isVideoTexture)texture.image.addEventListener('resize',fitVideo)
    fit.value.set(1,1)
    fitVideo()
    material.needsUpdate=true
    wash.visible=panel.userData.powered=!!texture
    light.uniforms.image.value=texture
    light.uniforms.video.value=!!texture?.isVideoTexture
    panel.material=texture?material:off
  }
  return {show,dispose(){
    show(null)
    wash.removeFromParent()
    wash.geometry.dispose()
    material.dispose()
    light.dispose()
  }}
}
