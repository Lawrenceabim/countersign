import numpy as np, trimesh, fast_simplification, gzip, struct
from trimesh.ray.ray_pyembree import RayMeshIntersector
import sculpt as s
from view import shot
goal={'skin':None,'robe':66000,'hair':40000,'band':9000,'sash':16000,'belt':3600,'tail':None}
out=[]
for n,a,f in s.parts:
    u,inv=np.unique(f,return_inverse=True);a=np.array(a)[u];f=inv.reshape(f.shape)
    if goal[n] and len(f)>goal[n]:
        a,f=fast_simplification.simplify(a.astype(np.float32),f.astype(np.int32),target_count=goal[n],agg=3)
    m=trimesh.Trimesh(a,f,process=False);m.update_faces(m.nondegenerate_faces());m.remove_unreferenced_vertices()
    out.append((n,np.array(m.vertices),np.array(m.faces)))
V=np.vstack([a for _,a,_ in out]);k=np.cumsum([0]+[len(a) for _,a,_ in out]);F=np.vstack([f+o for (_,_,f),o in zip(out,k)])
mat=np.concatenate([np.full(len(a),{'skin':0,'robe':1,'hair':2,'band':3,'sash':4,'belt':5,'tail':3}[n]) for n,a,_ in out])
m=trimesh.Trimesh(V,F,process=False);N=np.array(m.vertex_normals)
fl=trimesh.creation.box((3,.02,3));fl.apply_translation((0,-.012,0));I=RayMeshIntersector(trimesh.util.concatenate([m,fl]))
rng=np.random.default_rng(1);K=72;g=rng.normal(size=(K,3));g/=np.linalg.norm(g,axis=1)[:,None];ao=np.zeros(len(V))
for d in g:
    D=N+d*.98;D/=np.linalg.norm(D,axis=1)[:,None]+1e-9
    t,r,p=I.intersects_id(V+N*.0015,D,multiple_hits=False,return_locations=True)
    dist=np.linalg.norm(p-V[r],axis=1);ao[r]+=np.exp(-dist/.09)
ao=1-ao/K
A=__import__('scipy.sparse',fromlist=['x']).coo_matrix
e=m.edges_unique;W=A((np.ones(2*len(e)),(np.r_[e[:,0],e[:,1]],np.r_[e[:,1],e[:,0]])),shape=(len(V),)*2).tocsr();deg=np.maximum(np.asarray(W.sum(1)).ravel(),1)
ao=.5*ao+.5*(W@ao)/deg
# renumber vertices in the order the triangles use them, so that the file packs well
F=F[np.argsort(V[F].mean(1)[:,1]//.02*1e3+np.arctan2(*V[F].mean(1)[:,[2,0]].T),kind='stable')]
u,first=np.unique(F.ravel(),return_index=True);order=u[np.argsort(first)];re=np.zeros(len(V),int);re[order]=np.arange(len(order));F=re[F];V=V[order];ao=ao[order];mat=mat[order]
lo,hi=V.min(0),V.max(0);q=np.round((V-lo)/(hi-lo)*65535).astype(np.int64)
def planes(a,w):  # delta, zigzag, then split into byte planes
    d=np.diff(a,prepend=0);z=np.where(d>=0,2*d,-2*d-1).astype(np.uint32);return b''.join(((z>>(8*i))&255).astype(np.uint8).tobytes() for i in range(w))
body=b''.join(planes(q[:,i],3) for i in range(3))+np.round(np.clip(ao,0,1)*255).astype(np.uint8).tobytes()+mat.astype(np.uint8).tobytes()+planes(F.ravel(),3)
raw=struct.pack('<4sII6f',b'CSM1',len(V),len(F),*lo,*hi)+body
open('justice.bin','wb').write(raw);print(len(V),len(F),len(raw),len(gzip.compress(raw,9)),ao.min(),ao.mean())
for k in('finger3-1.L','finger3-2.L','wrist.L','finger3-1.R','finger3-2.R','wrist.R','head'): print(k,s.J[k].round(4))
shot('st3.png',[(V,F)],[(0,.9,.05,0,1.9),(12,1.15,0,0,.7),(-60,.9,.05,0,1.9)],h=900,w=640)
