"""Drape a peplos over the posed body: one tube of cloth, pinned at the shoulders, belted under the bust."""
import sys, numpy as np, numba as nb, trimesh, time
from scipy.ndimage import distance_transform_edt, gaussian_filter
from body import build, POSE, GRASP
from view import shot
b=build(POSE,GRASP);v=b['v'];F=b['body']
arm=np.array([any(s in n for s in('upperarm','lowerarm','wrist','finger','metacarpal')) for n in b['bones']])
aw=b['M'][:,arm].sum(1);keep=(aw[F].max(1)<.55)
# --- signed distance grid of the body without arms
h=.006;lo=np.array([-.62,-.03,-.55]);hi=np.array([.62,1.5,.65]);n=np.ceil((hi-lo)/h).astype(int)
def occupancy(faces):
    """Inside test by counting surface crossings along z, robust to the open armholes."""
    from trimesh.ray.ray_pyembree import RayMeshIntersector
    m=trimesh.Trimesh(v,faces,process=False);I=RayMeshIntersector(m)
    gx,gy=np.meshgrid(lo[0]+h*np.arange(n[0]),lo[1]+h*np.arange(n[1]),indexing='ij')
    o=np.stack([gx.ravel()+1e-5,gy.ravel()+1e-5,np.full(gx.size,lo[2]-.1)],1)
    t,r,p=I.intersects_id(o,np.tile([0,0,1.],(len(o),1)),multiple_hits=True,return_locations=True)
    occ=np.zeros(n,bool);k=((p[:,2]-lo[2])/h);order=np.lexsort((k,r));r=r[order];k=k[order]
    i=0
    while i<len(r):
        j=i
        while j<len(r) and r[j]==r[i]: j+=1
        ks=k[i:j]
        for a in range(0,len(ks)-1,2):
            occ[r[i]//n[1],r[i]%n[1],int(np.ceil(ks[a])):int(ks[a+1])+1]=True
        i=j
    return occ
occ=occupancy(F)  # whole body, then cut the arms by removing cells nearest to arm vertices
from scipy.spatial import cKDTree
idx=np.argwhere(occ);d,i=cKDTree(v[np.unique(F)]).query(lo+idx*h);cut=aw[np.unique(F)][i]>.5
q=idx[cut];occ[q[:,0],q[:,1],q[:,2]]=False
sdf=(distance_transform_edt(~occ)-distance_transform_edt(occ))*h
sdf=gaussian_filter(sdf,1.2).astype(np.float32)
@nb.njit(cache=True)
def samp(g,p,lo,h):
    x=(p[0]-lo[0])/h;y=(p[1]-lo[1])/h;z=(p[2]-lo[2])/h
    i=int(x);j=int(y);k=int(z)
    if i<0 or j<0 or k<0 or i>=g.shape[0]-1 or j>=g.shape[1]-1 or k>=g.shape[2]-1: return 1.
    x-=i;y-=j;z-=k;s=0.
    for a in range(2):
        for c in range(2):
            for e in range(2): s+=g[i+a,j+c,k+e]*(x if a else 1-x)*(y if c else 1-y)*(z if e else 1-z)
    return s
@nb.njit(cache=True)
def grad(g,p,lo,h):
    o=np.zeros(3)
    for a in range(3):
        q=p.copy();q[a]+=h;w=samp(g,q,lo,h);q[a]-=2*h;o[a]=w-samp(g,q,lo,h)
    l=np.sqrt((o*o).sum())+1e-9
    return o/l
@nb.njit(cache=True)
def link(P,w,a,c,L,k):
    d0=P[c,0]-P[a,0];d1=P[c,1]-P[a,1];d2=P[c,2]-P[a,2];l=np.sqrt(d0*d0+d1*d1+d2*d2)+1e-9;s=w[a]+w[c]
    if s==0: return
    f=k*(l-L)/l/s
    P[a,0]+=w[a]*f*d0;P[a,1]+=w[a]*f*d1;P[a,2]+=w[a]*f*d2
    P[c,0]-=w[c]*f*d0;P[c,1]-=w[c]*f*d1;P[c,2]-=w[c]*f*d2
@nb.njit(cache=True)
def sim(P,Q,w,U,V,Lu,Lv,La,slit,belt,g,lo,h,steps,iters,G,thick,damp,bend,mu):
    # P[row*U+col]; Lu[row] horizontal rest length, Lv vertical
    for st in range(steps):
        for i in range(U*V):
            if w[i]==0: Q[i]=P[i]; continue
            for a in range(3):
                vel=(P[i,a]-Q[i,a])*damp;Q[i,a]=P[i,a];P[i,a]+=vel+(G if a==1 else 0.)
        for it in range(iters):
            for r in range(V):
                for c in range(U):
                    i=r*U+c;e=r*U+(c+1)%U
                    cutu=slit[c] and r<belt[2];lv=La[c] if r<belt[0] else Lv
                    if not cutu: link(P,w,i,e,Lu[r],1.)
                    if r+1<V:
                        link(P,w,i,i+U,lv,1.)
                        if not cutu:
                            D=np.sqrt(Lu[r]**2+lv**2);link(P,w,i,e+U,D,.25);link(P,w,e,i+U,D,.25)
                    if not cutu and not (slit[(c+1)%U] and r<belt[2]):
                        link(P,w,i,r*U+(c+2)%U,2*Lu[r],bend)
                    if r+2<V: link(P,w,i,i+2*U,2*lv,bend*2)
            for i in range(U*V):
                if w[i]==0: continue
                s=samp(g,P[i],lo,h);r=i//U
                if s<thick:
                    N=grad(g,P[i],lo,h)
                    if r<belt[0] and s<-.002:   # a deep point leaves through its own side
                        N[0]*=.3;N[1]=0.;N[2]=1. if i%U<U//2 else -1.
                    for a in range(3): P[i,a]+=N[a]*(thick-s)
                    if it==iters-1:
                        for a in range(3): Q[i,a]+=(P[i,a]-Q[i,a])*mu
                rb=int(belt[0])
                if r>rb:
                    o=rb*U+i%U;d0=0.
                    for a in range(3): d0+=(P[i,a]-P[o,a])**2
                    d0=np.sqrt(d0);M=(r-rb)*Lv*1.003
                    if d0>M:
                        for a in range(3): P[i,a]=P[o,a]+(P[i,a]-P[o,a])*M/d0
                if P[i,1]<.004+.0*r:
                    P[i,1]=.004
                    for a in range(3): Q[i,a]+=(P[i,a]-Q[i,a])*.6
def setup(U,V,length,wtop,whem,belt_y,pinL,pinR,rng):
    Lv=length/(V-1);s=np.linspace(0,1,V)*length
    per=np.interp(s,[0,.06,.2,.325,.36,.9,2],[.64,.84,1.14,1.2,2.0,2.5,whem]);Lu=per/U
    th=2*np.pi*(np.arange(U)+.5)/U
    P=np.zeros((V,U,3))
    top=(pinL[1]+pinR[1])/2;c0=(pinL+pinR)/2
    for r in range(V):
        a=min(1,s[r]/.22);y=top-s[r]
        rx=(1-a)*abs(pinL[0]-pinR[0])/2+a*.27;rz=(1-a)*.075+a*.235
        rx=max(rx,min(per[r]/6.2,.34)*a);rz=max(rz,min(per[r]/6.6,.32)*a)
        P[r,:,0]=c0[0]+rx*np.cos(th);P[r,:,2]=c0[2]+.01+rz*np.sin(th)*(1 if a==1 else 1);P[r,:,1]=y
    P+=rng.normal(0,.0012,P.shape)
    w=np.ones((V,U));slit=np.zeros(U,bool);slit[[U-1,U//2-1]]=True
    k=max(3,int(U*.028))
    for j in range(k):
        t=(j+.5)/k
        P[0,j]=pinL+[-.028*t,.0,.016*t+.004];P[0,U-1-j]=pinL+[-.028*t,.0,-.016*t-.004]
        P[0,U//2-1-j]=pinR+[.028*t,.0,.016*t+.004];P[0,U//2+j]=pinR+[.028*t,.0,-.016*t-.004]
        w[0,[j,U-1-j,U//2-1-j,U//2+j]]=0
    rb=int((top-belt_y+.05)/Lv);arm_r=int(.16/Lv)
    # the belt holds one row on the body, gathered into uneven pleats
    ph=th*38+1.6*np.sin(th*3+.5)+1.1*np.sin(th*7)
    for c in range(U):
        lo_,hi_=0.,.4;d=np.array([np.cos(th[c]),0,np.sin(th[c])])
        for _ in range(30):
            m=(lo_+hi_)/2
            if samp(sdf,np.array([c0[0],belt_y,-.01])+m*d,lo,h)<.008: lo_=m
            else: hi_=m
        P[rb,c]=np.array([c0[0],belt_y+.012*np.sin(th[c]+2),-.01])+(lo_+.0055*(1+np.sin(ph[c])))*d
    w[rb]=0
    for r in range(0,rb):                      # start outside the chest and back
        for c in range(U):
            d=np.array([np.cos(th[c]),0,np.sin(th[c])]);q=P[r,c]-np.array([c0[0],0,-.01]);rad=np.hypot(q[0],q[2]);m=.0
            o=np.array([c0[0],P[r,c,1],-.01])
            while m<.3 and samp(sdf,o+m*d,lo,h)<.014: m+=.004
            if w[r,c]: P[r,c]=o+max(m,rad*.9)*d
    # neckline: a scoop from shoulder to shoulder that lies on the body
    def surf(x,y,sg):
        z=.35
        while z>0 and samp(sdf,np.array([x,y,sg*z-.01]),lo,h)>.009: z-=.002
        return sg*z-.01
    La=np.zeros(U)
    for sg,cols,dip in((1,np.arange(k,U//2-k),.088),(-1,np.arange(U//2+k,U-k),.05)):
        A0=P[0,cols[0]-1].copy();A1=P[0,(cols[-1]+1)].copy()
        for j,c in enumerate(cols):
            t=(j+1)/(len(cols)+1);x=A0[0]*(1-t)+A1[0]*t;y=A0[1]*(1-t)+A1[1]*t-dip*(4*t*(1-t))**.62
            P[0,c]=[x,y,surf(x,y,sg)+sg*.0035*(1+np.sin(ph[c]*.9))];w[0,c]=0
    for c in range(U):                         # length of cloth from neckline to belt, plus a little slack
        q=[P[0,c]+(P[rb,c]-P[0,c])*t for t in np.linspace(0,1,24)];sg=1 if c<U//2 else -1
        for m in range(1,23):
            zz=surf(q[m][0],q[m][1],sg);q[m][2]=max(q[m][2]*sg,zz*sg)*sg
        q=np.array(q);La[c]=np.linalg.norm(np.diff(q,axis=0),axis=1).sum()*1.07/rb
        for r in range(1,rb):
            f=r/rb*23;m=int(f);P[r,c]=q[m]+(q[min(m+1,23)]-q[m])*(f-m)+[0,0,sg*.012]
    a=np.arange(V)-rb                          # start the skirt as a cone that leaves the belt
    for r in range(rb+1,V):
        t=min(1,(r-rb)*Lv/.16);P[r,:,[0,2]]=(1-t)*P[rb][:,[0,2]].T+t*P[r][:,[0,2]].T;P[r,:,1]=belt_y-(r-rb)*Lv*.985
    return P,w,slit,Lu,Lv,La,np.array([float(rb),0.,arm_r,.004])
def up(P):
    V,U,_=P.shape;a=np.zeros((V*2-1,U*2,3))
    # columns sit at half steps, so refine with quarter weights around the tube
    f=np.zeros((V,U*2,3));f[:,0::2]=.75*P+.25*np.roll(P,1,1);f[:,1::2]=.75*P+.25*np.roll(P,-1,1)
    for c,o in((0,0),(U//2,1)):   # do not blend across the slits
        f[:,2*c]=P[:,c]; f[:,2*c-1]=P[:,c-1]
    a[0::2]=f;a[1::2]=(f[1:]+f[:-1])/2
    return a
def run(name='robe',length=1.40,wtop=1.35,whem=2.7,belt_y=1.045):
    rng=np.random.default_rng(4)
    def top_of(x,z=-.012):
        ys=np.linspace(1.2,1.5,200);c=[samp(sdf,np.array([x,y,z]),lo,h) for y in ys]
        return np.array([x,ys[np.max(np.where(np.array(c)<.006)[0])]+.004,z])
    pL,pR=top_of(.115),top_of(-.118);print('pins',pL,pR)
    P=None
    for lv,(U,V,st,it) in enumerate([(160,113,450,12),(320,225,240,14),(640,449,130,14)]):
        A,w,slit,Lu,Lv,La,belt=setup(U,V,length,wtop,whem,belt_y,pL,pR,rng)
        if P is not None:
            B=up(P);B=B[:V];m=w==0;B[m]=A[m];A=B
        X=A.reshape(-1,3).copy();Q=X.copy();t=time.time()
        G=-.0009/(1.6**lv)
        sim(X,Q,w.ravel().copy(),U,V,Lu,Lv,La,slit,belt,sdf,lo,h,st,it,G,.0065,.985,.06 if lv==0 else .1,.25)
        P=X.reshape(V,U,3);print(lv,time.time()-t,P[...,1].min(),flush=True)
        if lv+1>=int(sys.argv[1]) if len(sys.argv)>1 else False: break
    r,c=np.meshgrid(np.arange(V-1),np.arange(U),indexing='ij');ok=~(slit[c]&(r<belt[2]));r=r[ok];c=c[ok];e=(c+1)%U
    f=np.concatenate([np.stack([r*U+c,(r+1)*U+c,r*U+e],1),np.stack([r*U+e,(r+1)*U+c,(r+1)*U+e],1)])
    q=P.reshape(-1,3);np.savez(name+'.npz',v=q,f=f,U=U,V=V);return q,f
if __name__=='__main__':
    q,f=run()
    shot('robe.png',[(v,F),(q,f[:,::-1])],[(0,.9,0,0,2.),(35,.9,0,0,2.),(180,.9,0,0,2.),(10,1.15,0,0,.75)])
