"""Close a hand around a round handle, by solving for the joints of the fingers instead of guessing them."""
import numpy as np
from scipy.optimize import least_squares
from scipy.spatial.transform import Rotation
RADIUS=.0095      # of both handles, in metres. The same numbers are in frontend/src/scene/props.ts
unit=lambda a:a/np.linalg.norm(a)
def turn(axis,rad): return Rotation.from_rotvec(unit(axis)*rad).as_matrix()
def segments_apart(p,q,a,b,n=7):
    """Smallest distance between two bones, good enough with a few samples on each."""
    t=np.linspace(0,1,n)[:,None];x=p+(q-p)*t;y=a+(b-a)*t
    return np.linalg.norm(x[:,None]-y[None],axis=-1)
class Hand:
    """The left hand of the unposed body, in metres."""
    def __init__(s,v,J,E,wt):
        s.v=v;s.P=np.array([[J[f'finger{f}-{j}.L'] for j in(1,2,3)]+[E[f'finger{f}-3.L']] for f in range(1,6)])
        s.wrist=J['wrist.L'];m=s.P[1:,0]
        side=unit(m[0]-m[3]);d=unit(m.mean(0)-s.wrist);n=np.cross(d,side);n=unit(n)
        if n@(s.P[0,2]-m.mean(0))<0: n=-n            # the thumb is on the side of the palm
        s.side,s.n=side,n;s.d=unit(np.cross(n,side));s.d*=np.sign(s.d@d)
        # every finger folds towards the palm, about an axis across it
        s.ax=[];s.up=[]
        for f in range(1,5):
            b=unit(s.P[f,3]-s.P[f,0]);a=unit(np.cross(b,n));s.ax.append(a);s.up.append(unit(np.cross(a,b)))
        t=s.P[0];b=unit(t[3]-t[1]);toward=m[0]*.5+m[1]*.5-t[1];s.tx=unit(np.cross(b,toward))
        # how thick each bone is, from the skin that follows it
        s.r=np.zeros((5,3))
        for f in range(5):
            for j in range(3):
                ids=np.array([int(a) for a,c in wt[f'finger{f+1}-{j+1}.L'] if c>.6]);p,q=s.P[f,j],s.P[f,j+1];x=v[ids]-p;u=unit(q-p);k=x@u
                ok=(k>0)&(k<np.linalg.norm(q-p)*.9);s.r[f,j]=np.median(np.linalg.norm(x-k[:,None]*u,axis=1)[ok])
        palm={}
        for b in('wrist.L','metacarpal1.L','metacarpal2.L','metacarpal3.L','metacarpal4.L','finger2-1.L','finger3-1.L','finger4-1.L','finger5-1.L'):
            for a,c in wt[b]: palm[int(a)]=palm.get(int(a),0)+c
        ids=np.array([a for a,c in palm.items() if c>.75]);x=v[ids]-m.mean(0)
        s.palm=v[ids[(x@n>-.002)&(x@s.d<.004)&(x@s.d>-.055)]]
    def fingers(s,q):
        """Local turns of all joints, and where that puts the bones."""
        R=np.zeros((5,3,3,3));out=np.zeros((5,4,3))
        for f in range(5):
            k=q[f*4:f*4+4] if f<4 else q[16:21]
            if f<4: L=[turn(s.ax[f],k[1])@turn(s.up[f],k[0]),turn(s.ax[f],k[2]),turn(s.ax[f],k[3])];i=f+1
            else: L=[Rotation.from_rotvec(k[:3]).as_matrix(),turn(s.tx,k[3]),turn(s.tx,k[4])];i=0
            A=np.eye(3);p=s.P[i,0].copy();out[i,0]=p
            for j in range(3): A=A@L[j];R[i,j]=L[j];p=p+A@(s.P[i,j+1]-s.P[i,j]);out[i,j+1]=p
        return R,out
    def handle(s,h):
        c=s.P[1:,0].mean(0)+s.n*h[0]+s.d*h[1];a=unit(s.side+h[2]*s.d+h[3]*s.n);return c,a
    def solve(s):
        def cost(q,full=False):
            R,B=s.fingers(q);c,a=s.handle(q[21:25]);e=[]
            far=lambda p:np.linalg.norm((p-c)-((p-c)@a)[...,None]*a,axis=-1)
            push=lambda gap,hard,soft:np.where(gap<0,hard*gap,soft*gap)
            for f in range(1,5):
                for j in range(3):
                    t=np.linspace(.15,.85,4)[:,None];x=B[f,j]+(B[f,j+1]-B[f,j])*t;g=far(x)-RADIUS-s.r[f,j]*.92
                    e.append(push(g,900,[60,260,320][j]))
                k=q[(f-1)*4:f*4];e.append([(k[3]-.62*k[2])*2,k[0]*1.5,(k[1]-1.2)*1.5])
            p=far(s.palm)-RADIUS+.003;e.append(np.minimum(p,0)*900);e.append([np.sort(p)[:12].mean()*500])
            for f in range(1,4):                      # neighbours touch, and don't cut into each other
                for j in range(3):
                    for l in range(3):
                        g=segments_apart(B[f,j],B[f,j+1],B[f+1,l],B[f+1,l+1]).min()-(s.r[f,j]+s.r[f+1,l])*.93
                        e.append([700*min(g,0)+(260*g if j==l else 0)])
            T=B[0]                                    # the thumb closes over the first two fingers
            for f in(1,2,3):
                for l in range(3):
                    for j in(0,1,2): e.append([900*min(segments_apart(T[j],T[j+1],B[f,l],B[f,l+1]).min()-(s.r[0,j]+s.r[f,l])*.93,0)])
            t=np.linspace(.1,1,5)[:,None]
            for j in(0,1,2): e.append(np.minimum(far(T[j]+(T[j+1]-T[j])*t)-RADIUS-s.r[0,j]*.9,0)*900)
            on=(B[1,2]+B[2,2])/2;out=(on-c)-((on-c)@a)*a;out=unit(out)
            e.append((T[3]-on-out*(s.r[0,2]+s.r[2,2])*.9)*260)
            e.append([200*max(segments_apart(T[2],T[3],B[1,2],B[1,3]).min()-(s.r[0,2]+s.r[1,2])*.95,0)])
            k=q[16:21];e.append(k[:3]*.9);e.append([(k[3]-.35)*1.2,(k[4]-.5)*1.2])
            e.append(q[23:25]*3)
            return np.concatenate([np.ravel(x) for x in e])
        q0=np.r_[np.tile([0,1.1,1.5,.9],4),[0,0,0,.3,.4],[.020,-.003,0,0]]
        lo=np.r_[np.tile([-.3,.3,.5,.2],4),[-1.3]*3,[-.1,-.1],[.015,-.014,-.12,-.15]];hi=np.r_[np.tile([.3,1.65,2.0,1.35],4),[1.3]*3,[1.,1.3],[.0235,.008,.15,.15]]
        best=None
        for seed in range(6):
            g=np.random.default_rng(seed);x=np.clip(q0+g.normal(0,.12 if seed else 0,25)*np.r_[np.ones(21),[.03]*2,[1]*2],lo+1e-4,hi-1e-4)
            r=least_squares(cost,x,bounds=(lo,hi),x_scale=np.r_[np.ones(21),[.02]*2,[.3]*2],max_nfev=300)
            if best is None or r.cost<best.cost: best=r
        s.q=best.x;s.cost=best.cost;s.R,s.B=s.fingers(s.q);s.c,s.a=s.handle(s.q[21:25]);return s
def reach(R,fore,a,n,side,way,bend):
    """Turns of the lower arm and the wrist that point the handle `way`, with the wrist as straight as it can be."""
    f=unit(fore);across=unit(side-f*(side@f));back=np.cross(f,across);way=unit(way)
    def parts(q): return turn(f,q[0]/2),turn(f,q[0]/2)@turn(across,q[1])@turn(back,q[2])
    best=None
    for start in np.linspace(-2.5,2.5,11):
        r=least_squares(lambda q:np.r_[(R@parts(q)[0]@parts(q)[1]@a-way)*3,(q[1]-bend)*.6,q[2]*.5,q[0]*.05],[start,0,0])
        if best is None or r.cost<best.cost: best=r
    print('wrist: twist, bend, tilt',np.degrees(best.x).round(),'miss',np.degrees(np.arccos(np.clip(R@parts(best.x)[0]@parts(best.x)[1]@a@way,-1,1))).round(1))
    return parts(best.x)
