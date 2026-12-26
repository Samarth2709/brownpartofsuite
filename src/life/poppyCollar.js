import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {mat,mesh} from '../kit.js'
import {mix,rig,V} from './rig.js'

// The head, throat and shoulders don't share a pivot. Wrap the ribbon around
// the measured neck section in bind space and skin it with the coat.
const neck=[248,246,242,234,226,222,218,211,207]
const edge=0x72202c,red=0xd13937,trim=0xf49d65
const profile=[
  [-34,0,edge],[-35,8,edge],[-32,13,red],[-27,14,trim],[-24,14,trim],
  [-21,13,red],[0,14,red],[21,13,red],[24,14,trim],[27,14,trim],
  [32,13,red],[35,8,edge],[34,0,edge],[-34,0,edge]
]

function ribbon(){
  const positions=[],colors=[],indices=[],segments=80
  for(let i=0;i<segments;i++){
    const a=2*Math.PI*i/segments,c=Math.cos(a),s=Math.sin(a)
    const u=16*Math.min(i/segments,1-i/segments),j=Math.min(7,Math.floor(u))
    const radius=mix(neck[j],neck[j+1],u-j)
    for(const [k,[h,offset,color]] of profile.entries()){
      const r=radius+offset-h*(.39-.22*Math.max(0,-c)**4)
      const y=.236+(h-c*r)*Math.SQRT1_2*.001
      const z=.534+(h+c*r)*Math.SQRT1_2*.001
      const l=positions.length/3,m=((i+1)%segments)*profile.length+k
      positions.push(s*r*.001,y,z)
      colors.push(...new T.Color(color).toArray())
      if(k<profile.length-1)indices.push(l,m,l+1,l+1,m,m+1)
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  const m=new T.MeshStandardMaterial({vertexColors:true,roughness:.83})
  m.name='Poppy · double-edged ribbon'
  return {geo,m}
}

// One draw for the little brass keeper, rolled rim and enamel paw print.
function pendant(parent){
  const parts=[],gold=0xefbc65
  function add(g,color=gold){
    const c=new T.Color(color),colors=[]
    for(let j=0;j<g.attributes.position.count;j++)colors.push(c.r,c.g,c.b)
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    parts.push(g)
  }
  add(new T.TorusGeometry(.016,.004,6,18).rotateY(.41).translate(0,-.01,.006))
  add(new T.CylinderGeometry(.052,.052,.009,36).rotateX(Math.PI/2).translate(0,-.075,.007))
  add(new T.TorusGeometry(.049,.004,6,36).translate(0,-.075,.012))
  for(const [x,y,w,h] of [[0,-.085,.021,.016],[-.023,-.069,.006,.008],
    [.023,-.069,.006,.008],[-.009,-.058,.007,.009],[.009,-.058,.007,.009]]){
    add(new T.SphereGeometry(1,10,6).scale(w,h,.002).translate(x,y,.0116),0x712c28)
  }
  return mesh(parent,mat(0xffffff,{vertexColors:true,roughness:.32,metalness:.42}),mergeGeometries(parts))
}

export function poppyCollar(torso,base,anchors,bind){
  const strip=ribbon()
  torso.add(rig(strip,anchors,bind,base).mesh)
  const {head,ribs}=base.bones
  const tag=pendant(ribs)
  tag.name='Poppy · paw medallion'
  const at=V().fromBufferAttribute(strip.geo.attributes.position,2)
  const weight=bind(at.x,at.y,at.z).head
  const chest=at.sub(ribs.userData.bind),throat=chest.clone().sub(head.userData.bind)
  // Follow the same two bones as the lower edge. The metal stays rigid and
  // swings from its ring while the ribbon stretches around a turning neck.
  return (time,phase,motion,knead)=>{
    tag.position.copy(throat).applyQuaternion(head.quaternion).add(head.position).lerp(chest,1-weight)
    tag.rotation.set(-.19-.108*motion+.05*Math.sin(time*3.2),weight*head.rotation.y,
      .21*motion*Math.sin(2*Math.PI*phase-.43)-.12*knead+.036*Math.sin(2.6*time),'YXZ')
  }
}
