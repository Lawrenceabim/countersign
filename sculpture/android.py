"""Cut the CC0 MakeHuman head into the plates of a machine and write the site's mesh file."""
import numpy as np, trimesh, fast_simplification, gzip
from scipy.ndimage import distance_transform_edt, gaussian_filter
from skimage.measure import marching_cubes
from trimesh.ray.ray_pyembree import RayMeshIntersector
from body import build, CURL
from pack import pack, light
from view import shot
b=build({},CURL);v=b['v'];F=b['body'];o=b['J']['head'];L=v-o
eyes=L[np.unique(b['eyes'])];eR=eyes[eyes[:,0]>0];eye=(eR.max(0)+eR.min(0))/2;er=(eR.max(0)-eR.min(0)).max()/2
ey=eye[1];print('eye',eye,'radius',er,'neck',b['J']['neck01']-o)
h=.0011;lo=np.array([-.105,-.155,-.135]);hi=np.array([.105,.20,.155]);n=((hi-lo)/h).astype(int)
I=RayMeshIntersector(trimesh.Trimesh(L,F,process=False))
gx,gy=np.meshgrid(lo[0]+h*np.arange(n[0])+1e-5,lo[1]+h*np.arange(n[1])+1e-5,indexing='ij');hit=[]
for s in(1,-1):
    O=np.stack([gx.ravel(),gy.ravel(),np.full(gx.size,-s*.5)],1);r=I.intersects_id(O,np.tile([0,0,float(s)],(len(O),1)),multiple_hits=False,return_locations=True)
    a=np.full(gx.size,np.nan);a[r[1]]=r[2][:,2];hit.append(a.reshape(gx.shape))
x,y,z=np.meshgrid(*[lo[i]+h*np.arange(n[i]) for i in range(3)],indexing='ij',sparse=True)
occ=(z>=hit[0][...,None])&(z<=hit[1][...,None])
# the ears make way for a round joint
ear=np.array([0,ey-.012,-.006]);side=(np.abs(y-ear[1])<.05)&(np.abs(z-ear[2]+.004)<.034)
occ&=~(side&(np.abs(x)>np.interp(y,[-.03,.012],[.0585,.0705])))
sd=((distance_transform_edt(~occ)-distance_transform_edt(occ))*h).astype(np.float32)
s0=gaussian_filter(sd,2.1);sS=gaussian_filter(sd,7)
def smax(a,c,k=.003):
    t=np.clip(.5+.5*(a-c)/k,0,1);return c*(1-t)+a*t+k*t*(1-t)
eyeball=np.minimum(*[np.sqrt((x-q*eye[0])**2+(y-eye[1])**2+(z-eye[2])**2) for q in(1,-1)])-er
slot=(np.minimum(*[np.sqrt(((x-q*eye[0])/.0168)**2+((y-ey-.0004-.10*(q*x-eye[0]))/.0078)**2) for q in(1,-1)])-1)*.0078 # the eye openings
chin=ey-.118
# seams, each a signed distance that is negative on the inside of its plate
face=smax(.012-z+.10*(y-ey),(y-(ey+.062))*.93+(z-.05)*.36,.012)     # in front of the ears, below the hairline
under=smax((chin+.004-y)*.9+(.03-z)*-.0,(ey-.085)-(y+.42*(z-.02)),.01) # along the jaw
nape=(ey-.062)-y+.25*(z+.05)
spine=np.abs(x)-.0135
gap=.0009
shell=lambda t,s=s0:np.maximum(s,-(s+t))
parts={}
f=smax(shell(.0055),face+gap,.0016);f=smax(f,under+gap,.0016);f=smax(f,-np.maximum(slot,.03-z),.0012)
# a fine line from the joint to the corner of the chin, and one over the brow
jaw=(y-(ey-.050))+.52*(z-.03);line=np.abs(jaw)/1.13-.0006
f=np.maximum(f,-np.maximum(np.maximum(line,-(s0+.0016)),.024-np.abs(x)))
parts['face']=f
back=smax(smax(shell(.006),-face+gap,.0016),nape+gap,.0016);joint=np.sqrt((y-ear[1])**2+(z-ear[2])**2)
back=smax(back,-(joint-.0262),.0016)
for name,q in(('left',1),('right',-1)):
    parts[name]=smax(back,.0135+gap-q*x,.0016)
sp=smax(smax(smax(shell(.008,s0+.0012),-face+gap,.0016),nape+gap,.0016),spine+gap,.0016)
an=np.arctan2(y-(ey+.02),-z+.0);sp=np.maximum(sp,-np.maximum(np.abs((an*9/np.pi*2)%1-.5)*.028-.0011,-(s0+.0032)))
parts['spine']=sp
parts['face']=np.maximum(parts['face'],-(joint-.0262))
# the dark frame behind the plates, open at the top for what the machine thinks with
inner=smax(sS+.0135,(y-(ey+.012))+.12*z,.004);inner=np.maximum(inner,-(eyeball-.0006))
inner=smax(inner,under+.004,.004)
ribs=np.maximum(np.abs(((y-ey)/.0125)%1-.5)*.0125-.0014,-(sS+.0165));inner=np.maximum(inner,-np.maximum(ribs,-(joint-.02)))
parts['frame']=inner
neck=smax(s0+.0045,y-(ey-.066)+.0*z,.004);neck=smax(neck,-(y-lo[1]-.006),.002)
neck=smax(neck,np.sqrt(x**2+(z+.022)**2)-np.interp(y,[-.15,-.12,-.09,-.05],[.066,.058,.056,.075]),.006)
ring=((y-.22*z)/.0125)%1;neck=np.maximum(neck,-np.maximum(np.abs(ring-.5)*.0125-.0017,-(neck+.0036)))
parts['neck']=neck
goal=dict(face=32000,left=9000,right=9000,spine=6000,frame=11000,neck=13000);out=[]
for i,(name,S) in enumerate(parts.items()):
    S=np.pad(np.broadcast_to(S,tuple(n)).astype(np.float32),1,constant_values=.01)
    a,f,_,_=marching_cubes(gaussian_filter(S,.55),0);m=trimesh.Trimesh((a-1)*h+lo,f,process=False)
    m=trimesh.util.concatenate([p for p in m.split(only_watertight=False) if len(p.faces)>1500])
    if m.volume<0: m.invert()
    trimesh.smoothing.filter_taubin(m,iterations=6)
    A,f=fast_simplification.simplify(np.array(m.vertices,np.float32),np.array(m.faces,np.int32),target_count=goal[name],agg=3)
    m=trimesh.Trimesh(A,f,process=False);m.update_faces(m.nondegenerate_faces());m.remove_unreferenced_vertices()
    print(name,len(m.faces),m.bounds.round(3).tolist());out.append((i,np.array(m.vertices),np.array(m.faces)))
if __name__=='__main__':
    raw=pack(out,[light(a,f) for _,a,f in out]);open('android.bin','wb').write(raw);print(len(raw),len(gzip.compress(raw,9)))
    move=dict(face=(0,0,.07),left=(.06,.0,-.02),right=(-.06,.0,-.02),spine=(0,.06,-.03),frame=(0,0,0),neck=(0,0,0))
    names=list(parts);closed=[(a,f) for _,a,f in out];opened=[(a+move[names[i]],f) for i,a,f in out]
    shot('an1.png',closed,[(-35,.02,0,0,.42),(0,.02,0,0,.42),(-90,.02,0,0,.42)],h=620,w=460)
    shot('an2.png',opened,[(-35,.02,0,0,.5),(-90,.02,0,0,.5),(150,.02,0,0,.5)],h=620,w=460)
