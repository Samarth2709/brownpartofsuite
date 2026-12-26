// Which joint of somebody else's skeleton is which of ours. Knows the names
// used by Mixamo, VRM, Unreal, Rocketbox and other Bipeds, Daz, Reallusion and
// Blender's own rigs. Nothing here needs the 3D library, so tests run in Node.

const rigs=new Set(['mixamorig','bip','bip01','bip001','cc','base','def','org','armature','rig','j','c','bone','bend','character','skeleton','jnt','joint','b','f','sk'])
const skip=/twist|roll|nub|(^|[^a-z])end($|[^a-z])|_sec_|helper|ik([^a-z]|$)|pole|target|socket|metacarpal/i
export function words(name){
  const list=name.replace(/^.*[:|]/,'').replace(/^bip\s*0*\d*[\s_]*/i,'').replace(/^mixamorig\d*/i,'')
    .replace(/^([LRlr])([A-Z][a-z])/,'$1 $2').replace(/([a-z])([A-Z])/g,'$1 $2').replace(/([A-Za-z])(\d)/g,'$1 $2').replace(/(\d)([A-Za-z])/g,'$1 $2')
    .toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
  let side=null,number=''
  const rest=[]
  for(const w of list){
    if(w==='l'||w==='left')side='l'
    else if(w==='r'||w==='right')side='r'
    else if(/^\d+$/.test(w))number+=w
    else if(!rigs.has(w))rest.push(w)
  }
  return {side,number,stem:rest.join('')}
}
const centre=[['pelvis',/^(hips?|pelvis)$/],['spine',/^(spine|spineupper|spinelower|chest|upperchest|chestupper|chestlower|abdomen|abdomenupper|abdomenlower|torso|waist)$/],
  ['neck_01',/^neck(lower|upper)?$/],['head',/^head$/]]
const sided=[['clavicle',/^(shoulder|clavicle|collar|collarbone)$/],['upperarm',/^(arm|upperarm|uparm|armupper|shldr)$/],['lowerarm',/^(forearm|lowerarm|lowarm|armlower|elbow)$/],
  ['hand',/^(hand|wrist)$/],['thigh',/^(upleg|upperleg|thigh|legupper|hip)$/],['calf',/^(leg|lowerleg|lowleg|leglower|calf|shin|knee)$/],
  ['foot',/^(foot|ankle)$/],['ball',/^(toe|toes|toebase|ball|balltoe)$/],['eye',/^(eye|eyes|eyeball)$/]]
const fingers=[['thumb',/^(hand)?thumb/],['index',/^(hand)?(index|point)/],['middle',/^(hand)?mid(dle)?/],['ring',/^(hand)?ring/],['pinky',/^(hand)?(pinky|pinkie|little)/]]
const section={proximal:'1',intermediate:'2',distal:'3'}

// The part a single name stands for, or null.
export function part(name){
  if(skip.test(name)&&!/^(left|right)thumbmetacarpal$/i.test(name))return null
  const {side,number,stem}=words(name)
  if(!side)return centre.find(([,rule])=>rule.test(stem))?.[0]??null
  const limb=sided.find(([,rule])=>rule.test(stem))
  if(limb)return limb[0]+'_'+side
  if(/^finger$/.test(stem)&&/^[0-4][1-2]?$/.test(number))
    return fingers[+number[0]][0]+'_0'+(number[1]?+number[1]+1:1)+'_'+side
  const f=fingers.find(([,rule])=>rule.test(stem))
  if(!f)return null
  const tail=Object.keys(section).find(k=>stem.endsWith(k)),n=tail?section[tail]:stem.endsWith('metacarpal')?'0':String(+number||'')
  return /^[0-3]$/.test(n)?f[0]+'_0'+n+'_'+side:null
}

const needed={pelvis:'hips',head:'head',upperarm_l:'left upper arm',upperarm_r:'right upper arm',lowerarm_l:'left forearm',lowerarm_r:'right forearm',hand_l:'left hand',hand_r:'right hand',
  thigh_l:'left thigh',thigh_r:'right thigh',calf_l:'left shin',calf_r:'right shin',foot_l:'left foot',foot_r:'right foot'}
// `nodes` is [{name,parent}] in any order. `human` is VRM's own table of
// {bone name: node}, which is taken at its word. Returns {our bone: node}.
export function mapBones(nodes,human=null){
  const depth=nodes.map((n,i)=>{let d=0;for(let p=n.parent;p>=0&&d<200;p=nodes[p].parent)d++;return d})
  const order=nodes.map((n,i)=>i).sort((a,b)=>depth[a]-depth[b]||a-b),out={},spine=[]
  const named=human&&Object.keys(human).length?new Map(Object.entries(human).map(([k,i])=>[i,k])):null
  for(const i of order){
    const name=named?named.get(i):nodes[i].name,p=name?part(name):null
    if(!p)continue
    if(p==='spine')spine.push(i)
    else if(out[p]===undefined)out[p]=i
  }
  // VRM 1 counts the ball of the thumb as its first joint, everyone else the next one.
  for(const s of ['l','r'])if(out['thumb_00_'+s]!==undefined){
    out['thumb_02_'+s]=out['thumb_01_'+s];out['thumb_01_'+s]=out['thumb_00_'+s];delete out['thumb_00_'+s]
  }
  const above=i=>{const up=[];for(let p=i;p>=0&&up.length<200;p=nodes[p].parent)up.push(p);return up}
  // Some rigs call the hips by the first bone of the spine.
  if(out.pelvis===undefined&&out.thigh_l!==undefined&&out.thigh_r!==undefined){
    const other=new Set(above(out.thigh_r));out.pelvis=above(out.thigh_l).find(i=>other.has(i))
  }
  const line=out.head===undefined?[]:above(out.head)
  const back=spine.filter(i=>i!==out.pelvis&&line.includes(i))
  const take=back.length>3?[back[0],back[Math.floor(back.length/2)],back[back.length-1]]:back
  const at=take.length===1?['spine_02']:take.length===2?['spine_01','spine_03']:['spine_01','spine_02','spine_03']
  take.forEach((i,k)=>{out[at[k]]=i})
  const missing=Object.keys(needed).filter(k=>out[k]===undefined)
  return {bones:out,missing:missing.map(k=>needed[k])}
}

// --- the file ------------------------------------------------------------------

const magic=0x46546c67,textChunk=0x4e4f534a
const packed={KHR_draco_mesh_compression:'Draco',EXT_meshopt_compression:'Meshopt',KHR_meshopt_compression:'Meshopt',KHR_texture_basisu:'KTX2'}
export const limits={bytes:60e6,corners:400000,triangles:250000,nodes:4000,images:80}

// Read the outline of a .glb or .vrm and refuse what cannot be shown safely.
// Returns a copy that holds only what a standing figure needs.
export function inspect(buffer){
  if(buffer.byteLength>limits.bytes)throw new Error(`That file is ${Math.round(buffer.byteLength/1e6)} MB. The most this page takes is ${limits.bytes/1e6} MB.`)
  const v=new DataView(buffer)
  if(buffer.byteLength<20||v.getUint32(0,true)!==magic)throw new Error('That is not a .glb or .vrm file.')
  if(v.getUint32(4,true)!==2)throw new Error('That file uses an old version of the format. Export it again as glTF 2.0.')
  const n=v.getUint32(12,true)
  if(v.getUint32(8,true)>buffer.byteLength||v.getUint32(16,true)!==textChunk||20+n>buffer.byteLength)throw new Error('That file is incomplete.')
  let json
  try{json=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,20,n)))}catch{throw new Error('That file is damaged.')}
  if(!json||typeof json!=='object')throw new Error('That file is damaged.')
  const list=x=>Array.isArray(x)?x:[]
  if([...list(json.buffers),...list(json.images)].some(x=>x?.uri!==undefined))throw new Error('That file points to other files. Export it again with everything embedded.')
  const used=[...list(json.extensionsRequired),...list(json.extensionsUsed)].find(e=>packed[e]&&(list(json.extensionsRequired).includes(e)||e==='KHR_draco_mesh_compression'))
  if(used)throw new Error(`That file uses ${packed[used]} compression, which this page does not read. Export it again without it.`)
  const nodes=list(json.nodes),meshes=list(json.meshes),count=i=>list(json.accessors)[i]?.count??0
  if(!list(json.skins).length||!meshes.length)throw new Error('That file has no figure with a skeleton in it.')
  let corners=0,triangles=0
  const seen=new Set()
  for(const m of meshes)for(const p of list(m?.primitives)){
    const at=p?.attributes?.POSITION
    if(!seen.has(at)){seen.add(at);corners+=count(at)}
    triangles+=(p.indices===undefined?count(at):count(p.indices))/3
  }
  if(corners>limits.corners||triangles>limits.triangles)throw new Error(`That figure has ${Math.round(triangles/1000)} thousand triangles. The most this page takes is ${limits.triangles/1000} thousand.`)
  if(nodes.length>limits.nodes||list(json.images).length>limits.images)throw new Error('That file holds far more than one figure.')
  const parent=Array(nodes.length).fill(-1)
  nodes.forEach((node,i)=>{for(const c of list(node?.children))if(c in parent)parent[c]=i})
  const old=json.extensions?.VRM,fresh=json.extensions?.VRMC_vrm
  const human=old?.humanoid?.humanBones?Object.fromEntries(list(old.humanoid.humanBones).filter(b=>Number.isInteger(b?.node)).map(b=>[b.bone,b.node]))
    :fresh?.humanoid?.humanBones?Object.fromEntries(Object.entries(fresh.humanoid.humanBones).filter(([,b])=>Number.isInteger(b?.node)).map(([k,b])=>[k,b.node])):null
  const {bones,missing}=mapBones(nodes.map((node,i)=>({name:String(node?.name??''),parent:parent[i]})),human)
  if(missing.length)throw new Error('That file has no human skeleton this page knows. Missing: '+missing.slice(0,4).join(', ')+(missing.length>4?' and more':'')+'.')
  // Films, cameras and lamps in the file are of no use here.
  for(const k of ['animations','cameras','extras'])delete json[k]
  for(const node of nodes){delete node.camera;delete node.extras;if(node.extensions)delete node.extensions}
  for(const k of ['extensionsUsed','extensionsRequired'])if(json[k])json[k]=json[k].filter(e=>/^KHR_(texture_transform|mesh_quantization|materials_unlit)$/.test(e))
  const title=old?.meta?.title??fresh?.meta?.name??''
  delete json.extensions
  const text=new TextEncoder().encode(JSON.stringify(json)),long=text.length+3&~3,rest=new Uint8Array(buffer,20+n)
  const glb=new Uint8Array(20+long+rest.length).fill(32,20,20+long),w=new DataView(glb.buffer)
  w.setUint32(0,magic,true);w.setUint32(4,2,true);w.setUint32(8,glb.length,true);w.setUint32(12,long,true);w.setUint32(16,textChunk,true)
  glb.set(text,20);glb.set(rest,20+long)
  return {glb:glb.buffer,bones,parent,name:typeof title==='string'?title:''}
}
