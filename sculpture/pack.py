"""Bake light and write meshes in the format that `frontend/src/scene/sculpture.ts` reads."""
import struct, numpy as np, trimesh
from scipy.sparse import coo_matrix
from trimesh.ray.ray_pyembree import RayMeshIntersector
def light(V,F,reach=.03,rays=64):
    m=trimesh.Trimesh(V,F,process=False);N=np.array(m.vertex_normals);I=RayMeshIntersector(m)
    g=np.random.default_rng(1).normal(size=(rays,3));g/=np.linalg.norm(g,axis=1)[:,None];ao=np.zeros(len(V))
    for d in g:
        D=N+d*.98;D/=np.linalg.norm(D,axis=1)[:,None]+1e-9
        t,r,p=I.intersects_id(V+N*.0006,D,multiple_hits=False,return_locations=True)
        ao[r]+=np.exp(-np.linalg.norm(p-V[r],axis=1)/reach)
    ao=1-ao/rays;e=m.edges_unique
    W=coo_matrix((np.ones(2*len(e)),(np.r_[e[:,0],e[:,1]],np.r_[e[:,1],e[:,0]])),shape=(len(V),)*2).tocsr()
    return .5*ao+.5*(W@ao)/np.maximum(np.asarray(W.sum(1)).ravel(),1)
def planes(a,w):
    d=np.diff(a,prepend=0);z=np.where(d>=0,2*d,-2*d-1).astype(np.uint32)
    return b''.join(((z>>(8*i))&255).astype(np.uint8).tobytes() for i in range(w))
def pack(parts,lights):
    """Triangles stay grouped by part, in the order given."""
    V=[];Fs=[];mat=[];ao=[];k=0
    for (i,a,f),l in zip(parts,lights):
        c=a[f].mean(1);f=f[np.lexsort((np.arctan2(c[:,2],c[:,0]),c[:,1]//.004))]
        u,first=np.unique(f.ravel(),return_index=True);order=u[np.argsort(first)];re=np.zeros(len(a),int);re[order]=np.arange(len(order))
        V.append(a[order]);Fs.append(re[f]+k);ao.append(l[order]);mat.append(np.full(len(order),i));k+=len(order)
    V=np.vstack(V);F=np.vstack(Fs);lo,hi=V.min(0),V.max(0);q=np.round((V-lo)/(hi-lo)*65535).astype(np.int64)
    return (struct.pack('<4sII6f',b'CSM1',len(V),len(F),*lo,*hi)+b''.join(planes(q[:,i],3) for i in range(3))
      +np.round(np.clip(np.concatenate(ao),0,1)*255).astype(np.uint8).tobytes()+np.concatenate(mat).astype(np.uint8).tobytes()+planes(F.ravel(),3))
