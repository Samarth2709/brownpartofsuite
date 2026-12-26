"""Pack the licensed model of the cat.

It keeps its local bind space for the procedural skeleton. People come from
scripts/people instead.
"""
from measure import read,root,np,Image,Path,struct,io,json
from hashlib import sha256
from urllib.request import urlopen
import sys
base='https://mint.gg/free-3d-models/download/'
sources={
 'tuxedo-cat':base+'tuxedo-cat',
}
# The fitting code below depends on the exact topology, mesh order and UVs.
# A changed source needs a new fit before it can be packed.
digests={
 'tuxedo-cat':'374d1acff92d40029b4289dba1f7d164283e41a0aadcf9852b3517caf243af2f',
}
out=Path('public/life');out.mkdir(exist_ok=True,parents=True)
root.mkdir(exist_ok=True,parents=True)
for key,url in sources.items():
 src=root/(key+'.glb')
 if src.is_file():
  data=src.read_bytes()
 else:
  with urlopen(url,timeout=45)as h:data=h.read()
 digest=sha256(data).hexdigest()
 if digest!=digests[key]:
  raise ValueError(f'{key} has changed ({digest}). Check the source and vertex layout before repacking.')
 if not src.is_file():src.write_bytes(data)
 print(key,digest)

def tex(name,index):
 b=(root/(name+'.glb')).read_bytes();s=struct.unpack('<I',b[12:16])[0]
 d=json.loads(b[20:20+s]);b=b[28+s:]
 v=d['bufferViews'][d['images'][index]['bufferView']]
 k=v.get('byteOffset',0)
 return b[k:k+v['byteLength']]
def maps(key,name,col,nrm):
 for suf,i in [('',col),('-n',nrm)]:
  source=tex(key,i)
  if source[:2]==b'\xff\xd8':
   (out/(name+suf+'.jpg')).write_bytes(source)
  else:
   im=Image.open(io.BytesIO(source)).convert('RGB')
   im.thumbnail((1536,1536),Image.Resampling.LANCZOS)
   im.save(out/(name+suf+'.jpg'),quality=93 if not suf else 87,subsampling=0,optimize=True)
def smooth(a,b,v):
 t=np.clip((v-a)/(b-a),0,1);return t*t*(3-2*t)
def save(name,v,u,ind,colors=None):
 # Buffer layout is two uint32 counts, xyz, uv, linear tint, triangle indices.
 if colors is None:colors=np.ones_like(v)
 used,idx=np.unique(ind.ravel(),return_inverse=True)
 a=np.concatenate((v,u,colors),1)[used]
 assert len(used)<65535 and np.isfinite(a).all()
 buff=struct.pack('<II',len(a),len(idx))+a.astype('<f4').tobytes()+idx.astype('<u2').tobytes()
 (out/(name+'.mesh')).write_bytes(buff)
 print(name,len(a),len(idx)//3,'vertices, triangles')
def get_rgb(tex,u):
 h,w=tex.shape[:2]
 return tex[(u[:,1]*h).astype(int)%h,(u[:,0]*w).astype(int)%w].astype(float)/255
for k,v,u,f,im in read('tuxedo-cat'):
 col=np.ones_like(v)
 rgb=get_rgb(im,u)
 jacket=smooth(.44,.107,rgb.mean(1))
 col+=jacket[:,None]*[2.78,2.61,2.74]
 save('poppy',v,u,f,col)
 maps('tuxedo-cat','poppy',0,2)
