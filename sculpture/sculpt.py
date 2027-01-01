"""Add hair, blindfold, sash and belt, bake ambient occlusion and write the site's mesh file."""
import sys, numpy as np, trimesh
from scipy.ndimage import distance_transform_edt, gaussian_filter, gaussian_filter1d, maximum_filter1d, map_coordinates
from skimage.measure import marching_cubes
from trimesh.ray.ray_pyembree import RayMeshIntersector
from body import build, POSE, GRASP
from view import shot
b=build(POSE,GRASP);v=b['v'];F=b['body'];J=b['J'];Rh=b['R']['head'];o=J['head']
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
# ---- belt cord: tied over the sash, which it pulls in
be=1.045
def girth(I,y,deg=720):
    """How far the cloth reaches in every direction at this height."""
    w=np.linspace(0,2*np.pi,deg,endpoint=False);D=np.stack([np.cos(w),0*w,np.sin(w)],1);O=np.tile([0,y,-.01],(deg,1))
    ti,ri,loc=I.intersects_id(O,D,multiple_hits=True,return_locations=True);R=np.zeros(deg);np.maximum.at(R,ri,((loc-O[ri])*D[ri]).sum(1));return w,D,O,np.minimum(R,.25)
w,_,_,R0=girth(TI,be);R0=gaussian_filter1d(maximum_filter1d(R0,9,mode='wrap'),5,mode='wrap')
tilt=lambda a_:.012*np.sin(a_+2)
ang=np.arctan2(S[:,2]+.01,S[:,0]);rad=np.hypot(S[:,0],S[:,2]+.01);dy=S[:,1]-be-tilt(ang)
tight=np.interp(ang%(2*np.pi),w,R0,period=2*np.pi)+.003
pull=np.exp(-(np.maximum(np.abs(dy)-.014,0)/.022)**2);puff=.006*np.exp(-((np.abs(dy)-.058)/.022)**2)
new=rad+np.minimum(tight+.35*np.clip(rad-tight,0,.008)-rad,0)*pull+puff
S[:,0]*=new/rad;S[:,2]=(S[:,2]+.01)*new/rad-.01
CI=RayMeshIntersector(trimesh.util.concatenate([tors,trimesh.Trimesh(S,sf,process=False)]));bt=[]
from scipy.spatial import ConvexHull
for yy in(-.0105,.0105):
    w,D,O,_=girth(CI,be);O=O+np.outer(tilt(w)+yy,[0,1,0])
    ti,ri,loc=CI.intersects_id(O,D,multiple_hits=True,return_locations=True);R=np.zeros(len(w));np.maximum.at(R,ri,((loc-O[ri])*D[ri]).sum(1));R=np.minimum(R,.25)
    # a tight cord goes straight from fold to fold, like the hull around them
    P2=(R[:,None]*D)[:,[0,2]];hu=P2[ConvexHull(P2).vertices];hw=np.arctan2(hu[:,1],hu[:,0]);hu=hu[np.argsort(hw)];nx=np.roll(hu,-1,0);ed=nx-hu;no=np.stack([ed[:,1],-ed[:,0]],1);no/=np.linalg.norm(no,axis=1)[:,None]
    den=D[:,[0,2]]@no.T;R=np.min(np.where(den>1e-6,(hu*no).sum(1)/np.maximum(den,1e-6),9),1);R=gaussian_filter1d(R,5,mode='wrap')+.0045
    P=O+R[:,None]*D;n_=len(w);k_=12;ca=np.linspace(0,2*np.pi,k_,endpoint=False);turns=46
    tw=w[:,None]*turns;r_=.0082+.0017*np.abs(np.cos(ca[None]*1.5+tw*1.5/1.5))-.0006
    V=P[:,None]+r_[...,None]*(np.cos(ca)[None,:,None]*D[:,None]+np.sin(ca)[None,:,None]*np.array([0,1,0]));V=V.reshape(-1,3)
    m_,a_=np.meshgrid(np.arange(n_),np.arange(k_),indexing='ij');m_=m_.ravel();a_=a_.ravel();m2=(m_+1)%n_;a2=(a_+1)%k_
    f=np.concatenate([np.stack([m_*k_+a_,m_*k_+a2,m2*k_+a_],1),np.stack([m_*k_+a2,m2*k_+a2,m2*k_+a_],1)]);bt.append((V,outward(V,f,np.array([0,be,0]))))
# ---- visible skin: head, neck, arms and the upper chest
vis=(aw[F].max(1)>.02)|(v[F][...,1].min(1)>1.13);sk=F[vis]
# the chest under the cloth sinks in, so that nothing pokes through
vn=trimesh.Trimesh(v,F,process=False).vertex_normals;inn=np.clip((1.31-v[:,1])/.03,0,1)*np.clip((.35-aw)/.25,0,1);v=v-vn*(inn*.012)[:,None]
# ---- arms and hands get four times the triangles, so that elbows and knuckles are round
def finer(V,f,hot):
    from scipy.sparse import coo_matrix
    e=np.sort(np.concatenate([f[:,[0,1]],f[:,[1,2]],f[:,[2,0]]]),1);ue,inv=np.unique(e,axis=0,return_inverse=True);inv=inv.reshape(3,-1).T
    split=np.zeros(len(ue),bool);split[inv[hot[f].all(1)].ravel()]=True
    opp=np.zeros((len(ue),3));cnt=np.zeros(len(ue))
    for k in range(3): np.add.at(opp,inv[:,k],V[f[:,(k+2)%3]]);np.add.at(cnt,inv[:,k],1)
    mid=(V[ue[:,0]]+V[ue[:,1]])/2;ok=cnt==2;mid[ok]=.75*mid[ok]+.125*opp[ok]
    n_=len(V);W=coo_matrix((np.ones(2*len(ue)),(np.r_[ue[:,0],ue[:,1]],np.r_[ue[:,1],ue[:,0]])),shape=(n_,n_)).tocsr();dg=np.maximum(np.asarray(W.sum(1)).ravel(),1)
    inner=hot&~np.isin(np.arange(n_),ue[cnt==1].ravel());b_=np.where(dg==3,3/16,3/(8*dg));V2=V.copy();V2[inner]=((1-dg*b_)[:,None]*V+b_[:,None]*(W@V))[inner]
    idx=np.full(len(ue),-1);idx[split]=n_+np.arange(split.sum());V=np.vstack([V2,mid[split]]);out=[]
    for t_,i_ in zip(f,inv):
        a=idx[i_];s_=(a>=0).sum()
        if s_==0: out.append(t_)
        elif s_==3: out+=[[t_[0],a[0],a[2]],[a[0],t_[1],a[1]],[a[2],a[1],t_[2]],[a[0],a[1],a[2]]]
        else:
            poly=[]
            for k in range(3):
                poly.append(t_[k])
                if a[k]>=0: poly.append(a[k])
            if s_==1: k=int(np.argmax(a>=0));p=a[k];out+=[[p,t_[(k+1)%3],t_[(k+2)%3]],[p,t_[(k+2)%3],t_[k]]]
            else:
                k=int(np.argmax(a<0));x=a[(k+1)%3];y=a[(k+2)%3];A0=t_[k];B0=t_[(k+1)%3];C0=t_[(k+2)%3];out+=[[A0,B0,x],[A0,x,y],[x,C0,y]]
    f=np.array(out)
    return V,f
v,sk=finer(v,sk,aw>.3)
parts=[('skin',v,sk),('robe',rv,rf),('hair',world(hairm[0]),hairm[1]),('band',world(bandm[0]),bandm[1]),('sash',S,sf)]+[('belt',a,f) for a,f in bt]+[('tail',world(a),f) for a,f in tails+[kn]]
if __name__=='__main__':
    for p in parts: print(p[0],len(p[1]),len(p[2]))
    np.save('parts.npy',np.array([(n_,a,f) for n_,a,f in parts],dtype=object),allow_pickle=True)
    hc=world(np.array([[0,ey,0]]))[0]
    pr=[(a,f) for _,a,f in parts]
    shot('st1.png',pr,[(0,.9,.05,0,1.9),(35,.9,.05,0,1.9),(180,.9,0,0,1.9)],h=1000,w=640)
    shot('st2.png',pr,[(10,hc[1],hc[0],hc[2],.42),(75,hc[1],hc[0],hc[2],.42),(200,hc[1]-.05,hc[0],hc[2],.5),(12,1.15,0,0,.7)],h=800,w=640)
