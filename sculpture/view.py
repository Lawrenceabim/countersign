import numpy as np, trimesh
from PIL import Image
from trimesh.ray.ray_pyembree import RayMeshIntersector
def shot(path,parts,views,h=900,w=620,light=(-.45,.75,.6)):
    V=[];F=[];n=0
    for v,f in parts: V.append(v);F.append(f+n);n+=len(v)
    m=trimesh.Trimesh(np.vstack(V),np.vstack(F),process=False);I=RayMeshIntersector(m);N=m.vertex_normals
    out=[]
    for yaw,cy,cx,cz,size in views:
        a=np.radians(yaw);d=np.array([-np.sin(a),0,-np.cos(a)]);r=np.array([np.cos(a),0,-np.sin(a)])
        ys=np.linspace(size/2,-size/2,h);xs=np.linspace(-size/2*w/h,size/2*w/h,w);gx,gy=np.meshgrid(xs,ys)
        o=np.array([cx,cy,cz])-d*3+gx[...,None]*r+gy[...,None]*np.array([0,1,0]);o=o.reshape(-1,3)
        t,ri,loc=I.intersects_id(o,np.tile(d,(len(o),1)),multiple_hits=False,return_locations=True)
        img=np.full(len(o),.12)
        bc=trimesh.triangles.points_to_barycentric(m.triangles[t],loc);nn=(N[m.faces[t]]*bc[...,None]).sum(1);nn/=np.linalg.norm(nn,axis=1)[:,None]+1e-9;nn*=np.where(nn@-d<0,-1,1)[:,None]
        L=np.array(light);L=L[0]*r+L[1]*np.array([0,1,0])-L[2]*d;L/=np.linalg.norm(L)
        s=I.intersects_any(loc+nn*2e-3,np.tile(L,(len(loc),1)))
        img[ri]=.16+.12*np.clip(nn@-d,0,1)+.7*np.clip(nn@L,0,1)*~s
        out.append(np.clip(img,0,1).reshape(h,w)**(1/1.8))
    Image.fromarray((np.hstack(out)*255).astype(np.uint8)).save(path)
