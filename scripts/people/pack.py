"""One compact container for every figure asset.

[u32 header bytes][JSON header, space padded to a multiple of 4][arrays]

The header lists each array as [name, type, offset, count]. Offsets are from
the end of the header and are 4-byte aligned. The file is gzipped whole.
"""
import gzip,json
from pathlib import Path
import numpy as np

KINDS={'float32':'f32','int16':'i16','uint16':'u16','uint8':'u8','int8':'i8','uint32':'u32'}

def write(path,info,arrays):
    table,blobs,at=[],[],0
    for name,a in arrays.items():
        a=np.ascontiguousarray(a)
        b=a.astype(a.dtype.newbyteorder('<')).tobytes()
        table.append([name,KINDS[a.dtype.name],at,int(a.size)])
        b+=bytes(-len(b)%4)
        blobs.append(b);at+=len(b)
    head=json.dumps({**info,'arrays':table},separators=(',',':')).encode()
    head+=b' '*(-len(head)%4)
    path=Path(path);path.parent.mkdir(parents=True,exist_ok=True)
    # A fixed timestamp keeps rebuilt files byte-identical.
    path.write_bytes(gzip.compress(np.uint32(len(head)).tobytes()+head+b''.join(blobs),9,mtime=0))
    return path.stat().st_size

def read(path):
    raw=gzip.decompress(Path(path).read_bytes())
    n=int(np.frombuffer(raw,np.uint32,1)[0]);info=json.loads(raw[4:4+n])
    kinds={v:k for k,v in KINDS.items()}
    return info,{name:np.frombuffer(raw,kinds[k],count,4+n+at) for name,k,at,count in info['arrays']}
