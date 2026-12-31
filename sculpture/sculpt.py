"""Add hair, blindfold, sash and belt, bake ambient occlusion and write the site's mesh file."""
import sys, numpy as np, trimesh
from scipy.ndimage import distance_transform_edt, gaussian_filter, gaussian_filter1d, maximum_filter1d, map_coordinates
from skimage.measure import marching_cubes
from trimesh.ray.ray_pyembree import RayMeshIntersector
from body import build, POSE, CURL
from view import shot
b=build(POSE,CURL);v=b['v'];F=b['body'];J=b['J'];Rh=b['R']['head'];o=J['head']
arm=np.array([any(s in n for s in('upperarm','lowerarm','wrist','finger','metacarpal')) for n in b['bones']]);aw=b['M'][:,arm].sum(1)
z=np.load('robe.npz');rv,rf=z['v'].copy(),z['f'][:,::-1]
def smooth(V,f,it,lam=.5):
    m=trimesh.Trimesh(V,f,process=False);A=trimesh.smoothing.laplacian_calculation(m)
    for _ in range(it): V=V+lam*(A@V-V)
    return V
edge=trimesh.grouping.group_rows(np.sort(trimesh.Trimesh(rv,rf,process=False).edges,1),require_count=1)
rv=smooth(rv,rf,2)
# ---- head, in its own axes: y up, z towards the face
L=(v-o)@Rh; hw=b['M'][:,[i for i,n in enumerate(b['bones']) if n=='head' or 'neck' not in n and not arm[i] and n[:4] in('jaw','leva','ocul','orbi','oris','riso','spec','temp','eye.')]].sum(1)
hv=np.where(hw>.5)[0];top=L[hv,1].max();eye=(L[np.unique(b['eyes'])]).mean(0)
eye=((v[np.unique(F)][:0]) if 0 else eye)
h=.0016;lo=np.array([-.12,-.09,-.17]);n=(np.array([.24,.36,.33])/h).astype(int)
m=trimesh.Trimesh(L,F,process=False);I=RayMeshIntersector(m)
gx,gy=np.meshgrid(lo[0]+h*np.arange(n[0])+1e-5,lo[1]+h*np.arange(n[1])+1e-5,indexing='ij')
hit=[]
for s in(1,-1):
    O=np.stack([gx.ravel(),gy.ravel(),np.full(gx.size,-s*.5)],1);r=I.intersects_id(O,np.tile([0,0,float(s)],(len(O),1)),multiple_hits=False,return_locations=True)
    a=np.full(gx.size,np.nan);a[r[1]]=r[2][:,2];hit.append(a.reshape(gx.shape))
zz=lo[2]+h*np.arange(n[2]);occ=(zz>=hit[0][...,None])&(zz<=hit[1][...,None])
sd=(distance_transform_edt(~occ)-distance_transform_edt(occ))*h
sd0=gaussian_filter(sd,1.0);sdS=gaussian_filter(sd,4.5)
G=np.stack(np.meshgrid(*[lo[i]+h*np.arange(n[i]) for i in range(3)],indexing='ij'),-1)
ey=eye[1];C=np.array([0,ey+.022,.012+L[hv,2].mean()*.0])
back=L[hv,2].min();front=L[hv,2].max();C[2]=(back+front)/2-.008
print('eye',eye,'top',top,'z',back,front)
B=np.array([0,ey-.028,back-.012])                       # the chignon
ax=B-C;ax/=np.linalg.norm(ax);up=np.array([0,1,0])-ax*ax[1];up/=np.linalg.norm(up);sx=np.cross(up,ax)
q=G-C;r=np.linalg.norm(q,axis=-1)+1e-9;lat=np.arccos(np.clip(q@ax/r,-1,1));lam=np.arctan2(q@sx,q@up)
ss=lambda a,c,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(c-a),0,1))
# hairline: high on the forehead, down in front of the ears, round to the nape
az=np.arctan2(np.abs(q[...,0]),q[...,2])                # 0 face, pi back
line=np.interp(az,[0,.35,.8,1.15,1.45,1.8,2.3,3.15],[.060,.057,.046,.026,-.004,-.022,-.050,-.062])+ey
cover=ss(-.004,.020,G[...,1]-line)
wave=lam+.10*np.sin(lat*7.5+1.2*np.cos(lam))
strand=.55*np.cos(wave*22)+.3*np.cos(wave*41+1.7)+.25*np.cos(wave*67+.6)
part=np.exp(-(lam/.05)**2)*ss(.9,1.5,lat)
t=cover*(.0165+.004*np.sin(lat*7.5+1.2*np.cos(lam))+.0022*strand-.007*part)-.004*(1-cover)
hair=sd0-t
qb=(G-B)/np.array([1.12,1.,.86]);rb=np.linalg.norm(qb,axis=-1);ab=np.arctan2(qb[...,0],qb[...,1])
bun=rb-.034-.0026*np.cos(3*ab+rb*0+np.arccos(np.clip(-qb[...,2]/(rb+1e-9),-1,1))*7)-.0009*np.cos(9*ab+np.arccos(np.clip(-qb[...,2]/(rb+1e-9),-1,1))*21)
k=.008;hh=np.clip(.5+.5*(bun-hair)/k,0,1);hair=bun*(1-hh)+hair*hh-k*hh*(1-hh)
def mc(S,iso=0):
    a,f,_,_=marching_cubes(S,iso);a=a*h+lo
    mm=trimesh.Trimesh(a,f,process=False);p=mm.split(only_watertight=False);mm=max(p,key=lambda x:len(x.faces))
    if mm.volume<0: mm.invert()
    return np.array(mm.vertices),np.array(mm.faces)
hairm=mc(hair)
# ---- blindfold: a folded band that bridges the eye sockets and passes over the hair
yb=G[...,1]-(ey+.002)-(front-G[...,2])*.09
outer=np.minimum(gaussian_filter(np.minimum(sd,hair),3.5),sdS)
fold=.0011*np.cos(yb/.0215*7.5+.9*np.sin(np.arctan2(q[...,0],q[...,2])*3))
w_=.0205+.0015*np.cos(np.arctan2(q[...,0],q[...,2])*2)
band=np.maximum(outer-.0062-fold,np.abs(yb)-w_);band=np.maximum(band,-(outer+.004))
band=gaussian_filter(band,.8);bandm=mc(band)
world=lambda a:a@Rh.T+o
def ribbon(P,W,N,thick=.0022):
    P=np.array(P);W=np.array(W);a=np.concatenate([P-W/2,P+W/2]);n_=len(P)
    f=[]
    for i in range(n_-1): f+=[[i,i+n_,i+1],[i+1,i+n_,i+n_+1]]
    f=np.array(f);nn=np.tile(N,(2,1));A=np.concatenate([a+nn*thick,a-nn*thick]);k_=2*n_
    e=[]
    for i in range(n_-1):
        for s,fl in((0,1),(n_,0)):
            p,q_=i+s,i+1+s;e+=[[p,p+k_,q_],[q_,p+k_,q_+k_]] if fl else [[p,q_,p+k_],[q_,q_+k_,p+k_]]
    return A,np.concatenate([f,f[:,::-1]+k_,np.array(e)])
tails=[]
K=np.array([.0,ey+.002+(front-back)*.09+.004,back-.030])
for sx_,ln,ph in((1,.25,0.),(-1,.20,1.3)):
    s=np.linspace(0,1,60);P=np.stack([K[0]+sx_*(.012+.050*s+.012*np.sin(s*7+ph)),K[1]-ln*s**1.15+.012*np.sin(s*3.1),K[2]-.030*np.sin(s*2.6)-.010*np.sin(s*9+ph)+.01*s],1)
    T=np.gradient(P,axis=0);T/=np.linalg.norm(T,axis=1)[:,None];tw=.5*np.sin(s*5+ph)
    W0=np.stack([np.cos(tw),0*s,np.sin(tw)],1);W0-=T*(W0*T).sum(1)[:,None];W0/=np.linalg.norm(W0,axis=1)[:,None]
    tails.append(ribbon(P,W0*(.014+.022*np.clip(s*3,0,1))[:,None],np.cross(T,W0)))
kn=trimesh.creation.icosphere(3,1.);kn=(np.array(kn.vertices)*[.017,.014,.012]+K,np.array(kn.faces))
# ---- sash over the robe
keep=(aw[F].max(1)<.35)&(v[F][...,1].max(1)<1.40)
tors=trimesh.util.concatenate([trimesh.Trimesh(v,F[keep],process=False),trimesh.Trimesh(rv,rf,process=False)]);TI=RayMeshIntersector(tors)
A_=np.array([.118,1.345,0]);B_=np.array([-.150,.900,0]);c=(A_+B_)/2+[0,0,-.005];u=(A_-B_)/np.linalg.norm(A_-B_);nr=np.array([u[1],-u[0],0])*-1
na,nq=420,64;al=np.linspace(0,2*np.pi,na,endpoint=False);qq=np.linspace(-1,1,nq)
d=np.cos(al)[:,None]*u+np.sin(al)[:,None]*np.array([0,0,1.])
near=(1+np.cos(al))/2;half=.026+.058*(1-near**1.5);shift=.012*np.sin(al*1.)
O=c+(qq[None,:]*half[:,None]+shift[:,None])[...,None]*nr
O=O.reshape(-1,3);D=np.repeat(d,nq,0);ti,ri,loc=TI.intersects_id(O,D,multiple_hits=True,return_locations=True)
R=np.zeros(len(O));np.maximum.at(R,ri,((loc-O[ri])*D[ri]).sum(1));R=R.reshape(na,nq)
R=np.minimum(R,.36);Rm=maximum_filter1d(R,11,axis=0,mode='wrap');R=gaussian_filter1d(Rm,6,axis=0,mode='wrap');R=gaussian_filter1d(R,3,axis=1)
pl=qq[None,:]*3.6+.5*np.sin(al*2+.4)[:,None]+.35*np.sin(al*5)[:,None]*qq[None,:]
ridge=np.abs(np.sin(pl*np.pi*.5+.3))**.8*2-1
off=.006+(.0035+.0045*(1-near))[:,None]*ridge;off=np.where(np.abs(qq)>.93,-.004,off)
S=c+(qq[None,:]*half[:,None]+shift[:,None])[...,None]*nr+(R+off)[...,None]*d[:,None,:]
i,j=np.meshgrid(np.arange(na),np.arange(nq-1),indexing='ij');i=i.ravel();j=j.ravel();i2=(i+1)%na
sf=np.concatenate([np.stack([i*nq+j,i2*nq+j,i*nq+j+1],1),np.stack([i2*nq+j,i2*nq+j+1,i*nq+j+1],1)])
S=S.reshape(-1,3)
def outward(V,f,ce):
    m=trimesh.Trimesh(V,f,process=False);return f if ((m.triangles_center-ce)*m.face_normals).sum()>0 else f[:,::-1]
sf=outward(S,sf,c)
# ---- belt cord
be=1.045;ba=np.linspace(0,2*np.pi,360,endpoint=False);D=np.stack([np.cos(ba),0*ba,np.sin(ba)],1);bt=[]
for yy in(-.011,.011):
    O=np.tile([0,be+yy,-.01],(360,1))+np.outer(np.sin(ba+2),[0,.012,0]);ti,ri,loc=TI.intersects_id(O,D,multiple_hits=True,return_locations=True)
    R=np.zeros(360);np.maximum.at(R,ri,((loc-O[ri])*D[ri]).sum(1));R=gaussian_filter1d(maximum_filter1d(np.minimum(R,.2),7,mode='wrap'),5,mode='wrap')+.001
    P=O+R[:,None]*D;ca=np.linspace(0,2*np.pi,10,endpoint=False);V=[]
    for m_ in range(360):
        for a in ca: V.append(P[m_]+(.0085+.0014*np.cos(2*a+m_*.55))*(np.cos(a)*D[m_]+np.sin(a)*np.array([0,1,0])))
    f=[]
    for m_ in range(360):
        for a in range(10):
            p=m_*10+a;q_=m_*10+(a+1)%10;p2=((m_+1)%360)*10+a;q2=((m_+1)%360)*10+(a+1)%10;f+=[[p,q_,p2],[q_,q2,p2]]
    V=np.array(V);f=np.array(f);bt.append((V,outward(V,f,np.array([0,be,0]))))
# ---- visible skin: head, neck, arms and the upper chest
vis=(aw[F].max(1)>.02)|(v[F][...,1].min(1)>1.13);sk=F[vis]
# the chest under the cloth sinks in, so that nothing pokes through
vn=trimesh.Trimesh(v,F,process=False).vertex_normals;inn=np.clip((1.31-v[:,1])/.03,0,1)*np.clip((.35-aw)/.25,0,1);v=v-vn*(inn*.012)[:,None]
parts=[('skin',v,sk),('robe',rv,rf),('hair',world(hairm[0]),hairm[1]),('band',world(bandm[0]),bandm[1]),('sash',S,sf)]+[('belt',a,f) for a,f in bt]+[('tail',world(a),f) for a,f in tails+[kn]]
if __name__=='__main__':
    for p in parts: print(p[0],len(p[1]),len(p[2]))
    np.save('parts.npy',np.array([(n_,a,f) for n_,a,f in parts],dtype=object),allow_pickle=True)
    hc=world(np.array([[0,ey,0]]))[0]
    pr=[(a,f) for _,a,f in parts]
    shot('st1.png',pr,[(0,.9,.05,0,1.9),(35,.9,.05,0,1.9),(180,.9,0,0,1.9)],h=1000,w=640)
    shot('st2.png',pr,[(10,hc[1],hc[0],hc[2],.42),(75,hc[1],hc[0],hc[2],.42),(200,hc[1]-.05,hc[0],hc[2],.5),(12,1.15,0,0,.7)],h=800,w=640)
